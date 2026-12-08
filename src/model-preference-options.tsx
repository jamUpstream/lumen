import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { imageModels, type ImageChoice, type ImageModel } from './cloudflare-images';
import { sheetScrollIndicators } from './overlay';
import { useLumen } from './state';
import { routingModes } from './theme';
import { Action, Icon, Label } from './ui';

export function ModelRoutingOptions({ onDone, testID }: { onDone: () => void; testID?: string }) {
  const { preferences, update, setModel, select } = useLumen();
  return <ModelPreferenceOptions testID={testID} choices={routingModes} value={preferences.mode} recommended="Auto"
    guidance="Choose whether Lumen can use the internet to answer."
    descriptions={{ Auto: 'Use online chat when available, or a downloaded model.', 'Offline only': 'Use a downloaded model without the internet.', 'Online only': 'Use an online provider.' }}
    onSelect={(mode) => {
      if (mode !== preferences.mode) {
        void update({ mode });
        setModel('Auto');
        select();
      }
      onDone();
    }} />;
}

const imageChoices: ImageChoice[] = ['Auto', ...Object.keys(imageModels) as ImageModel[]];

export function ImageModelOptions({ onDone }: { onDone: () => void }) {
  const { preferences, update, select } = useLumen();
  return <ModelPreferenceOptions testID="image-model-options" choices={imageChoices} value={preferences.imageModel} recommended="Auto"
    descriptions={{ Auto: 'Lumen picks a model for you.', 'FLUX.1 Schnell': 'Quick images and rough drafts.', 'FLUX.2 Klein 4B': 'Another option for a different look.' }}
    guidance="Image generation uses your Cloudflare connection."
    onSelect={(imageModel) => { void update({ imageModel }); select(); onDone(); }} />;
}

export function ModelPreferenceOptions<T extends string>({ choices, value, recommended, labelSuffix = '', guidance, descriptions, onSelect, testID }: {
  choices: readonly T[]; value: T; recommended: T; guidance: string; labelSuffix?: string; descriptions?: Partial<Record<T, string>>;
  onSelect: (choice: T) => void; testID?: string;
}) {
  const { colors } = useLumen();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView testID={testID} style={styles.list} keyboardShouldPersistTaps="handled" nestedScrollEnabled
      contentContainerStyle={[styles.content, { paddingBottom: bottom + 17 }]} bounces={false} {...sheetScrollIndicators}>
      <View style={styles.group}>
        {choices.map((choice) => (
          <Action key={choice} label={`${choice}${labelSuffix}${choice === recommended ? ', recommended' : ''}`} selected={choice === value}
            highlightColor={colors.button} style={[styles.option, { backgroundColor: colors.card }]} onPress={() => onSelect(choice)}>
            <View style={styles.choiceText}>
              <View style={styles.headline}>
                <Label style={styles.label}>{choice}</Label>
                {choice === recommended && <Label kind="small" style={[styles.badge, { backgroundColor: colors.soft, color: colors.accentText }]}>Recommended</Label>}
              </View>
              {descriptions?.[choice] && <Label kind="small" muted>{descriptions[choice]}</Label>}
            </View>
            {choice === value && <Icon name="check" size={22} color={colors.accentText} />}
          </Action>
        ))}
      </View>
      <Label muted kind="small" style={styles.guidance}>{guidance}</Label>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  content: { gap: 10, paddingHorizontal: 15, paddingTop: 3 },
  group: { borderRadius: 16, overflow: 'hidden', gap: 2 },
  option: { flexDirection: 'row', gap: 12, minHeight: 60, paddingHorizontal: 15, paddingVertical: 10 },
  choiceText: { flex: 1, minWidth: 0, gap: 3 },
  headline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  label: { fontSize: 18, lineHeight: 25 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, overflow: 'hidden' },
  guidance: { paddingHorizontal: 6, paddingVertical: 4 },
});
