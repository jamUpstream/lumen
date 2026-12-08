import { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { type AnimatedStyle, cancelAnimation, cubicBezier, Easing, FadeIn, FadeOut, ReduceMotion,
  useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useLumen } from './state';
import { type ToastMessage, useToastHost } from './toast-state';
import { Action, Icon, IconButton, Label } from './ui';

const enter = FadeIn.duration(180).easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);
const exit = FadeOut.duration(120).easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);
const shift: AnimatedStyle<ViewStyle> = {
  transitionProperty: 'transform', transitionDuration: '180ms', transitionTimingFunction: cubicBezier(0.77, 0, 0.175, 1),
};

export function ToastViewport({ priority = 0, enabled = true, bottom = 12 }: {
  priority?: number; enabled?: boolean; bottom?: number;
}) {
  const { messages, dismiss, setSwipePaused } = useToastHost(priority, enabled);
  const { colors } = useLumen();
  const reduced = useReducedMotion();
  if (!messages.length || !dismiss || !setSwipePaused) return null;

  return <Animated.View exiting={exit} pointerEvents="box-none" style={[styles.overlay, { bottom: bottom + 16 }]}>
    <View pointerEvents="box-none" style={styles.stack}>
      {messages.map((message, depth) => (
        <Animated.View key={message.id} entering={enter} pointerEvents={depth ? 'none' : 'box-none'}
          aria-hidden={depth > 0} testID={depth ? 'lumen-toast-peek' : undefined}
          style={[!reduced && shift, {
            zIndex: messages.length - depth,
            transform: [{ translateY: -8 * depth }, { scaleX: 1 - 0.045 * depth }],
          }, depth > 0 && [StyleSheet.absoluteFill, styles.surface, { backgroundColor: colors.bubble, borderColor: colors.line }]]}>
          {depth === 0 && <Toast message={message} dismiss={dismiss} setSwipePaused={setSwipePaused} />}
        </Animated.View>
      ))}
    </View>
  </Animated.View>;
}

function Toast({ message: { id, text, tone = 'info', action }, dismiss, setSwipePaused }: {
  message: ToastMessage & { id: number }; dismiss: (id: number) => void; setSwipePaused: (id: number, paused: boolean) => void;
}) {
  const { colors } = useLumen();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const touchStart = useSharedValue(0);
  const grabbed = useSharedValue(0);
  const dragging = useSharedValue(false);
  const distance = Math.min(width, 480);
  const stackActions = !!action && (Math.min(width, 480) - 24) / fontScale < 285;
  const icon = tone === 'success' ? 'check' : tone === 'error' ? 'alert' : 'info';

  // A sheet can replace this viewport while the toast is still in the stack.
  useEffect(() => () => setSwipePaused(id, false), [id, setSwipePaused]);

  function snapBack(velocity: number) {
    'worklet';
    x.set(reduced ? 0 : withSpring(0, { duration: 260, dampingRatio: 1, velocity }));
    scheduleOnRN(setSwipePaused, id, false);
  }

  const swipe = Gesture.Pan().maxPointers(1).activeOffsetX([-9, 9]).failOffsetY([-14, 14])
    .onBegin(({ absoluteX }) => touchStart.set(absoluteX))
    .onStart(({ absoluteX }) => {
      cancelAnimation(x);
      grabbed.set(x.get());
      x.set(grabbed.get() + absoluteX - touchStart.get());
      dragging.set(true);
      scheduleOnRN(setSwipePaused, id, true);
    })
    .onUpdate(({ absoluteX }) => x.set(grabbed.get() + absoluteX - touchStart.get()))
    .onEnd(({ velocityX }, success) => {
      if (!success) return;
      dragging.set(false);
      const offset = x.get();
      const direction = Math.sign(offset);
      const flicked = Math.abs(offset) >= 18 && direction * velocityX > 650;
      if (Math.abs(offset) < Math.min(96, distance * 0.28) && !flicked) {
        snapBack(velocityX);
      } else if (reduced) {
        scheduleOnRN(dismiss, id);
      } else {
        x.set(withSpring(direction * width, { duration: 270, dampingRatio: 1, velocity: velocityX, overshootClamping: true }, (finished) => {
          if (finished) scheduleOnRN(dismiss, id);
        }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success && dragging.get()) {
        dragging.set(false);
        snapBack(0);
      }
    });
  const swipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
    opacity: reduced ? 1 : Math.max(0, 1 - Math.abs(x.get()) / distance),
  }));

  return <Animated.View testID="lumen-toast" style={[styles.surface, styles.card,
    { backgroundColor: colors.card, borderColor: colors.line }, swipeStyle]}>
      <View style={[styles.content, stackActions && styles.stacked]}>
        <GestureDetector gesture={swipe} touchAction="pan-y" userSelect="none">
          <View style={styles.message} collapsable={false} testID="lumen-toast-swipe-area">
            <View style={[styles.badge, { backgroundColor: tone === 'error' ? colors.dangerSoft : colors.soft }]} aria-hidden>
              <Icon name={icon} color={tone === 'error' ? colors.dangerText : colors.accentText} size={17} />
            </View>
            <Label role="status" accessibilityLiveRegion="polite" style={styles.text}>{text}</Label>
          </View>
        </GestureDetector>
        {action && <Action label={action.label} onPress={() => { dismiss(id); action.onPress(); }}
          highlightColor={colors.soft} containerStyle={stackActions ? styles.stackedAction : undefined}
          style={[styles.action, { backgroundColor: colors.button }]}>
          <Label kind="strong" style={{ color: colors.accentText }}>{action.label}</Label>
        </Action>}
      </View>
      <IconButton icon="close" label="Dismiss notification" size={44} glyphSize={18} solid={false} highlight onPress={() => dismiss(id)} />
    </Animated.View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 12, alignItems: 'center', zIndex: 10 },
  stack: { width: '100%', maxWidth: 480 },
  surface: { borderRadius: 18, borderWidth: 1 },
  card: { flexDirection: 'row', alignItems: 'center', minHeight: 56,
    paddingVertical: 5, paddingLeft: 11, paddingRight: 3,
    boxShadow: '0px 5px 20px rgba(0,0,0,0.2)' },
  content: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 7 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 3 },
  message: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, paddingVertical: 3, ...Platform.select({ web: { overflowWrap: 'anywhere' } }) },
  action: { minHeight: 44, paddingHorizontal: 13, borderRadius: 20 },
  stackedAction: { alignSelf: 'flex-end' },
});
