import { useFocusEffect, usePreventRemove } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Keyboard, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { ConversationActions } from './conversation-overlays';
import { KeyboardViewport } from './keyboard';
import type { PopoverAnchor } from './overlay';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { ThreadSearchResults } from './thread-search';
import { Frame, Header, Icon, IconButton, PageScroll } from './ui';

const fadeIn = { from: { opacity: 0 }, to: { opacity: 1 } };
const easeOut = cubicBezier(0.23, 1, 0.32, 1);

export function ChatSearch({ close, open, expandFromIcon = false }: {
  close: () => void; open: (id: string) => void; expandFromIcon?: boolean;
}) {
  const { colors, preferences, threads } = useLumen();
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [query, setQuery] = useState('');
  const [actionTarget, setActionTarget] = useState<{ id: string; anchor: PopoverAnchor } | null>(null);
  const actionThread = threads.find(({ id }) => id === actionTarget?.id);
  const animate = expandFromIcon && !reducedMotion;
  const fieldWidth = Math.max(48, Math.min(width, 640) - 86);
  const nativePageBack = Platform.OS === 'android' && Number(Platform.Version) >= 34 && !expandFromIcon;
  const expand = useMemo(() => ({
    from: { transform: [{ translateX: -51 }, { scaleX: 48 / fieldWidth }] },
    to: { transform: [{ translateX: 0 }, { scaleX: 1 }] },
  }), [fieldWidth]);

  usePreventRemove(nativePageBack && !!actionThread, () => {
    Keyboard.dismiss();
    setActionTarget(null);
  });

  useFocusEffect(useCallback(() => {
    if (!expandFromIcon && !actionTarget) return;
    function goBack() {
      Keyboard.dismiss();
      if (actionTarget) setActionTarget(null);
      else close();
      return true;
    }
    if (Platform.OS === 'android') {
      if (nativePageBack) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
      return () => subscription.remove();
    }
    if (Platform.OS === 'web') {
      function handleEscape(event: KeyboardEvent) {
        if (event.key === 'Escape') goBack();
      }
      window.addEventListener('keydown', handleEscape, true);
      return () => window.removeEventListener('keydown', handleEscape, true);
    }
  }, [actionTarget, close, expandFromIcon, nativePageBack]));

  return (
    <KeyboardViewport>
      <Frame rounded="top-outline" header={(
        <Header>
          <IconButton icon="back" label="Back" onPress={close} />
          <View style={styles.field}>
            <Animated.View pointerEvents="none" testID="chat-search-expansion" style={[StyleSheet.absoluteFill, styles.track, { backgroundColor: colors.button }, animate && {
              animationName: expand, animationDuration: 260, animationTimingFunction: easeOut,
            }]} />
            <Animated.View style={[styles.fieldContent, animate && {
              animationName: fadeIn, animationDuration: 180, animationDelay: 60, animationFillMode: 'backwards',
            }]}>
              <Icon name="search" size={19} color={colors.muted} />
              <TextInput accessibilityLabel="Search chats" placeholder="Search chats" placeholderTextColor={colors.muted}
                value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={Keyboard.dismiss}
                autoCapitalize="none" autoCorrect={false} keyboardAppearance={colors.dark ? 'dark' : 'light'}
                style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink }]} />
            </Animated.View>
          </View>
        </Header>
      )}>
        <PageScroll contentContainerStyle={styles.results}>
          <Animated.View style={animate && { animationName: fadeIn, animationDuration: 180, animationTimingFunction: easeOut }}>
            <ThreadSearchResults query={query} open={open} actionId={actionTarget?.id}
              onActions={(thread, { top, bottom, right }, keepClear) => {
                Keyboard.dismiss();
                setActionTarget({ id: thread.id, anchor: { top, bottom, right: Math.max(12, width - right), keepClear, preferBelow: true } });
              }} />
          </Animated.View>
        </PageScroll>
      </Frame>
      {actionTarget && actionThread && <ConversationActions key={actionThread.id} thread={actionThread}
        anchor={actionTarget.anchor} onClose={() => setActionTarget(null)} />}
    </KeyboardViewport>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center' },
  track: { borderRadius: 18, transformOrigin: 'right center' },
  fieldContent: { minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16, paddingVertical: 4 },
  results: { paddingHorizontal: 12, paddingTop: 8 },
});
