import { useMemo } from 'react';
import { Platform } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { cancelAnimation, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export function sidebarWidth(width: number) {
  return Math.min(width * 0.84, 380);
}

export function useDrawerSwipe({ width, top, bottom, enabled, open, close }: {
  width: number; top: number; bottom: number; enabled: boolean;
  open: () => void; close: () => void;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const dragging = useSharedValue(false);
  const distance = sidebarWidth(width);
  const startEdge = Platform.OS === 'android' ? 32 : 0;
  const endEdge = startEdge + 48;

  const gesture = useMemo(() => {
    function settle(show: boolean, velocity: number) {
      'worklet';
      dragging.set(false);
      const finish = (finished?: boolean) => {
        'worklet';
        if (finished && !show) scheduleOnRN(close);
      };
      progress.set(reduced
        ? withTiming(show ? 1 : 0, { duration: 0 }, finish)
        : withSpring(show ? 1 : 0, {
          duration: 300, dampingRatio: 0.85, velocity, overshootClamping: true,
        }, finish));
    }

    return Gesture.Pan().enabled(enabled).maxPointers(1)
      .activeOffsetX(12).failOffsetX(-8).failOffsetY([-10, 10])
      .onTouchesDown((event, state) => {
        const touch = event.changedTouches[0];
        if (event.numberOfTouches !== 1 || !touch || touch.absoluteX < startEdge || touch.absoluteX > endEdge
          || touch.absoluteY < top || touch.absoluteY > bottom || progress.get() > 0) state.fail();
      })
      .onStart((event) => {
        dragging.set(true);
        cancelAnimation(progress);
        progress.set(Math.min(1, Math.max(0, event.translationX / distance)));
        scheduleOnRN(open);
      })
      .onUpdate((event) => {
        progress.set(Math.min(1, Math.max(0, event.translationX / distance)));
      })
      .onEnd((event, success) => {
        const velocity = event.velocityX / distance;
        settle(success && progress.get() + velocity * 0.14 >= 0.32, velocity);
      })
      .onFinalize(() => {
        if (dragging.get()) settle(false, 0);
      });
  }, [bottom, close, distance, dragging, enabled, endEdge, open, progress, reduced, startEdge, top]);

  function reveal() {
    progress.set(reduced ? withTiming(1, { duration: 0 }) : withSpring(1, { duration: 300, dampingRatio: 1 }));
    open();
  }

  return { gesture, progress, reveal };
}
