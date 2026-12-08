import { useState } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, type TextStyle, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Overlay } from './overlay';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { useToast } from './toast-state';
import { SheetHeader } from './ui';

export function InstructionsEditor({ onClose }: { onClose: () => void }) {
  const { colors, preferences, update, select } = useLumen();
  const showToast = useToast();
  const { bottom } = useSafeAreaInsets();
  const [draft, setDraft] = useState(preferences.responseInstructions);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const canSave = !saving && (draft.trim() !== preferences.responseInstructions || failed);

  function dismiss(close: () => void) {
    Keyboard.dismiss();
    close();
  }

  async function save(close: (after?: () => void) => void) {
    if (!canSave) return;
    setSaving(true);
    const persisted = await update({ responseInstructions: draft.trim() }, 'Could not save instructions. Try again.');
    setSaving(false);
    setFailed(!persisted);
    if (persisted) {
      select();
      Keyboard.dismiss();
      close(() => showToast('Instructions saved.', 'success'));
    }
  }

  return (
    <Overlay kind="full-sheet" scrollableSheet onClose={onClose} preventDismiss={saving}
      sheetHeader={(close) => (
        <SheetHeader title="Instructions" closeLabel="Close instructions" closeDisabled={saving} onClose={() => dismiss(close)}
          confirm={{ label: 'Save instructions', disabled: !canSave, onPress: () => { void save(close); } }} />
      )}>
      {() => (
        <View style={[styles.content, { paddingBottom: bottom }]}>
          <TextInput
            accessibilityLabel="How you’d like Lumen to respond"
            placeholder="For example, use short explanations and include an example."
            placeholderTextColor={colors.muted}
            value={draft}
            onChangeText={setDraft}
            editable={!saving}
            keyboardAppearance={colors.dark ? 'dark' : 'light'}
            multiline
            scrollEnabled
            maxLength={2000}
            style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink },
              Platform.OS === 'web' && { scrollbarWidth: 'none' } as TextStyle]}
          />
        </View>
      )}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, minHeight: 0 },
  input: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingVertical: 12, textAlignVertical: 'top', fontSize: 18, lineHeight: 27 },
});
