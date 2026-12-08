import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useLumen } from './state';
import { useToast } from './toast-state';
import { Action, Icon, Label } from './ui';

const fade = { transitionProperty: 'opacity', transitionDuration: '140ms', transitionTimingFunction: 'ease-out' } as const;

export function CopyControl({ content, label, row = false }: { content: string; label: string; row?: boolean }) {
  const { colors } = useLumen();
  const showToast = useToast();
  const reduced = useReducedMotion();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  useEffect(() => () => {
    latest.current += 1;
    if (timeout.current) clearTimeout(timeout.current);
  }, []);

  async function copy() {
    const attempt = ++latest.current;
    if (timeout.current) clearTimeout(timeout.current);
    const ok = await Clipboard.setStringAsync(content).catch(() => false);
    if (attempt !== latest.current) return;
    setStatus(ok ? 'copied' : 'failed');
    showToast(ok ? 'Copied to clipboard.' : 'Could not copy. Try again.', ok ? 'success' : 'error');
    timeout.current = setTimeout(() => setStatus('idle'), 1700);
  }

  const feedback = status === 'copied' ? 'Copied' : status === 'failed' ? 'Could not copy' : label;
  return (
    <Action label={feedback} onPress={() => { void copy(); }} highlightColor={colors.button} style={row ? styles.row : styles.button}>
      <View style={styles.glyph} aria-hidden>
        <Animated.View style={[StyleSheet.absoluteFill, !reduced && fade, { opacity: status === 'idle' ? 1 : 0 }]}>
          <Icon name="copy" size={20} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, !reduced && fade, { opacity: status === 'idle' ? 0 : 1 }]}>
          <Icon name={status === 'failed' ? 'alert' : 'check'} size={20} color={status === 'failed' ? colors.dangerText : colors.accentText} />
        </Animated.View>
      </View>
      {row && <Label>{feedback}</Label>}
    </Action>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22 },
  row: { minHeight: 48, flexDirection: 'row', justifyContent: 'flex-start', gap: 10, paddingHorizontal: 14, borderRadius: 10 },
  glyph: { width: 20, height: 20 },
});
