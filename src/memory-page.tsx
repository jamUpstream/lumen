import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appendDictation, DictationInput, useGeminiDictationKey } from './chat-voice';
import { ComposerBackdrop, composerStyles, composerSurface, focusLeftComposer, useComposerField } from './composer-field';
import { addKeyboardHideListener, KeyboardViewport, useKeyboardDockOffset } from './keyboard';
import { changeMemoryFile, conversationMemoryPrefix, memoryCategories, memoryCategory, type MemoryFile, memoryRemovalLine, newMemoryFile, requestedMemory } from './memory';
import { Overlay } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { ToastViewport } from './toast';
import { useErrorToast, useToast } from './toast-state';
import { Action, AppBarTitle, Frame, Header, Icon, type IconName, IconButton, Label, Notice, PageScroll, useCollapsingTitle } from './ui';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const categoryIcons = { topic: 'list', area: 'folder', person: 'user' } satisfies Record<keyof typeof memoryCategories, IconName>;
type MemoryRemoval = { kind: 'file' | 'detail'; file: MemoryFile };

export function MemoryPage({ fileId }: { fileId?: string }) {
  const router = useRouter();
  const focused = useIsFocused();
  const showToast = useToast();
  const { bottom } = useSafeAreaInsets();
  const keyboardDockOffset = useKeyboardDockOffset(bottom);
  const { height } = useWindowDimensions();
  const { colors, preferences, update, networkOffline, memoryFiles, memoryReady, saveMemory, deleteMemory, select } = useLumen();
  const offline = preferences.mode === 'Offline only' || networkOffline;
  const geminiKey = useGeminiDictationKey(offline);
  const { measureTitle, collapseStyle, onScroll } = useCollapsingTitle();
  const [draft, setDraft] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(height);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<MemoryRemoval | null>(null);
  const [dictating, setDictating] = useState(false);
  const isDetail = fileId !== undefined;
  const file = memoryFiles.find(({ id }) => id === fileId);
  const title = file?.title ?? (isDetail ? 'Memory file' : 'Memory files');
  const category = file ? memoryCategory(file) : undefined;
  const canEdit = memoryReady && (!isDetail || !!file);
  const composerLabel = isDetail ? 'Tell Lumen what to change' : 'Tell Lumen what to remember';
  const expanded = composerOpen || !!draft.length;
  const inputLimit = Math.min(440, Math.max(44, viewportHeight - 200));
  const composerField = useComposerField(input, draft, expanded, inputLimit, canEdit && !dictating);
  useErrorToast(focused && !memoryReady ? 'Could not open Memory files.' : undefined);

  useFocusEffect(useCallback(() => {
    const subscription = addKeyboardHideListener(() => {
      input.current?.blur();
    });
    return () => subscription.remove();
  }, []));

  function dismissComposer() {
    input.current?.blur();
    setComposerOpen(false);
    Keyboard.dismiss();
  }

  function back() {
    dismissComposer();
    if (router.canGoBack()) router.back();
    else if (isDetail) router.replace('/memory-files');
    else router.replace({ pathname: '/[screen]', params: { screen: 'capabilities' } });
  }

  function requestRemoval(removal: MemoryRemoval) {
    if (saving) return;
    dismissComposer();
    setRemoving(removal);
  }

  async function saveChange(next: MemoryFile) {
    await saveMemory(next);
    setDraft('');
    dismissComposer();
    select();
  }

  async function submit() {
    const request = draft.trim();
    if (!request || saving || !canEdit) return;
    const next = file ? changeMemoryFile(file, request) : newMemoryFile(requestedMemory(request) ?? request);
    if (typeof next === 'string') {
      showToast(next, 'error');
      return;
    }
    if (file && memoryRemovalLine(request) !== undefined) {
      requestRemoval({ kind: 'detail', file: next });
      return;
    }

    setSaving(true);
    try {
      await saveChange(next);
      showToast(file ? 'Memory updated.' : 'Memory saved.', 'success');
    } catch {
      showToast('Could not save the memory. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function remove(close: (after?: () => void) => void) {
    if (!removing || saving) return;
    setSaving(true);
    try {
      if (removing.kind === 'file') {
        await deleteMemory(removing.file.id);
        close(() => {
          back();
          showToast('Memory file deleted.', 'success');
        });
      } else {
        await saveChange({ ...removing.file, updatedAt: Date.now() });
        close(() => showToast('Memory detail removed.', 'success'));
      }
    } catch {
      showToast('Could not remove the memory. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardViewport>
      <Frame onLayout={({ nativeEvent: { layout } }) => setViewportHeight(layout.height)} header={(
        <Header>
          <IconButton icon="back" label="Back" onPress={back} />
          <AppBarTitle collapseStyle={collapseStyle}>{title}</AppBarTitle>
          {file && <Action label="Delete memory file" highlightColor={colors.dangerSoft} disabled={saving}
            style={[styles.deleteIcon, { backgroundColor: colors.button }]}
            onPress={() => requestRemoval({ kind: 'file', file })}>
            <Icon name="trash" color={colors.dangerText} />
          </Action>}
        </Header>
      )}>
        <PageScroll onScroll={onScroll} contentContainerStyle={[styles.scroll, {
          paddingBottom: 14 + (canEdit ? Math.max(0, dockHeight - bottom) : 0),
        }]}>
          <Pressable accessible={false} focusable={false} style={styles.content} onPress={dismissComposer}>
            <Label kind="title" accessibilityRole="header" onLayout={measureTitle}>{title}</Label>
            {memoryReady && isDetail && !file && !removing && <Label muted>This memory file is unavailable.</Label>}
            {file && category && (
              <>
                <View style={styles.metadata}>
                  <Icon name={categoryIcons[category]} size={16} color={colors.accentText} />
                  <Label kind="small" muted>{memoryCategories[category]} · Updated {date.format(file.updatedAt)}</Label>
                </View>
                <View style={[styles.fileContent, { borderColor: colors.line }]}>
                  {file.id.startsWith(conversationMemoryPrefix) ? <Label selectable style={styles.note}>{file.content}</Label>
                    : file.content.split(/\n+/u).filter(Boolean).map((detail, index) => (
                      <View key={index} style={styles.detailLine}>
                        <View style={[styles.bullet, { backgroundColor: colors.accent }]} />
                        <Label selectable style={[styles.note, styles.detailText]}>{detail}</Label>
                      </View>
                    ))}
                  {!file.content && <Label muted>This file has no details yet.</Label>}
                </View>
                <Label kind="small" muted>Add a detail, or say “rename to”, “remove”, “replace”, or “move to People”.</Label>
                {file.id.startsWith(conversationMemoryPrefix) && !preferences.manuallyManagedMemoryIds.includes(file.id) && (
                  <Label kind="small" muted>Editing this note stops automatic updates for this conversation.</Label>
                )}
              </>
            )}
            {memoryReady && !isDetail && !preferences.generateMemory && (
              <Action label="Enable memory" highlightColor={colors.button}
                onPress={() => { void update({ generateMemory: true }); }}
                style={[styles.fileCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <View style={styles.fileSummary}>
                  <Label kind="strong">Enable memory</Label>
                  <Label muted>Use saved context and learn from regular chats.</Label>
                </View>
                <Icon name="chevron" size={16} color={colors.muted} />
              </Action>
            )}
            {memoryReady && !isDetail && (memoryFiles.length ? (Object.keys(memoryCategories) as (keyof typeof memoryCategories)[]).map((group) => {
              const entries = memoryFiles.filter((entry) => memoryCategory(entry) === group).sort((a, b) => b.updatedAt - a.updatedAt);
              if (!entries.length) return null;
              return <View key={group} style={styles.category}>
                <View style={styles.metadata}>
                  <Icon name={categoryIcons[group]} size={18} color={colors.accentText} />
                  <Label kind="strong" accessibilityRole="header">{memoryCategories[group]}</Label>
                </View>
                {entries.map((entry) => (
                  <Action key={entry.id} label={entry.title} highlightColor={colors.button}
                    onPress={() => { dismissComposer(); router.push({ pathname: '/memory-files/[id]', params: { id: entry.id } }); }}
                    style={[styles.fileCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                    <View style={styles.fileSummary}>
                      <Label kind="strong" numberOfLines={2}>{entry.title}</Label>
                      {!!entry.content && entry.content !== entry.title && <Label muted numberOfLines={2}>{entry.content.replace(/\n+/gu, ' · ')}</Label>}
                      <Label muted kind="small">Updated {date.format(entry.updatedAt)}</Label>
                    </View>
                    <Icon name="chevron" size={16} color={colors.muted} />
                  </Action>
                ))}
              </View>;
            }) : preferences.generateMemory && <Notice icon="file">Lumen saves useful details from regular chats. To add one yourself, try “Person: Sam” on the first line and a detail below it.</Notice>)}
          </Pressable>
        </PageScroll>
        {canEdit && <ComposerBackdrop color={colors.bar} height={dockHeight} />}
        {canEdit && <Animated.View style={[composerStyles.dock, composerStyles.wrap, { paddingBottom: bottom + 10 }, keyboardDockOffset]}
          onLayout={({ nativeEvent: { layout } }) => setDockHeight(layout.height)}>
          <View testID="memory-composer"
            style={[composerStyles.surface, !expanded && !dictating && composerStyles.collapsed, composerSurface(colors)]}
            onBlur={Platform.OS === 'web' ? (event) => { if (focusLeftComposer(event)) setComposerOpen(false); } : undefined}>
            {dictating ? <DictationInput offlineOnly={offline} geminiKey={geminiKey}
              cancel={() => setDictating(false)} finish={(transcript, error) => {
                setDictating(false);
                if (error) showToast(error, 'error');
                else {
                  setDraft((text) => appendDictation(text, transcript).slice(0, 3000));
                  requestAnimationFrame(() => input.current?.focus());
                }
              }} /> : <>
              <TextInput {...composerField} ref={input} accessibilityLabel={composerLabel} placeholder={isDetail ? composerLabel : 'Add a memory'}
                accessibilityHint={isDetail ? 'Add a detail, rename this file, or replace or remove its text.' : 'Enter a detail to save as a new memory file.'}
                onChangeText={setDraft} editable={!saving} maxLength={3000}
                onFocus={() => setComposerOpen(true)} />
              <View style={[composerStyles.actions, expanded && [composerStyles.expandedActions, styles.controls]]}>
                <IconButton icon="mic" label="Dictate memory changes" size={36} glyphSize={22} disabled={saving}
                  onPress={() => { dismissComposer(); setDictating(true); }} />
                <IconButton icon="send" accent size={38} label="Save memory" disabled={saving || !draft.trim()} onPress={() => { void submit(); }} />
              </View>
            </>}
          </View>
        </Animated.View>}
        <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, keyboardDockOffset]}>
          <ToastViewport enabled={focused} priority={1} bottom={canEdit ? dockHeight + 8 : bottom + 12} />
        </Animated.View>
      </Frame>
      {removing && <Overlay kind="dialog" onClose={() => setRemoving(null)} preventDismiss={saving}>
        {(close) => (
          <RemovalConfirmation title={removing.kind === 'file' ? `Delete “${removing.file.title}”?` : 'Remove this memory detail?'}
            description={removing.kind === 'file' ? 'This permanently deletes the saved memory.' : 'Matching lines will be removed from this memory file.'}
            confirmLabel={removing.kind === 'file' ? 'Confirm delete memory' : 'Remove detail'}
            confirmText={removing.kind === 'file' ? 'Delete' : 'Remove detail'} busy={saving}
            onCancel={() => close()} onConfirm={() => { void remove(close); }} />
        )}
      </Overlay>}
    </KeyboardViewport>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  content: { flexGrow: 1, gap: 12 },
  fileCard: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16 },
  fileSummary: { flex: 1, gap: 3 },
  category: { gap: 8, marginBottom: 8 },
  metadata: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, flexWrap: 'wrap' },
  fileContent: { paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10 },
  detailLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 10 },
  detailText: { flex: 1 },
  note: { fontSize: 16, lineHeight: 25 },
  controls: { justifyContent: 'flex-end' },
  deleteIcon: { width: 48, height: 48, borderRadius: 24 },
});
