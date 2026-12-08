import { getNetworkStateAsync } from 'expo-network';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AppState, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AttachmentPreview } from '../src/attachment-preview';
import { copyAttachmentForChat, deleteAttachment, photoData, pickChatAttachment, type AttachmentPicker } from '../src/attachments';
import { AttachmentCard, ComposerAttachment, MediaImage } from '../src/chat-attachment';
import { ChatOverlay, type Destination } from '../src/chat-overlays';
import { ChatSearch } from '../src/chat-search';
import { maxImagePromptLength, type ImageConnection, type ImageJob, type ImageReference } from '../src/cloudflare-images';
import { type ChatSummary, clearLaterSummaries, historyBefore, latestCodeReply, localChatSummary, nextSummaryBatch, savedChatSummary, summaryPrompt, type SummaryRoute } from '../src/chat-compaction';
import { clearSentChatDraft, readChatDraft, writeChatDraft } from '../src/chat-drafts';
import { chatInstructions, projectDraftKey } from '../src/projects';
import { appendDictation, ChatVoicePanel, dictationAvailable, DictationInput, useGeminiDictationKey } from '../src/chat-voice';
import { ImageLightbox } from '../src/image-lightbox';
import { ComposerBackdrop, composerStyles, composerSurface, focusLeftComposer, useComposerField } from '../src/composer-field';
import { ConversationActions, ConversationOutline, MessageActions, type MessageKind, MessageSelection } from '../src/conversation-overlays';
import { CopyControl } from '../src/copy-control';
import { useDrawerSwipe } from '../src/drawer-swipe';
import { groqModelName, groqModelNames, isOnlineModel, isOnlineProvider, modelsForProvider, onlineErrorMessage, onlineHistory, onlineMessages, type OnlineMessage, type OnlineModel,
  type OnlineProvider, onlineProviderNames, onlineProviders, openRouterModel, providerForModel, streamOnlineReply, visionModels } from '../src/groq';
import { activeRateLimit, GroqError } from '../src/groq-errors';
import { SkillImport } from '../src/skill-library';
import { availableSkills, explicitSkill, insertSkillCommand, isSkillCommandOnly, matchRequestedSkill, promptWithSkill, requestsInterfaceDesign, requestsSkillRevision,
  type SkillImportRequest, skillImportRequest, skillPrefixAt, type SkillRange } from '../src/skills';
import { IncognitoOnlineConsent, OnlineConnectionSheet, type KeyProvider } from '../src/online-connection';
import { OnlineConsent } from '../src/online-consent';
import { completeImageJob, generatedImage, imageJobRunning, useImageJobStatus } from '../src/image-jobs';
import { useImageExport } from '../src/image-export';
import { chatImagePrompt, imageRevisionPrompt, imageRevisionTarget } from '../src/image-request';
import { WelcomeLogo } from '../src/welcome-logo';
import { addKeyboardHideListener, KeyboardViewport, useKeyboardDockOffset } from '../src/keyboard';
import { streamLocalReply } from '../src/local-inference';
import { MarkdownReply } from '../src/markdown-reply';
import { conversationMemoryPrefix, memoryChangeRequest, memoryInstructions, recalledMemory, relevantMemories, requestedMemory, savedMemoryActivity } from '../src/memory';
import { documentPrompt, newMediaId, type ChatAttachment, type ImageAttachment } from '../src/media';
import { modelPreview } from '../src/model-files';
import { canOfferReplyAlerts, replyAlertsAvailable, sendReplyAlert, type ReplyAlertKind } from '../src/model-alerts';
import { localModel, type OfflineModel, preferredInstalledModel, previewModel } from '../src/models';
import { Onboarding } from '../src/onboarding';
import { Overlay, type OverlayKind, type PopoverAnchor } from '../src/overlay';
import { ReplyActivity, ReplyActivitySheet } from '../src/reply-activity';
import { replyAlertKind, shouldOfferReplyAlerts } from '../src/reply-alert-policy';
import { isReplyAway, startBackgroundReply } from '../src/reply-background';
import { ReplyThinking } from '../src/reply-thinking';
import { createReplyReveal } from '../src/reply-reveal';
import { hasHtmlMarkup, normalizeChatReply, requestedReplyFormat } from '../src/reply-html';
import { answerWithOutline, compactingContext, contextCompacted, planLargeRequest, type ReplyStep, stopReplySteps, taskOutlinePrompt } from '../src/reply-work';
import { type Turn, useLumen } from '../src/state';
import { greeting } from '../src/theme';
import { conversationTitle, threadTitle } from '../src/thread-title';
import { ToastViewport } from '../src/toast';
import { useToast } from '../src/toast-state';
import { Action, AppBarTitle, Frame, Header, Icon, IconButton, Label, Pill, type PressBounds, Row } from '../src/ui';
import { speakReply, stopSpeaking } from '../src/voice-output';

type ChatLayer = OverlayKind | 'conversation-actions' | 'conversation-outline'
  | { kind: 'message-actions'; turn: Turn; anchor: PopoverAnchor }
  | { kind: 'incognito-online'; provider: OnlineProvider; proceed: () => void }
  | { kind: 'online-connection'; provider?: KeyProvider }
  | { kind: 'reply-activity'; turnId: string }
  | { kind: 'message-selection'; text: string };

type PendingReply = {
  id: string;
  threadId: string | null;
  update: (id: string, patch: Partial<Turn>, persist?: boolean, unread?: boolean) => Promise<boolean> | void;
  background?: ReturnType<typeof startBackgroundReply>;
  online?: { provider: OnlineProvider; key: string };
  images?: ImageConnection;
  local?: boolean;
  interrupt?: () => Partial<Turn>;
};

const chatGutter = 16;
const welcomePrompts = [
  'Ready for cooking show today?',
  'What are we making today?',
  'Got a weird question? I’m in.',
  'Shall we turn that half-formed idea into something real?',
  'Give me the messy version. We can sort it out.',
  'What rabbit hole are we going down today?',
  'Got a big idea and a tiny deadline?',
  null,
] as const;
const welcomePadding = 25;
const welcomeTitleMaxWidth = 440;

function replyProgressLabel(turn: Turn) {
  const step = turn.activity?.at(-1);
  if (step?.status === 'running') {
    if (step.title === 'Revise the code directly') return 'Revising the code…';
    if (step.title === 'Prepare task checklist') return 'Planning the task…';
  }
  return turn.switchedFrom ? `Switching to ${localModel(turn.model)?.tier ?? turn.model}…` : undefined;
}

function demonstration(prompt: string, instructions: string) {
  if (/\bmarkdown\b/i.test(prompt)) return [
    '## Markdown preview',
    'A demo of **formatted text**, lists, code, and tables.',
    '- First item\n- Second item',
    '```js\nconst greeting = "Hello, Lumen";\n```',
    '| Feature | Example |\n| --- | --- |\n| Inline code | `greeting` |\n| Emphasis | *Hello* |',
  ].join('\n\n');
  const sentences = /\b429\b|rate.limit/i.test(prompt)
    ? [
        'A 429 usually means you reached a rate limit.',
        'Check the retry-after header before trying again.',
        'If requests still hit the limit, space them out or send less context at once.',
      ]
    : [
        'The chat screen is ready.',
        'Send another message to try the composer, or use the model picker to preview a different route.',
      ];
  const lines = /\b(brief|concise|short)\b/i.test(instructions) ? sentences.slice(0, 1) : sentences;
  return /\bbullets?\b/i.test(instructions) ? lines.map((line) => '- ' + line).join('\n') : lines.join(' ');
}

export default function Chat() {
  const { chatRevision } = useLumen();
  const [welcomeOffset] = useState(() => Math.floor(Math.random() * welcomePrompts.length));
  return <ChatSession key={chatRevision} welcomePrompt={welcomePrompts[(welcomeOffset + chatRevision) % welcomePrompts.length]} />;
}

function ChatSession({ welcomePrompt }: { welcomePrompt: string | null }) {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const keyboardDockOffset = useKeyboardDockOffset(bottom);
  const reducedMotion = useReducedMotion();
  const focused = useIsFocused();
  const showToast = useToast();
  const { exportImage, exporting: exportingImage } = useImageExport();
  useImageJobStatus();
  const {
    colors, displayName, preferences, historyReady, historyError, retryHistory, model, setModel, update, setReplyAlerts, select, networkOffline,
    threads, setThreads, activeThread, setActiveThread, privateChat, selectChat, projects, projectDraftId, createThread,
    memoryFiles, memoryReady, changeMemoryFromChat,
    onlineKeys, setGroqUsage, groqCooldowns, localModels, imageConnection, updateImageJobs, recordModelActivity,
  } = useLumen();
  const thread = threads.find(({ id }) => id === activeThread);
  const project = privateChat ? undefined : projects.find(({ id }) => id === (activeThread ? thread?.projectId : projectDraftId));
  const draftId = activeThread ?? (project ? projectDraftKey(project.id) : null);
  const welcomeTitle = project?.name ?? welcomePrompt ?? `${greeting(new Date().getHours())}, ${displayName}`;
  const welcomeTitleWidth = Math.min(welcomeTitleMaxWidth, width - welcomePadding * 2);
  // Estimate room for two lines and let long text wrap at large system font sizes.
  const welcomeFontSize = Math.max(22, Math.min(32, Math.floor(welcomeTitleWidth * 4 / Array.from(welcomeTitle).length)));
  const [draft, setDraft] = useState('');
  const [draftAttachment, setDraftAttachment] = useState<ChatAttachment>();
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment>();
  const [lightboxImage, setLightboxImage] = useState<ImageAttachment>();
  const [attachmentConsent, setAttachmentConsent] = useState<{ attachment: ChatAttachment; detail: string; proceed: () => void }>();
  const attachmentBusy = useRef(false);
  const attachmentSession = useRef(true);
  const [draftSelection, setDraftSelection] = useState<SkillRange>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [skillRequest, setSkillRequest] = useState<SkillImportRequest & { insertAt: SkillRange }>();
  const [limitCardHeight, setLimitCardHeight] = useState(0);
  const [, refreshRateLimit] = useState(0);
  const draftChanges = useRef(0);
  const attachmentChanges = useRef(0);
  const [editing, setEditing] = useState<{ id: string; previousDraft: string } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerHeight, setComposerHeight] = useState(74 + bottom);
  const [viewportHeight, setViewportHeight] = useState(height);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [inputMode, setInputMode] = useState<'dictation' | 'voice' | null>(null);
  const [voiceTurnId, setVoiceTurnId] = useState<string | undefined>(undefined);
  const [readingReply, setReadingReply] = useState<string | null>(null);
  const replyPlayback = useRef<{ id: string } | null>(null);
  const [overlay, setOverlay] = useState<ChatLayer | null>(null);
  const [privateTurns, setPrivateTurns] = useState<Turn[]>([]);
  const [running, setRunning] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<PendingReply | null>(null);
  const privateOnlineConsent = useRef(new Set<OnlineProvider>());
  const latestScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const transcriptId = useId();
  const composerInput = useRef<ComponentRef<typeof TextInput>>(null);
  const followsEnd = useRef(true);
  const turnOffsets = useRef(new Map<string, number>());
  const replyOffsets = useRef(new Map<string, number>());
  const sequence = useRef(0);

  const turns = privateChat ? privateTurns : (thread?.turns ?? []);
  const started = turns.length > 0;
  const hasConversationActions = started && !privateChat && !!thread;
  const heldMessage = overlay && typeof overlay === 'object' && overlay.kind === 'message-actions' ? overlay : null;
  const shownActivity = overlay && typeof overlay === 'object' && overlay.kind === 'reply-activity'
    ? turns.find(({ id }) => id === overlay.turnId)?.activity ?? [] : [];
  const title = started ? (privateChat ? 'Incognito' : thread && threadTitle(thread)) : undefined;
  const hasText = !!draft.length;
  const skills = availableSkills(preferences.skills);
  const cursor = draftSelection ?? { start: draft.length, end: draft.length };
  const slashPrefix = !inputMode && cursor.start === cursor.end ? skillPrefixAt(draft, Math.min(cursor.end, draft.length)) : undefined;
  const slashQuery = slashPrefix?.query;
  const skillSuggestions = slashQuery === undefined ? [] : skills.filter(({ name }) => name.startsWith(slashQuery));
  const activeSkill = explicitSkill(draft, skills)?.skill;
  const suggestInstall = slashPrefix !== undefined && !draft.slice(0, slashPrefix.start).trim() && 'install'.startsWith(slashPrefix.query);
  const expanded = composerOpen || hasText || !!editing || !!draftAttachment;
  const offlineOnly = preferences.mode === 'Offline only';
  const offline = offlineOnly || networkOffline;
  const draftHistory = editing ? turns.slice(0, turns.findIndex(({ id }) => id === editing.id)) : turns;
  const imageEditDraft = chatImagePrompt(draft) === undefined && imageRevisionTarget(draft, draftHistory) !== undefined;
  const imageDraft = imageEditDraft || chatImagePrompt(draft) !== undefined;
  const retryAcrossModels = model === 'Auto' && preferences.mode === 'Auto';
  const connectedProviders = onlineProviderNames.filter((provider) => !!onlineKeys[provider]);
  const selectedOnlineModel = model === 'Auto' ? turns.findLast((turn) => !turn.imageJobId)?.model : model;
  const rateLimitModel = selectedOnlineModel && isOnlineModel(selectedOnlineModel) ? selectedOnlineModel : undefined;
  const rateLimitRoutes = retryAcrossModels ? connectedProviders.flatMap(modelsForProvider)
    : rateLimitModel && onlineKeys[providerForModel(rateLimitModel)] ? [rateLimitModel] : [];
  const rateLimit = !offline && !imageDraft ? activeRateLimit(rateLimitRoutes, groqCooldowns) : undefined;
  const showsDraftAttachment = !!draftAttachment && !editing && !inputMode;
  const inputLimit = Math.min(440, Math.max(44, viewportHeight - 118 - (rateLimit ? limitCardHeight : 0) - (showsDraftAttachment ? 98 : 0)));
  const composerField = useComposerField(composerInput, draft, expanded, inputLimit, !inputMode);
  const currentRouting = useRef({ mode: preferences.mode, offlineOnly, networkOffline, onlineKeys });
  currentRouting.current = { mode: preferences.mode, offlineOnly, networkOffline, onlineKeys };
  const alertSettings = useRef({ enabled: preferences.replyAlerts, offeredAt: preferences.replyAlertsOfferedAt, focused });
  alertSettings.current = { enabled: preferences.replyAlerts, offeredAt: preferences.replyAlertsOfferedAt, focused };
  const installed = preferredInstalledModel((id) => localModels.entries[id]?.status === 'ready');
  const floatingSurface = composerSurface(colors);
  const openDraggedDrawer = useCallback(() => setOverlay((current) => current ?? 'drawer'), []);
  const closeDraggedDrawer = useCallback(() => setOverlay((current) => current === 'drawer' ? null : current), []);
  const { gesture: sidebarSwipe, progress: drawerProgress, reveal: revealDrawer } = useDrawerSwipe({
    width, top: top + 58, bottom: height - composerHeight - 12,
    enabled: focused && (!overlay || overlay === 'drawer') && !searchOpen && !composerOpen && !editing
      && !inputMode && !attachmentConsent && !previewAttachment && !lightboxImage && !skillRequest,
    open: openDraggedDrawer, close: closeDraggedDrawer,
  });

  useEffect(() => {
    attachmentSession.current = true;
    return () => { attachmentSession.current = false; };
  }, []);

  const stopReplyReading = useCallback(() => {
    if (!replyPlayback.current) return;
    replyPlayback.current = null;
    setReadingReply(null);
    stopSpeaking();
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status !== 'active') stopReplyReading();
    });
    return () => {
      subscription.remove();
      stopReplyReading();
    };
  }, [activeThread, focused, privateChat, searchOpen, stopReplyReading]);

  useEffect(() => {
    if (!rateLimit) return;
    const timer = setTimeout(() => refreshRateLimit((value) => value + 1), Math.max(0, rateLimit.until - Date.now()) + 20);
    return () => clearTimeout(timer);
  }, [rateLimit]);

  useEffect(() => {
    if (privateChat) return;
    const version = draftChanges.current;
    const attachmentVersion = attachmentChanges.current;
    let active = true;
    void readChatDraft(draftId).then((saved) => {
      if (!active) return;
      if (version === draftChanges.current) {
        setDraft(saved.text);
        setDraftSelection(undefined);
      }
      if (attachmentVersion === attachmentChanges.current) setDraftAttachment(saved.attachment);
    }).catch(() => {});
    return () => { active = false; };
  }, [draftId, privateChat]);

  function updateDraft(text: string, caret?: number) {
    draftChanges.current++;
    setDraft(text);
    setDraftSelection(caret === undefined ? undefined : { start: caret, end: caret });
    if (!privateChat && !editing) void writeChatDraft(draftId, { text }).catch(() => {});
  }

  const leaveIncognito = useCallback(() => {
    Keyboard.dismiss();
    selectChat(activeThread, false, projectDraftId);
  }, [activeThread, projectDraftId, selectChat]);

  useFocusEffect(useCallback(() => {
    if (searchOpen || overlay === 'drawer') return;
    if (inputMode && !overlay && Platform.OS === 'web') {
      function handleEscape(event: KeyboardEvent) {
        if (event.key === 'Escape') setInputMode(null);
      }
      window.addEventListener('keydown', handleEscape);
      return () => window.removeEventListener('keydown', handleEscape);
    }
    if (Platform.OS !== 'android' || (!inputMode && !privateChat)) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (inputMode) setInputMode(null);
      else leaveIncognito();
      return true;
    });
    return () => subscription.remove();
  }, [inputMode, leaveIncognito, overlay, privateChat, searchOpen]));

  useFocusEffect(useCallback(() => {
    const subscription = addKeyboardHideListener(() => {
      // Release native focus so the next tap can reopen the keyboard.
      composerInput.current?.blur();
    });
    return () => subscription.remove();
  }, []));

  useEffect(() => () => {
    const reply = pending.current;
    if (!reply?.background?.detach()) stop();
  }, [privateChat]);

  useEffect(() => {
    const reply = pending.current;
    if ((reply?.online && (offlineOnly || reply.online.key !== onlineKeys[reply.online.provider])) ||
      (reply?.images && (offline || reply.images !== imageConnection)) ||
      (reply?.local && preferences.mode === 'Online only')) {
      stop();
    }
  }, [onlineKeys, offlineOnly, offline, preferences.mode, imageConnection]);

  useEffect(() => {
    if (modelPreview) return;
    function stopLocalReply() {
      const reply = pending.current;
      if (reply?.local) stop();
    }
    const state = AppState.addEventListener('change', (status) => {
      if (status !== 'active' && !pending.current?.background?.active) stopLocalReply();
    });
    const memory = AppState.addEventListener('memoryWarning', stopLocalReply);
    return () => { state.remove(); memory.remove(); };
  }, []);

  function go(destination: Destination) {
    if (inputMode === 'dictation') setInputMode(null);
    dismissComposer();
    router.push({ pathname: '/[screen]', params: { screen: destination } });
  }

  function openOverlay(kind: ChatLayer) {
    dismissComposer();
    if (kind === 'drawer') revealDrawer();
    else setOverlay(kind);
  }

  function openMessageActions(turn: Turn, { top, bottom, right }: PressBounds) {
    openOverlay({ kind: 'message-actions', turn,
      anchor: { top, bottom, right: Math.max(12, width - right), preferBelow: true } });
  }

  function dismissComposer() {
    composerInput.current?.blur();
    Keyboard.dismiss();
    setComposerOpen(false);
  }

  const geminiVoiceKey = useGeminiDictationKey(offline || privateChat);

  function openVoice(mode: 'dictation' | 'voice') {
    if (!dictationAvailable && !geminiVoiceKey) {
      showToast('Microphone input needs the Lumen app or Gemini transcription. You can also try your keyboard microphone.');
      return;
    }
    stopReplyReading();
    dismissComposer();
    if (mode === 'voice') setVoiceTurnId(undefined);
    setInputMode(mode);
  }

  function toggleReplyReading(turn: Turn) {
    if (!turn.answer?.trim() || turn.generating || inputMode) return;
    const previous = replyPlayback.current;
    if (previous?.id === turn.id) {
      stopReplyReading();
      return;
    }

    const playback = { id: turn.id };
    replyPlayback.current = playback;
    setReadingReply(turn.id);
    function done() {
      if (replyPlayback.current !== playback) return;
      replyPlayback.current = null;
      setReadingReply(null);
    }
    function failed(message?: string) {
      if (replyPlayback.current !== playback) return;
      stopReplyReading();
      showToast(message ?? 'Could not read this reply aloud.', 'error');
    }
    try {
      speakReply(turn.answer, preferences.voiceId, preferences.voiceRate, done, failed, {
        geminiKey: privateChat || offline ? undefined : onlineKeys.gemini ?? undefined,
        deviceFallback: true,
      });
    } catch {
      failed();
    }
  }

  function finishDictation(transcript: string, error?: string) {
    setInputMode(null);
    if (error) {
      showToast(error, 'error');
      return;
    }
    updateDraft(appendDictation(draft, transcript).slice(0, 8000));
    requestAnimationFrame(() => composerInput.current?.focus());
  }

  function changeComposerText(text: string) {
    if (Platform.OS === 'web') {
      const field = composerInput.current as unknown as HTMLTextAreaElement | null;
      updateDraft(text, field?.selectionEnd ?? text.length);
    } else {
      const caret = Math.min(text.length, Math.max(0, cursor.end + text.length - draft.length));
      updateDraft(text, caret);
    }
  }

  function insertSkill(name: string, range: SkillRange, focus = true) {
    const { text, caret } = insertSkillCommand(draft, range, name);
    if (text.length > 8000) {
      showToast('Shorten the draft before inserting a skill.', 'error');
      return;
    }
    updateDraft(text, caret);
    if (!focus) return;
    requestAnimationFrame(() => {
      const input = composerInput.current;
      input?.focus();
      if (Platform.OS === 'web') (input as unknown as HTMLTextAreaElement | null)?.setSelectionRange(caret, caret);
      else input?.setSelection(caret, caret);
    });
  }

  function stop() {
    const reply = pending.current;
    if (reply) settleReply(reply, { ...reply.interrupt?.(), stopped: true });
  }

  function beginReply(reply: PendingReply, follow: boolean) {
    pending.current = reply;
    setRunning(reply.id);
    followsEnd.current = follow;
    if (follow) setShowJumpToLatest(false);
    if (reply.threadId && alertSettings.current.enabled) {
      reply.background = startBackgroundReply(reply.id, reply.threadId, (message) => {
        if (pending.current !== reply) return;
        settleReply(reply, { ...reply.interrupt?.(), failed: true, error: message }, 'failed');
      });
    }
  }

  async function maybeOfferReplyAlerts() {
    const { enabled, focused, offeredAt } = alertSettings.current;
    const now = Date.now();
    if (!replyAlertsAvailable || enabled || !focused || !shouldOfferReplyAlerts(offeredAt, now, Math.random())) return;
    if (!await canOfferReplyAlerts() || alertSettings.current.enabled || AppState.currentState !== 'active' || !attachmentSession.current) return;
    if (!await update({ replyAlertsOfferedAt: now })) return;
    if (!alertSettings.current.enabled && alertSettings.current.focused && AppState.currentState === 'active' && attachmentSession.current) {
      showToast('Get notified when replies are ready?', 'info', { label: 'Turn on', onPress: () => { void setReplyAlerts(true); } });
    }
  }

  function settleReply(reply: PendingReply, patch: Partial<Turn>, kind?: ReplyAlertKind) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    const away = reply.background?.detached || isReplyAway();
    const saved = reply.update(reply.id, { ...patch, generating: false }, true, !!(away && kind));
    setRunning(null);
    if (patch.failed && !away) showToast(patch.error ?? 'No model could answer. Try again.', 'error');
    void Promise.resolve(saved).then(async (success) => {
      if (!success || !reply.threadId || !kind) return;
      if (away && alertSettings.current.enabled) await sendReplyAlert(reply.threadId, kind);
      else if (!away && kind !== 'failed') await maybeOfferReplyAlerts();
    }).catch(() => {}).finally(() => reply.background?.release());
  }

  function needsPrivateConsent(nextModel: Turn['model'], proceed: () => void) {
    if (!privateChat || offline || !isOnlineModel(nextModel)) return false;
    const provider = providerForModel(nextModel);
    if (privateOnlineConsent.current.has(provider) || !onlineKeys[provider]) return false;
    openOverlay({ kind: 'incognito-online', provider, proceed });
    return true;
  }

  function chooseReplyModel(text: string) {
    const preferred = connectedProviders[0];
    if (!modelPreview && retryAcrossModels && !preferred && installed) return installed.choice;
    const chosenLocal = localModel(model);
    if (networkOffline && preferences.mode === 'Auto' && installed && (!chosenLocal || localModels.entries[chosenLocal.id]?.status !== 'ready')) return installed.choice;
    const choice = previewModel(preferences.mode, networkOffline, model, text, installed?.choice);
    return model === 'Auto' && preferred && preferred !== 'groq' && isOnlineModel(choice) ? modelsForProvider(preferred)[0] : choice;
  }

  function photoRoutes() {
    if (offline) return [];
    const connected = visionModels.filter((candidate) => !!onlineKeys[providerForModel(candidate)]);
    const matching = isOnlineModel(model) && connected.find((candidate) => providerForModel(candidate) === providerForModel(model));
    return matching ? [matching] : model === 'Auto' ? connected : connected.slice(0, 1);
  }

  function confirmAttachmentSend(attachment: ChatAttachment, nextModel: Turn['model'], proceed: () => void) {
    const onlineDocument = !offline && isOnlineModel(nextModel) && !!onlineKeys[providerForModel(nextModel)];
    if (attachment.kind === 'document' && !onlineDocument) return false;
    const providers = attachment.kind === 'image' ? photoRoutes().map((candidate) => onlineProviders[providerForModel(candidate)].name).join(' or ')
      : onlineProviders[providerForModel(nextModel as OnlineModel)].name;
    const detail = attachment.kind === 'image' ? `Lumen will send this photo to ${providers} with your message.`
      : `Lumen will send ${attachment.excerpt ? 'an excerpt' : 'the extracted text'} to ${providers}${retryAcrossModels && !privateChat ? ' or an available fallback provider' : ''} with your message.`;
    dismissComposer();
    setAttachmentConsent({ attachment, detail, proceed });
    return true;
  }

  async function attachToDraft(kind: AttachmentPicker) {
    if (attachmentBusy.current || pending.current) return;
    if (editing) { showToast('Use a new message to add an attachment.', 'info'); return; }
    attachmentBusy.current = true;
    try {
      const attachment = await pickChatAttachment(kind);
      if (attachment && attachmentSession.current) await updateDraftAttachment(attachment);
    } catch (error) {
      if (attachmentSession.current) showToast(error instanceof Error ? error.message : 'Could not open that attachment.', 'error');
    } finally {
      attachmentBusy.current = false;
    }
  }

  async function updateDraftAttachment(attachment?: ChatAttachment) {
    const saved = privateChat ? attachment : (await writeChatDraft(draftId, { attachment: attachment ?? null })).attachment;
    if (!attachmentSession.current) return;
    attachmentChanges.current++;
    setDraftAttachment(saved);
  }

  async function removeDraftAttachment() {
    if (attachmentBusy.current) return;
    attachmentBusy.current = true;
    try {
      await updateDraftAttachment();
    } catch {
      showToast('Could not remove the attachment. Try again.', 'error');
    } finally {
      attachmentBusy.current = false;
    }
  }

  function newChat(isPrivate = false) {
    stop();
    Keyboard.dismiss();
    selectChat(isPrivate ? activeThread : null, isPrivate, isPrivate ? projectDraftId : undefined);
  }

  function openThread(id: string) {
    stop();
    Keyboard.dismiss();
    selectChat(id);
  }

  function scrollTranscript(offset?: number, animated = false) {
    if (Platform.OS === 'web') {
      const transcript = document.getElementById(transcriptId);
      // React Native Web replaces the scroll node's scrollTo with its own method.
      transcript?.scroll({
        top: offset ?? transcript.scrollHeight,
        behavior: animated ? 'smooth' : 'instant',
      });
    } else if (offset === undefined) {
      latestScroll.current?.scrollToEnd({ animated });
    } else {
      latestScroll.current?.scrollTo({ y: offset, animated });
    }
  }

  function jumpToLatest() {
    dismissComposer();
    const animated = Platform.OS === 'web' ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches : !reducedMotion;
    scrollTranscript(undefined, animated);
  }

  function jumpToMessage(id: string, kind: 'prompt' | 'reply') {
    const y = turnOffsets.current.get(id);
    if (y === undefined) return;
    const replyY = kind === 'reply' ? replyOffsets.current.get(id) ?? 0 : 0;
    followsEnd.current = false;
    scrollTranscript(Math.max(0, y + replyY - 12));
  }

  function changeTurn(threadId: string | null, id: string, patch: Partial<Turn>, persist = true, touch = false, unread = false) {
    const change = (items: Turn[]) => {
      const next = items.map((turn) => turn.id === id ? { ...turn, ...patch } : turn);
      return patch.prompt === undefined ? next : clearLaterSummaries(next, id);
    };
    if (threadId === null) setPrivateTurns(change);
    else return setThreads((items) => items.map((item) => {
      if (item.id !== threadId) return item;
      const turns = change(item.turns);
      return {
        ...item, turns, unread: unread || item.unread,
        title: touch && !item.renamed ? conversationTitle(turns) : item.title,
        updatedAt: touch ? Date.now() : item.updatedAt,
      };
    }), persist);
  }

  async function replyWithImage(turn: Turn, threadId: string, job: ImageJob, follow = true) {
    const controller = new AbortController();
    const update: PendingReply['update'] = (id, patch, persist, unread) => changeTurn(threadId, id, patch, persist, false, unread);
    const reply: PendingReply = { id: turn.id, threadId, update, images: !offline ? imageConnection : undefined, interrupt: () => {
      controller.abort();
      return {};
    } };
    beginReply(reply, follow);

    let patch: Partial<Turn> = {};
    let kind: ReplyAlertKind | undefined;
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 90_000);
    try {
      const saved = await updateImageJobs((jobs) => jobs.some(({ id }) => id === job.id) ? jobs : [job, ...jobs]);
      if (pending.current !== reply) return;
      if (!saved) throw new Error('Could not save this prompt in Images.');
      if (!reply.images) {
        patch = { answer: 'Image prompt queued.', answeredAt: Date.now() };
        return;
      }
      const completed = await completeImageJob(reply.images, job, controller.signal, updateImageJobs, recordModelActivity);
      if (pending.current !== reply) return;
      if (timedOut) throw new Error('Image generation timed out. Your prompt is still queued.');
      if (completed) {
        patch = { answer: 'Image generated.', answeredAt: Date.now() };
        kind = 'ready';
      }
    } catch (error) {
      if (pending.current !== reply) return;
      const message = timedOut ? 'Image generation timed out. Your prompt is still queued.'
        : error instanceof Error ? error.message : 'Image generation failed.';
      patch = { failed: true, error: message };
      kind = 'failed';
    } finally {
      clearTimeout(timeout);
      if (pending.current === reply) settleReply(reply, patch, kind);
    }
  }

  function replyFormat(turn: Turn, previous?: Turn) {
    const revisingHtml = !!previous?.answer && requestsSkillRevision(turn.prompt)
      && /\b(?:it|that|this|same|previous|existing|page|website|calculator|interface)\b/iu.test(turn.prompt)
      && hasHtmlMarkup(previous.answer);
    return requestedReplyFormat(turn.prompt, requestsInterfaceDesign(turn.prompt), revisingHtml);
  }

  function replyTo(turn: Turn, threadId: string | null, { follow = true, recordMemory = false } = {}) {
    const skill = skills.find(({ name }) => name === turn.skillName);
    const revisionRequested = requestsSkillRevision(turn.prompt);
    const skillPrompt = promptWithSkill(turn.prompt, skill);
    const modelPrompt = documentPrompt(skillPrompt, turn.attachment);
    const photo = turn.attachment?.kind === 'image' ? turn.attachment : undefined;
    const turnIndex = turns.findIndex(({ id }) => id === turn.id);
    const previous = turnIndex < 0 ? turns.at(-1) : turns[turnIndex - 1];
    const format = replyFormat(turn, previous);
    const responseInstructions = chatInstructions(preferences.responseInstructions, project);
    const instructions = [responseInstructions, format === 'html'
      ? 'Return the requested result as one self-contained fenced html block with local CSS and JavaScript where needed. Keep any explanation outside the code block.'
      : format === 'markdown' ? 'Return the requested file in a fenced markdown block.'
        : 'Answer conversational questions directly in chat using Markdown prose. Use fenced code blocks only for actual code examples, and keep explanations outside those blocks.',
      format === 'html' && requestsInterfaceDesign(turn.prompt) ? 'Build a complete responsive interface with clear alignment, readable contrast, accessible touch targets, and working controls. Use one consistent grid for related controls such as a calculator keypad. Check that the requested interactions are implemented.' : '',
    ].filter(Boolean).join('\n\n');
    let activity: ReplyStep[] = [];
    let loggedMemories = '';
    let lastCheckpoint = 0;
    let contextSummaries = turn.contextSummaries;
    const update: PendingReply['update'] = (id, patch, persist, unread) => changeTurn(threadId, id, {
      ...patch, activity: patch.stopped ? stopReplySteps(activity) : activity,
    }, persist, false, unread);
    const reveal = createReplyReveal((patch, complete) => {
      if (pending.current !== reply) return;
      if (!complete) {
        const now = Date.now();
        const checkpoint = !!reply.background?.active && !!patch.answer && now - lastCheckpoint >= 1500;
        if (checkpoint) lastCheckpoint = now;
        update(turn.id, patch, checkpoint);
        return;
      }
      settleReply(reply, patch, replyAlertKind(patch));
    });
    const reply: PendingReply = { id: turn.id, threadId, update, interrupt: () => reveal.stop() };
    beginReply(reply, follow);
    function finish(patch: Partial<Turn>) {
      if (pending.current !== reply) return;
      const answer = patch.answer && format !== 'html' ? normalizeChatReply(patch.answer) : patch.answer;
      reveal.write(answer === patch.answer ? patch : { ...patch, answer }, true);
    }

    function startStep(title: string, detail?: string, status: ReplyStep['status'] = 'running') {
      const index = activity.length;
      activity = [...activity, { title, detail, status }];
      update(turn.id, {});
      return (status: ReplyStep['status'], result?: string, finalTitle = title) => {
        if (pending.current !== reply) return;
        activity = activity.map((step, stepIndex) => stepIndex === index
          ? { ...step, title: finalTitle, status, detail: result ?? step.detail } : step);
        update(turn.id, {});
      };
    }

    function saveSummary(route: SummaryRoute, summary: ChatSummary) {
      contextSummaries = { ...contextSummaries, [route]: summary };
      update(turn.id, { contextSummaries });
    }

    function startCompaction(route: SummaryRoute, modelName: string) {
      const complete = startStep(compactingContext, modelName);
      const visibleUntil = Date.now() + 700;
      return async (summary?: ChatSummary, error?: string) => {
        const wait = visibleUntil - Date.now();
        if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
        if (pending.current !== reply) return;
        if (summary) {
          saveSummary(route, summary);
          complete('done', `Covered ${summary.through} earlier turns`, contextCompacted);
        } else complete('failed', error ?? 'Continued with available context.');
      };
    }

    const memoryQuery = turn.prompt.length < 100 && previous?.source !== 'memory'
      && (revisionRequested || /\b(?:it|that|those|same|again|continue)\b/iu.test(turn.prompt))
      ? `${turn.prompt}\n${previous?.prompt ?? ''}` : turn.prompt;
    function memoryForRequest(budget: number, route: SummaryRoute) {
      if (threadId === null || !memoryReady || !preferences.generateMemory) return '';
      const memories = relevantMemories(memoryQuery, memoryFiles, budget, { currentMemoryId: conversationMemoryPrefix + threadId, route });
      const titles = memories.map(({ title }) => title).join(' · ');
      if (titles && titles !== loggedMemories) startStep('Loaded saved memory', titles, 'done');
      loggedMemories = titles;
      return memoryInstructions(memories);
    }

    function streamPreview(answer: string, source?: Turn['source'], route?: Partial<Turn>) {
      if (pending.current !== reply) return;
      let length = 0;
      function advance() {
        const firstChunk = length === 0;
        length = Math.min(length + 12, answer.length);
        const patch = { ...route, answer: answer.slice(0, length), source, ...(firstChunk && { answeredAt: Date.now() }) };
        if (length < answer.length) {
          reveal.write(patch);
          timer.current = setTimeout(advance, 38);
        } else {
          finish(patch);
        }
      }
      timer.current = setTimeout(advance, reveal.remaining());
    }

    const memory = !turn.attachment && threadId !== null && recordMemory && preferences.generateMemory ? requestedMemory(turn.prompt) : undefined;
    const change = !turn.attachment && threadId !== null && recordMemory && preferences.generateMemory ? memoryChangeRequest(turn.prompt, memoryFiles) : undefined;
    if (memory || change) {
      if (!memoryReady) {
        showToast('Could not open Memory files.', 'error');
        streamPreview('I couldn’t open Memory files.', 'memory');
      }
      else {
        const saved = startStep('Change memory', change?.title);
        void changeMemoryFromChat(memory, change, previous?.prompt).then(({ text, title, action }) => {
          const label = action === 'deleted' ? 'Deleted memory' : action === 'updated' ? 'Updated memory' : savedMemoryActivity;
          showToast(text, action ? 'success' : 'error');
          saved(action ? 'done' : 'failed', title, action ? label : 'Change memory');
          streamPreview(text, 'memory');
        }, () => {
          showToast('Could not save the memory. Try again.', 'error');
          saved('failed');
          streamPreview('I couldn’t save that memory. Try again.', 'memory');
        });
      }
      return;
    }
    const recall = !turn.attachment && threadId !== null && preferences.generateMemory && recalledMemory(turn.prompt, memoryFiles);
    if (recall) {
      if (memoryReady) startStep('Checked Memory files', undefined, 'done');
      else showToast('Could not open Memory files.', 'error');
      streamPreview(memoryReady ? recall : 'I couldn’t open Memory files.', 'memory');
      return;
    }
    const provider = isOnlineModel(turn.model) ? providerForModel(turn.model) : 'groq';
    const key = onlineKeys[provider];
    const providerName = onlineProviders[provider].name;
    if (!photo && ((preferences.mode === 'Online only' && (offline || !key)) || (provider !== 'groq' && !key))) {
      finish({ source: provider, failed: true, error: offline ? 'Online only needs an internet connection.' : `Add an API key in ${providerName} connection to use this model.` });
      return;
    }
    const automatic = retryAcrossModels;
    function beginAttempt(nextModel: Turn['model'], source?: Turn['source']) {
      if (nextModel !== turn.model) reveal.restart();
      const snapshot: Partial<Turn> = {
        model: nextModel, source, answer: undefined, answeredAt: undefined,
        providerModelId: undefined, usage: undefined, shortened: undefined,
        switchedFrom: nextModel === turn.model ? undefined : turn.model,
      };
      update(turn.id, snapshot, false);
      return snapshot;
    }

    function runLocal(onDevice: OfflineModel) {
      reply.online = undefined;
      reply.interrupt = () => reveal.stop();
      if (modelPreview) {
        if (turn.attachment) {
          finish({ failed: true, error: 'On-device inference runs in the Lumen Android app.' });
          return;
        }
        const snapshot = beginAttempt(onDevice.choice);
        streamPreview(demonstration(turn.prompt, responseInstructions), undefined, {
          model: snapshot.model, switchedFrom: snapshot.switchedFrom,
        });
        return;
      }
      const snapshot = beginAttempt(onDevice.choice, 'local');
      if (localModels.entries[onDevice.id]?.status !== 'ready') {
        finish({ ...snapshot, failed: true, error: 'Install ' + onDevice.tier + ' in Offline models, then try again.' });
        return;
      }
      const controller = new AbortController();
      const memory = memoryForRequest(420, 'local');
      let completed: ReturnType<typeof startStep> | undefined;
      let compacted: ReturnType<typeof startCompaction> | undefined;
      let lastPaint = 0;
      const startedAt = Date.now();
      reply.local = true;
      reply.interrupt = () => { controller.abort(); return reveal.stop(snapshot); };
      void streamLocalReply(onDevice, turn, turns, instructions, controller.signal, (answer) => {
        if (pending.current !== reply) return;
        const now = Date.now();
        snapshot.answer = answer;
        snapshot.answeredAt ??= now;
        if (now - lastPaint >= 90) {
          lastPaint = now;
          reveal.write({ ...snapshot });
        }
      }, documentPrompt(skillPrompt, turn.attachment, 3500), memory, {
        summary: localChatSummary(historyBefore(turn, turns), savedChatSummary(turn, turns, 'local'),
          contextSummaries?.online ?? savedChatSummary(turn, turns, 'online')),
        startSummary: () => { compacted = startCompaction('local', onDevice.tier); },
        finishSummary: async (summary) => {
          await compacted?.(summary);
          compacted = undefined;
        },
        startAnswer: () => { completed = startStep('Generate on device', onDevice.tier); },
      }).then(() => {
        if (threadId !== null) recordModelActivity({ provider: 'local', model: onDevice.choice, kind: 'reply',
          startedAt, status: controller.signal.aborted ? 'stopped' : 'completed' });
        completed?.('done');
        finish(snapshot);
      }, async (error) => {
        if (threadId !== null) recordModelActivity({ provider: 'local', model: onDevice.choice, kind: 'reply',
          startedAt, status: controller.signal.aborted ? 'stopped' : 'failed' });
        const message = error instanceof Error ? error.message : 'The on-device reply failed. Try again.';
        await compacted?.(undefined, message);
        completed?.('failed', message);
        finish({ ...snapshot, failed: true, error: message });
      });
    }

    const onDevice = localModel(turn.model);
    if (!photo && onDevice) {
      runLocal(onDevice);
      return;
    }
    if (!photo && (offline || !key || !isOnlineModel(turn.model))) {
      if (turn.attachment) {
        finish({ failed: true, error: 'Connect an online provider or select an installed model to ask about this document.' });
        return;
      }
      streamPreview(demonstration(turn.prompt, responseInstructions));
      return;
    }

    async function attemptOnline(nextModel: OnlineModel, key: string, firstTokenWait: number, messages: OnlineMessage[],
      preparation?: 'checklist' | 'summary', revisionSkill?: string) {
      const provider = providerForModel(nextModel);
      const providerName = onlineProviders[provider].name;
      const snapshot = beginAttempt(nextModel, provider);
      const controller = new AbortController();
      const startedAt = Date.now();
      let outcome: 'completed' | 'failed' | 'stopped' = 'failed';
      let lastPaint = 0;
      let listening = true;
      let idleTimer: ReturnType<typeof setTimeout>;
      let timeoutReply: (error: GroqError) => void = () => {};
      const timeout = new Promise<never>((_resolve, reject) => { timeoutReply = reject; });
      function stopListening() {
        listening = false;
        clearTimeout(idleTimer);
      }
      function resetIdleTimeout() {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          stopListening();
          timeoutReply(new GroqError(`${providerName} took too long to respond. Try again.`, 'alternate', 10_000));
          controller.abort();
        }, snapshot.answer ? 45_000 : firstTokenWait);
      }
      reply.interrupt = () => {
        stopListening();
        timeoutReply(new GroqError('Reply stopped.'));
        controller.abort();
        return reveal.stop(preparation ? {} : snapshot);
      };
      resetIdleTimeout();
      try {
        await Promise.race([timeout, streamOnlineReply(key, nextModel, messages, controller.signal,
          ({ text, modelId, usage, shortened }) => {
            if (!listening || pending.current !== reply) return;
            snapshot.providerModelId = modelId;
            snapshot.usage = usage;
            if (shortened) snapshot.shortened = true;
            if (!text) return;
            const now = Date.now();
            snapshot.answer = (snapshot.answer ?? '') + text;
            if (preparation) return;
            snapshot.answeredAt ??= now;
            resetIdleTimeout();
            if (revisionSkill && (snapshot.answer.length < 48 || isSkillCommandOnly(snapshot.answer, revisionSkill))) return;
            if (now - lastPaint >= 90) {
              lastPaint = now;
              reveal.write({ ...snapshot });
            }
          }, preparation ? 'Low' : preferences.reasoningEffort, preparation === 'summary' ? 768 : preparation === 'checklist' ? 512 : undefined,
        )]);
        outcome = 'completed';
        return { snapshot };
      } catch (error) {
        if (controller.signal.aborted && (pending.current !== reply || (error instanceof Error && error.message === 'Reply stopped.'))) outcome = 'stopped';
        return { snapshot, error: error instanceof GroqError ? error : new GroqError(onlineErrorMessage(error, provider)) };
      } finally {
        stopListening();
        if (threadId !== null) {
          const resolved = snapshot.providerModelId;
          const modelUsed = provider === 'openrouter' && resolved && resolved !== 'openrouter/free' ? resolved : nextModel;
          recordModelActivity({ provider, model: modelUsed, kind: preparation === 'summary' ? 'context' : preparation === 'checklist' ? 'plan' : 'reply',
            status: outcome, startedAt, tokens: snapshot.usage?.totalTokens });
        }
      }
    }

    async function runPhoto(image: ImageAttachment) {
      let failure: Partial<Turn> = { error: 'No connected vision model could answer this photo.' };
      try {
        const network = await getNetworkStateAsync().catch(() => undefined);
        if (pending.current !== reply) return;
        if (currentRouting.current.offlineOnly || network?.isConnected === false || network?.isInternetReachable === false) {
          finish({ failed: true, error: 'Connect to the internet to ask about this photo.' });
          return;
        }
        const data = await photoData(image);
        if (pending.current !== reply) return;
        const history = onlineMessages(turn, turns, instructions, modelPrompt, memoryForRequest(1600, 'online'));
        const messages: OnlineMessage[] = [...history.slice(0, -1), { role: 'user', content: [
          { type: 'text', text: modelPrompt }, { type: 'image_url', image_url: { url: data } },
        ] }];
        const deadline = Date.now() + 60_000;
        for (const candidate of photoRoutes()) {
          const provider = providerForModel(candidate);
          const key = currentRouting.current.onlineKeys[provider];
          if (!key || (privateChat && !privateOnlineConsent.current.has(provider))) continue;
          const cooldown = groqCooldowns.get(candidate);
          if (cooldown && cooldown.until > Date.now()) continue;
          const wait = Math.min(24_000, deadline - Date.now());
          if (wait <= 1000 || pending.current !== reply || currentRouting.current.offlineOnly || currentRouting.current.networkOffline) break;
          reply.online = { provider, key };
          const complete = startStep('Analyze photo', `${onlineProviders[provider].name} · ${candidate}`);
          const { snapshot, error } = await attemptOnline(candidate, key, wait, messages);
          if (pending.current !== reply) return;
          if (!error) {
            complete('done');
            if (provider === 'groq' && threadId !== null && snapshot.usage) setGroqUsage(snapshot.usage);
            finish(snapshot);
            return;
          }
          complete('failed', error.message);
          if (error.cooldownMs > 0) groqCooldowns.set(candidate, { until: Date.now() + error.cooldownMs, rateLimit: error.rateLimit });
          failure = { ...snapshot, error: error.message };
          if (!error.recovery) break;
        }
      } catch (error) {
        failure = { error: error instanceof Error ? error.message : 'Could not open the attached photo.' };
      }
      finish({ ...failure, failed: true });
    }

    const usedProviders = new Set<OnlineProvider>();
    const onlineDeadline = Date.now() + 75_000;
    let summary = savedChatSummary(turn, turns, 'online');
    async function runOnline(initial: OnlineModel, key: string): Promise<void> {
      const provider = providerForModel(initial);
      const providerName = onlineProviders[provider].name;
      usedProviders.add(provider);
      reply.online = { provider, key };
      function stillOnline() {
        return pending.current === reply && !currentRouting.current.offlineOnly && currentRouting.current.onlineKeys[provider] === key;
      }
      function maySwitch() {
        return automatic && currentRouting.current.mode === 'Auto';
      }
      function lostConnection() {
        return currentRouting.current.mode === 'Auto' && currentRouting.current.networkOffline;
      }
      const network = await getNetworkStateAsync().catch(() => undefined);
      if (!stillOnline()) return;
      if (network?.isConnected === false || network?.isInternetReachable === false) {
        if (currentRouting.current.mode === 'Auto' && installed) runLocal(installed);
        else finish({ source: provider, failed: true, error: `Connect to the internet to use ${providerName}.` });
        return;
      }
      const other: OnlineModel = initial === 'GPT-OSS 20B' ? 'GPT-OSS 120B' : 'GPT-OSS 20B';
      const primaryRoutes = [initial, other];
      const remainingRoutes = groqModelNames.filter((candidate) => !primaryRoutes.includes(candidate));
      const largeRequest = !turn.attachment && planLargeRequest(turn.prompt);
      const retryRouter = largeRequest && provider === 'openrouter';
      const candidates = automatic && provider === 'groq' ? [...primaryRoutes, ...remainingRoutes] : retryRouter ? [initial, initial] : [initial];
      const deadline = Math.min(onlineDeadline, Date.now() + (usedProviders.size > 1 ? 25_000 : largeRequest ? 55_000 : 50_000));
      const before = historyBefore(turn, turns);
      const revisionSkill = revisionRequested || (skill?.name === 'impeccable' && requestsInterfaceDesign(turn.prompt)) ? skill?.name : undefined;
      const revision = revisionRequested ? latestCodeReply(before, 'online') : undefined;
      let lastFailure: Partial<Turn> = { source: provider, error: `${providerName} is temporarily unavailable. Try again later.` };
      let attempted = false;
      let triedSummary = false;
      let summaryAttempts = 0;
      let retriedSkillReply = false;
      let planned = false;
      let outline = '';
      const memory = memoryForRequest(1600, 'online');
      for (const [index, candidate] of candidates.entries()) {
        if (lostConnection()) break;
        const routerRetry = retryRouter && index === 1;
        if (routerRetry && !attempted) break;
        if (provider === 'groq' && !primaryRoutes.includes(candidate) && !activeRateLimit(primaryRoutes, groqCooldowns)) break;
        const cooldown = groqCooldowns.get(candidate)?.until ?? 0;
        const now = Date.now();
        if (!routerRetry && cooldown > now) {
          if (!attempted) {
            const seconds = Math.ceil((cooldown - now) / 1000);
            lastFailure = { source: provider, error: `${candidate} is on cooldown. Try again in ${seconds} seconds.` };
          }
          continue;
        }
        const remaining = deadline - now;
        if ((automatic || retryRouter) && remaining <= 1000) break;
        attempted = true;
        const route = `${providerName} · ${candidate}`;
        const messages = (prompt: string) => onlineMessages(turn, turns, instructions, prompt, memory, summary, revision);
        let preparationError: GroqError | undefined;
        if (!triedSummary) {
          triedSummary = true;
          const oldest = onlineHistory(turn, before, modelPrompt, memory, summary)[0]?.index ?? before.length;
          const keepFrom = onlineHistory(turn, before, modelPrompt, memory, summary, 8)[0]?.index ?? before.length;
          const batch = nextSummaryBatch(before, 'online', summary, oldest, keepFrom, 8000);
          if (batch) {
            summaryAttempts++;
            const completeSummary = startCompaction('online', route);
            const result = await attemptOnline(candidate, key, 12_000,
              [{ role: 'user', content: summaryPrompt(batch.earlier, summary, 180) }], 'summary');
            if (!stillOnline()) return;
            const text = result.snapshot.answer?.trim().slice(0, 1400);
            if (result.error || result.snapshot.shortened || !text) {
              await completeSummary(undefined, result.error?.message);
              if (result.error?.rateLimit && maySwitch() && summaryAttempts < 2) triedSummary = false;
              if (result.error?.rateLimit || result.error?.recovery === 'offline') preparationError = result.error;
            } else {
              summary = { through: batch.through, turnId: batch.turnId, text };
              await completeSummary(summary);
            }
            if (!stillOnline()) return;
          }
        }
        if (!preparationError && largeRequest && !planned) {
          planned = true;
          const completePlan = startStep('Prepare task checklist', route);
          const plan = await attemptOnline(candidate, key, 10_000, messages(taskOutlinePrompt(modelPrompt)), 'checklist');
          if (!stillOnline()) return;
          if (plan.error) {
            completePlan('failed', plan.error.message);
            preparationError = plan.error;
          } else if (plan.snapshot.shortened) {
            completePlan('failed', 'The checklist reached its output limit.');
          } else {
            outline = plan.snapshot.answer ?? '';
            completePlan('done');
          }
        }
        if (preparationError && (!preparationError.recovery || preparationError.rateLimit || preparationError.recovery === 'offline')) {
          if (preparationError.cooldownMs > 0) groqCooldowns.set(candidate, { until: Date.now() + preparationError.cooldownMs, rateLimit: preparationError.rateLimit });
          lastFailure = { model: candidate, source: provider, error: preparationError.message };
          if (lostConnection()) break;
          if (!preparationError.recovery || !maySwitch()) {
            finish({ ...lastFailure, failed: true });
            return;
          }
          if (provider === 'openrouter' || preparationError.recovery === 'offline') break;
          continue;
        }
        const firstTokenWait = automatic || retryRouter ? Math.min(25_000, deadline - Date.now()) : 45_000;
        if (firstTokenWait <= 1000) break;
        let completeAnswer = startStep(routerRetry ? 'Retry online reply' : 'Generate reply', route);
        const prompt = outline ? answerWithOutline(modelPrompt, outline) : modelPrompt;
        let { snapshot, error } = await attemptOnline(candidate, key, firstTokenWait, messages(prompt), undefined, revisionSkill);
        if (!stillOnline()) return;
        const retryWait = Math.min(18_000, deadline - Date.now());
        if (!error && revisionSkill && isSkillCommandOnly(snapshot.answer ?? '', revisionSkill) && !retriedSkillReply && retryWait > 1000) {
          retriedSkillReply = true;
          completeAnswer('failed', 'The model returned a command instead of updated code.');
          reveal.restart();
          completeAnswer = startStep('Revise the code directly', route);
          const direct = revisionRequested
            ? 'Return the complete revised code from the previous implementation in this chat. Apply the design changes directly and preserve the existing functionality. If the source is unavailable, ask the user to paste it.'
            : 'Build the requested interface directly and return the complete working implementation in a fenced code block.';
          const correction = `${prompt}\n\n${direct} Do not return a CLI command or instructions for running the skill.`;
          ({ snapshot, error } = await attemptOnline(candidate, key, retryWait, messages(correction), undefined, revisionSkill));
          if (!stillOnline()) return;
        }
        if (revisionSkill && isSkillCommandOnly(snapshot.answer ?? '', revisionSkill)) {
          snapshot.answer = undefined;
          error ??= new GroqError('The model returned a command instead of updated code. Try again.');
        }
        if (provider === 'groq' && threadId !== null && snapshot.usage) setGroqUsage(snapshot.usage);
        if (!error) {
          groqCooldowns.delete(candidate);
          const resolved = snapshot.providerModelId;
          completeAnswer('done', resolved && resolved !== 'openrouter/free' ? `${providerName} · ${provider === 'groq' ? groqModelName(resolved) : resolved}` : route);
          finish(snapshot);
          return;
        }
        completeAnswer('failed', error.message);
        if (error.cooldownMs > 0) groqCooldowns.set(candidate, { until: Date.now() + error.cooldownMs, rateLimit: error.rateLimit });
        lastFailure = { ...snapshot, error: error.message };
        if (lostConnection()) break;
        if (retryRouter && !routerRetry && error.recovery === 'alternate' && !error.rateLimit && !snapshot.answer?.trim()) continue;
        if (!maySwitch() || !error.recovery) {
          finish({ ...lastFailure, failed: true });
          return;
        }
        if (provider === 'openrouter' || error.recovery === 'offline') break;
      }
      const nextProvider = maySwitch() && !currentRouting.current.networkOffline && !lastFailure.answer?.trim() && onlineDeadline - Date.now() > 1000
        ? onlineProviderNames.find((candidate) => !usedProviders.has(candidate) && currentRouting.current.onlineKeys[candidate]
          && (!privateChat || privateOnlineConsent.current.has(candidate))) : undefined;
      const nextKey = nextProvider && currentRouting.current.onlineKeys[nextProvider];
      if (nextProvider && nextKey) await runOnline(modelsForProvider(nextProvider)[0], nextKey);
      else if (installed && (maySwitch() || lostConnection())) runLocal(installed);
      else finish({ ...lastFailure, failed: true });
    }
    if (photo) void runPhoto(photo);
    else if (key && isOnlineModel(turn.model)) void runOnline(turn.model, key);
  }

  function startEdit(turn: Turn) {
    if (pending.current) return;
    setEditing({ id: turn.id, previousDraft: editing?.previousDraft ?? draft });
    setInputMode(null);
    draftChanges.current++;
    const skill = skills.find(({ name }) => name === turn.skillName);
    const command = skill && !turn.skillAutomatic ? `/${skill.name} ` : '';
    setDraft(command.length + turn.prompt.length <= 8000 && !explicitSkill(turn.prompt, skills) ? command + turn.prompt : turn.prompt);
    setDraftSelection(undefined);
    requestAnimationFrame(() => composerInput.current?.focus());
  }

  function cancelEdit() {
    if (!editing) return;
    setDraft(editing.previousDraft);
    setDraftSelection(undefined);
    setEditing(null);
  }

  function send() {
    sendMessage();
  }

  function prepareImageJob(prompt: string, attachment?: ChatAttachment, existing?: ImageJob, reference = existing?.reference): ImageJob | undefined {
    if (privateChat) { showToast('Generate images from a regular chat to save them in Images.', 'info'); return; }
    if (attachment) { showToast('Describe the image in text. This image generator uses text prompts.', 'info'); return; }
    if (prompt.length > maxImagePromptLength) { showToast(`Shorten the image prompt to ${maxImagePromptLength} characters.`, 'error'); return; }
    if (!offline && !imageConnection) {
      openOverlay({ kind: 'online-connection', provider: 'cloudflare' });
      return;
    }
    if (existing && !existing.output) {
      if (imageJobRunning(existing.id)) { showToast('This image is already being generated.', 'info'); return; }
      return existing;
    }
    return { id: newMediaId(), prompt, choice: reference ? 'FLUX.2 Klein 4B' : preferences.imageModel, reference, createdAt: Date.now() };
  }

  function prepareImageEdit(text: string, targetId: string, attachment?: ChatAttachment) {
    const target = preferences.imageJobs.find(({ id }) => id === targetId);
    if (!target?.output) { showToast('The original image needs to be available before it can be edited.', 'info'); return; }
    const reference: ImageReference = { id: target.id, extension: target.output.extension };
    return prepareImageJob(imageRevisionPrompt(text, target.prompt, maxImagePromptLength), attachment, undefined, reference);
  }

  function regenerateImage(turn: Turn, threadId: string, job: ImageJob, prompt = turn.prompt) {
    const next: Turn = { ...turn, prompt, imageJobId: job.id, generating: true, model: 'Auto',
      answer: undefined, answeredAt: undefined, failed: false, stopped: false, error: undefined, activity: undefined,
      skillName: undefined, skillAutomatic: undefined, source: undefined, providerModelId: undefined, usage: undefined,
      shortened: undefined, switchedFrom: undefined };
    changeTurn(threadId, turn.id, next, true, prompt !== turn.prompt);
    void replyWithImage(next, threadId, job, turn.id === turns.at(-1)?.id);
  }

  function sendMessage(spokenText?: string, confirmed = false) {
    let text = (spokenText ?? draft).trim();
    const fromVoice = spokenText !== undefined;
    const edited = !fromVoice && editing && turns.find(({ id }) => id === editing.id);
    const attachment = fromVoice ? undefined : edited ? edited.attachment : draftAttachment;
    if ((!text && !attachment) || attachmentBusy.current || pending.current || (!privateChat && !historyReady)) return;
    if (attachment?.kind === 'document' && !attachment.text) {
      showToast('This PDF has no readable text. Attach a searchable PDF or a photo of the page.', 'info');
      return;
    }
    if (!text) text = attachment?.kind === 'image' ? 'What is in this photo?' : 'Summarize the attached document.';
    if (!fromVoice && editing && !edited) {
      cancelEdit();
      return;
    }
    const request = fromVoice || attachment ? undefined : skillImportRequest(text);
    if (request) {
      cancelEdit();
      dismissComposer();
      const insertAt = editing ? { start: editing.previousDraft.length, end: editing.previousDraft.length } : { start: 0, end: draft.length };
      setSkillRequest({ ...request, insertAt });
      return;
    }
    if (text === '/') return;
    const earlier = edited ? turns.slice(0, turns.indexOf(edited)) : turns;
    const imagePrompt = chatImagePrompt(text, earlier.at(-1));
    const revision = imagePrompt === undefined ? imageRevisionTarget(text, earlier) : undefined;
    if (imagePrompt !== undefined || revision) {
      const job = revision ? prepareImageEdit(text, revision, attachment) : prepareImageJob(imagePrompt ?? text, attachment);
      if (!job) return;
      if (edited && activeThread) {
        regenerateImage(edited, activeThread, job, text);
        cancelEdit();
        dismissComposer();
        select();
      } else submit({ model: 'Auto' }, job);
      return;
    }
    const invocation = text.match(/^\/([a-z0-9-]+)(?:\s+([\s\S]+))?$/i);
    const explicit = explicitSkill(text, skills)?.skill;
    let skillName = (explicit ?? matchRequestedSkill(text, skills))?.name;
    let skillAutomatic = !!skillName && !explicit;
    if (invocation) {
      const skill = skills.find(({ name }) => name === invocation[1].toLowerCase());
      if (!skill || !invocation[2]) {
        showToast(skill ? `Add a message after /${skill.name}.` : `/${invocation[1]} is not an installed skill.`, 'error');
        return;
      }
      skillName = skill.name;
      skillAutomatic = false;
      text = invocation[2];
    }
    const nextModel = attachment?.kind === 'image' ? photoRoutes()[0] : chooseReplyModel(text);
    if (!nextModel) {
      showToast(offline ? 'Photo questions need an online vision model in this build.' : 'Connect Groq, Gemini or OpenRouter to ask about a photo.', 'info');
      return;
    }
    if (attachment && !confirmed && confirmAttachmentSend(attachment, nextModel, () => sendMessage(spokenText, true))) return;
    if (needsPrivateConsent(nextModel, () => sendMessage(spokenText, confirmed))) return;
    if (edited) {
      regenerate(edited, { prompt: text, skillName, skillAutomatic }, confirmed);
      cancelEdit();
      dismissComposer();
      select();
      return;
    }

    function submit(fields: Pick<Turn, 'model' | 'skillName' | 'skillAutomatic' | 'attachment'>, imageJob?: ImageJob) {
      const sentAt = Date.now();
      const id = sentAt.toString(36) + '-' + (++sequence.current) + '-' + Math.random().toString(36).slice(2, 10);
      const turn: Turn = { ...fields, id, prompt: text, sentAt, generating: true, imageJobId: imageJob?.id,
        memorySkipped: preferences.generateMemory ? undefined : true };
      const threadId = privateChat ? null : (activeThread ?? id);

      if (privateChat) setPrivateTurns((items) => [...items, turn]);
      else {
        const saved = activeThread
          ? setThreads((items) => items.map((item) => item.id === activeThread ? { ...item, turns: [...item.turns, turn], updatedAt: sentAt } : item))
          : createThread({ id, title: conversationTitle([turn]), turns: [turn], projectId: project?.id, updatedAt: sentAt });
        if (!fromVoice && saved) void clearSentChatDraft(draftId, saved).catch(() => {});
        setActiveThread(threadId);
      }

      if (fromVoice) setVoiceTurnId(id);
      else {
        draftChanges.current++;
        attachmentChanges.current++;
        setDraft('');
        setDraftSelection(undefined);
        setDraftAttachment(undefined);
      }
      dismissComposer();
      select();
      if (imageJob && threadId) void replyWithImage(turn, threadId, imageJob);
      else replyTo(turn, threadId, { recordMemory: true });
    }

    if (privateChat || !attachment || (attachment.kind === 'document' && !attachment.pdf)) {
      submit({ model: nextModel, skillName, skillAutomatic, attachment });
      return;
    }
    attachmentBusy.current = true;
    void copyAttachmentForChat(attachment).then((savedAttachment) => {
      if (attachmentSession.current) submit({ model: nextModel, skillName, skillAutomatic, attachment: savedAttachment });
      else void deleteAttachment(savedAttachment).catch(() => {});
    }, () => showToast('Could not save the attachment. Try again.', 'error')).finally(() => { attachmentBusy.current = false; });
  }

  function regenerate(turn: Turn, edit?: { prompt: string; skillName?: string; skillAutomatic: boolean }, confirmed = false) {
    if (pending.current) return;
    const prompt = edit?.prompt ?? turn.prompt;
    const id = privateChat ? null : activeThread;
    if (!edit && id) {
      const earlier = turns.slice(0, turns.indexOf(turn));
      const existing = preferences.imageJobs.find(({ id }) => id === turn.imageJobId);
      const imagePrompt = existing?.prompt ?? chatImagePrompt(prompt, earlier.at(-1));
      const revision = imagePrompt === undefined ? imageRevisionTarget(prompt, earlier) : undefined;
      if (turn.imageJobId || imagePrompt !== undefined || revision) {
        const job = revision ? prepareImageEdit(prompt, revision, turn.attachment) : prepareImageJob(imagePrompt ?? prompt, turn.attachment, existing);
        if (job) regenerateImage(turn, id, job);
        return;
      }
    }
    const nextModel = turn.attachment?.kind === 'image' ? photoRoutes()[0] : chooseReplyModel(prompt);
    if (!nextModel) { showToast('Connect an online vision provider before trying this photo again.', 'info'); return; }
    if (turn.attachment && !confirmed && confirmAttachmentSend(turn.attachment, nextModel, () => regenerate(turn, edit, true))) return;
    if (needsPrivateConsent(nextModel, () => regenerate(turn, edit, confirmed))) return;
    if (replyPlayback.current?.id === turn.id) stopReplyReading();
    const keptSkill = !turn.skillAutomatic && skills.find(({ name }) => name === turn.skillName);
    const selected = keptSkill || explicitSkill(prompt, skills)?.skill;
    const skillName = edit ? edit.skillName : (selected || matchRequestedSkill(prompt, skills))?.name;
    const next = {
      ...turn, prompt, generating: true,
      skillName, skillAutomatic: edit ? edit.skillAutomatic : !!skillName && !selected,
      answer: undefined, answeredAt: undefined, failed: false, stopped: false,
      model: nextModel, source: undefined, providerModelId: undefined, usage: undefined, shortened: undefined,
      switchedFrom: undefined, error: undefined,
      activity: undefined, imageJobId: undefined,
    };
    changeTurn(id, turn.id, next, true, prompt !== turn.prompt);
    replyTo(next, id, { follow: turn.id === turns.at(-1)?.id });
  }

  if (!preferences.onboarded) return <Onboarding openModels={() => go('models')} />;

  if (searchOpen) return <ChatSearch expandFromIcon open={openThread} close={() => { Keyboard.dismiss(); setSearchOpen(false); }} />;

  return (
    <KeyboardViewport enabled={overlay !== 'drawer'}>
      <GestureDetector gesture={sidebarSwipe} touchAction="pan-y" userSelect="auto" enableContextMenu>
        <View collapsable={false} style={styles.fill}
          accessibilityElementsHidden={overlay === 'drawer'} importantForAccessibility={overlay === 'drawer' ? 'no-hide-descendants' : 'auto'}>
          <Frame rounded="top-outline" header={(
        <Header>
          <IconButton icon="menu" label="Open menu" onPress={() => openOverlay('drawer')} />
          {title ? <AppBarTitle>{title}</AppBarTitle> : <View style={styles.fill} />}
          <View style={styles.segment}>
            {hasConversationActions ? (
              <>
                <IconButton icon="file" label="Open conversation outline" grouped="first" onPress={() => openOverlay('conversation-outline')} />
                <IconButton icon="new" label="New chat" grouped="middle" onPress={() => newChat()} />
                <IconButton icon="more" label="Conversation actions" grouped="last" selected={overlay === 'conversation-actions'}
                  onPress={() => openOverlay('conversation-actions')} />
              </>
            ) : (
              <>
                <IconButton icon="search" label="Search chats" grouped="first" onPress={() => {
                  if (Platform.OS === 'android' && Number(Platform.Version) >= 34) {
                    go('search');
                    return;
                  }
                  dismissComposer();
                  setSearchOpen(true);
                }} />
                {privateChat
                  ? <IconButton icon="close" label="Leave incognito" grouped="last" rounded={15} onPress={leaveIncognito} />
                  : <IconButton icon="ghost" label="Incognito chat" grouped="last" onPress={() => newChat(true)} />}
              </>
            )}
          </View>
        </Header>
      )}>
        {offline && <View role="status" accessibilityLiveRegion="polite" style={[styles.connectionStatus, { borderBottomColor: colors.line }]}>
          <Icon name="offline" size={19} color={colors.muted} />
          <Label kind="small" muted style={styles.fill}>{preferences.mode === 'Online only' ? 'No internet connection'
            : modelPreview ? 'Offline preview · Demo replies' : installed ? offlineOnly && !networkOffline ? 'On-device replies' : 'Offline · On-device replies'
              : 'Offline · No downloaded model'}</Label>
          {!installed && !modelPreview && preferences.mode !== 'Online only' && <Action label="Open offline models" onPress={() => go('models')} style={styles.connectionLink}>
            <Label kind="small" style={{ color: colors.accentText }}>Models</Label>
          </Action>}
        </View>}
        {historyError && !privateChat && <View style={styles.banner}>
          <Pill label={historyReady ? 'Retry saving history' : 'Retry opening history'} onPress={retryHistory} />
        </View>}
        {started ? (
          <ScrollView
            ref={latestScroll}
            nativeID={transcriptId}
            style={styles.fill}
            onLayout={({ nativeEvent: { layout } }) => setViewportHeight(layout.height)}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: composerHeight }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              const nearEnd = contentSize.height - contentOffset.y - layoutMeasurement.height < 90;
              followsEnd.current = nearEnd;
              if (showJumpToLatest === nearEnd) setShowJumpToLatest(!nearEnd);
            }}
            scrollEventThrottle={16}
            onContentSizeChange={() => { if (followsEnd.current) scrollTranscript(); }}
          >
            <Pressable accessible={false} focusable={false} style={styles.transcript} onPress={dismissComposer}>
              {turns.map((turn, index) => {
                const job = turn.imageJobId ? preferences.imageJobs.find(({ id }) => id === turn.imageJobId) : undefined;
                const image = job && generatedImage(job);
                return (
                <View key={turn.id} style={styles.turn} onLayout={({ nativeEvent: { layout } }) => turnOffsets.current.set(turn.id, layout.y)}>
                  {!!turn.attachment && <View style={styles.attachedPrompt}>
                    <AttachmentCard attachment={turn.attachment} onOpen={() => setPreviewAttachment(turn.attachment)} />
                  </View>}
                  <View style={styles.promptRow}>
                    <IconButton icon="new" size={36} solid={false} label="Edit message" disabled={!!running}
                      onPress={() => startEdit(turn)} />
                    <Action label={'Your message: ' + turn.prompt} onPress={dismissComposer} containerStyle={styles.promptTarget} highlightColor={colors.soft}
                      onLongPress={(bounds) => openMessageActions(turn, bounds)} style={[styles.prompt, {
                        backgroundColor: heldMessage?.turn.id === turn.id ? colors.soft : colors.bubble,
                      }]}>
                      <Label>{turn.prompt}</Label>
                    </Action>
                  </View>
                  {turn.imageJobId ? (
                    <View style={styles.reply} onLayout={({ nativeEvent: { layout } }) => replyOffsets.current.set(turn.id, layout.y)}>
                      {image ? <>
                        <Action label="Open generated image" onPress={() => setLightboxImage(image)} style={styles.generatedImage}>
                          <MediaImage image={image} large />
                        </Action>
                        <View style={styles.replyFooter}>
                          <View style={styles.replyActions}>
                            <IconButton icon="image" label="View gallery" size={44} glyphSize={20} solid={false} highlight onPress={() => go('images')} />
                            <IconButton icon="refresh" label="Generate again" size={44} glyphSize={20} solid={false} highlight disabled={!!running} onPress={() => regenerate(turn)} />
                            <IconButton icon="download" label="Save image" size={44} glyphSize={20} solid={false} highlight disabled={exportingImage}
                              onPress={() => { void exportImage(image, 'save'); }} />
                          </View>
                          <Label muted kind="small" style={styles.replyMetadata}>Cloudflare · {job?.output?.model}</Label>
                        </View>
                      </> : running === turn.id || (job && imageJobRunning(job.id)) ? <ReplyThinking kind={job?.reference ? 'image-edit' : 'image'} />
                        : <>
                          <Label kind="response">{turn.failed ? turn.error ?? 'Image generation failed.' : turn.stopped ? 'Image generation stopped.'
                            : job ? 'Image prompt queued.' : 'This image is no longer in the gallery.'}</Label>
                          <View style={styles.replyActions}>
                            {job && !turn.failed && !turn.stopped
                              ? <Pill label="Send queued prompt" disabled={!!running || offline} onPress={() => regenerate(turn)} />
                              : <IconButton icon="refresh" label="Try again" size={44} glyphSize={20} solid={false} highlight
                                disabled={!!running || offline} onPress={() => regenerate(turn)} />}
                            {job && <IconButton icon="image" label="View gallery" size={44} glyphSize={20} solid={false} highlight onPress={() => go('images')} />}
                          </View>
                        </>}
                    </View>
                  ) : <>
                  {(turn.answer || !turn.failed) && (
                    <View style={styles.reply} onLayout={({ nativeEvent: { layout } }) => replyOffsets.current.set(turn.id, layout.y)}>
                      {turn.answer ? <MarkdownReply content={turn.answer} format={replyFormat(turn, turns[index - 1])}
                        streaming={turn.generating} showArtifacts={!turn.generating && !turn.failed && !turn.stopped} />
                        : turn.stopped ? <Label kind="response">Reply stopped.</Label>
                          : turn.activity?.at(-1)?.title === compactingContext && turn.activity.at(-1)?.status === 'running'
                            ? <ReplyThinking label="Compacting context…" detail="This may take a moment." />
                            : <ReplyThinking label={replyProgressLabel(turn)} />}
                    </View>
                  )}
                  {turn.failed && (
                    <>
                    {!!turn.error && <Label kind="response" muted>{turn.error}</Label>}
                    <View style={styles.replyRecovery}>
                      <IconButton icon="refresh" label="Try again" size={44} glyphSize={20} solid={false} highlight
                        disabled={!!running} onPress={() => regenerate(turn)} />
                      {turn.source === 'local' && !modelPreview && <Pill label="Offline models" onPress={() => go('models')} />}
                      {isOnlineProvider(turn.source) && !onlineKeys[turn.source] && (() => {
                        const provider = turn.source;
                        return <Pill label={`${onlineProviders[provider].name} settings`}
                          onPress={() => openOverlay({ kind: 'online-connection', provider })} />;
                      })()}
                    </View>
                    </>
                  )}
                  {!!turn.activity?.length && <ReplyActivity steps={turn.activity} onPress={() => openOverlay({ kind: 'reply-activity', turnId: turn.id })} />}
                  {(!turn.failed || turn.answer || isOnlineProvider(turn.source)) && <View style={styles.replyFooter}>
                    {running !== turn.id && (turn.answer || !turn.failed) && <View style={styles.replyActions}>
                      {!!turn.answer && <CopyControl content={turn.answer} label="Copy reply" />}
                      {!!turn.answer?.trim() && !turn.generating && <IconButton icon={readingReply === turn.id ? 'stop' : 'play'}
                        size={44} glyphSize={readingReply === turn.id ? 26 : 20} solid={false} highlight accent={readingReply === turn.id}
                        label={readingReply === turn.id ? 'Stop reading reply' : 'Read reply aloud'} disabled={!!inputMode}
                        onPress={() => toggleReplyReading(turn)} />}
                      {!turn.failed && <IconButton icon="refresh" size={44} glyphSize={20} solid={false} highlight
                        label={turn.stopped ? 'Try again' : 'Regenerate reply'} disabled={!!running} onPress={() => regenerate(turn)} />}
                    </View>}
                    <Label muted kind="small" style={styles.replyMetadata}>
                      {turn.source === 'groq' ? `Groq · ${turn.providerModelId ? groqModelName(turn.providerModelId) : turn.model}`
                        : turn.source === 'openrouter' ? `OpenRouter · ${turn.providerModelId === 'openrouter/free' ? openRouterModel : turn.providerModelId ?? openRouterModel}`
                          : turn.source === 'gemini' ? `Gemini · ${turn.model}`
                            : turn.source === 'memory' ? 'Lumen Memory' : turn.source === 'local'
                          ? `On device · ${localModel(turn.model)?.name ?? turn.model}` : `Demo reply · ${turn.model}`}
                      {turn.usage?.totalTokens !== undefined && ` · ${turn.usage.totalTokens.toLocaleString()} tokens`}
                      {turn.switchedFrom && ` · Switched from ${turn.switchedFrom}`}
                      {turn.skillName && turn.source !== 'memory' && ` · /${turn.skillName}`}
                      {turn.stopped ? ' · Stopped' : turn.shortened ? ' · Reached output limit' : ''}
                    </Label>
                  </View>}
                  </>}
                </View>
                );
              })}
            </Pressable>
          </ScrollView>
        ) : (
          <ScrollView style={styles.fill} contentContainerStyle={[styles.scrollContent, { paddingBottom: composerHeight }]}
            onLayout={({ nativeEvent: { layout } }) => setViewportHeight(layout.height)}
            keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Pressable accessible={false} focusable={false} style={styles.welcome} onPress={dismissComposer}>
              {privateChat ? (
                <>
                  <View style={[styles.privateMark, { backgroundColor: colors.soft }]}><Icon name="ghost" size={35} color={colors.accentText} /></View>
                  <View style={styles.privateIntro}>
                    <Label kind="serif" accessibilityRole="header" style={styles.privateTitle}>Incognito</Label>
                    <Label muted style={[styles.center, styles.privateCopy]}>This chat stays out of history, search, and Memory files. Lumen asks before using an online provider.</Label>
                  </View>
                  <Pill label="Privacy details" onPress={() => go('privacy')} />
                </>
              ) : (
                <>
                  <WelcomeLogo />
                  <Label kind="serif" accessibilityRole="header"
                    style={[styles.welcomeTitle, { fontSize: welcomeFontSize, lineHeight: Math.ceil(welcomeFontSize * 1.22) }]}>
                    {welcomeTitle}
                  </Label>
                  {!offline && <View style={styles.status}>
                    <Pill label="BYOK" onPress={() => openOverlay({ kind: 'online-connection' })} />
                  </View>}
                </>
              )}
            </Pressable>
          </ScrollView>
        )}
        {started && <ComposerBackdrop color={colors.panel} height={composerHeight} />}
        <Animated.View style={[composerStyles.dock, keyboardDockOffset]}
          onBlur={Platform.OS === 'web' ? (event) => { if (focusLeftComposer(event)) setComposerOpen(false); } : undefined}>
          {showJumpToLatest && (
            <Action label="Jump to latest message" onPress={jumpToLatest} containerStyle={styles.latestTarget}
              style={[styles.latestButton, floatingSurface]}>
              <Icon name="arrowDown" size={20} />
            </Action>
          )}
          <View style={[composerStyles.wrap, { paddingBottom: bottom + 10 }]}
            onLayout={({ nativeEvent: { layout } }) => setComposerHeight(layout.height)}>
            {rateLimit && !inputMode && (
              <View style={[styles.limitCard, floatingSurface, { backgroundColor: colors.card }]}
                onLayout={({ nativeEvent: { layout } }) => setLimitCardHeight(layout.height + 7)}>
                <View accessibilityLiveRegion="polite" style={styles.limitText}>
                  <Label kind="strong">Limit reached</Label>
                  <Label muted kind="small">{rateLimitRoutes.length > 1
                    ? connectedProviders.length === 1 && connectedProviders[0] === 'groq'
                      ? 'All Groq models are rate-limited.' : 'All available online models are rate-limited.'
                    : `${rateLimitRoutes[0] ?? rateLimitModel} is rate-limited.`}
                    {rateLimit.rateLimit?.retryAt ? ` Retry after ${new Date(rateLimit.rateLimit.retryAt).toLocaleTimeString(undefined, {
                      hour: 'numeric', minute: '2-digit', second: rateLimit.rateLimit.retryAt - Date.now() < 60_000 ? '2-digit' : undefined,
                    })}.`
                      : ' Try again shortly.'}
                  </Label>
                </View>
                <Pill label={installed ? 'Use offline model' : 'Browse offline models'} accent disabled={!!running} onPress={() => {
                  if (!installed) {
                    go('models');
                    return;
                  }
                  if (preferences.mode === 'Online only') void update({ mode: 'Auto' });
                  setModel(installed.choice);
                  select();
                  showToast(`Offline model selected · ${installed.choice}`, 'success');
                }} />
              </View>
            )}
            {slashPrefix && (skillSuggestions.length > 0 || suggestInstall) && (
              <ScrollView testID="skill-suggestions" style={[styles.skillSuggestions, floatingSurface, { maxHeight: Math.min(232, Math.max(72, viewportHeight - 166)) }]}
                contentContainerStyle={styles.skillSuggestionList} keyboardShouldPersistTaps="always" nestedScrollEnabled>
                {[...(suggestInstall ? [{ name: 'install', description: 'Import a skill from GitHub or a Markdown file.' }] : []), ...skillSuggestions]
                  .map(({ name, description }) => (
                    <Action key={name} label={`/${name}`} highlightColor={colors.button} style={styles.skillSuggestion}
                      onPress={() => {
                        if (name === 'install') {
                          dismissComposer();
                          setSkillRequest({ link: '', insertAt: slashPrefix });
                        } else insertSkill(name, slashPrefix);
                      }}>
                      <Icon name={name === 'install' ? 'download' : 'spark'} size={17} color={colors.accentText} />
                      <View style={styles.skillSuggestionCopy}>
                        <Label kind="strong" numberOfLines={1} style={{ color: colors.accentText }}>/{name}</Label>
                        <Label kind="small" muted numberOfLines={2}>{description}</Label>
                      </View>
                    </Action>
                  ))}
              </ScrollView>
            )}
            {editing && <View style={[styles.editBar, { backgroundColor: colors.card, borderColor: colors.line }]}>
              <Label muted kind="small">Editing message</Label>
              <IconButton icon="close" label="Cancel edit" solid={false} size={32} onPress={cancelEdit} />
            </View>}
            <View testID="chat-composer" style={[composerStyles.surface, !expanded && !inputMode && composerStyles.collapsed, floatingSurface,
              privateChat && { borderStyle: 'dashed', borderColor: colors.muted }]}>
              {inputMode === 'dictation' ? <DictationInput offlineOnly={offline || privateChat} geminiKey={geminiVoiceKey}
                cancel={() => setInputMode(null)} finish={finishDictation} />
                : inputMode === 'voice' ? <ChatVoicePanel
                  active={focused && !overlay && !searchOpen} offlineOnly={offline || privateChat} waiting={!!running}
                  reply={turns.find(({ id }) => id === voiceTurnId)} geminiKey={geminiVoiceKey} onTranscript={sendMessage}
                  attach={() => openOverlay('menu')} pickModel={() => openOverlay('sheet')} end={() => setInputMode(null)} />
                : <>
                  {showsDraftAttachment && draftAttachment && <ComposerAttachment attachment={draftAttachment} onRemove={() => { void removeDraftAttachment(); }}
                    onOpen={() => { dismissComposer(); setPreviewAttachment(draftAttachment); }} />}
                  {imageDraft && !privateChat && <View style={[styles.activeSkill, { backgroundColor: colors.soft, borderColor: colors.line }]}>
                    <Icon name="image" size={14} color={colors.accentText} />
                    <Label kind="small" style={{ color: colors.accentText }}>{offline ? 'Queue image prompt' : imageEditDraft ? 'Edit image' : 'Generate image'}</Label>
                  </View>}
                  {!imageDraft && activeSkill && <View accessible accessibilityLabel={`Active skill: /${activeSkill.name}`} testID="active-skill"
                    style={[styles.activeSkill, { backgroundColor: colors.soft, borderColor: colors.line }]}>
                    <Icon name="spark" size={14} color={colors.accentText} />
                    <Label kind="small" numberOfLines={1} style={[styles.activeSkillLabel, { color: colors.accentText }]}>/{activeSkill.name}</Label>
                  </View>}
                  {!expanded && <IconButton icon="plus" label="Attach" onPress={() => openOverlay('menu')} size={36} glyphSize={22} />}
                  <TextInput
                    {...composerField}
                    ref={composerInput}
                    accessibilityLabel="Message Lumen"
                    placeholder={started ? 'Reply' : 'Ask Lumen'}
                    onChangeText={changeComposerText}
                    onSelectionChange={({ nativeEvent: { selection } }) => {
                      setDraftSelection((current) => current?.start === selection.start && current.end === selection.end ? current : selection);
                    }}
                    onFocus={() => setComposerOpen(true)}
                    autoComplete={privateChat ? 'off' : undefined}
                    importantForAutofill={privateChat ? 'no' : 'auto'}
                    autoCorrect={!privateChat && slashQuery === undefined}
                    spellCheck={!privateChat && slashQuery === undefined}
                    maxLength={8000}
                  />
                  <View style={[composerStyles.actions, expanded && composerStyles.expandedActions]}>
                    {expanded && <IconButton icon="plus" label="Attach" onPress={() => openOverlay('menu')} size={36} glyphSize={22} />}
                    {expanded && (imageEditDraft && !privateChat ? (
                      <View style={styles.modelTarget}><Label kind="small" numberOfLines={1}>FLUX.2 Klein 4B</Label></View>
                    ) : (
                      <Action label={(imageDraft && !privateChat ? 'Image model: ' + preferences.imageModel : 'Model: ' + model)}
                        onPress={() => openOverlay('sheet')} containerStyle={styles.modelTarget}
                        style={[styles.model, { backgroundColor: colors.button }]}>
                        <Label kind="small" numberOfLines={1} style={styles.modelLabel}>{imageDraft && !privateChat ? preferences.imageModel : model}</Label><Icon name="down" size={13} />
                      </Action>
                    ))}
                    {expanded && <View style={styles.fill} />}
                    <IconButton icon="mic" label="Dictate" onPress={() => openVoice('dictation')} size={36} glyphSize={22} />
                    {running || draft.trim() || draftAttachment ? (
                      <IconButton icon={running ? 'stop' : 'send'} label={running ? 'Stop reply' : editing ? 'Resend edited message' : 'Send'}
                        disabled={!running && !privateChat && !historyReady} accent onPress={running ? stop : send}
                        size={running ? 42 : 38} glyphSize={running ? 26 : undefined} />
                    ) : (
                      <IconButton icon="wave" label="Voice mode" accent onPress={() => openVoice('voice')} size={38} />
                    )}
                  </View>
                </>}
            </View>
          </View>
        </Animated.View>
        <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, keyboardDockOffset]}>
          <ToastViewport enabled={focused} priority={1} bottom={composerHeight + (showJumpToLatest ? 62 : 8)} />
        </Animated.View>
          </Frame>
        </View>
      </GestureDetector>
      {previewAttachment && <AttachmentPreview attachment={previewAttachment} onClose={() => setPreviewAttachment(undefined)} />}
      {lightboxImage && <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(undefined)} />}
      {attachmentConsent && <OnlineConsent title="Send attachment online?"
        item={{ icon: attachmentConsent.attachment.kind === 'image' ? 'image' : 'file', label: attachmentConsent.attachment.name }}
        detail={attachmentConsent.detail} confirmLabel="Send online"
        onClose={() => setAttachmentConsent(undefined)} onConfirm={attachmentConsent.proceed} />}
      {skillRequest && <SkillImport initialRequest={skillRequest} onClose={() => setSkillRequest(undefined)}
        onInstalled={(skill) => {
          insertSkill(skill.name, skillRequest.insertAt, false);
        }} />}
      {overlay && typeof overlay === 'object' ? (overlay.kind === 'message-actions'
        ? <MessageActions turn={overlay.turn} anchor={overlay.anchor} onClose={() => setOverlay(null)}
          onSelectText={(text) => setOverlay({ kind: 'message-selection', text })} />
        : overlay.kind === 'online-connection' ? <OnlineConnectionSheet provider={overlay.provider} onClose={() => setOverlay(null)} />
        : overlay.kind === 'reply-activity' ? <ReplyActivitySheet steps={shownActivity} onClose={() => setOverlay(null)} />
        : overlay.kind === 'incognito-online' ? <IncognitoOnlineConsent provider={overlay.provider} onClose={() => setOverlay(null)} onContinue={() => {
          privateOnlineConsent.current.add(overlay.provider);
          overlay.proceed();
        }} /> : <MessageSelection text={overlay.text} onClose={() => setOverlay(null)} />)
        : overlay === 'conversation-actions' ? thread && <ConversationActions thread={thread} onClose={() => setOverlay(null)}
        onOutline={() => openOverlay('conversation-outline')} />
        : overlay === 'conversation-outline' ? thread && <ConversationOutline thread={thread} onClose={() => setOverlay(null)} onJump={jumpToMessage} />
        : overlay && <ChatOverlay kind={overlay} drawerProgress={overlay === 'drawer' ? drawerProgress : undefined}
          imagePicker={overlay === 'sheet' && imageDraft && !privateChat} onClose={() => setOverlay(null)} go={go} newChat={() => newChat()}
          openThread={openThread} attach={(kind) => { void attachToDraft(kind); }} importSkill={() => setSkillRequest({ link: '', insertAt: cursor })}
          createImage={editing || inputMode ? undefined : () => {
            if (!imageDraft) updateDraft(`Generate an image of ${draft.trimStart()}`);
            requestAnimationFrame(() => composerInput.current?.focus());
          }} />}
    </KeyboardViewport>
  );
}

const styles = StyleSheet.create({
  generatedImage: { width: '100%', maxWidth: 520, alignSelf: 'flex-start' },
  fill: { flex: 1 },
  center: { textAlign: 'center' },
  privateMark: { width: 62, height: 62, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  privateIntro: { alignItems: 'center', gap: 10 },
  privateTitle: { textAlign: 'center', fontSize: 31, lineHeight: 37 },
  privateCopy: { maxWidth: 316, lineHeight: 23 },
  segment: { flexDirection: 'row', gap: 3 },
  banner: { marginHorizontal: chatGutter, marginTop: 7 },
  connectionStatus: { marginHorizontal: chatGutter, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42, borderBottomWidth: StyleSheet.hairlineWidth },
  connectionLink: { minHeight: 40, paddingHorizontal: 8, borderRadius: 12 },
  scrollContent: { flexGrow: 1 },
  welcome: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: welcomePadding, paddingVertical: 36, gap: 20 },
  welcomeTitle: { width: '100%', maxWidth: welcomeTitleMaxWidth, textAlign: 'center',
    ...Platform.select({ web: { overflowWrap: 'anywhere' } }) },
  status: { marginTop: 11 },
  transcript: { flexGrow: 1, paddingHorizontal: chatGutter, paddingVertical: 16, gap: 20 },
  turn: { minWidth: 0 },
  attachedPrompt: { alignSelf: 'flex-end', width: '80%', maxWidth: 340, marginBottom: 6 },
  promptRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-start', gap: 6, marginBottom: 14 },
  promptTarget: { maxWidth: '89%', minWidth: 0, flexShrink: 1 },
  prompt: { alignItems: 'flex-start', borderRadius: 19, paddingHorizontal: 14, paddingVertical: 10 },
  reply: { minWidth: 0 },
  editBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 13, paddingRight: 5, borderWidth: 1, borderRadius: 18 },
  replyFooter: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 4, columnGap: 2 },
  replyActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  replyMetadata: { minWidth: 0, flexShrink: 1 },
  replyRecovery: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillSuggestions: { borderWidth: 1, borderRadius: 16 },
  skillSuggestionList: { padding: 4, gap: 2 },
  skillSuggestion: { flexDirection: 'row', justifyContent: 'flex-start', gap: 10, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  skillSuggestionCopy: { flex: 1, minWidth: 0 },
  activeSkill: { alignSelf: 'flex-start', maxWidth: '95%', flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 8,
    marginTop: 5, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  activeSkillLabel: { flexShrink: 1 },
  limitCard: { borderWidth: 1, borderRadius: 20, padding: 12, gap: 8 },
  limitText: { gap: 2 },
  latestTarget: { alignSelf: 'center', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  latestButton: { width: 40, height: 40, minHeight: 40, borderRadius: 20, borderWidth: 1 },
  modelTarget: { minHeight: 44, minWidth: 44, maxWidth: 142, flexShrink: 1, justifyContent: 'center' },
  model: { minHeight: 36, flexDirection: 'row', gap: 5, borderRadius: 18, paddingHorizontal: 10 },
  modelLabel: { flexShrink: 1 },
});
