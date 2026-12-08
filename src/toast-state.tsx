import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export type ToastMessage = {
  text: string;
  tone?: 'success' | 'info' | 'error';
  action?: { label: string; onPress: () => void };
};

type ShowToast = (text: string, tone?: ToastMessage['tone'], action?: ToastMessage['action']) => void;
type ToastEntry = ToastMessage & { id: number };
const ToastCommands = createContext<ShowToast>(() => {});
type Host = { id: symbol; priority: number; bottom: number; inheritAnchor: boolean };
const emptyStack: ToastEntry[] = [];
const ToastDisplay = createContext<{
  messages: ToastEntry[];
  host?: Host;
  anchor?: Host;
  register: (host: Host) => () => void;
  dismiss: (id: number) => void;
  setSwipePaused: (id: number, paused: boolean) => void;
} | null>(null);

export function ToastProvider({ children }: PropsWithChildren) {
  const [messages, setMessages] = useState<ToastEntry[]>(emptyStack);
  const sequence = useRef(0);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [pausedId, setPausedId] = useState<number>();
  const showToast = useCallback<ShowToast>((text, tone, action) => {
    if (!text) return;
    const entry = { id: ++sequence.current, text, tone, action };
    setMessages((current) => [entry, ...current.slice(0, 2)]);
  }, []);
  const dismiss = useCallback((id: number) => {
    setMessages((current) => current[0]?.id === id ? current.slice(1) : current);
  }, []);
  const setSwipePaused = useCallback((id: number, paused: boolean) => {
    setPausedId((current) => paused ? id : current === id ? undefined : current);
  }, []);
  const register = useCallback((host: Host) => {
    setHosts((current) => [...current, host]);
    return () => setHosts((current) => current.filter(({ id }) => id !== host.id));
  }, []);
  const host = hosts.reduce<Host | undefined>((front, candidate) => (
    !front || candidate.priority >= front.priority ? candidate : front
  ), undefined);
  const anchor = hosts.reduce<Host | undefined>((base, candidate) => (
    !candidate.inheritAnchor && (!base || candidate.priority >= base.priority) ? candidate : base
  ), undefined);
  const front = messages[0];
  const canTimeOut = !!host && front?.id !== pausedId;
  useEffect(() => {
    if (!front || !canTimeOut) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { id, tone, action } = front;
    const duration = action || tone !== 'success' ? 7200 : 3800;
    const timeout = Platform.OS === 'android' ? AccessibilityInfo.getRecommendedTimeoutMillis(duration).catch(() => duration)
      : Platform.OS === 'ios' && action ? AccessibilityInfo.isScreenReaderEnabled().then((enabled) => enabled ? 0 : duration).catch(() => duration)
      : Promise.resolve(duration);
    void timeout.then((delay) => {
      if (active && delay > 0) timer = setTimeout(() => dismiss(id), delay);
    });
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [front, canTimeOut, dismiss]);

  const display = useMemo(() => ({ messages, host, anchor, register, dismiss, setSwipePaused }), [messages, host, anchor, register, dismiss, setSwipePaused]);

  return <ToastCommands.Provider value={showToast}>
    <ToastDisplay.Provider value={display}>{children}</ToastDisplay.Provider>
  </ToastCommands.Provider>;
}

export function useToast() {
  return useContext(ToastCommands);
}

export function useErrorToast(text?: string) {
  const showToast = useToast();
  useEffect(() => {
    if (text) showToast(text, 'error');
  }, [showToast, text]);
}

export function useToastHost(priority: number, enabled: boolean, bottom: number, inheritAnchor: boolean, anchorInset: number) {
  const [id] = useState(() => Symbol());
  const display = useContext(ToastDisplay);
  const register = display?.register;
  useEffect(() => {
    if (enabled) return register?.({ id, priority, bottom, inheritAnchor });
  }, [enabled, id, priority, bottom, inheritAnchor, register]);

  const active = enabled && display?.host?.id === id;
  const anchoredBottom = inheritAnchor && display?.anchor ? Math.max(0, display.anchor.bottom - anchorInset) : bottom;
  return { active, bottom: anchoredBottom, messages: active ? display.messages : emptyStack,
    dismiss: display?.dismiss, setSwipePaused: display?.setSwipePaused };
}
