import { StyleSheet, View } from 'react-native';
import { Overlay } from './overlay';
import { useLumen } from './state';
import { Icon, type IconName, Label, Pill } from './ui';

export function OnlineConsent({ title, detail, item, confirmLabel, onClose, onConfirm }: {
  title: string; detail: string; item?: { icon: IconName; label: string };
  confirmLabel: string; onClose: () => void; onConfirm: () => void;
}) {
  const { colors } = useLumen();
  return <Overlay kind="dialog" onClose={onClose}>
    {(close) => <View style={styles.body}>
      <Label kind="strong" accessibilityRole="header" style={styles.title}>{title}</Label>
      {item && <View style={[styles.item, { backgroundColor: colors.card }]}>
        <Icon name={item.icon} size={18} color={colors.muted} />
        <Label kind="small" numberOfLines={1} style={styles.itemLabel}>{item.label}</Label>
      </View>}
      <Label muted>{detail}</Label>
      <View style={styles.actions}>
        <Pill label="Cancel" onPress={() => close()} />
        <Pill label={confirmLabel} accent onPress={() => close(onConfirm)} />
      </View>
    </View>}
  </Overlay>;
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  title: { fontSize: 20, lineHeight: 27 },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, gap: 8, paddingVertical: 8, paddingHorizontal: 10 },
  itemLabel: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
});
