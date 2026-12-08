import { isRunningInExpoGo } from 'expo';
import type { LlamaContext, RNLlamaOAICompatibleMessage } from 'llama.rn';
import { type ChatSummary, historyBefore, nextSummaryBatch, recentChat, summaryContext, summaryPrompt } from './chat-compaction';
import { installedPath } from './model-files';
import type { LocalModelId, OfflineModel } from './models';
import type { Turn } from './state';

let inUse: LocalModelId | undefined;
const replyTokens = 256;
const missingModel = 'Install this model in Offline models before using it in chat.';

export function modelInUse(id: LocalModelId) {
  return inUse === id;
}

type LocalProgress = {
  summary?: ChatSummary;
  startSummary: () => void;
  finishSummary: (summary?: ChatSummary) => Promise<void>;
  startAnswer: () => void;
};

export async function streamLocalReply(model: OfflineModel, turn: Turn, history: Turn[], instructions: string,
  signal: AbortSignal, onUpdate: (answer: string) => void, prompt = turn.prompt, memory = '', progress?: LocalProgress) {
  if (isRunningInExpoGo()) throw new Error('On-device models run in the Lumen app.');
  if (inUse) throw new Error('The on-device model is still closing. Try again in a moment.');
  const path = installedPath(model);
  if (!path) throw new Error(missingModel);
  inUse = model.id;
  let context: LlamaContext | undefined;
  let stopping: Promise<void> | undefined;
  const stop = () => { stopping = context?.stopCompletion().catch(() => {}); };
  try {
    const { initLlama } = await import('llama.rn');
    if (signal.aborted) return;
    let capacity = 2048;
    const load = () => initLlama({ model: path, n_ctx: capacity, n_gpu_layers: 0, n_batch: 128, use_mmap: true, ctx_shift: false });
    try {
      context = await load();
    } catch {
      if (signal.aborted) return;
      capacity = 1024;
      try {
        context = await load();
      } catch {
        const advice = model.id === 'compact' ? 'Close other apps and try again.' : 'Close other apps or try a smaller model.';
        throw new Error(`${model.tier} couldn’t load. ${advice}`);
      }
    }
    if (signal.aborted) return;
    if (turn.prompt.length > 12000) throw new Error('This message is too long for this model. Shorten it and try again.');
    const llama = context;
    const before = historyBefore(turn, history);
    const format = (messages: RNLlamaOAICompatibleMessage[]) => llama.getFormattedChat(messages, null, { jinja: true, enable_thinking: false });
    const user: RNLlamaOAICompatibleMessage = { role: 'user', content: prompt };
    async function fitReply(summary?: ChatSummary) {
      const older = summaryContext(summary, 600);
      const instructionText = instructions.trim().slice(0, Math.max(0, 3000 - memory.length - older.length - 4));
      const systemText = [instructionText, memory, older].filter(Boolean).join('\n\n');
      const system: RNLlamaOAICompatibleMessage[] = systemText ? [{ role: 'system', content: systemText }] : [];
      const recent = recentChat(before, 'local', 6, 7000, summary);
      while (!signal.aborted) {
        const formatted = await format([...system, ...recent.flatMap(({ messages }) => messages), user]);
        const { tokens } = await llama.tokenize(formatted.prompt);
        if (tokens.length + replyTokens + 16 <= capacity) return { formatted, first: recent[0]?.index ?? before.length };
        if (!recent.length) break;
        recent.shift();
      }
    }

    signal.addEventListener('abort', stop, { once: true });
    const summary = progress?.summary;
    let fitted = await fitReply(summary);
    if (!fitted && summary && !signal.aborted) fitted = await fitReply();
    if (signal.aborted) return;
    if (!fitted) throw new Error('This message and its instructions are too long for this on-device model.');
    const batch = progress && nextSummaryBatch(before, 'local', summary, fitted.first,
      Math.max(fitted.first, before.length - 3), capacity === 1024 ? 1100 : 2300);
    if (progress && batch) {
      progress.startSummary();
      const maxSummaryTokens = 160;
      let updated: ChatSummary | undefined;
      let timedOut = false;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        const prepared = await format([{ role: 'user', content: summaryPrompt(batch.earlier, summary, 65) }]);
        const { tokens } = await llama.tokenize(prepared.prompt);
        if (signal.aborted) return;
        if (tokens.length + maxSummaryTokens + 16 <= capacity) {
          deadline = setTimeout(() => { timedOut = true; stop(); }, 25_000);
          const result = await llama.completion({ prompt: prepared.prompt, n_predict: maxSummaryTokens, temperature: 0.2 });
          clearTimeout(deadline);
          const text = (result.content || result.text || '').trim().slice(0, 600);
          if (text && !timedOut && !signal.aborted) {
            const nextSummary = { through: batch.through, turnId: batch.turnId, text };
            const withSummary = await fitReply(nextSummary);
            if (withSummary) {
              fitted = withSummary;
              updated = nextSummary;
            }
          }
        }
      } catch {
        // A failed summary is optional. The previously fitted prompt can still answer.
      } finally {
        clearTimeout(deadline);
        await stopping;
        stopping = undefined;
      }
      if (signal.aborted) return;
      await progress.finishSummary(updated);
    }

    if (signal.aborted) return;
    progress?.startAnswer();
    let answer = '';
    const result = await context.completion({
      prompt: fitted.formatted.prompt, n_predict: replyTokens, temperature: 0.7, top_p: 0.8, top_k: 20,
      stop: ['<|im_end|>', '<|endoftext|>'],
    }, ({ accumulated_text, token }) => {
      if (signal.aborted) return;
      answer = accumulated_text ?? (answer + token);
      onUpdate(answer);
    }).catch(() => {
      if (signal.aborted) return undefined;
      throw new Error('The on-device model stopped unexpectedly. Try again with a shorter message.');
    });
    if (signal.aborted) return;
    const finalText = (result?.content || result?.text || answer).trim();
    if (!finalText) throw new Error('The on-device model returned an empty reply. Try again.');
    onUpdate(finalText);
  } finally {
    signal.removeEventListener('abort', stop);
    await stopping;
    await context?.release().catch(() => {});
    inUse = undefined;
  }
}
