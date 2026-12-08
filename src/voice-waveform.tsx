import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { useLumen } from './state';

function WaveBar({ phase, index, color }: { phase: SharedValue<number>; index: number; color: string }) {
  const motion = useAnimatedStyle(() => {
    const angle = phase.get() * 2 * Math.PI;
    const peak = (1 + Math.sin(angle * 2 - index * 0.63)) / 2;
    const envelope = (1 + Math.sin(angle - index * 0.28)) / 2;
    return { transform: [{ scaleY: 0.16 + peak * peak * (0.28 + envelope * 0.56) }] };
  });
  return <Animated.View style={[styles.bar, { backgroundColor: color }, motion]} />;
}

export function VoiceWaveform({ testID }: { testID: string }) {
  const { colors } = useLumen();
  const reduced = useReducedMotion();
  const phase = useSharedValue(0);
  const [barCount, setBarCount] = useState(24);

  useEffect(() => {
    if (reduced) return;
    phase.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.linear }), -1));
    return () => cancelAnimation(phase);
  }, [phase, reduced]);

  return <View testID={testID} aria-hidden style={styles.waveform}
    onLayout={({ nativeEvent: { layout } }) => setBarCount(Math.max(1, Math.floor(layout.width / 6)))}>
    {Array.from({ length: barCount }, (_, index) => <WaveBar key={index} phase={phase} index={index} color={colors.ink} />)}
  </View>;
}

const styles = StyleSheet.create({
  waveform: { height: 20, alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row', overflow: 'hidden' },
  bar: { width: 3, height: 20, borderRadius: 2 },
});
