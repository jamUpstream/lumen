import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useLumen } from './state';
import { Label } from './ui';

const pulse = {
  '0%, 100%': { opacity: 0.4 },
  '50%': { opacity: 1 },
};

const waitingLabels = {
  reply: ['Thinking…', 'Cooking up a reply…', 'Putting the pieces together…', 'Still working on your reply…'],
  image: ['Generating image…', 'Bringing your prompt to life…', 'Working on the details…', 'Still working on your image…'],
  'image-edit': ['Editing image…', 'Working from the reference…', 'Applying your changes…', 'Still working on your edit…'],
};

function WaitingLabel({ labels }: { labels: readonly string[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const rotation = setInterval(() => setIndex((current) => (current + 1) % labels.length), 3000);
    return () => clearInterval(rotation);
  }, [labels]);

  return <Label kind="response" muted accessibilityLabel={labels[0]}>{labels[index]}</Label>;
}

export function ReplyThinking({ label, detail, kind = 'reply' }: { label?: string; detail?: string; kind?: keyof typeof waitingLabels }) {
  const { colors } = useLumen();
  const reduced = useReducedMotion();

  return (
    <View role="status" accessibilityLiveRegion="polite" style={styles.row}>
      <Animated.View aria-hidden style={[styles.dot, { backgroundColor: colors.accentText }, !reduced && {
        animationName: pulse, animationDuration: 1100, animationTimingFunction: 'ease-in-out', animationIterationCount: 'infinite',
      }]} />
      <View style={styles.copy}>
        {label ? <Label kind="response" muted>{label}</Label> : <WaitingLabel key={kind} labels={waitingLabels[kind]} />}
        {detail && <Label kind="small" muted>{detail}</Label>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  copy: { flexShrink: 1, gap: 2 },
});
