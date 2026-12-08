import { Fragment, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PopoverAnchor } from './overlay';
import { type Thread, useLumen } from './state';
import { threadTitle } from './thread-title';
import { Action, Icon, Label, Row, type PressBounds } from './ui';

const pageSize = 8;

type ThreadResultsProps = {
  query: string; open: (id: string) => void; selected?: boolean; titlesOnly?: boolean;
  onActions?: (thread: Thread, bounds: PressBounds, keepClear: PopoverAnchor['keepClear']) => void; actionId?: string;
  separatePinned?: boolean; projectId?: string;
  pinnedOnly?: boolean;
  selection?: { ids: ReadonlySet<string>; toggle: (id: string) => void };
};

export function matchingThreads(threads: Thread[], query: string, { titlesOnly, pinnedOnly, projectId }: {
  titlesOnly?: boolean; pinnedOnly?: boolean; projectId?: string;
}) {
  const term = query.trim().toLowerCase();
  return threads.filter((thread) => {
    if ((pinnedOnly && !thread.pinnedAt) || (projectId && thread.projectId !== projectId)) return false;
    return !term || threadTitle(thread).toLowerCase().includes(term) || (!titlesOnly && thread.turns.some(({ prompt, answer }) =>
      prompt.toLowerCase().includes(term) || answer?.toLowerCase().includes(term)));
  }).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function ThreadSearchResults(props: ThreadResultsProps) {
  const query = props.query.trim().toLowerCase();
  return <ThreadResults key={JSON.stringify([query, !!props.titlesOnly, !!props.separatePinned, !!props.pinnedOnly, props.projectId])} {...props} query={query} />;
}

function ThreadResults({ query, open, onActions, actionId, selected, titlesOnly, separatePinned, pinnedOnly, projectId, selection }: ThreadResultsProps) {
  const { threads, activeThread, colors } = useLumen();
  const [limit, setLimit] = useState(pageSize);
  const matches = matchingThreads(threads, query, { titlesOnly, pinnedOnly, projectId });
  const groupPinned = separatePinned && !query && !pinnedOnly;
  const pinned = groupPinned ? matches.filter(({ pinnedAt }) => pinnedAt).sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)) : [];
  const recents = groupPinned ? matches.filter(({ pinnedAt }) => !pinnedAt) : matches;
  const shown = [...pinned, ...recents.slice(0, limit)];
  const titleCounts = new Map<string, number>();
  if (projectId) {
    for (const thread of matches) {
      const title = threadTitle(thread);
      titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
    }
  }

  return (
    <View>
      {!pinned.length && <Label muted kind="strong" accessibilityRole="header" style={styles.label}>{pinnedOnly ? 'Pinned' : query ? 'Results' : projectId ? 'Chats' : 'Recents'}</Label>}
      {shown.map((thread, index) => {
        const section = pinned.length && (index === 0 ? 'Pinned' : index === pinned.length ? (projectId ? 'Chats' : 'Recents') : undefined);
        const keepClear = shown[index - 1]?.id === activeThread ? 'above' : shown[index + 1]?.id === activeThread ? 'below' : undefined;
        const title = threadTitle(thread);
        const checked = selection?.ids.has(thread.id) ?? false;
        const time = (titleCounts.get(title) ?? 0) > 1 && thread.updatedAt > 0
          ? new Date(thread.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : undefined;
        return (
          <Fragment key={thread.id}>
            {!!section && <Label muted kind="strong" accessibilityRole="header" style={styles.label}>{section}</Label>}
            {selection ? <Pressable accessibilityRole="checkbox" accessibilityLabel={title} accessibilityState={{ checked }}
              onPress={() => selection.toggle(thread.id)}
              style={({ pressed }) => [styles.selectionRow, { backgroundColor: pressed ? colors.button : checked ? colors.card : 'transparent' }]}>
              <View style={[styles.checkbox, { borderColor: checked ? colors.accent : colors.muted, backgroundColor: checked ? colors.accent : 'transparent' }]}>
                {checked && <Icon name="check" size={15} color={colors.onAccent} />}
              </View>
              <Label numberOfLines={1} style={styles.threadName}>{title}</Label>
              {thread.pinnedAt ? <Icon name="pin" size={18} color={colors.muted} /> : null}
            </Pressable> : <Row label={title} detail={time} icon={thread.pinnedAt ? 'pin' : 'chat'} chevron={false} lines={1} unread={thread.unread}
              selected={selected && thread.id === activeThread} menuOpen={thread.id === actionId} onPress={() => open(thread.id)}
              onLongPress={onActions ? (bounds) => onActions(thread, bounds, keepClear) : undefined} />}
          </Fragment>
        );
      })}
      {recents.length > limit && <Action label="Show more" onPress={() => setLimit((count) => count + pageSize)} style={styles.more}>
        <Label muted>Show more</Label><Icon name="down" size={15} color={colors.muted} />
      </Action>}
      {!matches.length && (
        <Label muted kind="small" style={styles.label}>
          {query ? 'No matching chats.' : pinnedOnly ? 'No pinned chats yet.' : 'New chats will appear here.'}
        </Label>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  more: { flexDirection: 'row', justifyContent: 'flex-start', gap: 7, paddingHorizontal: 14 },
  selectionRow: { borderRadius: 12, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  checkbox: { width: 20, height: 20, borderWidth: 1.5, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  threadName: { flex: 1, minWidth: 0 },
});
