import { useEffect, useState } from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaImage, useMediaImageSource } from './chat-attachment';
import type { ImageAttachment } from './media';
import { useLumen } from './state';
import { Action, Header, Icon, IconButton, Label } from './ui';

const maxZoom = 5;

export function LightboxImageButton({ image, onOpen }: { image: ImageAttachment; onOpen: () => void }) {
  const { colors } = useLumen();
  return <Action label="Open image in lightbox" onPress={onOpen}>
    <MediaImage image={image} large />
    <View style={[styles.expand, { backgroundColor: colors.button }]}><Icon name="expand" size={18} /></View>
  </Action>;
}

function clampOffset(offset: number, imageSize: number, viewportSize: number, zoom: number) {
  'worklet';
  const limit = Math.max(0, (imageSize * zoom - viewportSize) / 2);
  return Math.max(-limit, Math.min(limit, offset));
}

export function ImageLightbox({ image, onClose }: { image: ImageAttachment; onClose: () => void }) {
  const { colors } = useLumen();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const uri = useMediaImageSource(image);
  const [{ width, height }, setViewport] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(1);
  const imageWidth = Math.min(width, height * ratio);
  const imageHeight = imageWidth / ratio;
  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const pinching = useSharedValue(false);
  const pinchStart = useSharedValue({ zoom: 1, x: 0, y: 0, focalX: 0, focalY: 0 });

  useEffect(() => {
    if (!uri) return;
    let mounted = true;
    void Image.getSize(uri, (w, h) => { if (mounted && w > 0 && h > 0) setRatio(w / h); }, () => {});
    return () => { mounted = false; };
  }, [uri]);

  useEffect(() => {
    zoom.set(1);
    x.set(0);
    y.set(0);
  }, [width, height, ratio, zoom, x, y]);

  function zoomTo(next: number) {
    'worklet';
    const target = Math.max(1, Math.min(maxZoom, next));
    const factor = target / zoom.get();
    const offsetX = clampOffset(x.get() * factor, imageWidth, width, target);
    const offsetY = clampOffset(y.get() * factor, imageHeight, height, target);
    const timing = { duration: 140, easing: Easing.out(Easing.cubic) };
    zoom.set(reduced ? target : withTiming(target, timing));
    x.set(reduced ? offsetX : withTiming(offsetX, timing));
    y.set(reduced ? offsetY : withTiming(offsetY, timing));
  }

  const pinch = Gesture.Pinch().onStart(({ focalX, focalY }) => {
    pinching.set(true);
    cancelAnimation(zoom);
    cancelAnimation(x);
    cancelAnimation(y);
    pinchStart.set({ zoom: zoom.get(), x: x.get(), y: y.get(), focalX, focalY });
  }).onUpdate(({ scale, focalX, focalY }) => {
    const start = pinchStart.get();
    const next = Math.min(maxZoom, Math.max(1, start.zoom * scale));
    const factor = next / start.zoom;
    zoom.set(next);
    x.set(clampOffset(focalX - width / 2 + (start.x - start.focalX + width / 2) * factor, imageWidth, width, next));
    y.set(clampOffset(focalY - height / 2 + (start.y - start.focalY + height / 2) * factor, imageHeight, height, next));
  }).onFinalize(() => { pinching.set(false); });

  const drag = Gesture.Pan().maxPointers(1).onChange(({ changeX, changeY, numberOfPointers }) => {
    if (pinching.get() || numberOfPointers !== 1 || zoom.get() <= 1) return;
    x.set(clampOffset(x.get() + changeX, imageWidth, width, zoom.get()));
    y.set(clampOffset(y.get() + changeY, imageHeight, height, zoom.get()));
  });
  const doubleTap = Gesture.Tap().numberOfTaps(2).onEnd((_event, success) => {
    if (success) zoomTo(zoom.get() > 1 ? 1 : 2);
  });
  const imageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: zoom.get() }] }));

  return <Modal visible animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <GestureHandlerRootView style={[styles.root, { backgroundColor: colors.bar, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Header>
        <IconButton icon="close" label="Close lightbox" solid={false} onPress={onClose} />
        <Label kind="strong" style={styles.title} numberOfLines={1}>{image.name}</Label>
        <IconButton icon="expand" label="Fit image" solid={false} disabled={!uri} onPress={() => zoomTo(1)} />
      </Header>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, drag, doubleTap)} touchAction="none" userSelect="none">
        <View style={styles.viewport} collapsable={false} onLayout={({ nativeEvent: { layout } }) => {
          setViewport((previous) => previous.width === layout.width && previous.height === layout.height ? previous : layout);
        }}>
          {uri && width > 0 && height > 0 && <Animated.View testID="lightbox-image" style={[{ width: imageWidth, height: imageHeight }, imageStyle]}>
            <Image accessibilityLabel={image.name} source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          </Animated.View>}
        </View>
      </GestureDetector>
      <View style={styles.controls}>
        <IconButton icon="zoomOut" label="Zoom out" size={44} disabled={!uri} onPress={() => zoomTo(zoom.get() / 1.6)} />
        <IconButton icon="zoomIn" label="Zoom in" size={44} disabled={!uri} onPress={() => zoomTo(zoom.get() * 1.6)} />
      </View>
    </GestureHandlerRootView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  title: { flex: 1, textAlign: 'center' },
  viewport: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingVertical: 12 },
  expand: { position: 'absolute', bottom: 10, right: 10, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
