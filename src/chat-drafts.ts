import AsyncStorage from '@react-native-async-storage/async-storage';
import { commitAttachment, deleteAttachment } from './attachments';
import type { ChatAttachment } from './media';

const lastDraftKey = 'lumen.draft.last-thread';
let writes = Promise.resolve();

type ChatDraft = { text: string; attachment?: ChatAttachment };
type DraftChanges = { text?: string; attachment?: ChatAttachment | null };

function draftKey(threadId: string | null) {
  return threadId ? 'lumen.draft.chat.' + threadId : 'lumen.draft.new';
}

async function loadDraft(threadId: string | null): Promise<ChatDraft> {
  const key = draftKey(threadId);
  const entries = await AsyncStorage.multiGet([key + '.v2', key]);
  const stored = entries[0][1];
  return stored ? JSON.parse(stored) as ChatDraft : { text: entries[1][1] ?? '' };
}

export async function readChatDraft(threadId: string | null) {
  await writes;
  return loadDraft(threadId);
}

export async function readLastDraftThread() {
  await writes;
  const id = await AsyncStorage.getItem(lastDraftKey);
  if (!id) return null;
  const draft = await loadDraft(id);
  return draft.text.trim() || draft.attachment ? id : null;
}

async function saveDraft(threadId: string | null, changes: DraftChanges) {
  const previous = await loadDraft(threadId);
  const attachment = changes.attachment ? await commitAttachment(changes.attachment)
    : changes.attachment === null ? undefined : previous.attachment;
  const draft: ChatDraft = { text: changes.text ?? previous.text, attachment };
  const key = draftKey(threadId);
  const hasDraft = !!(draft.text.trim() || attachment);
  try {
    if (hasDraft) await AsyncStorage.setItem(key + '.v2', JSON.stringify(draft));
    else {
      await AsyncStorage.removeItem(key);
      await AsyncStorage.removeItem(key + '.v2');
    }
  } catch (error) {
    if (attachment && attachment.id !== previous.attachment?.id) await deleteAttachment(attachment).catch(() => {});
    throw error;
  }
  if (hasDraft) {
    await AsyncStorage.setItem(lastDraftKey, threadId ?? '').catch(() => {});
    await AsyncStorage.removeItem(key).catch(() => {});
  } else if ((threadId ?? '') === await AsyncStorage.getItem(lastDraftKey).catch(() => null)) {
    await AsyncStorage.removeItem(lastDraftKey).catch(() => {});
  }
  if (previous.attachment?.id !== attachment?.id) await deleteAttachment(previous.attachment).catch(() => {});
  return draft;
}

function queueWrite<T>(work: () => Promise<T>) {
  const next = writes.then(work);
  writes = next.then(() => {}, () => {});
  return next;
}

export function writeChatDraft(threadId: string | null, changes: DraftChanges) {
  return queueWrite(() => saveDraft(threadId, changes));
}

export function clearSentChatDraft(threadId: string | null, historySaved: Promise<boolean>) {
  return queueWrite(async () => {
    if (await historySaved) await saveDraft(threadId, { text: '', attachment: null });
  });
}

export function clearChatDrafts() {
  return queueWrite(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('lumen.draft.'));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
}
