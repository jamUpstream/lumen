import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { SourceSerif4_400Regular } from '@expo-google-fonts/source-serif-4/400Regular';
import { SourceSerif4_600SemiBold } from '@expo-google-fonts/source-serif-4/600SemiBold';
import { SourceSerif4_700Bold } from '@expo-google-fonts/source-serif-4/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, ExperimentalStack, Stack, ThemeProvider, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppKeyboardProvider } from '../src/keyboard';
import { onReplyAlertOpened } from '../src/model-alerts';
import { backgroundReplyPending } from '../src/reply-background';
import { LumenProvider, useLumen } from '../src/state';
import { ToastViewport } from '../src/toast';
import { ToastProvider, useErrorToast } from '../src/toast-state';
import { Label } from '../src/ui';

function Routes() {
  const { colors, ready, historyReady, historyError, threads, activeThread, privateChat, selectChat } = useLumen();
  const router = useRouter();
  const chat = useRef({ threads, activeThread, privateChat, selectChat });
  chat.current = { threads, activeThread, privateChat, selectChat };
  useEffect(() => {
    if (!ready || !historyReady) return;
    return onReplyAlertOpened((threadId) => {
      const current = chat.current;
      if (!current.threads.some(({ id }) => id === threadId)) return;
      if (current.activeThread !== threadId || current.privateChat) current.selectChat(threadId);
      router.navigate('/');
    });
  }, [ready, historyReady, router]);
  useErrorToast(historyError ? (historyReady ? 'Chat history could not be saved.' : 'Chat history could not be opened.') : undefined);
  const { bottom } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular, Inter_600SemiBold, Inter_700Bold,
    SourceSerif4_400Regular, SourceSerif4_600SemiBold, SourceSerif4_700Bold,
  });

  if (!ready || (!fontsLoaded && !fontError)) {
    return <View style={[styles.loading, { backgroundColor: colors.bar }]}>
      <ActivityIndicator color={colors.accent} />
      {backgroundReplyPending() && <Label muted accessibilityLiveRegion="polite">Finishing your reply…</Label>}
    </View>;
  }

  const theme = colors.dark ? DarkTheme : DefaultTheme;
  const predictiveBack = Platform.OS === 'android' && Number(Platform.Version) >= 34;
  return (
    <ThemeProvider value={{ ...theme, colors: { ...theme.colors, background: colors.bar } }}>
      <StatusBar style={colors.dark ? 'light' : 'dark'} />
      {predictiveBack ? <ExperimentalStack screenOptions={{ headerShown: false }} /> : (
        <Stack screenOptions={{
          headerShown: false,
          animation: reduced ? 'fade' : 'default',
          contentStyle: { backgroundColor: colors.bar },
        }} />
      )}
      <ToastViewport bottom={bottom + 12} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppKeyboardProvider>
          <ToastProvider>
            <LumenProvider>
              <Routes />
            </LumenProvider>
          </ToastProvider>
        </AppKeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
});
