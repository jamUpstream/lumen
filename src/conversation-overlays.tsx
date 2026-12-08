import { useRef, useState } from 'react';
import { CopyControl } from './copy-control';
import { FlatList, Image, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Overlay, type PopoverAnchor, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { ProjectEditor } from './project-page';
import { profilePhotoUri } from './profile-photo';
import { RemovalConfirmation } from './removal-confirmation';
import { type Thread, type Turn, useLumen } from './state';
import { interfaceType } from './theme';
import { threadTitle } from './thread-title';
import { useToast } from './toast-state';
import { Action, Icon, IconButton, Label, Logo, Row, SheetHeader } from './ui';

export type MessageKind = 'prompt' | 'reply';
type OutlineEntry = { turnId: string; kind: MessageKind; text: string; time?: number };
const messageTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const outlineDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function promptTime(turn: Turn) {
  if (turn.sentAt !== undefined) return turn.sentAt;
  const encoded = /^([0-9a-z]+)-\d+$/u.exec(turn.id)?.[1];
  return encoded ? Number.parseInt(encoded, 36) : undefined;
}

export function MessageActions({ turn, anchor, onClose, onSelectText }: {
  turn: Turn; anchor: PopoverAnchor; onClose: () => void; onSelectText: (text: string) => void;
}) {
  const { colors } = useLumen();
  const time = promptTime(turn);
  const date = time === undefined ? undefined : new Date(time);

  return (
    <Overlay kind="info" onClose={onClose} anchor={anchor}>
      {(close) => (
        <>
          {date && Number.isFinite(date.getTime()) && <Label kind="small" muted style={[styles.messageTimestamp, { borderColor: colors.line }]}>
            {messageTime.format(date)}
          </Label>}
          <CopyControl row label="Copy message" content={turn.prompt} />
          <Row icon="font" label="Select text" rounded chevron={false} onPress={() => close(() => onSelectText(turn.prompt))} />
        </>
      )}
    </Overlay>
  );
}

export function MessageSelection({ text, onClose }: { text: string; onClose: () => void }) {
  const { colors } = useLumen();
  const bottom = useSheetBottomInset();

  return (
    <Overlay kind="sheet" scrollableSheet compactSheet onClose={onClose}
      sheetHeader={(close) => <SheetHeader title="Select text" closeLabel="Close text selection" onClose={() => close()} />}>
      {() => (
        <ScrollView style={styles.compactList} nestedScrollEnabled
          contentContainerStyle={[styles.selectionContent, { paddingBottom: bottom + 20 }]} {...sheetScrollIndicators}>
          <Label selectable selectionColor={colors.accent} style={styles.selectionText}>{text}</Label>
        </ScrollView>
      )}
    </Overlay>
  );
}

export function ConversationOutline({ thread, onClose, onJump }: {
  thread: Thread; onClose: () => void; onJump: (id: string, kind: MessageKind) => void;
}) {
  const { colors, preferences, displayName } = useLumen();
  const { bottom } = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [expandedReplies, setExpandedReplies] = useState<ReadonlySet<string>>(() => new Set());
  const list = useRef<FlatList<OutlineEntry>>(null);
  const photo = profilePhotoUri(preferences.avatarFile);
  const initial = Array.from(displayName)[0]?.toLocaleUpperCase();
  const words = query.toLocaleLowerCase().trim().split(/\s+/u);
  const entries = thread.turns.flatMap((turn) => {
    const messages: OutlineEntry[] = [{ turnId: turn.id, kind: 'prompt', text: turn.prompt, time: promptTime(turn) }];
    if (turn.answer?.trim()) messages.push({ turnId: turn.id, kind: 'reply', text: turn.answer, time: turn.answeredAt });
    return messages.filter(({ text }) => {
      const content = text.toLocaleLowerCase();
      return words.every((word) => content.includes(word));
    });
  });

  function filter(text: string) {
    setQuery(text);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }

  return (
    <Overlay kind="full-sheet" scrollableSheet onClose={onClose}
      sheetHeader={(close) => <SheetHeader title="Conversation outline" closeLabel="Close outline" onClose={() => {
        Keyboard.dismiss();
        close();
      }} />}>
      {(close) => (
        <>
          <View style={[styles.outlineSearch, { borderColor: colors.line, backgroundColor: colors.card }]}>
            <Icon name="search" size={20} color={colors.muted} />
            <TextInput accessibilityLabel="Search messages" placeholder="Words from a message" placeholderTextColor={colors.muted}
              value={query} onChangeText={filter} returnKeyType="search" autoCorrect={false} autoCapitalize="none"
              keyboardAppearance={colors.dark ? 'dark' : 'light'} onSubmitEditing={Keyboard.dismiss}
              style={[styles.searchInput, interfaceType(preferences.interfaceFont), { color: colors.ink }]} />
            {!!query && <IconButton icon="close" label="Clear message search" size={32} solid={false} onPress={() => filter('')} />}
          </View>
          <FlatList ref={list} data={entries} testID="outline-list" style={styles.outlineList}
            contentContainerStyle={[styles.outlineContent, { paddingBottom: bottom + 16 }]}
            {...sheetScrollIndicators}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" nestedScrollEnabled removeClippedSubviews={false}
            keyExtractor={({ turnId, kind }) => turnId + ':' + kind}
            ListEmptyComponent={<Label muted style={styles.outlineEmpty}>No messages match your search.</Label>}
            renderItem={({ item: { turnId, kind, text, time } }) => {
              const author = kind === 'prompt' ? 'You' : 'Lumen';
              const date = time === undefined ? null : new Date(time);
              const compact = kind === 'reply' ? text.trim().replace(/\s+/gu, ' ') : text;
              const excerpt = compact.length > 120 ? Array.from(compact).slice(0, 116).join('').trimEnd() + '…' : compact;
              const canExpand = kind === 'reply' && (excerpt !== compact || compact !== text.trim());
              const expanded = canExpand && expandedReplies.has(turnId);
              return (
                <View style={[styles.outlineCard, { backgroundColor: colors.card }]}>
                  <Action label={author + ': ' + excerpt} highlightColor={colors.button} onPress={() => {
                    Keyboard.dismiss();
                    close(() => onJump(turnId, kind));
                  }} style={styles.messageCard}>
                    <View style={[styles.authorIcon, { backgroundColor: kind === 'prompt' ? colors.accent : colors.soft }]}>
                      {kind === 'reply' ? <Logo size={19} /> : photo ? <Image source={{ uri: photo }} style={styles.avatar} />
                        : <Label kind="strong" style={{ color: colors.onAccent }}>{initial}</Label>}
                    </View>
                    <View style={styles.messageCopy}>
                      <Label kind="strong" muted>{author}</Label>
                      {!expanded && <Label numberOfLines={kind === 'prompt' ? 1 : undefined} style={styles.outlineReply}>{excerpt}</Label>}
                      {date && Number.isFinite(date.getTime()) && (
                        <Label kind="small" muted>{messageTime.format(date)}, {outlineDate.format(date)}</Label>
                      )}
                    </View>
                  </Action>
                  {canExpand && <Action label={expanded ? 'Show less' : 'Show full reply'} containerStyle={styles.expandReplyTarget}
                    style={styles.expandReply} highlightColor={colors.button} onPress={() => {
                      setExpandedReplies((current) => {
                        const next = new Set(current);
                        if (next.has(turnId)) next.delete(turnId);
                        else next.add(turnId);
                        return next;
                      });
                    }}>
                    <Label kind="strong" style={{ color: colors.accentText }}>{expanded ? 'Show less' : 'Show full reply'}</Label>
                  </Action>}
                  {expanded && <Label style={[styles.outlineReply, styles.fullReply]}>{text}</Label>}
                </View>
              );
            }} />
        </>
      )}
    </Overlay>
  );
}

export function ConversationActions({ thread, onClose, onOutline, anchor, initialMode = 'actions' }: {
  thread: Thread; onClose: () => void; onOutline?: () => void; anchor?: PopoverAnchor; initialMode?: 'actions' | 'rename';
}) {
  const { colors, preferences, updateThread, deleteThread, projects, moveThreadToProject, retryHistory, select } = useLumen();
  const bottom = useSheetBottomInset();
  const showToast = useToast();
  const title = threadTitle(thread);
  const [name, setName] = useState(title);
  const [mode, setMode] = useState<'actions' | 'rename' | 'delete' | 'project' | 'new-project'>(initialMode);

  const canSave = !!name.trim() && name.trim() !== title;
  const projectAction = thread.projectId ? 'Move to project' : 'Add to project';

  if (mode === 'new-project') return <ProjectEditor threadId={thread.id} onClose={onClose} />;

  return (
    <Overlay kind={mode === 'actions' ? 'info' : mode === 'project' ? 'sheet' : 'dialog'} onClose={onClose}
      embedded={!!anchor} anchor={mode === 'actions' ? anchor : undefined} infoWidth={240}
      scrollableSheet={mode === 'project'} compactSheet
      sheetHeader={mode === 'project' ? (close) =>
        <SheetHeader title={projectAction} closeLabel="Close project picker" onClose={() => close()} /> : undefined}
      onBack={() => { Keyboard.dismiss(); return false; }}>
      {(close) => {
        function save() {
          const trimmed = name.trim();
          if (!canSave) return;
          Keyboard.dismiss();
          close(() => {
            void updateThread(thread.id, { title: trimmed, renamed: true })?.then((saved) => {
              if (saved) showToast('Chat renamed.', 'success');
            });
          });
        }

        if (mode === 'rename') return (
          <View style={styles.dialogContent}>
            <Label kind="strong" accessibilityRole="header" style={styles.dialogTitle}>Rename</Label>
            <TextInput accessibilityLabel="Conversation title" value={name} onChangeText={setName}
              autoFocus returnKeyType="done" maxLength={72} onSubmitEditing={save}
              keyboardAppearance={colors.dark ? 'dark' : 'light'}
              onFocus={Platform.OS === 'web' ? (event) => {
                const input = event.currentTarget as unknown as HTMLInputElement;
                input.style.outline = 'none';
              } : undefined}
              selectionColor={colors.accent} style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink, borderColor: colors.accent }]} />
            <View style={styles.dialogButtons}>
              <Action label="Cancel" onPress={() => { Keyboard.dismiss(); close(); }} containerStyle={styles.dialogButtonSlot}
                style={[styles.dialogButton, { borderColor: colors.line }]}><Label kind="strong">Cancel</Label></Action>
              <Action label="Save title" disabled={!canSave} onPress={save} containerStyle={styles.dialogButtonSlot}
                style={[styles.dialogButton, { backgroundColor: canSave ? colors.accent : colors.button, borderColor: 'transparent' }]}>
                <Label kind="strong" style={{ color: canSave ? colors.onAccent : colors.muted }}>Save</Label>
              </Action>
            </View>
          </View>
        );

        if (mode === 'delete') return (
          <RemovalConfirmation title={`Delete “${title}”?`} description="This can’t be undone."
            confirmLabel="Delete conversation" confirmText="Delete"
            onCancel={() => close()} onConfirm={() => close(() => {
              void deleteThread(thread.id)?.then((saved) => {
                if (saved) showToast('Chat deleted.', 'success');
              });
            })} />
        );

        if (mode === 'project') {
          function move(projectId?: string) {
            if (thread.projectId === projectId) {
              close();
              return;
            }
            select();
            close(() => {
              void moveThreadToProject(thread.id, projectId)?.then((saved) => {
                if (saved) showToast(projectId ? (thread.projectId ? 'Chat moved to project.' : 'Chat added to project.') : 'Chat removed from project.', 'success');
                else showToast('Could not save the project change.', 'error', { label: 'Retry', onPress: retryHistory });
              });
            });
          }

          return (
            <ScrollView style={styles.compactList} nestedScrollEnabled {...sheetScrollIndicators}
              contentContainerStyle={[styles.projectOptions, { paddingBottom: bottom + 14 }]}>
              <Row icon="plus" label="New project" rounded onPress={() => setMode('new-project')} />
              {projects.map((project) => <Row key={project.id} icon="folder" label={project.name} rounded chevron={false}
                selected={project.id === thread.projectId} lines={2} onPress={() => move(project.id)} />)}
              {thread.projectId && <Row icon="chat" label="Remove from project" rounded chevron={false} onPress={() => move()} />}
            </ScrollView>
          );
        }

        return (
          <ScrollView style={styles.compactList} nestedScrollEnabled {...sheetScrollIndicators}>
            {!anchor && <Label muted numberOfLines={2} style={styles.caption}>{title}</Label>}
            <Row icon="pin" label={thread.pinnedAt ? 'Unpin' : 'Pin'} rounded chevron={false} onPress={() => close(() => {
              void updateThread(thread.id, { pinnedAt: thread.pinnedAt ? undefined : Date.now() })?.then((saved) => {
                if (saved) showToast(thread.pinnedAt ? 'Chat unpinned.' : 'Chat pinned.', 'success');
              });
              select();
            })} />
            <Row icon="chat" label={thread.unread ? 'Mark as read' : 'Mark as unread'} rounded chevron={false}
              onPress={() => close(() => {
                void updateThread(thread.id, { unread: !thread.unread })?.then((saved) => {
                  if (saved) showToast(thread.unread ? 'Chat marked as read.' : 'Chat marked as unread.', 'success');
                });
              })} />
            {onOutline && <CopyControl row label="Copy conversation" content={[title, ...thread.turns.flatMap(({ prompt, answer }) =>
              ['You: ' + prompt, ...(answer ? ['Lumen: ' + answer] : [])])].join('\n\n')} />}
            <Row icon="new" label="Rename" rounded chevron={false} onPress={() => { setName(title); setMode('rename'); }} />
            <Row icon="folder" label={projectAction} rounded chevron={false} onPress={() => setMode('project')} />
            {onOutline && <Row icon="list" label="Conversation outline" rounded chevron={false} divider onPress={() => close(onOutline)} />}
            <Row icon="trash" label="Delete" rounded chevron={false} destructive onPress={() => setMode('delete')} />
          </ScrollView>
        );
      }}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  messageTimestamp: { marginHorizontal: 14, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  selectionContent: { paddingHorizontal: 20, paddingTop: 12 },
  selectionText: { lineHeight: 24 },
  outlineSearch: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, gap: 9, marginHorizontal: 14 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 16, paddingVertical: 8 },
  outlineList: { flex: 1, minHeight: 0, marginTop: 12 },
  outlineContent: { paddingHorizontal: 14, gap: 6 },
  outlineEmpty: { paddingVertical: 12, paddingHorizontal: 8 },
  outlineCard: { borderRadius: 9 },
  messageCard: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 11, padding: 12, borderRadius: 9 },
  messageCopy: { flex: 1, minWidth: 0, gap: 3 },
  expandReplyTarget: { alignSelf: 'flex-start', marginHorizontal: 12 },
  expandReply: { minHeight: 44, paddingHorizontal: 9, borderRadius: 8 },
  outlineReply: { minWidth: 0, ...Platform.select({ web: { overflowWrap: 'anywhere' } }) },
  fullReply: { paddingHorizontal: 12, paddingBottom: 14 },
  authorIcon: { width: 28, height: 28, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: '100%', height: '100%' },
  caption: { paddingHorizontal: 12, paddingVertical: 9 },
  compactList: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  projectOptions: { paddingHorizontal: 14, gap: 3 },
  dialogContent: { gap: 14 },
  dialogTitle: { fontSize: 21, lineHeight: 29 },
  dialogButtons: { flexDirection: 'row', gap: 10 },
  dialogButtonSlot: { flex: 1, minWidth: 0 },
  dialogButton: { minHeight: 44, borderRadius: 24, borderWidth: 1, paddingHorizontal: 8 },
  input: { minHeight: 52, paddingHorizontal: 13, borderRadius: 12, borderWidth: 2, fontSize: 16 },
});
