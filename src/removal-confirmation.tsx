import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useLumen } from './state';
import { Action, Icon, Label } from './ui';

export function RemovalConfirmation({ title, description, confirmLabel, confirmText = confirmLabel, busy, onCancel, onConfirm }: {
  title: string;
  description: string;
  confirmLabel: string;
  confirmText?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors } = useLumen();
  const { width, fontScale } = useWindowDimensions();
  const stacked = Math.min(width - 32, 420) / fontScale < 275;
  return (
    <View style={styles.content}>
      <View style={styles.message}>
        <View aria-hidden style={[styles.icon, { backgroundColor: colors.dangerSoft }]}>
          <Icon name="trash" size={18} color={colors.dangerText} />
        </View>
        <View style={styles.copy}>
          <Label kind="strong" accessibilityRole="header" style={styles.title}>{title}</Label>
          <Label muted>{description}</Label>
        </View>
      </View>
      <View style={[styles.buttons, stacked && styles.stacked]}>
        <Action label="Cancel" disabled={busy} onPress={onCancel} containerStyle={stacked ? undefined : styles.slot}
          style={[styles.button, { borderColor: colors.line }]}>
          <Label kind="strong" style={styles.buttonLabel}>Cancel</Label>
        </Action>
        <Action label={confirmLabel} disabled={busy} onPress={onConfirm} containerStyle={stacked ? undefined : styles.slot}
          style={[styles.button, { borderColor: colors.danger, backgroundColor: colors.danger }]}>
          <Label kind="strong" style={[styles.buttonLabel, { color: colors.onDanger }]}>{confirmText}</Label>
        </Action>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 20, lineHeight: 27 },
  buttons: { flexDirection: 'row', gap: 10 },
  stacked: { flexDirection: 'column' },
  slot: { flex: 1, minWidth: 0 },
  button: { minHeight: 44, borderRadius: 24, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  buttonLabel: { textAlign: 'center' },
});
