import type { PropsWithChildren } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, type ScrollViewProps, StyleSheet, TurboModuleRegistry } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

const native = Platform.OS !== 'web' && TurboModuleRegistry.get('KeyboardController')
  ? require('react-native-keyboard-controller') as typeof import('react-native-keyboard-controller')
  : undefined;
const useNativeKeyboardContext = native?.useKeyboardContext ?? (() => undefined);

export function AppKeyboardProvider({ children }: PropsWithChildren) {
  if (!native) return <>{children}</>;
  return <native.KeyboardProvider statusBarTranslucent navigationBarTranslucent preload={false}>{children}</native.KeyboardProvider>;
}

export function KeyboardViewport({ children, enabled = true, shrink = false }: PropsWithChildren<{ enabled?: boolean; shrink?: boolean }>) {
  const behavior = shrink ? 'height' : 'padding';
  if (native) {
    return <native.KeyboardAvoidingView style={styles.fill} behavior={behavior} enabled={enabled}>{children}</native.KeyboardAvoidingView>;
  }
  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? behavior : undefined} enabled={enabled}>{children}</KeyboardAvoidingView>;
}

type FormScrollProps = PropsWithChildren<Pick<ScrollViewProps,
  'onLayout' | 'onScroll' | 'contentContainerStyle' | 'keyboardShouldPersistTaps' | 'scrollEventThrottle' | 'showsVerticalScrollIndicator'
>>;

export function KeyboardFormScroll(props: FormScrollProps) {
  if (native) return <native.KeyboardAwareScrollView {...props} bottomOffset={20} />;
  return <KeyboardViewport><Animated.ScrollView {...props} /></KeyboardViewport>;
}

export function addKeyboardHideListener(listener: () => void) {
  return native?.KeyboardEvents.addListener('keyboardDidHide', listener) ?? Keyboard.addListener('keyboardDidHide', listener);
}

export function isKeyboardVisible() {
  return native?.KeyboardController.isVisible() ?? Keyboard.isVisible();
}

export function useKeyboardDockOffset(bottomInset: number) {
  const progress = useNativeKeyboardContext()?.reanimated.progress;
  return useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, bottomInset - 6) * (progress?.get() ?? 0) }],
  }));
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
