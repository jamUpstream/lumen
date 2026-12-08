import { ScrollView, StyleSheet, View } from 'react-native';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import type { ReplyStep } from './reply-work';
import { useLumen } from './state';
import { Action, Icon, Label, SheetHeader } from './ui';

export function ReplyActivity({ steps, onPress }: { steps: ReplyStep[]; onPress: () => void }) {
  const { colors } = useLumen();
  const count = `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`;
  return <Action label={`Activity · ${count}`} onPress={onPress} containerStyle={styles.control} style={styles.summary}>
    <Label kind="small" muted>{count}</Label>
    <Icon name="chevron" size={13} color={colors.muted} />
  </Action>;
}

const statusLabel = { running: 'In progress', done: 'Completed', failed: 'Failed', stopped: 'Stopped' };
const statusIcon = { running: 'more', done: 'check', failed: 'alert', stopped: 'stop' } as const;

export function ReplyActivitySheet({ steps, onClose }: { steps: ReplyStep[]; onClose: () => void }) {
  const { colors } = useLumen();
  const bottom = useSheetBottomInset();
  return <Overlay kind="sheet" scrollableSheet compactSheet onClose={onClose}
    sheetHeader={(close) => <SheetHeader title="Reply activity" closeLabel="Close reply activity" onClose={() => close()} />}>
    {() => <ScrollView style={styles.scroll} contentContainerStyle={[styles.timeline, { paddingBottom: bottom + 18 }]} {...sheetScrollIndicators}>
      {steps.map(({ title, detail, status }, index) => (
        <View key={index} style={styles.step}>
          <View aria-hidden style={styles.markerColumn}>
            <View style={[styles.marker, { backgroundColor: colors.soft }]}>
              <Icon name={statusIcon[status]} size={16} color={status === 'failed' || status === 'stopped' ? colors.muted : colors.accentText} />
            </View>
            {index < steps.length - 1 && <View style={[styles.connector, { backgroundColor: colors.line }]} />}
          </View>
          <View style={styles.stepText}>
            <Label kind="strong">{title}</Label>
            <Label kind="small" muted>{statusLabel[status]}{detail ? ` · ${detail}` : ''}</Label>
          </View>
        </View>
      ))}
    </ScrollView>}
  </Overlay>;
}

const styles = StyleSheet.create({
  control: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  timeline: { paddingHorizontal: 20, paddingTop: 6 },
  step: { flexDirection: 'row', gap: 12 },
  markerColumn: { alignItems: 'center' },
  marker: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  connector: { flex: 1, width: 1, marginVertical: 4 },
  stepText: { flex: 1, minWidth: 0, paddingTop: 3, paddingBottom: 17, gap: 2 },
});
