import { type ComponentRef, type PropsWithChildren, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  I18nManager, Platform, Pressable, StyleSheet, Text, type TextProps,
  View, type ViewStyle, type StyleProp, type GestureResponderEvent, type KeyDownEvent, type LayoutChangeEvent, type ScrollViewProps,
} from 'react-native';
import Animated, {
  type AnimatedStyle, cubicBezier, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle,
  useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { KeyboardFormScroll } from './keyboard';
import { useLumen } from './state';
import { interfaceType, palette, responseType } from './theme';

const paths = {
  menu: 'M4 7h16M4 12h10M4 17h16',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  new: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  pin: 'M16.2 3.5l4.3 4.3-4.2 4.2-.8 4.9-1.4 1.5-8.5-8.5L7 8.5l5-.7 4.2-4.3ZM9.9 14.1l-5.4 5.4',
  ghost: 'M5 21V11a7 7 0 0 1 14 0v10l-2.5-2-2 2-2.5-2-2 2-2-2zM9.5 11h.01M14.5 11h.01',
  plus: 'M12 5v14M5 12h14',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  wave: 'M3 10v4M7.5 7v10M12 4v16M16.5 7v10M21 10v4',
  font: 'M3 7V4h13v3M9.5 4v15m-3 0h6m3-7v-2h7v2m-3.5-2v10',
  send: 'M12 19V5m0 0-6 6m6-6 6 6',
  stop: 'M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6z',
  play: 'M8 5v14l11-7z',
  back: 'm14 5-7 7 7 7',
  chevron: 'm10 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  arrowDown: 'M12 5v14m0 0-6-6m6 6 6-6',
  close: 'm5 5 14 14M19 5 5 19',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  image: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h.01',
  offline: 'M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-3M19 13a10 10 0 0 0-2-1.5M12 20h.01',
  download: 'M12 4v11m-4-4 4 4 4-4M4 16v4h16v-4',
  share: 'M12 16V3m-4 4 4-4 4 4M5 13v7h14v-7',
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  bell: 'M6 9a6 6 0 0 1 12 0v5l2 4H4l2-4zM10 21h4',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z',
  key: 'M10.7 10.5a5.5 5.5 0 1 1 2.8 2.8L11 15.8H8.5v2.5H6v2.5H3v-3.2l7.7-7.1ZM17.2 7.7a.8.8 0 1 0-1.6 0 .8.8 0 0 0 1.6 0Z',
  camera: 'M4 7h4l2-3h4l2 3h4v13H4zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6',
  spark: 'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
  check: 'm5 12 4 4L19 6',
  info: 'M12 7h.01M12 11v6M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  more: 'M12 5h.01M12 12h.01M12 19h.01',
  list: 'M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01',
  trash: 'M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7',
  chat: 'M20 11a8 8 0 0 1-8 8H5l1.6-3A8 8 0 1 1 20 11z',
  copy: 'M8 8h12v13H8zM16 5V3H4v14h2',
  expand: 'M14 4h6v6m0-6-6 6M10 20H4v-6m0 6 6-6',
  external: 'M14 4h6v6m0-6-9 9m7 0v7H4V6h7',
  zoomIn: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM10.5 7.5v6m-3-3h6',
  zoomOut: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM7.5 10.5h6',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  eyeOff: 'M3 3l18 18M10 6.2A12 12 0 0 1 12 6c6.5 0 10 6 10 6a15 15 0 0 1-3.2 3.5M6 7.8A16 16 0 0 0 2 12s3.5 6 10 6a11 11 0 0 0 4.1-.8M9.9 9.9a3 3 0 0 0 4.2 4.2',
  wrap: 'M4 5h16M4 10h13a3 3 0 1 1 0 6h-6m3-3-3 3 3 3M4 16h3',
  refresh: 'M20 8a8 8 0 1 0 0 8M20 3v5h-5',
  phone: 'M7 3h10v18H7zM11 18h2',
  route: 'M5 3v18m0-15h8a5 5 0 0 1 5 5v9m-3-3 3 3 3-3',
  usage: 'M4 4v16h16M8 16v-4m5 4V8m5 8V5',
  alert: 'M12 3 2 21h20ZM12 9v5m0 3h.01',
};

export type IconName = keyof typeof paths;

export function Icon({ name, color, size = 22 }: { name: IconName; color?: string; size?: number }) {
  const { colors } = useLumen();
  const ink = color ?? colors.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d={paths[name]} stroke={name === 'stop' ? 'none' : ink} strokeWidth={name === 'more' ? 3 : 1.8}
        strokeLinecap="round" strokeLinejoin="round" fill={name === 'stop' ? ink : 'none'} />
    </Svg>
  );
}

export function Logo({ size = 60 }: { size?: number }) {
  const { colors } = useLumen();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <Circle cx={16} cy={16} r={6} fill={colors.accent} />
      <Path d="M16 2a14 14 0 0 1 14 14M16 30A14 14 0 0 1 2 16" stroke={colors.accent} strokeWidth={2.6} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

type TextKind = 'body' | 'small' | 'strong' | 'title' | 'serif' | 'response';

export function Label({ kind = 'body', muted, style, ...props }: TextProps & { kind?: TextKind; muted?: boolean }) {
  const { colors, preferences } = useLumen();
  const font = kind === 'serif' ? interfaceType('Serif')
    : kind === 'response' ? responseType(preferences.responseFont, preferences.interfaceFont)
    : interfaceType(preferences.interfaceFont, kind === 'title' ? 'bold' : kind === 'strong' ? 'medium' : 'regular');
  return <Text {...props} style={[styles[kind], font, { color: muted ? colors.muted : colors.ink }, style]} />;
}

export type PressBounds = { top: number; bottom: number; right: number };

type ActionProps = PropsWithChildren<{
  onPress: (event: GestureResponderEvent) => void;
  onLongPress?: (bounds: PressBounds) => void;
  label: string;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  highlightColor?: string;
  disabled?: boolean;
  selected?: boolean;
}>;

const pressTransition: AnimatedStyle<ViewStyle> = {
  transitionProperty: 'transform',
  transitionDuration: '110ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

export function Action({ onPress, onLongPress, label, containerStyle, style, highlightColor, children, disabled, selected }: ActionProps) {
  const target = useRef<ComponentRef<typeof Pressable>>(null);
  const held = useRef(false);
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const openOptions = useCallback(() => {
    setPressed(false);
    target.current?.measureInWindow((x, y, width, height) => onLongPress?.({ top: y, bottom: y + height, right: x + width }));
  }, [onLongPress]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !onLongPress) return;
    const element = target.current as unknown as HTMLElement | null;
    // Handle the action before a surrounding gesture view stops context-menu bubbling.
    function showOptions(event: Event) {
      event.preventDefault();
      openOptions();
    }
    element?.addEventListener('contextmenu', showOptions);
    return () => element?.removeEventListener('contextmenu', showOptions);
  }, [onLongPress, openOptions]);
  const webSelection = Platform.OS === 'web' && selected !== undefined ? { 'aria-pressed': selected } : {};
  const webOptions = Platform.OS === 'web' && onLongPress ? {
    onTouchEnd: (event: GestureResponderEvent) => {
      // The release should not generate a click on the newly shown backdrop.
      if (held.current) {
        held.current = false;
        event.preventDefault();
      }
    },
    onKeyDown: (event: KeyDownEvent) => {
      if (event.nativeEvent.key !== 'ContextMenu' && !(event.nativeEvent.key === 'F10' && event.nativeEvent.shiftKey)) return;
      event.preventDefault();
      openOptions();
    },
  } : {};
  return (
    <Pressable
      ref={onLongPress ? target : undefined}
      onPress={onPress}
      onLongPress={onLongPress ? () => { held.current = true; openOptions(); } : undefined}
      style={[containerStyle, onLongPress && styles.longPressTarget]}
      onPressIn={() => { held.current = false; setPressed(true); }}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      accessibilityActions={onLongPress ? [{ name: 'showOptions', label: 'Show options' }] : undefined}
      onAccessibilityAction={onLongPress ? (event) => { if (event.nativeEvent.actionName === 'showOptions') openOptions(); } : undefined}
      {...webSelection}
      {...webOptions}
      pressRetentionOffset={16}
      hitSlop={2}
    >
      <Animated.View style={[
        styles.action, style,
        !reduced && !highlightColor && pressTransition,
        pressed && (highlightColor ? { backgroundColor: highlightColor } : !reduced && styles.pressed),
        disabled && styles.disabled,
      ]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, grouped, size = 48, solid = true, accent = false, selected, glyphSize, disabled, rounded, highlight }: {
  icon: IconName; label: string; onPress: () => void; grouped?: 'first' | 'middle' | 'last';
  size?: number; solid?: boolean; accent?: boolean; selected?: boolean; glyphSize?: number; disabled?: boolean; rounded?: number; highlight?: boolean;
}) {
  const { colors } = useLumen();
  const corners = grouped ? {
    borderTopLeftRadius: grouped === 'first' ? 24 : 10,
    borderBottomLeftRadius: grouped === 'first' ? 24 : 10,
    borderTopRightRadius: grouped === 'last' ? 24 : 10,
    borderBottomRightRadius: grouped === 'last' ? 24 : 10,
  } : { borderRadius: size / 2 };

  return (
    <Action label={label} onPress={onPress} selected={selected} disabled={disabled} highlightColor={highlight ? colors.button : undefined}
      containerStyle={size < 44 ? styles.compactIconTarget : undefined}
      style={[{
        width: grouped ? 46 : size, height: size, minHeight: size,
        backgroundColor: solid ? (accent ? colors.accent : colors.button) : 'transparent',
      }, corners, rounded !== undefined && { borderRadius: rounded }]}>
      <Icon name={icon} size={glyphSize ?? (size < 44 ? 19 : 22)} color={accent ? (solid ? colors.onAccent : colors.accentText) : colors.ink} />
    </Action>
  );
}

export function Pill({ label, onPress, accent = false, disabled = false }: {
  label: string; onPress: () => void; accent?: boolean; disabled?: boolean;
}) {
  const { colors } = useLumen();
  return (
    <Action label={label} onPress={onPress} disabled={disabled}
      style={[styles.pill, { backgroundColor: accent ? colors.accent : colors.card }]}>
      <Label kind="strong" style={{ color: accent ? colors.onAccent : colors.ink }}>{label}</Label>
    </Action>
  );
}

export function ToggleRow({ icon, label, description, value, onValueChange, divider = false }: {
  icon?: IconName; label: string; description?: string; value: boolean; onValueChange: (value: boolean) => void; divider?: boolean;
}) {
  const { colors, preferences } = useLumen();
  const direction = I18nManager.isRTL ? -1 : 1;
  const activeTrack = palette(false, preferences.accent).accent;
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(value ? 20 * direction : 0, { duration: 140 }) }] }));
  const track = useAnimatedStyle(() => ({ backgroundColor: withTiming(value ? activeTrack : colors.line, { duration: 140 }) }));
  const webKeys = Platform.OS === 'web' ? {
    onKeyDown: (event: KeyDownEvent) => {
      if (event.nativeEvent.key !== ' ') return;
      event.preventDefault();
      if (!event.nativeEvent.repeat) onValueChange(!value);
    },
  } : {};
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} aria-checked={value}
      onPress={() => onValueChange(!value)} {...webKeys}
      style={({ pressed }) => [styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
        pressed && { backgroundColor: colors.button }]}>
      {icon && <Icon name={icon} size={20} />}
      <View style={[styles.rowLabel, description && styles.toggleDescription]}>
        <Label>{label}</Label>
        {!!description && <Label kind="small" muted>{description}</Label>}
      </View>
      <Animated.View pointerEvents="none" style={[styles.switch, track]}>
        <Animated.View style={[styles.switchThumb, thumb]} />
      </Animated.View>
    </Pressable>
  );
}

export function Row({ icon, label, detail, onPress, onLongPress, divider = false, rounded = false, selected, menuOpen, chevron = true, lines, unread, destructive }: {
  icon?: IconName; label: string; detail?: string; onPress: () => void; divider?: boolean;
  onLongPress?: ActionProps['onLongPress']; rounded?: boolean; selected?: boolean; menuOpen?: boolean; chevron?: boolean; lines?: number;
  unread?: boolean; destructive?: boolean;
}) {
  const { colors } = useLumen();
  return (
    <Action label={detail ? label + ', ' + detail : label} onPress={onPress} onLongPress={onLongPress} selected={selected}
      highlightColor={selected && onLongPress ? colors.soft : colors.button}
      style={[
        styles.row,
        divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
        (rounded || onLongPress || selected || menuOpen) && styles.roundedRow,
        (selected || menuOpen) && { backgroundColor: selected ? colors.soft : colors.button },
      ]}>
      {icon && <Icon name={icon} size={20} color={destructive ? colors.dangerText : undefined} />}
      <Label style={[styles.rowLabel, destructive && { color: colors.dangerText }]} numberOfLines={lines}>{label}</Label>
      {detail && <Label kind="small" muted style={styles.rowDetail}>{detail}</Label>}
      {unread && <View accessibilityLabel="Unread" style={[styles.unreadDot, { backgroundColor: colors.accent }]} />}
      {chevron && <Icon name="chevron" size={16} color={colors.muted} />}
    </Action>
  );
}

export function Frame({ header, children, rounded = false, onLayout }: PropsWithChildren<{
  header?: ReactNode; rounded?: boolean | 'top-outline'; onLayout?: (event: LayoutChangeEvent) => void;
}>) {
  const { colors } = useLumen();
  const insets = useSafeAreaInsets();
  return (
    <View onLayout={onLayout} style={[styles.frame, { paddingTop: insets.top + 10, backgroundColor: colors.bar }]}>
      {header}
      <View style={[styles.panel, rounded && styles.roundedPanel, rounded === true && { borderWidth: 1, borderBottomWidth: 0, borderColor: colors.line },
        { backgroundColor: rounded ? colors.panel : colors.bar }]}>
        {children}
        {rounded === 'top-outline' && <View aria-hidden pointerEvents="none" style={styles.panelOutline}>
          <View style={[styles.panelOutlineLine, { borderColor: colors.line }]} />
        </View>}
      </View>
    </View>
  );
}

export function Header({ children }: PropsWithChildren) {
  return <View style={styles.header}>{children}</View>;
}

export function SheetHeader({ title, closeLabel, onClose, closeDisabled, confirm, back, backLabel = 'Back to select model', showClose = true }: {
  title: string; closeLabel: string; onClose: () => void; closeDisabled?: boolean;
  confirm?: { label: string; onPress: () => void; disabled?: boolean };
  back?: () => void; backLabel?: string;
  showClose?: boolean;
}) {
  return (
    <Header>
      <IconButton icon={back ? 'back' : 'close'} label={back ? backLabel : closeLabel} solid={false} highlight glyphSize={24}
        disabled={closeDisabled} onPress={back ?? onClose} />
      <Label kind="strong" accessibilityRole="header" style={styles.sheetTitle}>{title}</Label>
      {confirm ? <IconButton icon="check" {...confirm} solid={false} highlight glyphSize={24} accent={!confirm.disabled} />
        : back && showClose ? <IconButton icon="close" label={closeLabel} solid={false} highlight glyphSize={24} onPress={onClose} />
          : <View style={styles.sheetHeaderSpacer} />}
    </Header>
  );
}

export function AppBarTitle({ children, collapseStyle }: PropsWithChildren<{ collapseStyle?: StyleProp<AnimatedStyle<ViewStyle>> }>) {
  return (
    <Animated.View style={[styles.rowLabel, styles.appBarTitleSlot, collapseStyle]} accessibilityElementsHidden={!!collapseStyle}
      importantForAccessibility={collapseStyle ? 'no-hide-descendants' : 'auto'} aria-hidden={!!collapseStyle}>
      <Label kind="strong" accessibilityRole={collapseStyle ? undefined : 'header'} numberOfLines={1} style={styles.appBarTitle}>{children}</Label>
    </Animated.View>
  );
}

export function useCollapsingTitle() {
  const scrollY = useSharedValue(0);
  const titleBottom = useSharedValue(52);
  const reduced = useReducedMotion();
  const onScroll = useAnimatedScrollHandler((event) => scrollY.set(event.contentOffset.y));
  const collapseStyle = useAnimatedStyle(() => {
    const end = titleBottom.get();
    const offset = scrollY.get();
    if (reduced) return { opacity: offset >= end ? 1 : 0 };
    const progress = interpolate(offset, [end - 20, end], [0, 1], Extrapolation.CLAMP);
    return { opacity: progress, transform: [{ translateY: 5 * (1 - progress) }] };
  });
  function measureTitle({ nativeEvent: { layout } }: LayoutChangeEvent) {
    titleBottom.set(layout.y + layout.height);
  }
  return { scrollY, measureTitle, collapseStyle, onScroll };
}

export function PageScroll({ children, onScroll, contentContainerStyle, keyboardAware, ...rest }: PropsWithChildren<
  Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'contentContainerStyle' | 'stickyHeaderIndices'> & { keyboardAware?: boolean }
>) {
  const Scroll = keyboardAware ? KeyboardFormScroll : Animated.ScrollView;
  const { bottom } = useSafeAreaInsets();
  const bottomSpacing = StyleSheet.flatten(contentContainerStyle)?.paddingBottom;
  return (
    <Scroll {...rest} keyboardShouldPersistTaps="handled" onScroll={onScroll} showsVerticalScrollIndicator={false}
      scrollEventThrottle={16} contentContainerStyle={[styles.pageContent, contentContainerStyle,
        { paddingBottom: bottom + (typeof bottomSpacing === 'number' ? bottomSpacing : styles.pageContent.paddingBottom) }]}>
      {children}
    </Scroll>
  );
}

export function Notice({ icon, children }: PropsWithChildren<{ icon: IconName }>) {
  const { colors } = useLumen();
  return (
    <View style={[styles.notice, { backgroundColor: colors.soft }]} accessibilityLiveRegion="polite">
      <Icon name={icon} color={colors.accentText} size={17} />
      <Label kind="small" style={styles.rowLabel}>{children}</Label>
    </View>
  );
}

export const styles = StyleSheet.create({
  longPressTarget: Platform.select<ViewStyle & { userSelect?: 'none' }>({ web: { userSelect: 'none' } }),
  body: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 19 },
  strong: { fontSize: 15, lineHeight: 22 },
  title: { fontSize: 30, lineHeight: 38 },
  serif: { fontSize: 32, lineHeight: 39 },
  response: { fontSize: 15, lineHeight: 24 },
  sheetTitle: { flex: 1, textAlign: 'center', fontSize: 18, lineHeight: 24 },
  sheetHeaderSpacer: { width: 48 },
  action: {
    minHeight: 44, alignItems: 'center', justifyContent: 'center',
    transform: [{ scale: 1 }],
  },
  pressed: { transform: [{ scale: 0.97 }] },
  compactIconTarget: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.55 },
  pill: { minHeight: 44, paddingVertical: 9, paddingHorizontal: 17, borderRadius: 24 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, justifyContent: 'flex-start' },
  roundedRow: { borderRadius: 12 },
  toggleDescription: { gap: 4, paddingVertical: 10 },
  rowLabel: { flex: 1 },
  rowDetail: { textAlign: 'right', maxWidth: '50%' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginRight: 3 },
  switch: { flexShrink: 0, width: 46, height: 26, padding: 3, borderRadius: 13, justifyContent: 'center' },
  switchThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fbfbf9', alignSelf: 'flex-start' },
  frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingBottom: 12 },
  appBarTitle: { fontSize: 19, lineHeight: 26 },
  appBarTitleSlot: { minWidth: 0 },
  panel: { flex: 1, overflow: 'hidden' },
  roundedPanel: { borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  panelOutline: { position: 'absolute', top: 0, left: 0, right: 0, height: 32, overflow: 'hidden' },
  panelOutlineLine: { height: 64, borderWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  pageContent: { paddingHorizontal: 19, paddingTop: 21, paddingBottom: 20, gap: 16 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
});
