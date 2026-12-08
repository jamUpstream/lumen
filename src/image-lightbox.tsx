import { useEffect, useState } from 'react';
import { Image, Modal, PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { MediaImage, useMediaImageSource } from './chat-attachment';
import { clampLightboxOffset, lightboxZoomLimit, validPinch } from './image-lightbox-bounds';
import type { ImageAttachment } from './media';
import { useLumen } from './state';
import { Action, Header, Icon, IconButton, Label } from './ui';

const settleSpring = { duration: 300, dampingRatio: 1, overshootClamping: true };
const android = Platform.OS === 'android';

export function LightboxImageButton({ image, onOpen }: { image: ImageAttachment; onOpen: () => void }) {
  const { colors } = useLumen();
  return <Action label="Open image in lightbox" onPress={onOpen}>
    <MediaImage image={image} large />
    <View style={[styles.expand, { backgroundColor: colors.button }]}><Icon name="expand" size={18} /></View>
  </Action>;
}

export function ImageLightbox({ image, onClose }: { image: ImageAttachment; onClose: () => void }) {
  const { colors } = useLumen();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const uri = useMediaImageSource(image);
  const [{ width, height }, setViewport] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<{ uri: string; ratio?: number }>();
  const loadedImage = uri && loaded?.uri === uri ? loaded : undefined;
  const ready = loadedImage?.ratio !== undefined;
  const ratio = loadedImage?.ratio ?? 1;
  const imageWidth = Math.min(width, height * ratio);
  const imageHeight = imageWidth / ratio;
  const density = PixelRatio.get();
  const maxZoom = lightboxZoomLimit(width, height, density, android);
  const resizeMultiplier = android ? Math.min(1.5, 2048 / Math.max(1, width * density, height * density)) : undefined;
  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const dismissal = useSharedValue(0);
  const pinching = useSharedValue(false);
  const pinchStart = useSharedValue<{ zoom: number; x: number; y: number; focalX: number; focalY: number; scale: number } | null>(null);
  const dragStart = useSharedValue<{ dismiss: boolean; x: number; y: number } | null>(null);

  useEffect(() => {
    zoom.set(1);
    x.set(0);
    y.set(0);
  }, [width, height, ratio, uri, zoom, x, y]);

  function zoomTo(next: number, focalX = width / 2, focalY = height / 2) {
    'worklet';
    if (!validPinch(next, focalX, focalY)) return;
    const target = Math.max(1, Math.min(maxZoom, next));
    const current = zoom.get();
    const factor = target / current;
    const focusX = focalX - width / 2;
    const focusY = focalY - height / 2;
    const offsetX = clampLightboxOffset(focusX + (x.get() - focusX) * factor, imageWidth, width, target);
    const offsetY = clampLightboxOffset(focusY + (y.get() - focusY) * factor, imageHeight, height, target);
    if (target === current && offsetX === x.get() && offsetY === y.get()) return;
    const timing = { duration: 140, easing: Easing.out(Easing.cubic) };
    zoom.set(reduced ? target : withTiming(target, timing));
    x.set(reduced ? offsetX : withTiming(offsetX, timing));
    y.set(reduced ? offsetY : withTiming(offsetY, timing));
  }

  function stepZoom(multiplier: number) {
    'worklet';
    zoomTo(zoom.get() * multiplier);
  }

  function settleDismissal(close: boolean, velocity: number) {
    'worklet';
    const target = close ? height + 32 : 0;
    const finish = (finished?: boolean) => {
      'worklet';
      if (finished && close) scheduleOnRN(onClose);
    };
    const push = Number.isFinite(velocity) ? Math.max(-4500, Math.min(4500, velocity)) : 0;
    dismissal.set(reduced ? withTiming(target, { duration: 0 }, finish) : withSpring(target, { ...settleSpring, velocity: push }, finish));
  }

  const pinch = Gesture.Pinch().enabled(ready && maxZoom > 1).onStart(() => {
    pinching.set(true);
    pinchStart.set(null);
    dragStart.set(null);
    cancelAnimation(zoom);
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(dismissal);
    y.set(y.get() + dismissal.get());
    dismissal.set(0);
  }).onUpdate(({ scale, focalX, focalY, numberOfPointers }) => {
    if (numberOfPointers < 2 || !validPinch(scale, focalX, focalY)) return;
    // Read the centroid after activation so both fingers have a stable position on Android.
    let start = pinchStart.get();
    if (!start) {
      start = { zoom: zoom.get(), x: x.get(), y: y.get(), focalX, focalY, scale };
      pinchStart.set(start);
    }
    const next = Math.min(maxZoom, Math.max(1, start.zoom * scale / start.scale));
    const factor = next / start.zoom;
    zoom.set(next);
    x.set(clampLightboxOffset(focalX - width / 2 + (start.x - start.focalX + width / 2) * factor, imageWidth, width, next, 0.22));
    y.set(clampLightboxOffset(focalY - height / 2 + (start.y - start.focalY + height / 2) * factor, imageHeight, height, next, 0.22));
  }).onFinalize(() => {
    if (!pinching.get()) return;
    pinching.set(false);
    const next = zoom.get() < 1.02 ? 1 : zoom.get();
    zoomTo(next);
  });

  const drag = Gesture.Pan().maxPointers(1).minDistance(7).onTouchesDown(({ numberOfTouches }) => {
    if (numberOfTouches < 2) return;
    if (dragStart.get()?.dismiss) settleDismissal(false, 0);
    dragStart.set(null);
  }).onStart(() => {
    if (pinching.get()) return;
    const dismiss = zoom.get() < 1.02;
    cancelAnimation(zoom);
    cancelAnimation(dismissal);
    cancelAnimation(x);
    cancelAnimation(y);
    if (dismiss) {
      zoom.set(1);
      x.set(0);
      y.set(0);
    }
    dragStart.set({ dismiss, x: x.get(), y: dismiss ? dismissal.get() : y.get() });
  }).onUpdate(({ translationX, translationY, numberOfPointers }) => {
    const start = dragStart.get();
    if (!start || numberOfPointers !== 1 || !Number.isFinite(translationX) || !Number.isFinite(translationY)) return;
    if (start.dismiss) {
      if (dismissal.get() === 0 && translationY <= Math.abs(translationX)) return;
      dismissal.set(Math.min(height + 32, Math.max(0, start.y + translationY)));
      return;
    }
    x.set(clampLightboxOffset(start.x + translationX, imageWidth, width, zoom.get()));
    y.set(clampLightboxOffset(start.y + translationY, imageHeight, height, zoom.get()));
  }).onEnd(({ velocityY, translationY, translationX }, success) => {
    const start = dragStart.get();
    dragStart.set(null);
    if (!start?.dismiss) return;
    const distance = dismissal.get();
    const downward = translationY > Math.abs(translationX);
    const close = success && (distance >= Math.min(140, height * 0.22) && velocityY > -500
      || downward && distance >= 16 && velocityY > 650);
    settleDismissal(close, success ? velocityY : 0);
  });

  const doubleTap = Gesture.Tap().enabled(ready && maxZoom > 1).numberOfTaps(2).onEnd(({ x: focalX, y: focalY }, success) => {
    if (success) zoomTo(zoom.get() > 1 ? 1 : 2, focalX, focalY);
  });
  const imageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: zoom.get() }] }));
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dismissal.get() }] }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - dismissal.get() / Math.max(1, height * 0.75)) }));

  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <GestureHandlerRootView style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.bar }, fadeStyle]} />
      <Animated.View style={fadeStyle}>
        <Header>
          <IconButton icon="close" label="Close lightbox" solid={false} onPress={onClose} />
          <Label kind="strong" style={styles.title} numberOfLines={1}>{image.name}</Label>
          <IconButton icon="expand" label="Fit image" solid={false} disabled={!ready} onPress={() => scheduleOnUI(zoomTo, 1)} />
        </Header>
      </Animated.View>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, drag, doubleTap)} touchAction="none" userSelect="none">
        <View testID="lightbox-viewport" style={styles.viewport} collapsable={false} onLayout={({ nativeEvent: { layout } }) => {
          setViewport((previous) => previous.width === layout.width && previous.height === layout.height ? previous : layout);
        }}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.canvas, slideStyle]}>
            {uri && width > 0 && height > 0 && <Animated.View testID="lightbox-image" style={[StyleSheet.absoluteFill, imageStyle]}>
              <Image accessibilityLabel={image.name} source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain"
                resizeMethod={android ? 'resize' : undefined} resizeMultiplier={resizeMultiplier}
                onLoad={(event) => {
                  const source = event.nativeEvent?.source;
                  const element = Platform.OS === 'web'
                    ? (event.nativeEvent as unknown as Event | undefined)?.target as HTMLImageElement | null : undefined;
                  const aspect = source ? source.width / source.height
                    : element ? element.naturalWidth / element.naturalHeight : 1;
                  setLoaded({ uri, ratio: Number.isFinite(aspect) && aspect > 0 ? aspect : 1 });
                }}
                onError={() => setLoaded({ uri })} />
            </Animated.View>}
            {loadedImage && !ready && <Label muted style={styles.error}>Couldn’t display this image.</Label>}
          </Animated.View>
        </View>
      </GestureDetector>
      <Animated.View style={[styles.controls, fadeStyle]}>
        <IconButton icon="zoomOut" label="Zoom out" size={44} disabled={!ready || maxZoom <= 1} onPress={() => scheduleOnUI(stepZoom, 1 / 1.6)} />
        <IconButton icon="zoomIn" label="Zoom in" size={44} disabled={!ready || maxZoom <= 1} onPress={() => scheduleOnUI(stepZoom, 1.6)} />
      </Animated.View>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  title: { flex: 1, textAlign: 'center' },
  viewport: { flex: 1, minHeight: 0 },
  canvas: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  error: { textAlign: 'center', paddingHorizontal: 20 },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 12 },
  expand: { position: 'absolute', bottom: 10, right: 10, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
