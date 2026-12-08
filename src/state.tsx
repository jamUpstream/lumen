import * as Haptics from 'expo-haptics';
import { useNetworkState } from 'expo-network';
import { createContext, type PropsWithChildren, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, useColorScheme } from 'react-native';
import { onlineProviderNames, providerForModel, type OnlineModel, type OnlineProvider } from './groq';
import type { ChatSummary, SummaryRoute } from './chat-compaction';
import type { GroqCooldown } from './groq-errors';
import { clearChatDrafts, readLastDraftThread, writeChatDraft } from './chat-drafts';
import { deleteAttachment } from './attachments';
import { readImageCredentials, type ImageChoice, type ImageConnection, type ImageJob } from './cloudflare-images';
import { persistOnlineKey, readOnlineKey } from './online-key';
import type { GroqUsage } from './groq-stream';
import { clearLocalData, deleteMemoryFile, readHistory, readMemoryFiles, readPreferences, saveMemoryFile, writeHistory, writePreferences } from './local-data';
import { modelInUse } from './local-inference';
import { type ModelActivity, modelActivityLimit } from './model-activity';
import { canRemember, changeMemoryFile, conversationMemory, conversationMemoryPrefix, conversationMemoryTurns, findMemory,
  memoryChangeRequest, newMemoryFile, rememberFacts, savedMemoryActivity, shouldArchiveConversation, type MemoryFile } from './memory';
import type { ChatAttachment } from './media';
import { clearMedia } from './media-storage';
import { offlineModels, type LocalChatModel } from './models';
import { requestReplyAlerts } from './model-alerts';
import { projectDraftKey, projectIdFromDraftKey, type ChatWorkspace, type Project } from './projects';
import { takeDetachedReplyThread, waitForBackgroundReply } from './reply-background';
import { type ReplyStep, stopReplySteps } from './reply-work';
import type { Skill } from './skills';
import { type Accent, type InterfaceFont, palette, type ReasoningEffort, type ResponseFont, type RoutingMode, type ThemeMode } from './theme';
import { useOfflineModels } from './use-offline-models';
import { useToast } from './toast-state';

export const fallbackName = 'Captain No Name';

const defaults = {
  onboarded: false,
  name: '',
  fullName: '',
  avatarFile: '',
  responseInstructions: '',
  theme: 'Dark' as ThemeMode,
  interfaceFont: 'Default' as InterfaceFont,
  responseFont: 'Match interface' as ResponseFont,
  accent: 'Indigo' as Accent,
  mode: 'Auto' as RoutingMode,
  reasoningEffort: 'Medium' as ReasoningEffort,
  haptics: true,
  generateMemory: true,
  manuallyManagedMemoryIds: [] as string[],
  voiceId: '',
  voiceRate: 1,
  geminiVoiceInput: false,
  wifiOnlyDownloads: true,
  modelDownloadAlerts: false,
  replyAlerts: false,
  replyAlertsOfferedAt: 0,
  skills: [] as Skill[],
  imageJobs: [] as ImageJob[],
  imageModel: 'Auto' as ImageChoice,
  modelActivity: [] as ModelActivity[],
};

export type Preferences = typeof defaults;
export type Model = 'Auto' | OnlineModel | LocalChatModel;

export type Turn = {
  id: string;
  prompt: string;
  sentAt?: number;
  answer?: string;
  answeredAt?: number;
  model: Model;
  skillName?: string;
  skillAutomatic?: boolean;
  stopped?: boolean;
  failed?: boolean;
  generating?: boolean;
  source?: OnlineProvider | 'memory' | 'local';
  providerModelId?: string;
  usage?: GroqUsage;
  shortened?: boolean;
  switchedFrom?: Model;
  error?: string;
  activity?: ReplyStep[];
  memoryReviewed?: boolean;
  memorySkipped?: boolean;
  attachment?: ChatAttachment;
  imageJobId?: string;
  contextSummaries?: Partial<Record<SummaryRoute, ChatSummary>>;
};

export type Thread = { id: string; title: string; turns: Turn[]; projectId?: string; renamed?: boolean; pinnedAt?: number; unread?: boolean; updatedAt: number };

function useLumenState() {
  const showToast = useToast();
  const [preferences, setPreferences] = useState(defaults);
  const [ready, setReady] = useState(false);
  const [model, setModel] = useState<Model>('Auto');
  const network = useNetworkState();
  const networkOffline = network.isConnected === false || network.isInternetReachable === false;
  const localModels = useOfflineModels(preferences.mode === 'Offline only',
    preferences.wifiOnlyDownloads, preferences.modelDownloadAlerts);
  const [onlineKeys, setOnlineKeys] = useState<Record<OnlineProvider, string | null>>({ groq: null, openrouter: null, gemini: null });
  const [onlineStorageError, setOnlineStorageError] = useState({ groq: false, openrouter: false, gemini: false });
  const [imageConnection, setImageConnection] = useState<ImageConnection>();
  const [groqUsage, setGroqUsage] = useState<GroqUsage | null>(null);
  const [groqCooldowns] = useState(() => new Map<OnlineModel, GroqCooldown>());
  const [threads, setThreadState] = useState<Thread[]>([]);
  const [projects, setProjectState] = useState<Project[]>([]);
  const [projectDraftId, setProjectDraftId] = useState<string>();
  const [historyReady, setHistoryReady] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const [memoryFiles, setMemoryFiles] = useState<MemoryFile[]>([]);
  const [memoryReady, setMemoryReady] = useState(false);
  const [activeThread, setActiveThread] = useState<string | null>(null);
  const [privateChat, setPrivateChat] = useState(false);
  const [chatRevision, setChatRevision] = useState(0);
  const latestPreferences = useRef(defaults);
  const preferenceWrites = useRef(Promise.resolve(true));
  const onlineKeyWrites = useRef(Promise.resolve());
  const latestThreads = useRef<Thread[]>([]);
  const latestProjects = useRef<Project[]>([]);
  const savedHistory = useRef<ChatWorkspace>({ threads: [], projects: [] });
  const historyWrites = useRef(Promise.resolve(true));
  const memoryWrites = useRef(Promise.resolve());
  const latestMemory = useRef<MemoryFile[]>([]);
  const resetting = useRef(false);
  const requestingReplyAlerts = useRef(false);
  const memoryScan = useRef(false);
  const reloading = useRef(false);
  const system = useColorScheme();

  useEffect(() => {
    let active = true;
    async function readState() {
      await waitForBackgroundReply();
      return Promise.allSettled([readPreferences(), readHistory(), readMemoryFiles(), readOnlineKey('groq'),
        readOnlineKey('openrouter'), readOnlineKey('gemini'), readLastDraftThread(), readOnlineKey('cloudflare')] as const);
    }
    void readState().then(([stored, history, memory, groq, openrouter, gemini, draftThread, imageKey]) => {
      if (!active) return;
      if (stored.status === 'fulfilled') {
        if (stored.value) {
          latestPreferences.current = { ...defaults, ...stored.value };
          setPreferences(latestPreferences.current);
        }
      } else showToast('Preferences could not be opened on this device.', 'error');
      if (history.status === 'fulfilled') {
        applyHistory(history.value);
        const detachedThread = takeDetachedReplyThread();
        const draftThreadId = draftThread.status === 'fulfilled' ? draftThread.value : null;
        const projectId = projectIdFromDraftKey(draftThreadId);
        const hasThread = (id: string | null | undefined) => history.value.threads.some((thread) => thread.id === id);
        if (detachedThread && hasThread(detachedThread)) setActiveThread(detachedThread);
        else if (hasThread(draftThreadId)) setActiveThread(draftThreadId);
        else if (history.value.projects.some(({ id }) => id === projectId)) setProjectDraftId(projectId);
        else if (latestPreferences.current.replyAlerts) {
          const interrupted = history.value.threads.find((thread) => thread.turns.some((turn) => turn.generating));
          if (interrupted) setActiveThread(interrupted.id);
        }
      } else setHistoryError(true);
      if (memory.status === 'fulfilled') {
        latestMemory.current = memory.value;
        setMemoryFiles(memory.value);
        setMemoryReady(true);
      }
      setOnlineKeys({
        groq: groq.status === 'fulfilled' ? groq.value : null,
        openrouter: openrouter.status === 'fulfilled' ? openrouter.value : null,
        gemini: gemini.status === 'fulfilled' ? gemini.value : null,
      });
      setOnlineStorageError({ groq: groq.status === 'rejected', openrouter: openrouter.status === 'rejected', gemini: gemini.status === 'rejected' });
      if (imageKey.status === 'fulfilled') setImageConnection(readImageCredentials(imageKey.value));
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  const dark = preferences.theme === 'Dark' || (preferences.theme === 'System' && system === 'dark');
  const colors = useMemo(() => palette(dark, preferences.accent), [dark, preferences.accent]);

  useEffect(() => {
    if (!historyReady || !memoryReady || !preferences.generateMemory || resetting.current || memoryScan.current) return;
    if (!pendingConversationMemories().length) return;
    memoryScan.current = true;
    void queueMemoryWrite(async () => {
      try {
        for (let batch = pendingConversationMemories(); batch.length; batch = pendingConversationMemories()) {
          for (const { id, entries, turn, updatedAt } of batch) {
            if (resetting.current || !latestPreferences.current.generateMemory) return;
            if (!latestThreads.current.find((thread) => thread.id === id)?.turns.includes(turn)) continue;
            const managed = new Set(latestPreferences.current.manuallyManagedMemoryIds);
            const context = entries.slice(-4, -1).map(({ prompt }) => prompt).join('\n');
            const facts = rememberFacts(turn.prompt, latestMemory.current, context, managed, updatedAt);
            const changes = facts?.files ?? [];
            const conversationId = conversationMemoryPrefix + id;
            if (!facts && !managed.has(conversationId) && shouldArchiveConversation(entries[0].prompt, latestMemory.current)) {
              const previous = latestMemory.current.find((file) => file.id === conversationId);
              const fallback = conversationMemory(id, entries);
              if ((!previous || previous.updatedAt <= updatedAt) && previous?.content !== fallback.content) {
                changes.push({ ...fallback, updatedAt });
              }
            }
            for (const file of changes) await storeMemory(file);
            const titles = changes.map(({ title }) => title).join(' · ');
            setThreads((items) => items.map((item) => item.id !== id ? item : {
              ...item,
              turns: item.turns.map((entry) => entry !== turn ? entry : {
                ...entry, memoryReviewed: true,
                activity: titles ? [...(entry.activity ?? []), { title: savedMemoryActivity, detail: titles, status: 'done' }] : entry.activity,
              }),
            }));
          }
        }
      } finally {
        memoryScan.current = false;
      }
    }).catch(() => {
      memoryScan.current = false;
      if (!resetting.current) showToast('Could not save automatic memories. Lumen will try again.', 'error');
    });
  }, [historyReady, historyVersion, memoryReady, preferences.generateMemory]);

  function pendingConversationMemories() {
    if (resetting.current || !latestPreferences.current.generateMemory) return [];
    return latestThreads.current.flatMap(({ id, turns, updatedAt }) => {
      const entries = conversationMemoryTurns(turns);
      // Older releases archived the whole chat under its last saved step.
      const archived = entries.findLastIndex(({ turn }) => !turn.memoryReviewed
        && turn.activity?.some((step) => step.title === savedMemoryActivity && step.status === 'done'));
      const index = entries.findIndex(({ turn }, position) => position > archived && !turn.memoryReviewed);
      if (index < 0) return [];
      const turn = entries[index].turn;
      return [{ id, entries: entries.slice(0, index + 1), turn, updatedAt: turn.sentAt ?? turn.answeredAt ?? updatedAt }];
    }).sort((a, b) => a.updatedAt - b.updatedAt);
  }

  function applyHistory(stored: ChatWorkspace) {
    savedHistory.current = stored;
    const recovered = stored.threads.map((thread) => thread.turns.some((turn) => turn.generating)
      ? { ...thread, turns: thread.turns.map((turn) => turn.generating
        ? { ...turn, generating: false, stopped: true, activity: stopReplySteps(turn.activity) } : turn) }
      : thread);
    latestThreads.current = recovered;
    latestProjects.current = stored.projects;
    setThreadState(recovered);
    setProjectState(stored.projects);
    setHistoryReady(true);
    setHistoryError(false);
    if (recovered.some((thread, index) => thread !== stored.threads[index])) void saveHistory();
  }

  function saveHistory() {
    const snapshot = { threads: latestThreads.current, projects: latestProjects.current };
    historyWrites.current = historyWrites.current.then(async () => {
      try {
        if (savedHistory.current.threads !== snapshot.threads || savedHistory.current.projects !== snapshot.projects) {
          const previous = savedHistory.current;
          await writeHistory(previous, snapshot);
          savedHistory.current = snapshot;
          if (previous.threads !== snapshot.threads && !resetting.current) setHistoryVersion((version) => version + 1);
          if (previous.projects !== snapshot.projects) {
            for (const { id } of previous.projects) {
              if (!snapshot.projects.some((project) => project.id === id)) {
                void writeChatDraft(projectDraftKey(id), { text: '', attachment: null }).catch(() => {});
              }
            }
          }
        }
        setHistoryError(false);
        return true;
      } catch {
        setHistoryError(true);
        return false;
      }
    });
    return historyWrites.current;
  }

  function setThreads(change: (current: Thread[]) => Thread[], persist = true) {
    if (resetting.current) return;
    const next = change(latestThreads.current);
    latestThreads.current = next;
    setThreadState(next);
    if (persist) return saveHistory();
  }

  function createThread(thread: Thread) {
    if (thread.projectId && !latestProjects.current.some(({ id }) => id === thread.projectId)) {
      thread = { ...thread, projectId: undefined };
    }
    return setThreads((items) => [thread, ...items]);
  }

  function retryHistory() {
    if (historyReady) {
      void saveHistory().then((saved) => {
        showToast(saved ? 'Chat history saved.' : 'Chat history could not be saved.', saved ? 'success' : 'error');
      });
    } else if (!reloading.current) {
      reloading.current = true;
      void readHistory().then((stored) => {
        applyHistory(stored);
        showToast('Chat history opened.', 'success');
      }).catch(() => {
        setHistoryError(true);
        showToast('Chat history could not be opened.', 'error');
      }).finally(() => { reloading.current = false; });
    }
  }

  function update(patch: Partial<Preferences>, errorMessage = 'Preferences could not be saved on this device.') {
    if (resetting.current) return Promise.resolve(false);
    const next = { ...latestPreferences.current, ...patch };
    latestPreferences.current = next;
    setPreferences(next);
    const write = preferenceWrites.current.then(async () => {
      try {
        await writePreferences(next);
        return true;
      } catch {
        showToast(errorMessage, 'error');
        return false;
      }
    });
    preferenceWrites.current = write;
    return write;
  }

  function recordModelActivity(entry: Omit<ModelActivity, 'durationMs'>) {
    if (resetting.current || !ready) return;
    const tokens = entry.tokens !== undefined && Number.isSafeInteger(entry.tokens) && entry.tokens >= 0 ? entry.tokens : undefined;
    const record = { ...entry, tokens, durationMs: Math.max(0, Date.now() - entry.startedAt) };
    const modelActivity = [record, ...latestPreferences.current.modelActivity].slice(0, modelActivityLimit);
    void update({ modelActivity }, 'Could not save model usage on this device.');
  }

  async function setReplyAlerts(enabled: boolean) {
    if (requestingReplyAlerts.current || resetting.current) return;
    requestingReplyAlerts.current = true;
    try {
      if (enabled && !await requestReplyAlerts()) {
        showToast('Allow Lumen’s Replies notifications in device settings.', 'error', {
          label: 'Settings', onPress: () => { void Linking.openSettings().catch(() => {}); },
        });
        return;
      }
      if (await update({ replyAlerts: enabled, replyAlertsOfferedAt: Date.now() })) {
        showToast(enabled ? 'Reply notifications enabled.' : 'Reply notifications turned off.', 'success');
      }
    } catch {
      showToast('Could not update reply notifications. Try again.', 'error');
    } finally {
      requestingReplyAlerts.current = false;
    }
  }

  function selectChat(threadId: string | null, incognito = false, projectId?: string) {
    if (threadId && !incognito && latestThreads.current.some((thread) => thread.id === threadId && thread.unread)) {
      updateThread(threadId, { unread: false });
    }
    setActiveThread(threadId);
    setProjectDraftId(!threadId && latestProjects.current.some(({ id }) => id === projectId) ? projectId : undefined);
    setPrivateChat(incognito);
    setChatRevision((current) => current + 1);
  }

  function updateThread(id: string, change: Partial<Pick<Thread, 'title' | 'renamed' | 'pinnedAt' | 'unread'>>) {
    return setThreads((items) => items.map((item) => item.id === id ? { ...item, ...change } : item));
  }

  function saveProject(project: Project, threadId?: string) {
    if (resetting.current || !historyReady
      || (threadId && !latestThreads.current.some(({ id }) => id === threadId))) return Promise.resolve(false);
    latestProjects.current = [project, ...latestProjects.current.filter(({ id }) => id !== project.id)];
    setProjectState(latestProjects.current);
    if (threadId) return moveThreadToProject(threadId, project.id) ?? Promise.resolve(false);
    return saveHistory();
  }

  function moveThreadToProject(threadId: string, projectId?: string) {
    return moveThreadsToProject([threadId], projectId);
  }

  function moveThreadsToProject(threadIds: readonly string[], projectId?: string) {
    const selected = new Set(threadIds);
    if (!latestThreads.current.some(({ id }) => selected.has(id))
      || (projectId && !latestProjects.current.some(({ id }) => id === projectId))) return;
    return setThreads((items) => items.map((thread) => selected.has(thread.id) ? { ...thread, projectId } : thread));
  }

  function deleteProject(projectId: string) {
    if (resetting.current || !historyReady) return;
    latestProjects.current = latestProjects.current.filter(({ id }) => id !== projectId);
    setProjectState(latestProjects.current);
    if (projectDraftId === projectId) setProjectDraftId(undefined);
    return setThreads((items) => items.map((thread) =>
      thread.projectId === projectId ? { ...thread, projectId: undefined } : thread));
  }

  function deleteThread(id: string) {
    return deleteThreads([id]);
  }

  function deleteThreads(ids: readonly string[]) {
    const selected = new Set(ids);
    const deleted = latestThreads.current.filter((thread) => selected.has(thread.id));
    if (!deleted.length) return;
    const saved = setThreads((items) => items.filter((item) => !selected.has(item.id)));
    if (!saved) return;
    void saved?.then((ok) => {
      if (!ok) return;
      for (const thread of deleted) {
        for (const { attachment } of thread.turns) void deleteAttachment(attachment).catch(() => {});
      }
    });
    for (const { id } of deleted) void writeChatDraft(id, { text: '', attachment: null }).catch(() => {});
    if (activeThread && selected.has(activeThread)) {
      if (privateChat) setActiveThread(null);
      else selectChat(null);
    }
    return saved;
  }

  function queueMemoryWrite(operation: () => Promise<void>) {
    if (resetting.current) return Promise.reject(new Error('Lumen is resetting.'));
    const write = memoryWrites.current.then(operation);
    memoryWrites.current = write.catch(() => {});
    return write;
  }

  async function storeMemory(file: MemoryFile) {
    await saveMemoryFile(file);
    latestMemory.current = [file, ...latestMemory.current.filter(({ id }) => id !== file.id)];
    setMemoryFiles(latestMemory.current);
  }

  async function markManuallyManaged(id: string, deleted = false) {
    if (!id.startsWith(conversationMemoryPrefix) && !deleted) return;
    const ids = latestPreferences.current.manuallyManagedMemoryIds;
    if (ids.includes(id)) return;
    if (!await update({ manuallyManagedMemoryIds: [...ids, id] }, 'Could not save your memory changes.')) {
      throw new Error('Could not update automatic memory settings.');
    }
  }

  function saveMemory(file: MemoryFile) {
    return queueMemoryWrite(async () => {
      await markManuallyManaged(file.id);
      await storeMemory(file);
    });
  }

  function deleteMemory(id: string) {
    return queueMemoryWrite(async () => {
      await removeStoredMemory(id);
    });
  }

  async function removeStoredMemory(id: string) {
    await markManuallyManaged(id, true);
    await deleteMemoryFile(id);
    latestMemory.current = latestMemory.current.filter((file) => file.id !== id);
    setMemoryFiles(latestMemory.current);
  }

  function changeMemoryFromChat(remember?: string, request?: ReturnType<typeof memoryChangeRequest>, context?: string) {
    let result: { text: string; title?: string; action?: 'saved' | 'updated' | 'deleted' } = { text: 'Could not find that memory. Use its title from Memory files.' };
    return queueMemoryWrite(async () => {
      if (!latestPreferences.current.generateMemory) return;
      if (remember) {
        if (!canRemember(remember)) {
          result = { text: 'That information wasn’t saved. Leave out credentials and private identifiers.' };
          return;
        }
        const facts = rememberFacts(remember, latestMemory.current, context);
        if (facts) {
          for (const file of facts.files) await storeMemory(file);
          result = { text: 'Saved to Memory files.', action: 'saved', title: facts.titles.join(' · ') };
        } else {
          const fallback = newMemoryFile(remember);
          const existing = findMemory(fallback.title, latestMemory.current);
          if (!existing || existing.content !== fallback.content) await storeMemory({ ...fallback, id: existing?.id ?? fallback.id });
          result = { text: 'Saved to Memory files.', action: 'saved', title: fallback.title };
        }
        return;
      }
      if (!request) return;
      const file = findMemory(request.title, latestMemory.current);
      if (!file) return;
      if (request.type === 'forget') {
        await removeStoredMemory(file.id);
        result = { text: 'Removed from Memory files.', action: 'deleted', title: file.title };
        return;
      }
      if (!canRemember(request.detail)) {
        result = { text: 'That information wasn’t saved. Leave out credentials and private identifiers.' };
        return;
      }
      const next = changeMemoryFile(file, request.detail);
      if (typeof next === 'string') { result = { text: next }; return; }
      await markManuallyManaged(file.id);
      await storeMemory(next);
      result = { text: 'Updated in Memory files.', action: 'updated', title: next.title };
    }).then(() => result);
  }

  function saveOnlineKey(provider: OnlineProvider, key: string | null) {
    const write = onlineKeyWrites.current.then(async () => {
      await persistOnlineKey(provider, key);
      for (const candidate of groqCooldowns.keys()) {
        if (providerForModel(candidate) === provider) groqCooldowns.delete(candidate);
      }
      setOnlineKeys((keys) => ({ ...keys, [provider]: key }));
      setOnlineStorageError((errors) => ({ ...errors, [provider]: false }));
      if (provider === 'groq') setGroqUsage(null);
    });
    onlineKeyWrites.current = write.catch(() => {});
    return write;
  }

  function saveImageConnection(connection?: ImageConnection) {
    const write = onlineKeyWrites.current.then(async () => {
      await persistOnlineKey('cloudflare', connection ? JSON.stringify(connection) : null);
      setImageConnection(connection);
    });
    onlineKeyWrites.current = write.catch(() => {});
    return write;
  }

  async function updateImageJobs(change: (jobs: ImageJob[]) => ImageJob[]) {
    const previous = latestPreferences.current.imageJobs;
    const imageJobs = change(previous);
    if (imageJobs === previous) return true;
    const saved = await update({ imageJobs }, 'Could not save the image gallery.');
    if (!saved && !resetting.current && latestPreferences.current.imageJobs === imageJobs) {
      latestPreferences.current = { ...latestPreferences.current, imageJobs: previous };
      setPreferences(latestPreferences.current);
    }
    return saved;
  }

  async function resetApp() {
    if (resetting.current) return;
    if (localModels.busyId || offlineModels.some(({ id }) => modelInUse(id))) {
      throw new Error('Stop the on-device reply or pause the download before resetting Lumen.');
    }
    resetting.current = true;
    setChatRevision((revision) => revision + 1);
    try {
      await Promise.all([preferenceWrites.current, historyWrites.current, memoryWrites.current]);
      for (const provider of onlineProviderNames) {
        await saveOnlineKey(provider, null);
      }
      await saveImageConnection();
      await clearChatDrafts();
      await clearMedia();
      await clearLocalData();
      latestPreferences.current = defaults;
      setPreferences(defaults);
      applyHistory({ threads: [], projects: [] });
      latestMemory.current = [];
      setMemoryFiles([]);
      setMemoryReady(true);
      setModel('Auto');
      selectChat(null);
      await localModels.load();
    } finally {
      resetting.current = false;
    }
  }

  function select() {
    if (preferences.haptics && Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => {});
    }
  }

  return {
    preferences, update, setReplyAlerts, resetApp, ready, historyReady, historyError, retryHistory, colors,
    displayName: preferences.name.trim() || preferences.fullName.trim() || fallbackName,
    model, setModel, networkOffline, select, threads, setThreads,
    activeThread, setActiveThread, privateChat, chatRevision, selectChat, updateThread, deleteThread, deleteThreads,
    projects, projectDraftId, saveProject, moveThreadToProject, moveThreadsToProject, deleteProject, createThread,
    memoryFiles, memoryReady, saveMemory, deleteMemory, changeMemoryFromChat,
    onlineKeys, saveOnlineKey, onlineStorageError, groqUsage, setGroqUsage, groqCooldowns, localModels,
    imageConnection, saveImageConnection, updateImageJobs, recordModelActivity,
  };
}

const LumenContext = createContext<ReturnType<typeof useLumenState> | null>(null);

export function LumenProvider({ children }: PropsWithChildren) {
  const value = useLumenState();
  return <LumenContext.Provider value={value}>{children}</LumenContext.Provider>;
}

export function useLumen() {
  const value = useContext(LumenContext);
  if (!value) throw new Error('LumenProvider is required.');
  return value;
}
