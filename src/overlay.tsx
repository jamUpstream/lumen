import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Modal, Platform, Pressable, requireNativeComponent, StyleSheet, UIManager, useWindowDimensions, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormSheet } from 'react-native-screens/experimental';
import { scheduleOnRN } from 'react-native-worklets';
import { sidebarWidth } from './drawer-swipe';
import { isKeyboardVisible, KeyboardViewport } from './keyboard';
import { useLumen } from './state';
import { ToastViewport } from './toast';

export type OverlayKind = 'drawer' | 'sheet' | 'menu' | 'info';
export type PopoverAnchor = { top: number; bottom: number; right: number; keepClear?: 'above' | 'below'; preferBelow?: boolean };
type Close = (after?: () => void) => void;

type OverlayProps = {
  kind: OverlayKind | 'full-sheet' | 'dialog'; onClose: () => void; onBack?: () => boolean; fullWidth?: boolean;
  sheetHeader?: (close: Close) => ReactNode; preventDismiss?: boolean; children: (close: Close) => ReactNode;
  foreground?: ReactNode; embedded?: boolean; anchor?: PopoverAnchor; scrollableSheet?: boolean; keyboardAware?: boolean;
  compactSheet?: boolean; sheetHeightFraction?: number;
  infoWidth?: number;
  backKeepsSheetOpen?: boolean;
  drawerProgress?: SharedValue<number>;
};

const modelDetents = [0.8];
const tallDetents = [0.94];
const predictiveSheetName = 'LumenPredictiveSheet';
const PredictiveSheet = Platform.OS === 'android' && Number(Platform.Version) >= 34 && UIManager.hasViewManagerConfig(predictiveSheetName)
  ? requireNativeComponent<ViewProps & { previewEnabled: boolean; onSheetBackCommit: () => void }>(predictiveSheetName)
  : undefined;
export const sheetScrollIndicators = { showsVerticalScrollIndicator: false, showsHorizontalScrollIndicator: false } as const;

export function useSheetBottomInset() {
  const { bottom } = useSafeAreaInsets();
  // The Android sheet already sizes its content above the navigation bar.
  return Platform.OS === 'android' ? 0 : bottom;
}

export function Overlay(props: OverlayProps) {
  if (!props.scrollableSheet && (Platform.OS === 'android' || Platform.OS === 'ios') && (props.kind === 'sheet' || props.kind === 'full-sheet')) {
    return <NativeSheet {...props} />;
  }
  return <GestureOverlay {...props} />;
}

function NativeSheet({ kind, onClose, sheetHeader, preventDismiss, children }: OverlayProps) {
  const { colors } = useLumen();
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(true);
  const state = useRef<'open' | 'closing' | 'closed'>('open');
  const afterClose = useRef<(() => void) | undefined>(undefined);

  function close(after?: () => void) {
    if (state.current !== 'open') return;
    state.current = 'closing';
    afterClose.current = after;
    Keyboard.dismiss();
    setOpen(false);
  }

  function finishClose() {
    if (state.current === 'closed') return;
    state.current = 'closed';
    onClose();
    afterClose.current?.();
  }

  return (
    <FormSheet isOpen={open} onNativeDismiss={() => close()} onDidDisappear={finishClose}
      detents={kind === 'sheet' ? modelDetents : tallDetents} prefersGrabberVisible preferredCornerRadius={28}
      prefersScrollingExpandsWhenScrolledToEdge={false} preventNativeDismiss={preventDismiss}
      nativeContainerStyle={{ backgroundColor: colors.panel }}>
      <GestureHandlerRootView style={[styles.sheetContent, { backgroundColor: colors.panel }]}>
        {sheetHeader?.(close)}
        {children(close)}
        <ToastViewport priority={2} inheritAnchor anchorInset={Platform.OS === 'android' ? bottom : 0} />
      </GestureHandlerRootView>
    </FormSheet>
  );
}

function GestureOverlay({ kind, onClose, onBack, fullWidth = false, sheetHeader, preventDismiss, foreground, embedded, anchor, children, scrollableSheet, keyboardAware, compactSheet, sheetHeightFraction = 0.82, infoWidth, backKeepsSheetOpen, drawerProgress }: OverlayProps) {
  const { colors } = useLumen();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const dialog = kind === 'dialog';
  const popover = kind === 'menu' || kind === 'info' || dialog;
  const fullSheet = kind === 'full-sheet';
  const anySheet = kind === 'sheet' || fullSheet;
  const [menuHeight, setMenuHeight] = useState(anchor?.preferBelow ? 144 : 204);
  const topEdge = insets.top + 8;
  const bottomEdge = height - insets.bottom - 8;
  const above = anchor ? anchor.top - 6 - menuHeight : 0;
  const below = anchor ? anchor.bottom + 6 : 0;
  const rowHeight = anchor ? anchor.bottom - anchor.top : 0;
  const clearAbove = above - (anchor?.keepClear === 'above' ? rowHeight : 0);
  const clearBelow = below + (anchor?.keepClear === 'below' ? rowHeight : 0);
  const fitsClearBelow = clearBelow + menuHeight <= bottomEdge;
  const fitsBelow = below + menuHeight <= bottomEdge;
  const fallbackTop = fitsBelow ? below : above;
  const openBelow = fitsClearBelow && (anchor?.preferBelow || clearAbove < topEdge);
  const preferredTop = openBelow ? clearBelow : (clearAbove >= topEdge ? clearAbove : fallbackTop);
  const menuTop = Math.max(topEdge, Math.min(preferredTop, bottomEdge - menuHeight));
  const drawerWidth = fullWidth ? width : sidebarWidth(width);
  const distance = kind === 'drawer' ? drawerWidth : fullSheet ? height : Math.min(height * 0.78, 590);
  const localProgress = useSharedValue(0);
  const progress = drawerProgress ?? localProgress;
  const grabbed = useSharedValue(0);
  const dismissing = useSharedValue(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const easeOut = Easing.bezier(0.23, 1, 0.32, 1);

  useEffect(() => {
    if (drawerProgress) return;
    localProgress.set(popover || reduced
      ? withTiming(1, { duration: reduced ? 100 : 170 })
      : withSpring(1, { duration: 300, dampingRatio: 1 }));
  }, [drawerProgress, localProgress, popover, reduced]);

  function finishClose() {
    onClose();
    afterClose.current?.();
  }

  function close(after?: () => void) {
    if (dismissing.get()) return;
    dismissing.set(true);
    afterClose.current = after;
    progress.set(withTiming(0, { duration: reduced ? (drawerProgress ? 0 : 90) : 160, easing: easeOut }, (finished) => {
      if (finished) scheduleOnRN(finishClose);
    }));
  }

  function requestClose() {
    if (!preventDismiss && !onBack?.()) close();
  }

  function requestBack() {
    if (Platform.OS === 'android' && isKeyboardVisible()) {
      Keyboard.dismiss();
      return;
    }
    requestClose();
  }

  const handleBack = useRef(requestBack);
  handleBack.current = requestBack;
  useEffect(() => {
    if (!drawerProgress) return;
    if (Platform.OS === 'android') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        handleBack.current();
        return true;
      });
      return () => subscription.remove();
    }
    if (Platform.OS === 'web') {
      function escape(event: KeyboardEvent) {
        if (event.key === 'Escape') handleBack.current();
      }
      window.addEventListener('keydown', escape);
      return () => window.removeEventListener('keydown', escape);
    }
  }, [drawerProgress]);

  const pan = Gesture.Pan()
    .enabled(!popover && !fullWidth && !preventDismiss && (!reduced || anySheet))
    .activeOffsetX(kind === 'drawer' ? [-10, 10] : [-10000, 10000])
    .activeOffsetY(anySheet ? 8 : [-10000, 10000])
    .failOffsetX(anySheet ? [-22, 22] : [-10000, 10000])
    .failOffsetY(kind === 'drawer' ? [-22, 22] : [-10000, 10000])
    .onStart(() => {
      if (dismissing.get()) return;
      cancelAnimation(progress);
      grabbed.set(progress.get());
    })
    .onUpdate((event) => {
      if (dismissing.get()) return;
      const travel = kind === 'drawer' ? -event.translationX : event.translationY;
      progress.set(Math.min(1, Math.max(0, grabbed.get() - travel / distance)));
    })
    .onEnd((event) => {
      if (dismissing.get()) return;
      const velocity = (kind === 'drawer' ? event.velocityX : -event.velocityY) / distance;
      const dismiss = anySheet
        ? (1 - progress.get()) * distance + event.velocityY * 0.15 > 94
        : progress.get() + velocity * 0.14 < 0.68;
      dismissing.set(dismiss);
      progress.set(withSpring(dismiss ? 0 : 1, {
        duration: 300, dampingRatio: 0.85, velocity, overshootClamping: true,
      }, (finished) => {
        if (finished && dismiss) scheduleOnRN(finishClose);
      }));
    })
    .onFinalize((_event, success) => {
      if (!success && !dismissing.get()) {
        progress.set(withSpring(1, { duration: 300, dampingRatio: 1 }));
      }
    });

  const dimOpacity = dialog ? 0.38 : kind === 'sheet' ? 0.34 : kind === 'info' ? (anchor ? 0 : 0.1) : popover ? 0.23 : 0.48;
  const dim = useAnimatedStyle(() => ({ opacity: progress.get() * dimOpacity }));
  const motion = useAnimatedStyle(() => {
    const closed = 1 - progress.get();
    if (reduced && !drawerProgress) return { opacity: progress.get() };
    if (anySheet) return { transform: [{ translateY: distance * closed }] };
    if (kind === 'drawer') return { transform: [{ translateX: -distance * closed }] };
    return { opacity: progress.get(), transform: [{ translateY: 8 * closed }, { scale: 1 - 0.035 * closed }] };
  });

  const panel = (
    <Animated.View accessibilityViewIsModal testID={kind === 'drawer' ? 'chat-sidebar-panel' : undefined}
      onLayout={kind === 'info' && anchor ? (event) => setMenuHeight(event.nativeEvent.layout.height) : undefined} style={[
      { backgroundColor: colors.panel, borderColor: colors.line },
      kind === 'drawer' && [styles.drawer, { width: drawerWidth, paddingLeft: Math.max(12, insets.left), paddingTop: insets.top + 13, paddingBottom: insets.bottom + 12 }],
      fullWidth && styles.fullDrawer,
      kind === 'sheet' && [styles.sheet, scrollableSheet && !compactSheet
        ? { height: Math.round((height - insets.top) * sheetHeightFraction), maxHeight: '100%' }
        : { maxHeight: Math.max(200, height - insets.top - 16) }],
      fullSheet && [styles.fullSheet, { top: insets.top + 20, left: Math.max(0, (width - 640) / 2) }],
      kind === 'menu' && [styles.menu, { bottom: insets.bottom + 76, left: Math.max(14, (width - 640) / 2 + 14) }],
      kind === 'info' && [styles.info, infoWidth !== undefined && {
        width: infoWidth * Math.max(1, fontScale),
        maxHeight: Math.max(96, bottomEdge - (anchor ? topEdge : insets.top + 65)),
      }, anchor
        ? [styles.anchoredInfo, { top: menuTop, right: anchor.right, backgroundColor: colors.card,
          width: Math.min((infoWidth ?? 200) * Math.max(1, fontScale), width - anchor.right - 12) }]
        : { top: insets.top + 65, right: Math.max(14, (width - 640) / 2 + 14) }],
      dialog && [styles.dialog, { width: Math.min(width - 32, 420) }],
      motion,
    ]}>
      {sheetHeader && (
        <GestureDetector gesture={pan}>
          <Animated.View collapsable={false}>
            <View testID="sheet-drag-handle" aria-hidden style={[styles.grabber, { backgroundColor: colors.muted }]} />
            {sheetHeader(close)}
          </Animated.View>
        </GestureDetector>
      )}
      {children(close)}
    </Animated.View>
  );

  const draggablePanel = sheetHeader ? panel : <GestureDetector gesture={pan}
    touchAction={kind === 'drawer' ? 'pan-y' : undefined} enableContextMenu={kind === 'drawer'}>{panel}</GestureDetector>;
  const contents = (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]} pointerEvents="none" />
      {!fullWidth && <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Dismiss overlay"
        onPress={requestClose} />}
      {dialog ? <View pointerEvents="box-none" style={styles.dialogCenter}>{panel}</View>
        : anySheet && PredictiveSheet ? (
          <PredictiveSheet style={StyleSheet.absoluteFill} pointerEvents="box-none"
            previewEnabled={!preventDismiss && !backKeepsSheetOpen && !reduced} onSheetBackCommit={requestClose}>
            {draggablePanel}
          </PredictiveSheet>
        ) : draggablePanel}
      {foreground}
      <ToastViewport priority={2} inheritAnchor bottom={insets.bottom + 12} />
    </>
  );

  if (embedded) return <View style={StyleSheet.absoluteFill}>{contents}</View>;
  if (drawerProgress) return <View style={StyleSheet.absoluteFill}><KeyboardViewport shrink>{contents}</KeyboardViewport></View>;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={requestBack}>
      <GestureHandlerRootView style={styles.root}>
        <KeyboardViewport enabled={kind === 'drawer' || fullSheet || dialog || keyboardAware} shrink>
          {contents}
        </KeyboardViewport>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dim: { backgroundColor: '#000000' },
  drawer: {
    position: 'absolute', left: 0, top: 0, bottom: 0, borderRightWidth: 1,
    borderTopRightRadius: 12, borderBottomRightRadius: 12, paddingHorizontal: 12, overflow: 'hidden',
  },
  fullDrawer: { borderRightWidth: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 },
  sheet: {
    position: 'absolute', bottom: 0, alignSelf: 'center', width: '100%', maxWidth: 640, minHeight: '50%',
    borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingTop: 10,
  },
  fullSheet: {
    position: 'absolute', bottom: 0, width: '100%', maxWidth: 640,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', paddingTop: 10,
  },
  sheetContent: { flex: 1, paddingTop: 4 },
  grabber: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, marginBottom: 6, opacity: 0.42 },
  menu: {
    position: 'absolute', width: 245, maxWidth: '90%', borderRadius: 20, borderWidth: 1, padding: 5,
  },
  info: { position: 'absolute', width: 270, maxWidth: '86%', borderRadius: 12, borderWidth: 1, padding: 8 },
  anchoredInfo: { borderRadius: 16, padding: 5, boxShadow: '0px 6px 20px rgba(0, 0, 0, 0.19)' },
  dialogCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dialog: { padding: 20, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, boxShadow: '0px 10px 36px rgba(0, 0, 0, 0.15)' },
});
