import { useState } from 'react';
import { Keyboard, type LayoutChangeEvent, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { newMediaId } from './media';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import type { Project } from './projects';
import { RemovalConfirmation } from './removal-confirmation';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { ThreadSearchResults } from './thread-search';
import { useToast } from './toast-state';
import { Action, Icon, Label, Notice, Pill, Row, SheetHeader } from './ui';

export function ProjectPage({ project, openProject, openChat, onDeleted, onTitleLayout }: {
  project?: Project;
  openProject: (id: string) => void;
  openChat: (id: string | null, projectId?: string) => void;
  onDeleted: () => void;
  onTitleLayout: (event: LayoutChangeEvent) => void;
}) {
  const { colors, projects, threads, historyReady, historyError, retryHistory, deleteProject } = useLumen();
  const showToast = useToast();
  const [editor, setEditor] = useState<Project | 'new'>();
  const [removing, setRemoving] = useState<Project>();
  const [deleting, setDeleting] = useState(false);
  const projectListReady = historyReady && !project;
  const chatCounts = new Map<string, number>();
  if (projectListReady) {
    for (const { projectId } of threads) {
      if (projectId) chatCounts.set(projectId, (chatCounts.get(projectId) ?? 0) + 1);
    }
  }

  async function remove(item: Project, close: (after?: () => void) => void) {
    if (deleting) return;
    setDeleting(true);
    const saved = await deleteProject(item.id);
    setDeleting(false);
    close(() => {
      if (saved) showToast('Project deleted. Chats kept in history.', 'success');
      else showToast('Could not save the project change.', 'error', { label: 'Retry', onPress: retryHistory });
      onDeleted();
    });
  }

  return (
    <>
      <View style={styles.titleRow} onLayout={onTitleLayout}>
        <Label kind="title" accessibilityRole="header" style={styles.title}>
          {project?.name ?? 'Projects'}
        </Label>
        {projectListReady && projects.length > 0 && <Pill label="New project" onPress={() => setEditor('new')} />}
      </View>
      <View style={styles.page}>
        {historyError && <>
          <Notice icon="info">Could not load or save projects and chats.</Notice>
          <View style={styles.actions}><Pill label="Retry" onPress={retryHistory} /></View>
        </>}
        {historyReady && (project ? (
          <>
            <View style={styles.actions}>
              <Pill label="New chat" accent onPress={() => openChat(null, project.id)} />
              <Pill label="Edit project" onPress={() => setEditor(project)} />
            </View>
            {!!project.instructions && (
              <View style={[styles.instructions, { backgroundColor: colors.card }]}>
                <Label kind="strong">Shared instructions</Label>
                <Label muted numberOfLines={4}>{project.instructions}</Label>
              </View>
            )}
            <ThreadSearchResults query="" projectId={project.id} open={openChat} separatePinned />
          </>
        ) : projects.length ? (
          <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.line }]}>
            {projects.map((item, index) => {
              const count = chatCounts.get(item.id) ?? 0;
              const detail = `${count} ${count === 1 ? 'chat' : 'chats'}`;
              return (
                <Action key={item.id} label={`${item.name}, ${detail}`} highlightColor={colors.button} onPress={() => openProject(item.id)}
                  style={[styles.projectRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line }]}>
                  <Icon name="folder" size={22} color={colors.accentText} />
                  <View style={styles.projectText}>
                    <Label kind="strong" numberOfLines={2}>{item.name}</Label>
                    <Label kind="small" muted>{detail}</Label>
                  </View>
                  <Icon name="chevron" size={18} color={colors.muted} />
                </Action>
              );
            })}
          </View>
        ) : (
          <View style={styles.empty}>
            <Icon name="folder" size={36} color={colors.accentText} />
            <Label kind="strong" accessibilityRole="header" style={styles.emptyTitle}>No projects yet</Label>
            <Label muted style={styles.emptyCopy}>Keep related chats together and give them shared instructions.</Label>
            <Pill label="New project" accent onPress={() => setEditor('new')} />
          </View>
        ))}
        {editor && <ProjectEditor project={editor === 'new' ? undefined : editor}
          onClose={() => setEditor(undefined)} onSaved={editor === 'new' ? openProject : undefined} onRemove={setRemoving} />}
        {removing && <Overlay kind="dialog" preventDismiss={deleting} onClose={() => setRemoving(undefined)}>
          {(close) => <RemovalConfirmation title={`Delete “${removing.name}”?`}
            description="Its shared instructions and unsent draft will be removed. Chats stay in your history."
            busy={deleting} confirmLabel="Delete project" confirmText="Delete" onCancel={() => close()}
            onConfirm={() => { void remove(removing, close); }} />}
        </Overlay>}
      </View>
    </>
  );
}

export function ProjectEditor({ project, threadId, onClose, onSaved, onRemove }: {
  project?: Project;
  threadId?: string;
  onClose: () => void;
  onSaved?: (id: string) => void;
  onRemove?: (project: Project) => void;
}) {
  const { colors, preferences, saveProject } = useLumen();
  const showToast = useToast();
  const bottom = useSheetBottomInset();
  const [id] = useState(() => project?.id ?? newMediaId());
  const [name, setName] = useState(project?.name ?? '');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const [saving, setSaving] = useState(false);
  const title = project ? 'Edit project' : 'New project';
  const canSave = !!name.trim() && !saving;
  const inputStyle = [styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }];

  async function save(close: (after?: () => void) => void) {
    if (!canSave) return;
    setSaving(true);
    const saved = await saveProject({ id, name: name.trim(), instructions: instructions.trim(), updatedAt: Date.now() }, threadId);
    setSaving(false);
    if (saved) {
      Keyboard.dismiss();
      close(() => {
        showToast(threadId ? 'Project created and chat added.' : project ? 'Project updated.' : 'Project created.', 'success');
        onSaved?.(id);
      });
    } else showToast('Could not save the project. Try again.', 'error');
  }

  return (
    <Overlay kind="full-sheet" scrollableSheet keyboardAware preventDismiss={saving} onClose={onClose}
      sheetHeader={(close) => <SheetHeader title={title} closeLabel="Close project editor" closeDisabled={saving}
        onClose={() => { Keyboard.dismiss(); close(); }}
        confirm={{ label: 'Save project', disabled: !canSave, onPress: () => { void save(close); } }} />}>
      {(close) => (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" {...sheetScrollIndicators}
          contentContainerStyle={[styles.form, { paddingBottom: bottom + 20 }]}>
          <View style={styles.field}>
            <Label kind="strong">Project name</Label>
            <TextInput accessibilityLabel="Project name" value={name} onChangeText={setName} placeholder="e.g. Garden plans"
              placeholderTextColor={colors.muted} selectionColor={colors.accent} editable={!saving} maxLength={72}
              keyboardAppearance={colors.dark ? 'dark' : 'light'} style={inputStyle} />
          </View>
          <View style={styles.field}>
            <Label kind="strong">Shared instructions</Label>
            <Label kind="small" muted>Lumen uses these instructions when it replies in this project.</Label>
            <TextInput accessibilityLabel="Shared instructions" value={instructions} onChangeText={setInstructions}
              placeholder="Optional" placeholderTextColor={colors.muted} selectionColor={colors.accent} editable={!saving} maxLength={2000}
              keyboardAppearance={colors.dark ? 'dark' : 'light'} multiline style={[...inputStyle, styles.multiline]} />
          </View>
          {project && onRemove && !saving && <Row icon="trash" label="Delete project" destructive rounded chevron={false}
            onPress={() => { Keyboard.dismiss(); close(() => onRemove(project)); }} />}
        </ScrollView>
      )}
    </Overlay>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 15 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  title: { flexGrow: 1, flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8 },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  projectRow: { flexDirection: 'row', alignItems: 'center', padding: 12, minHeight: 64, gap: 12 },
  projectText: { flex: 1, minWidth: 0, gap: 3 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 24, paddingBottom: 42 },
  emptyTitle: { fontSize: 20, textAlign: 'center' },
  emptyCopy: { maxWidth: 285, textAlign: 'center' },
  instructions: { borderRadius: 16, padding: 14, gap: 4 },
  form: { paddingHorizontal: 20, paddingTop: 10, gap: 20 },
  field: { gap: 7 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, fontSize: 16, lineHeight: 24 },
  multiline: { minHeight: 140, textAlignVertical: 'top' },
});
