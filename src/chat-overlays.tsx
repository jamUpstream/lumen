import { useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AttachmentPicker } from './attachments';
import { ConversationActions } from './conversation-overlays';
import { openRouterModel, onlineProviderNames } from './groq';
import { type OverlayKind, Overlay, type PopoverAnchor, sheetScrollIndicators } from './overlay';
import { modelPreview } from './model-files';
import { ImageModelOptions, ModelPreferenceOptions, ModelRoutingOptions } from './model-preference-options';
import { localModel, modelChoices, moreOnlineModels } from './models';
import { ModelManager } from './offline-model-manager';
import { SidebarThreadSelection } from './sidebar-thread-selection';
import { type Model, useLumen } from './state';
import { interfaceType, reasoningEfforts } from './theme';
import { ThreadSearchResults } from './thread-search';
import { Action, Icon, IconButton, type IconName, Label, Row, SheetHeader } from './ui';

export type Destination = 'settings' | 'search' | 'models' | 'projects' | 'images' | 'voice' | 'byok' | 'online' | 'openrouter' | 'gemini' | 'cloudflare' | 'notifications' | 'privacy' | 'privacy-policy' | 'terms' | 'model-licenses' | 'capabilities' | 'skills' | 'model-usage';

const attachmentActions: ({ name: AttachmentPicker; icon: IconName; destination?: never } | { name: string; icon: IconName; destination: Destination })[] = [
  { name: 'Camera', icon: 'camera' },
  { name: 'Photos', icon: 'image' },
  { name: 'Files', icon: 'file' },
  { name: 'Project', icon: 'folder', destination: 'projects' },
  { name: 'Offline models', icon: 'download', destination: 'models' },
];

export function ChatOverlay({ kind, onClose, go, newChat, openThread, current, importSkill, attach, createImage, imagePicker = false, drawerProgress }: {
  kind: OverlayKind; onClose: () => void; go: (screen: Destination) => void;
  newChat: () => void; openThread: (id: string) => void;
  current?: Destination;
  importSkill?: () => void;
  attach?: (kind: AttachmentPicker) => void;
  createImage?: () => void;
  imagePicker?: boolean;
  drawerProgress?: SharedValue<number>;
}) {
  const { colors, model, setModel, preferences, threads, update, select, onlineKeys, localModels, networkOffline, privateChat } = useLumen();
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [titlesOnly, setTitlesOnly] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [pickerPage, setPickerPage] = useState<'main' | 'effort' | 'routing' | 'more' | 'image'>(imagePicker ? 'image' : 'main');
  const pickerBack = !imagePicker && pickerPage !== 'main';
  const compactPicker = kind === 'sheet' && (pickerPage === 'effort' || pickerPage === 'routing' || pickerPage === 'image');
  const pickerTitle = { main: 'Select model', effort: 'Effort', routing: 'Model routing', more: 'More models', image: 'Image model' }[pickerPage];
  const [actionTarget, setActionTarget] = useState<{ id: string; anchor: PopoverAnchor } | null>(null);
  const actionThread = threads.find(({ id }) => id === actionTarget?.id);

  function showSearchFilters(open: boolean) {
    Keyboard.dismiss();
    setFiltersOpen(open);
  }

  function leaveSearch() {
    Keyboard.dismiss();
    setSearching(false);
    setFiltersOpen(false);
    setPinnedOnly(false);
    setQuery('');
  }

  function backWithinDrawer() {
    if (selecting) {
      setSelecting(false);
      return true;
    }
    if (actionTarget) {
      Keyboard.dismiss();
      setActionTarget(null);
      return true;
    }
    if (filtersOpen) {
      setFiltersOpen(false);
      return true;
    }
    if (searching) {
      leaveSearch();
      return true;
    }
    return false;
  }

  return (
    <Overlay kind={kind} drawerProgress={drawerProgress} scrollableSheet={kind === 'sheet'} compactSheet={compactPicker} onClose={onClose} onBack={kind === 'drawer' ? backWithinDrawer
      : kind === 'sheet' && pickerBack ? () => { setPickerPage('main'); return true; } : undefined}
      fullWidth={kind === 'drawer' && (searching || selecting)}
      foreground={kind === 'drawer' && actionTarget && actionThread && (
        <ConversationActions key={actionThread.id} thread={actionThread} onClose={() => setActionTarget(null)}
          anchor={actionTarget.anchor} />
      )}
      sheetHeader={kind === 'sheet' ? (close) => <SheetHeader title={pickerTitle}
        closeLabel="Close model picker" onClose={() => close()} showClose={!compactPicker}
        back={pickerBack ? () => setPickerPage('main') : undefined} /> : undefined}>
      {(close) => {
        if (kind === 'drawer') {
          if (selecting) return <SidebarThreadSelection query={query} pinnedOnly={pinnedOnly} titlesOnly={titlesOnly} onExit={() => setSelecting(false)} />;
          return (
            <>
              {!searching && <View style={styles.drawerHeader}>
                <Label kind="serif" accessibilityRole="header" style={styles.drawerTitle}>Lumen</Label>
                <IconButton icon="close" label="Close menu" size={44} onPress={() => close()} />
              </View>}
              <ScrollView style={[styles.fill, searching && styles.searchColumn]} contentContainerStyle={styles.drawerContent}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {!searching && <View>
                  <Row label="Projects" icon="folder" divider rounded onPress={() => close(() => go('projects'))} />
                  <Row label="Images" icon="image" divider rounded onPress={() => close(() => go('images'))} />
                  <Row label="Offline models" icon="download" rounded onPress={() => close(() => go('models'))} />
                </View>}
                <View>
                  <ThreadSearchResults query={searching ? query : ''} selected separatePinned={!searching} pinnedOnly={searching && pinnedOnly}
                    titlesOnly={titlesOnly} actionId={actionTarget?.id}
                    onActions={(thread, { top, bottom, right }, keepClear) => {
                      showSearchFilters(false);
                      setActionTarget({ id: thread.id, anchor: { top, bottom, right: Math.max(12, width - right), keepClear } });
                    }}
                    open={(id) => { Keyboard.dismiss(); close(() => openThread(id)); }} />
                </View>
              </ScrollView>
              <View style={searching && styles.searchColumn}>
                {searching && filtersOpen && (
                  <View style={[styles.searchFilters, { backgroundColor: colors.card, borderColor: colors.line }]}>
                    <Row icon="chat" label="All matches" rounded selected={!titlesOnly && !pinnedOnly} chevron={false}
                      onPress={() => { setTitlesOnly(false); setPinnedOnly(false); setFiltersOpen(false); }} />
                    <Row icon="pin" label="Pinned" rounded selected={pinnedOnly} chevron={false}
                      onPress={() => { setPinnedOnly(true); setTitlesOnly(false); setFiltersOpen(false); }} />
                    <Row icon="font" label="Chat titles only" rounded selected={titlesOnly} chevron={false} divider
                      onPress={() => { setTitlesOnly(true); setPinnedOnly(false); setFiltersOpen(false); }} />
                    <Row icon="check" label="Select" rounded chevron={false} onPress={() => {
                      Keyboard.dismiss(); setFiltersOpen(false); setSelecting(true);
                    }} />
                  </View>
                )}
                <View style={[styles.drawerFooter, { borderColor: colors.line }]}>
                  {searching ? (
                    <>
                      <Action label="Filter sidebar search" selected={filtersOpen} onPress={() => showSearchFilters(!filtersOpen)}
                        onLongPress={() => showSearchFilters(true)} highlightColor={filtersOpen ? colors.soft : colors.card}
                        style={[styles.filterButton, { backgroundColor: filtersOpen ? colors.soft : colors.button }]}>
                        <Icon name="settings" color={filtersOpen ? colors.accentText : colors.ink} />
                      </Action>
                      <View style={[styles.searchField, { backgroundColor: colors.button }]}>
                        <Icon name="search" size={19} color={colors.muted} />
                        <TextInput
                          accessibilityLabel="Search chats in sidebar" placeholder="Search chats" placeholderTextColor={colors.muted}
                          autoFocus returnKeyType="search" value={query}
                          keyboardAppearance={colors.dark ? 'dark' : 'light'} selectionColor={colors.accent}
                          onKeyPress={Platform.OS === 'web' && drawerProgress ? (event) => {
                            if (event.nativeEvent.key === 'Escape') backWithinDrawer();
                          } : undefined}
                          onSubmitEditing={Keyboard.dismiss}
                          onChangeText={(text) => { setQuery(text); setFiltersOpen(false); }}
                          style={[styles.searchInput, interfaceType(preferences.interfaceFont), { color: colors.ink }]}
                        />
                      </View>
                      <IconButton icon="close" label="Close sidebar search" size={44} onPress={leaveSearch} />
                    </>
                  ) : (
                    <>
                      <IconButton icon="settings" label="Settings" size={44} selected={current === 'settings'}
                        onPress={() => close(() => go('settings'))} />
                      <View style={styles.fill}>
                        <Action label="Search chats in sidebar" onPress={() => setSearching(true)}
                          style={[styles.search, { backgroundColor: colors.button }]}>
                          <Icon name="search" size={19} /><Label numberOfLines={1}>Search</Label>
                        </Action>
                      </View>
                      <IconButton icon="new" label="New chat" size={44} accent onPress={() => close(newChat)} />
                    </>
                  )}
                </View>
              </View>
            </>
          );
        }

        if (kind === 'menu') {
          return (
            <>
              {attachmentActions.map((entry) => (
                <Row key={entry.name} label={entry.name} icon={entry.icon} rounded onPress={() => {
                  if (entry.destination) { close(() => go(entry.destination)); return; }
                  if (Platform.OS === 'web') {
                    attach?.(entry.name);
                    close();
                  } else close(() => attach?.(entry.name));
                }} />
              ))}
              {createImage && !privateChat && <Row label="Create image" icon="spark" rounded onPress={() => close(createImage)} />}
              {importSkill && <Row label="Import a skill" icon="spark" rounded onPress={() => close(importSkill)} />}
            </>
          );
        }

        const onlineAvailable = preferences.mode !== 'Offline only' && !networkOffline;
        const visibleModels = [...modelChoices, ...moreOnlineModels.filter(({ name }) => name === model)].filter(({ badge }) =>
          preferences.mode === 'Online only' ? badge !== 'On phone' : onlineAvailable || badge !== 'Online');
        const effortAvailable = onlineAvailable && !localModel(model) && model !== openRouterModel &&
          !(model === 'Auto' && !onlineKeys.groq && onlineKeys.openrouter);
        function chooseModel(choice: Model) {
          setModel(choice);
          select();
          close();
        }
        if (pickerPage === 'routing') return <ModelRoutingOptions onDone={() => setPickerPage('main')} testID="model-sheet-list" />;
        if (pickerPage === 'image') return <ImageModelOptions onDone={() => { if (imagePicker) close(); else setPickerPage('main'); }} />;
        if (pickerPage === 'effort') return <ModelPreferenceOptions testID="model-sheet-list" choices={reasoningEfforts}
          value={preferences.reasoningEffort} recommended="Medium" labelSuffix=" effort"
          descriptions={{ Low: 'Quick replies for simple questions.', Medium: 'A balance of speed and detail.', High: 'More time for harder questions.' }}
          guidance={effortAvailable ? 'Higher effort can take longer and use more of your online allowance.' : 'This setting applies when you use a supported Groq or Gemini model.'}
          onSelect={(reasoningEffort) => { void update({ reasoningEffort }); select(); setPickerPage('main'); }} />;
        return (
            <ScrollView key={pickerPage} testID="model-sheet-list" style={styles.sheetList}
              keyboardShouldPersistTaps="handled" nestedScrollEnabled {...sheetScrollIndicators}
              contentContainerStyle={[styles.choices, { paddingBottom: bottom + 17 }]}
              bounces={false}>
              {pickerPage === 'more' ? <>
                {onlineAvailable && <>
                  <Label kind="strong" style={styles.limit}>Online models</Label>
                  <View style={[styles.group, { backgroundColor: colors.card }]}>
                    {moreOnlineModels.map((choice) => (
                      <Action key={choice.name} label={choice.name} selected={choice.name === model} highlightColor={colors.button}
                        onPress={() => chooseModel(choice.name)} style={styles.choice}>
                        <View style={styles.fill}>
                          <Label kind="strong">{choice.name}</Label>
                          <Label muted kind="small">{choice.description}</Label>
                        </View>
                        {choice.name === model && <Icon name="check" color={colors.accentText} />}
                      </Action>
                    ))}
                  </View>
                </>}
                <Label kind="strong" style={styles.limit}>Offline models</Label>
                <ModelManager onUseModel={chooseModel} />
              </> : <>
              <View style={[styles.group, { backgroundColor: colors.card }]}>
                {visibleModels.map((choice, index) => {
                  const selected = model === choice.name;
                  const deviceChoice = localModel(choice.name);
                  const available = deviceChoice && localModels.entries[deviceChoice.id]?.status === 'ready';
                  return (
                    <Action key={choice.name} label={choice.name} selected={selected} highlightColor={colors.button}
                      onPress={() => chooseModel(choice.name)} style={[styles.choice, index < visibleModels.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}>
                      <View style={styles.fill}>
                        <View style={styles.choiceHeadline}>
                          <Label kind="strong">{choice.name}</Label>
                          <Label kind="small" style={[styles.badge, { backgroundColor: colors.soft, color: colors.accentText }]}>
                            {deviceChoice ? modelPreview ? 'Preview' : available ? 'Ready' : 'Download needed' : choice.badge}
                          </Label>
                        </View>
                        <Label muted kind="small">{choice.description}</Label>
                      </View>
                      {selected && <Icon name="check" color={colors.accentText} />}
                    </Action>
                  );
                })}
              </View>
              <Label muted kind="small" style={styles.limit}>{modelPreview
                ? 'Use the Android app to chat offline.'
                : onlineProviderNames.some((provider) => onlineKeys[provider]) ? 'Online replies count toward your provider’s limit.' : 'Connect an API key to chat online, or download a model to chat offline.'}</Label>
              <View style={[styles.group, { backgroundColor: colors.card }]}>
                <Row label="Mode" detail={preferences.mode} onPress={() => setPickerPage('routing')} />
              </View>
              <View style={[styles.group, { backgroundColor: colors.card }]}>
                <Row label="Effort" detail={preferences.reasoningEffort} onPress={() => setPickerPage('effort')} divider />
                <Row label="More models" onPress={() => setPickerPage('more')} divider={!privateChat} />
                {!privateChat && <Row label="Image model" detail={preferences.imageModel} onPress={() => setPickerPage('image')} />}
              </View>
              </>}
            </ScrollView>
        );
      }}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 16 },
  drawerTitle: { paddingLeft: 8, flexShrink: 1, fontSize: 34, lineHeight: 42 },
  drawerContent: { gap: 15, paddingBottom: 12 },
  searchColumn: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  drawerFooter: { flexDirection: 'row', gap: 8, paddingTop: 12, paddingBottom: 2, borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  search: { flexDirection: 'row', gap: 7, borderRadius: 24, paddingHorizontal: 8 },
  filterButton: { width: 44, height: 44, padding: 0, borderRadius: 22 },
  searchField: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 24 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 15 },
  searchFilters: { position: 'absolute', bottom: 60, left: 0, width: 208, maxWidth: '100%', borderWidth: 1, borderRadius: 15, padding: 4 },
  choices: { gap: 10, paddingHorizontal: 15, paddingTop: 3 },
  sheetList: { flex: 1, minHeight: 0 },
  choice: { flexDirection: 'row', justifyContent: 'flex-start', minHeight: 62, gap: 8, paddingHorizontal: 13, paddingVertical: 10 },
  choiceHeadline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  badge: { paddingHorizontal: 8, borderRadius: 12, overflow: 'hidden' },
  limit: { paddingHorizontal: 6, paddingVertical: 4 },
  group: { borderRadius: 16, overflow: 'hidden' },
});
