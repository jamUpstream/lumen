import { type PropsWithChildren, useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { findGitHubSkills, readGitHubSkill, type SkillCandidate } from './github-skills';
import { Overlay, sheetScrollIndicators, useSheetBottomInset } from './overlay';
import { RemovalConfirmation } from './removal-confirmation';
import { pickSkillMarkdown, requireSkillConnection, skillOfflineMessage } from './skill-files';
import { availableSkills, selectSkillCandidate, type Skill, type SkillImportRequest } from './skills';
import { useLumen } from './state';
import { interfaceType } from './theme';
import { useErrorToast, useToast } from './toast-state';
import { Label, Notice, Pill, Row, SheetHeader } from './ui';

type SkillPanel = { kind: 'import'; preview?: Skill } | { kind: 'view'; skill: Skill };

export function SkillsLibrary() {
  const { colors, preferences, simulatedOffline, update } = useLumen();
  const showToast = useToast();
  const [panel, setPanel] = useState<SkillPanel>();
  const [removing, setRemoving] = useState<Skill>();
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const skills = availableSkills(preferences.skills);
  const offline = preferences.mode === 'Offline only' || simulatedOffline;

  function openMarkdown() {
    setPicking(true);
    void pickSkillMarkdown(offline).then((preview) => {
      if (preview) setPanel({ kind: 'import', preview });
    }).catch((failure) => showToast(failure instanceof Error ? failure.message : 'Could not read this Markdown file.', 'error'))
      .finally(() => setPicking(false));
  }

  return (
    <>
      <Label muted>Lumen can pick a skill that matches your request. Type a slash command to choose one yourself, or import more from GitHub or Markdown.</Label>
      <View style={styles.buttons}>
        <Pill label="Import from GitHub" accent disabled={picking} onPress={() => setPanel({ kind: 'import' })} />
        <Pill label="Import Markdown" disabled={picking} onPress={openMarkdown} />
      </View>
      <View style={[styles.card, { backgroundColor: colors.card }]}>
        {skills.map((skill, index) => <Row key={skill.name} label={'/' + skill.name} icon="spark" lines={1}
          detail={skill.source ? undefined : 'Built-in'} divider={index < skills.length - 1} onPress={() => setPanel({ kind: 'view', skill })} />)}
      </View>
      {panel?.kind === 'import' && <SkillImport initialSkill={panel.preview} onClose={() => setPanel(undefined)} />}
      {panel?.kind === 'view' && (
        <Overlay kind="sheet" scrollableSheet onClose={() => setPanel(undefined)}
          sheetHeader={(close) => <SheetHeader title={panel.skill.source ? 'Installed skill' : 'Built-in skill'} closeLabel="Close skill" onClose={() => close()} />}>
          {(close) => <SkillBody skill={panel.skill}>
            {!!panel.skill.source && <Pill label="Remove skill" onPress={() => close(() => setRemoving(panel.skill))} />}
          </SkillBody>}
        </Overlay>
      )}
      {removing && <Overlay kind="dialog" preventDismiss={busy} onClose={() => setRemoving(undefined)}>
        {(close) => <RemovalConfirmation title={'Remove /' + removing.name + '?'}
          description="This skill will be removed from your slash commands. You can import it again from its source."
          confirmLabel="Remove skill" busy={busy} onCancel={() => close()} onConfirm={() => {
            setBusy(true);
            const installed = preferences.skills;
            const failure = 'Lumen could not remove the skill. Try again.';
            void update({ skills: installed.filter(({ name }) => name !== removing.name) }, failure).then(async (saved) => {
              if (saved) close(() => showToast(`Removed /${removing.name}.`, 'success'));
              else {
                await update({ skills: installed }, failure);
              }
              setBusy(false);
            });
          }} />}
      </Overlay>}
    </>
  );
}

export function SkillImport({ initialRequest, initialSkill, onClose, onInstalled }: {
  initialRequest?: SkillImportRequest; initialSkill?: Skill; onClose: () => void; onInstalled?: (skill: Skill) => void;
}) {
  const { colors, preferences, simulatedOffline, update } = useLumen();
  const showToast = useToast();
  const [link, setLink] = useState(initialRequest?.link ?? '');
  const [candidates, setCandidates] = useState<SkillCandidate[]>([]);
  const [skill, setSkill] = useState<Skill | undefined>(initialSkill);
  const [inspection, setInspection] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const bottom = useSheetBottomInset();
  const existing = skill && preferences.skills.find(({ name }) => name === skill.name);
  const sourceConflict = existing && existing.source !== skill?.source;
  const offline = preferences.mode === 'Offline only' || simulatedOffline;
  useErrorToast(sourceConflict ? 'A skill with this name is already installed from another source.' : undefined);

  async function install(preview: Skill, after: () => void, signal?: AbortSignal) {
    const installed = preferences.skills;
    setSaving(true);
    try {
      await requireSkillConnection(offline);
      if (signal?.aborted) return;
      const failure = 'Lumen could not save the skill. Try again.';
      if (!await update({ skills: [...installed.filter(({ name }) => name !== preview.name), preview] }, failure)) {
        await update({ skills: installed }, failure);
        return;
      }
      after();
      showToast(`${installed.some(({ name }) => name === preview.name) ? 'Updated' : 'Installed'} /${preview.name}.`, 'success');
      onInstalled?.(preview);
    } catch (failure) {
      if (!signal?.aborted) showToast(failure instanceof Error ? failure.message : 'Lumen could not save the skill. Try again.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function inspect(candidate?: SkillCandidate, automatic?: SkillImportRequest) {
    if (request.current) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => {
      showToast('GitHub took too long to respond. Try again.', 'error');
      controller.abort();
    }, 15_000);
    setInspection(true);
    try {
      await requireSkillConnection(offline);
      const matches = candidate ? [candidate] : await findGitHubSkills(link.trim(), controller.signal);
      const choice = selectSkillCandidate(matches, automatic);
      const preview = choice ? await readGitHubSkill(choice, controller.signal) : undefined;
      if (controller.signal.aborted) return;
      if (!candidate) setCandidates(matches);
      setSkill(preview);
      if (automatic?.automatic && preview && (!automatic.name || preview.name === automatic.name)) {
        const previous = preferences.skills.find(({ name }) => name === preview.name);
        if (previous?.source === preview.source && previous.instructions === preview.instructions && previous.description === preview.description) {
          onClose();
          showToast(`/${previous.name} is already installed.`);
          onInstalled?.(previous);
        } else if (!previous) {
          clearTimeout(timeout);
          await install(preview, onClose, controller.signal);
        }
      }
    } catch (failure) {
      if (!controller.signal.aborted) showToast(failure instanceof Error ? failure.message : 'Could not inspect this skill.', 'error');
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setInspection(false);
      }
    }
  }

  useEffect(() => {
    if (initialRequest?.link.trim()) void inspect(undefined, initialRequest);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [initialRequest]);

  function chooseMarkdown() {
    setPicking(true);
    void pickSkillMarkdown(offline).then((preview) => {
      if (preview) {
        setCandidates([]);
        setSkill(preview);
      }
    }).catch((failure) => showToast(failure instanceof Error ? failure.message : 'Could not read this Markdown file.', 'error'))
      .finally(() => setPicking(false));
  }

  function back() {
    if (inspection || saving) {
      request.current?.abort();
      return false;
    }
    if (!skill && !candidates.length) return false;
    if (!skill || candidates.length < 2) setCandidates([]);
    setSkill(undefined);
    return true;
  }

  return (
    <Overlay kind="sheet" scrollableSheet keyboardAware onClose={onClose} onBack={back} preventDismiss={saving || picking}
      backKeepsSheetOpen={!inspection && (!!skill || candidates.length > 0)}
      sheetHeader={(close) => <SheetHeader title={skill ? 'Review skill' : 'Import a skill'} closeLabel="Close skill import"
        onClose={() => { request.current?.abort(); close(); }} closeDisabled={saving || picking} />}>
      {(close) => skill ? (
        <SkillBody key={skill.name} skill={skill}>
          <View style={styles.buttons}>
            <Pill label="Back" disabled={saving} onPress={back} />
            <Pill label={saving ? 'Saving…' : existing ? 'Update skill' : 'Install skill'} accent disabled={saving || !!sourceConflict}
              onPress={() => { void install(skill, () => close()); }} />
          </View>
        </SkillBody>
      ) : (
        <ScrollView style={styles.list} contentContainerStyle={[styles.content, { paddingBottom: bottom + 18 }]}
          keyboardShouldPersistTaps="handled" {...sheetScrollIndicators}>
          <Label muted>Paste a public GitHub repository, folder, or SKILL.md link.</Label>
          <TextInput accessibilityLabel="GitHub skill link" placeholder="https://github.com/owner/repository"
            placeholderTextColor={colors.muted} value={link} onChangeText={(value) => { setLink(value); setCandidates([]); }}
            autoCorrect={false} autoCapitalize="none" keyboardType="url" editable={!inspection}
            style={[styles.input, interfaceType(preferences.interfaceFont), { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]} />
          <View style={styles.buttons}>
            <Pill label={inspection ? 'Inspecting GitHub…' : 'Inspect link'} accent disabled={inspection || picking || !link.trim()} onPress={() => { void inspect(); }} />
            <Pill label="Import Markdown" disabled={inspection || picking} onPress={chooseMarkdown} />
          </View>
          {offline && <Notice icon="offline">{skillOfflineMessage}</Notice>}
          {candidates.length > 1 && <>
            <Label kind="strong">Choose a skill to review</Label>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              {candidates.map((candidate, index) => (
                <Row key={candidate.path} label={candidate.path} divider={index < candidates.length - 1}
                  onPress={() => { if (!inspection) void inspect(candidate); }} />
              ))}
            </View>
          </>}
        </ScrollView>
      )}
    </Overlay>
  );
}

function SkillBody({ skill, children }: PropsWithChildren<{ skill: Skill }>) {
  const { colors } = useLumen();
  const bottom = useSheetBottomInset();
  return (
    <>
      <ScrollView style={styles.list} contentContainerStyle={styles.content} {...sheetScrollIndicators}>
        <Label kind="strong" accessibilityRole="header">/{skill.name}</Label>
        <Label>{skill.description}</Label>
        {!!skill.source && <Label kind="small" muted selectable>{skill.source}</Label>}
        <Label kind="small" muted>Ask for this skill in chat or use /{skill.name} before your message.</Label>
        <View style={[styles.instructions, { backgroundColor: colors.card }]}><Label selectable>{skill.instructions}</Label></View>
      </ScrollView>
      <View style={[styles.content, { paddingBottom: bottom + 18 }]}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, minHeight: 0 },
  card: { borderRadius: 16, overflow: 'hidden' },
  content: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, minHeight: 46 },
  instructions: { borderRadius: 14, padding: 12 },
});
