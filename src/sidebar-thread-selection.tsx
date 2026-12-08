import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ConversationActions } from './conversation-overlays';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { matchingThreads, ThreadSearchResults } from './thread-search';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label, Row, SheetHeader } from './ui';

export function SidebarThreadSelection({ query, pinnedOnly, titlesOnly, onExit }: {
  query: string; pinnedOnly: boolean; titlesOnly: boolean; onExit: () => void;
}) {
  const { colors, preferences, threads, projects, updateThread, retryHistory, deleteThreads, moveThreadsToProject } = useLumen();
  const showToast = useToast();
  const bottom = useSheetBottomInset();
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const [layer, setLayer] = useState<'menu' | 'move' | 'delete' | null>(null);
  const [renaming, setRenaming] = useState<string>();
  const [projectQuery, setProjectQuery] = useState('');
  const matches = matchingThreads(threads, query, { pinnedOnly, titlesOnly });
  const selected = matches.filter(({ id }) => ids.has(id));
  const single = selected.length === 1 ? selected[0] : undefined;
  const rename = threads.find(({ id }) => id === renaming);
  const count = selected.length;
  const noun = count === 1 ? 'chat' : 'chats';
  const shownProjects = projects.filter(({ name }) => name.toLowerCase().includes(projectQuery.trim().toLowerCase()));

  function toggle(id: string) {
    setIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function applyBatch(action: 'move' | 'delete', projectId?: string) {
    const selectedIds = selected.map(({ id }) => id);
    const saved = await (action === 'move' ? moveThreadsToProject(selectedIds, projectId) : deleteThreads(selectedIds));
    if (saved) {
      setIds(new Set());
      showToast(action === 'delete' ? `Deleted ${count} ${noun}.` : `Moved ${count} ${noun} to the project.`, 'success');
    } else showToast('Could not save the chat changes.', 'error', { label: 'Retry', onPress: retryHistory });
  }

  function changeOne(change: { pinnedAt?: number; unread?: boolean }, message: string) {
    if (!single) return;
    void updateThread(single.id, change)?.then((saved) => {
      if (saved) showToast(message, 'success');
    });
  }

  return <>
    <View style={styles.header}>
      <IconButton icon="back" label="Exit chat selection" onPress={onExit} size={44} />
      <Label kind="strong" accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.fill}>
        {count ? `${count} selected` : 'Select chats'}
      </Label>
      <IconButton icon="more" label="Selection options" onPress={() => setLayer('menu')} size={44} />
    </View>
    <ScrollView style={styles.fill} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <ThreadSearchResults query={query} pinnedOnly={pinnedOnly} titlesOnly={titlesOnly} open={toggle} selection={{ ids, toggle }} />
    </ScrollView>
    <View style={[styles.dock, { borderColor: colors.line }]}>
      <Action label="Move to project" disabled={!count} onPress={() => { setProjectQuery(''); setLayer('move'); }}
        style={[styles.dockButton, { backgroundColor: colors.button }]}>
        <Icon name="folder" size={22} /><Label kind="small">Move to project</Label>
      </Action>
      <Action label="Delete selected chats" disabled={!count} onPress={() => setLayer('delete')}
        style={[styles.dockButton, { backgroundColor: colors.dangerSoft }]}>
        <Icon name="trash" size={22} color={colors.dangerText} /><Label kind="small" style={{ color: colors.dangerText }}>Delete</Label>
      </Action>
    </View>
    {layer === 'menu' && <Overlay kind="info" infoWidth={240} onClose={() => setLayer(null)}>
      {(close) => (<>
        <Row icon="check" label="Select all" rounded chevron={false} onPress={() => close(() => setIds(new Set(matches.map(({ id }) => id))))} />
        <Row icon="close" label="Deselect all" rounded chevron={false} divider={!!single} onPress={() => close(() => setIds(new Set()))} />
        {single && <>
          <Row icon="pin" label={single.pinnedAt ? 'Unpin' : 'Pin'} rounded chevron={false} onPress={() => close(() =>
            changeOne({ pinnedAt: single.pinnedAt ? undefined : Date.now() }, single.pinnedAt ? 'Chat unpinned.' : 'Chat pinned.'))} />
          <Row icon="chat" label={single.unread ? 'Mark as read' : 'Mark as unread'} rounded chevron={false} onPress={() => close(() =>
            changeOne({ unread: !single.unread }, single.unread ? 'Chat marked as read.' : 'Chat marked as unread.'))} />
          <Row icon="new" label="Rename" rounded chevron={false} onPress={() => close(() => setRenaming(single.id))} />
        </>}
      </>)}
    </Overlay>}
    {layer === 'move' && <Overlay kind="sheet" compactSheet scrollableSheet keyboardAware onClose={() => setLayer(null)}
      sheetHeader={(close) => <SheetHeader title={`Move ${count} ${noun}`} closeLabel="Close project picker" onClose={() => close()} />}>
      {(close) => <>
        <View style={[styles.projectSearch, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Icon name="search" size={20} color={colors.muted} />
          <TextInput accessibilityLabel="Search projects" placeholder="Search projects" placeholderTextColor={colors.muted}
            keyboardAppearance={colors.dark ? 'dark' : 'light'} returnKeyType="search"
            value={projectQuery} onChangeText={setProjectQuery} onSubmitEditing={Keyboard.dismiss}
            style={[styles.fill, interfaceType(preferences.interfaceFont), { color: colors.ink }]} />
        </View>
        <ScrollView style={styles.fill} contentContainerStyle={[styles.list, { paddingBottom: bottom + 12 }]}
          keyboardShouldPersistTaps="handled" nestedScrollEnabled {...sheetScrollIndicators}>
          {shownProjects.length ? shownProjects.map((project) => <Row key={project.id} icon="folder" label={project.name} rounded
            chevron={false} lines={2} onPress={() => { Keyboard.dismiss(); close(() => { void applyBatch('move', project.id); }); }} />)
            : <Label muted style={styles.empty}>{projects.length ? 'No matching projects.' : 'Create a project in Projects to move chats there.'}</Label>}
        </ScrollView>
      </>}
    </Overlay>}
    {layer === 'delete' && <Overlay kind="dialog" onClose={() => setLayer(null)}>
      {(close) => <RemovalConfirmation title={`Delete ${count} ${noun}?`} description="This can’t be undone."
        confirmLabel="Delete selected conversations" confirmText="Delete" onCancel={() => close()}
        onConfirm={() => close(() => { void applyBatch('delete'); })} />}
    </Overlay>}
    {rename && <ConversationActions thread={rename} initialMode="rename" onClose={() => setRenaming(undefined)} />}
  </>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingBottom: 10 },
  list: { paddingHorizontal: 12, paddingBottom: 12 },
  dock: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: 14, paddingVertical: 10 },
  dockButton: { flexDirection: 'row', gap: 8, borderRadius: 22, minHeight: 44, paddingHorizontal: 14 },
  projectSearch: { minHeight: 46, marginHorizontal: 16, marginBottom: 10, paddingHorizontal: 12, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16 },
  empty: { marginHorizontal: 12, marginTop: 26, textAlign: 'center' },
});
