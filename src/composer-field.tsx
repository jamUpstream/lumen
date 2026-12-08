import { type ComponentRef, type FocusEvent as WebFocusEvent, type RefObject, useId, useLayoutEffect, useState } from 'react';
import { type FocusEvent, Platform, StyleSheet, type TextInput, type TextInputProps, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useLumen } from './state';
import { interfaceType, type palette } from './theme';

export function focusLeftComposer(event: FocusEvent) {
  const { currentTarget, relatedTarget } = event as unknown as WebFocusEvent<HTMLElement>;
  return !currentTarget.contains(relatedTarget);
}

export function composerSurface(colors: ReturnType<typeof palette>) {
  return {
    backgroundColor: colors.card + (colors.dark ? 'd2' : 'd9'),
    borderColor: colors.line,
    boxShadow: colors.dark ? '0px 3px 14px rgba(0, 0, 0, 0.28)' : '0px 3px 14px rgba(26, 25, 22, 0.09)',
  };
}

export function ComposerBackdrop({ color, height }: { color: string; height: number }) {
  const fadeId = 'composer-fade-' + useId();
  return (
    <View aria-hidden style={[styles.backdrop, { height: height + 48 }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={fadeId} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={color} stopOpacity={0} />
            <Stop offset="65%" stopColor={color} stopOpacity={0.18} />
            <Stop offset="100%" stopColor={color} stopOpacity={0.44} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${fadeId})`} />
      </Svg>
    </View>
  );
}

export function useComposerField(input: RefObject<ComponentRef<typeof TextInput> | null>, value: string, expanded: boolean,
  heightLimit: number, visible: boolean): TextInputProps {
  const { colors, preferences: { interfaceFont } } = useLumen();
  const { width, fontScale } = useWindowDimensions();
  const [inputHeight, setInputHeight] = useState(44);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !expanded || !visible) return;
    const field = input.current as unknown as HTMLTextAreaElement | null;
    if (!field) return;
    const previousHeight = field.style.height;
    const previousScroll = field.scrollTop;
    const wasAtEnd = field.selectionEnd === field.value.length;
    field.style.height = '0px';
    field.style.setProperty('outline', 'none');
    field.style.setProperty('scrollbar-width', 'none');
    setInputHeight(field.scrollHeight);
    field.style.height = previousHeight;
    field.scrollTop = wasAtEnd ? field.scrollHeight : previousScroll;
  }, [value, expanded, fontScale, visible, interfaceFont, width, input]);

  return {
    value,
    placeholderTextColor: colors.muted,
    keyboardAppearance: colors.dark ? 'dark' : 'light',
    multiline: true,
    scrollEnabled: expanded,
    onContentSizeChange: Platform.OS === 'web' ? undefined : ({ nativeEvent: { contentSize } }) =>
      setInputHeight(Math.ceil(contentSize.height)),
    style: [styles.input, interfaceType(interfaceFont), { color: colors.ink }, expanded
      ? [styles.expandedInput, { height: Math.min(heightLimit, Math.max(44, inputHeight)) }] : styles.collapsedInput],
  };
}

export const composerStyles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'box-none' },
  wrap: { paddingHorizontal: 16, paddingTop: 8, gap: 7, pointerEvents: 'box-none' },
  surface: { borderWidth: 1, borderRadius: 27, padding: 5 },
  collapsed: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  expandedActions: { paddingTop: 2 },
});

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  input: { fontSize: 15, minHeight: 44, paddingVertical: 8, paddingHorizontal: 8 },
  collapsedInput: { flex: 1, minWidth: 0, height: 44, lineHeight: 22, textAlignVertical: 'center' },
  expandedInput: { paddingHorizontal: 13, paddingTop: 12, lineHeight: 23, textAlignVertical: 'top' },
});
