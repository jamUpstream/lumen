import { type FocusEvent as WebFocusEvent, type PropsWithChildren, useEffect, useState } from 'react';
import { type FocusEvent, Keyboard, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label } from './ui';

export function ConnectionCard({ children }: PropsWithChildren) {
  const { colors } = useLumen();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</View>;
}

export function ConnectionGuide({ title, instructions, label, url, error }: {
  title: string; instructions: string; label: string; url: string; error: string;
}) {
  const { colors } = useLumen();
  const showToast = useToast();
  return <View style={[styles.guide, { borderColor: colors.line, backgroundColor: colors.panel }]}>
    <Label kind="strong" accessibilityRole="header">{title}</Label>
    <Label muted kind="small">{instructions}</Label>
    <Action label={label} onPress={() => {
      Keyboard.dismiss();
      void Linking.openURL(url).catch(() => showToast(error, 'error'));
    }} containerStyle={styles.guideLink} style={styles.guideAction} highlightColor={colors.button}>
      <Icon name="key" size={16} color={colors.accentText} />
      <Label kind="strong" style={{ color: colors.accentText }}>{label}</Label>
      <Icon name="chevron" size={14} color={colors.accentText} />
    </Action>
  </View>;
}

export function ConnectionField({ label, placeholder, value, onChangeText, onSubmit, busy, secret = false, maxLength = 256 }: {
  label: string; placeholder: string; value: string; onChangeText: (value: string) => void;
  onSubmit?: () => void; busy: boolean; secret?: boolean; maxLength?: number;
}) {
  const { colors, preferences } = useLumen();
  const [visible, setVisible] = useState(false);
  useEffect(() => { if (busy || !value) setVisible(false); }, [busy, value]);

  function handleFieldBlur(event: FocusEvent) {
    const { currentTarget, relatedTarget } = event as unknown as WebFocusEvent<HTMLElement>;
    if (!currentTarget.contains(relatedTarget)) setVisible(false);
  }

  return <View style={[styles.field, { borderColor: colors.line, backgroundColor: colors.panel }]}
    onBlur={secret && Platform.OS === 'web' ? handleFieldBlur : undefined}>
    <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.muted} value={value}
      onChangeText={onChangeText} secureTextEntry={secret && !visible} autoCapitalize="none" autoCorrect={false}
      autoComplete="off" editable={!busy} maxLength={maxLength}
      onBlur={secret && Platform.OS !== 'web' ? () => setVisible(false) : undefined}
      returnKeyType={onSubmit ? 'done' : undefined} onSubmitEditing={onSubmit} keyboardAppearance={colors.dark ? 'dark' : 'light'}
      style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink }]} />
    {secret && !!value && <IconButton icon={visible ? 'eyeOff' : 'eye'} label={`${visible ? 'Hide' : 'Show'} ${label}`}
      size={44} glyphSize={19} solid={false} highlight disabled={busy} onPress={() => setVisible((current) => !current)} />}
  </View>;
}

export function ConnectionButtons({ children }: PropsWithChildren) {
  return <View style={styles.buttons}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 10 },
  guide: { paddingHorizontal: 12, paddingTop: 11, paddingBottom: 3, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  guideLink: { alignSelf: 'flex-start', maxWidth: '100%' },
  guideAction: { minHeight: 44, flexDirection: 'row', gap: 7, paddingHorizontal: 4, borderRadius: 10 },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingRight: 2 },
  input: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, paddingHorizontal: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
});
