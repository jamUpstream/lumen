import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Logo } from './ui';

const spinEasing = Easing.inOut(Easing.sin);

export function WelcomeLogo() {
  const rotation = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const animation = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));
  const tap = Gesture.Tap().numberOfTaps(3).maxDelay(350).onEnd((_event, success) => {
    const angle = rotation.get();
    if (success && !reducedMotion && angle % 360 === 0) {
      rotation.set(withTiming(angle + 360, { duration: 1100, easing: spinEasing }));
    }
  });
  return (
    <GestureDetector gesture={tap}>
      <Animated.View collapsable={false} accessibilityRole="image" accessibilityLabel="Lumen logo" testID="welcome-logo" style={animation}>
        <Logo />
      </Animated.View>
    </GestureDetector>
  );
}
