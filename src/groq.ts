import { fetch } from 'expo/fetch';
import { type ChatMessage, type ChatSummary, type CodeReply, historyBefore, recentChat, summaryContext } from './chat-compaction';
import { GroqError, groqRequestError, groqStreamFailure } from './groq-errors';
import { type GroqChunk, GroqStreamError, type GroqUsage, readGroqStream } from './groq-stream';
import type { Model, Turn } from './state';
import type { ReasoningEffort } from './theme';

export const onlineProviders = {
  groq: { name: 'Groq', api: 'https://api.groq.com/openai/v1', keysPage: 'https://console.groq.com/keys', keyAction: 'Create API Key' },
  openrouter: { name: 'OpenRouter', api: 'https://openrouter.ai/api/v1', keysPage: 'https://openrouter.ai/settings/keys', keyAction: 'Create' },
  gemini: { name: 'Gemini', api: 'https://generativelanguage.googleapis.com/v1beta/openai', keysPage: 'https://aistudio.google.com/apikey', keyAction: 'Create API key' },
} as const;
export type OnlineProvider = keyof typeof onlineProviders;
export const onlineProviderNames = Object.keys(onlineProviders) as OnlineProvider[];
export const openRouterModel = 'OpenRouter Free';
export const geminiModel = 'Gemini 3.5 Flash-Lite';
const geminiModelId = 'gemini-3.5-flash-lite';
const modelIds = {
  'GPT-OSS 20B': 'openai/gpt-oss-20b',
  'GPT-OSS 120B': 'openai/gpt-oss-120b',
  'Qwen 3.8 27B': 'qwen/qwen3.8-27b',
} as const;
type GroqModel = keyof typeof modelIds;
export type OnlineModel = GroqModel | typeof openRouterModel | typeof geminiModel;
type PhotoMessage = { role: 'user'; content: [{ type: 'text'; text: string }, { type: 'image_url'; image_url: { url: string } }] };
export type OnlineMessage = ChatMessage | PhotoMessage;
export const groqModelNames = Object.keys(modelIds) as GroqModel[];
export const visionModels: OnlineModel[] = ['Qwen 3.8 27B', geminiModel, openRouterModel];
export function isOnlineProvider(source?: string): source is OnlineProvider {
  return source !== undefined && Object.hasOwn(onlineProviders, source);
}

export function isOnlineModel(model: Model): model is OnlineModel {
  return model === openRouterModel || model === geminiModel || Object.hasOwn(modelIds, model);
}

export function providerForModel(model: OnlineModel): OnlineProvider {
  return model === openRouterModel ? 'openrouter' : model === geminiModel ? 'gemini' : 'groq';
}

export function modelsForProvider(provider: OnlineProvider): OnlineModel[] {
  return provider === 'groq' ? groqModelNames : provider === 'openrouter' ? [openRouterModel] : [geminiModel];
}

export function groqModelName(id: string) {
  return groqModelNames.find((model) => modelIds[model] === id) ?? id;
}

export function onlineErrorMessage(error: unknown, provider: OnlineProvider) {
  return error instanceof GroqError ? error.message : `Could not reach ${onlineProviders[provider].name}. Check your connection and try again.`;
}

function usageFromHeaders(headers: Headers): GroqUsage {
  function number(name: string) {
    const value = headers.get(name);
    return value && /^\d+$/u.test(value) ? Number(value) : undefined;
  }
  return {
    remainingRequests: number('x-ratelimit-remaining-requests'), remainingTokens: number('x-ratelimit-remaining-tokens'),
    resetRequests: headers.get('x-ratelimit-reset-requests') ?? undefined, resetTokens: headers.get('x-ratelimit-reset-tokens') ?? undefined,
    retryAfter: headers.get('retry-after') ?? undefined,
  };
}

export async function validateOnlineKey(provider: OnlineProvider, key: string, signal: AbortSignal) {
  const { api, name } = onlineProviders[provider];
  const path = provider === 'openrouter' ? 'key' : provider === 'gemini' ? `models/${geminiModelId}` : 'models';
  const response = await fetch(`${api}/${path}`, { headers: { Authorization: `Bearer ${key}` }, signal, redirect: 'error' });
  if (!response.ok) {
    if (provider === 'gemini' && response.status === 400) {
      const body = await response.text().catch(() => '');
      if (/API_KEY_INVALID|api key not valid/iu.test(body)) throw groqRequestError(401, undefined, Date.now(), name);
      throw groqRequestError(400, undefined, Date.now(), name);
    }
    void response.body?.cancel().catch(() => {});
    throw groqRequestError(response.status, response.headers.get('retry-after') ?? undefined, Date.now(), name);
  }
  if (provider === 'openrouter') {
    const result = await response.json();
    if (typeof result?.data?.label !== 'string' || result.data.is_management_key === true) {
      throw new GroqError('Enter an OpenRouter API key for chat.');
    }
    return;
  }
  if (provider === 'gemini') return;
  const result: { data?: { id: string }[] } = await response.json();
  if (!Array.isArray(result.data) || !result.data.some(({ id }) => Object.values(modelIds).some((model) => model === id))) {
    throw new GroqError('Groq accepted the key, but the supported chat models are unavailable.');
  }
}

export function onlineHistory(turn: Turn, before: Turn[], prompt: string, memory: string, summary?: ChatSummary, count = 12) {
  const budget = 24000 - Math.max(0, prompt.length - turn.prompt.length) - memory.length - summaryContext(summary).length;
  return recentChat(before, 'online', count, budget, summary);
}

export function onlineMessages(turn: Turn, history: Turn[], instructions: string, prompt = turn.prompt, memory = '', summary?: ChatSummary,
  revision?: CodeReply): ChatMessage[] {
  const before = historyBefore(turn, history);
  const recent = onlineHistory(turn, before, prompt, memory, summary);
  const restore = revision && !recent.some(({ index }) => index === revision.index);
  const messages = (restore ? onlineHistory(turn, before, prompt + revision.prompt + revision.answer, memory, summary) : recent)
    .flatMap(({ messages }) => messages);
  if (restore) messages.unshift({ role: 'user', content: revision.prompt }, { role: 'assistant', content: revision.answer });
  const system = [instructions.trim(), memory, summaryContext(summary)].filter(Boolean).join('\n\n');
  if (system) messages.unshift({ role: 'system', content: system });
  return [...messages, { role: 'user', content: prompt }];
}

export async function streamOnlineReply(key: string, model: OnlineModel, messages: OnlineMessage[], signal: AbortSignal,
  onUpdate: (chunk: { text?: string; modelId: string; usage: GroqUsage; shortened?: boolean }) => void,
  effort: ReasoningEffort, maxTokens = 4096) {
  const provider = providerForModel(model);
  const { api, name } = onlineProviders[provider];
  let modelId: string = model === openRouterModel ? 'openrouter/free' : model === geminiModel ? geminiModelId : modelIds[model];
  const photo = messages.some(({ content }) => Array.isArray(content));
  const options = provider === 'groq' && photo
    ? { max_completion_tokens: maxTokens }
    : provider === 'groq'
    ? { stream_options: { include_usage: true }, max_completion_tokens: maxTokens, reasoning_format: 'hidden', reasoning_effort: effort.toLowerCase() }
    : provider === 'gemini' ? { max_tokens: maxTokens, reasoning_effort: effort.toLowerCase() } : { max_tokens: maxTokens };
  const response = await fetch(`${api}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    signal, redirect: 'error', body: JSON.stringify({ model: modelId, messages, stream: true, ...options }),
  }).catch((error) => {
    if (signal.aborted) throw error;
    throw new GroqError(`Could not reach ${name}. Check your connection and try again.`, 'offline');
  });
  const usage = usageFromHeaders(response.headers);
  onUpdate({ modelId, usage: { ...usage } });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw groqRequestError(response.status, usage.retryAfter, Date.now(), name);
  }
  if (!response.body) throw new GroqError(`${name} did not return a reply stream. Try again.`, 'alternate');

  let receivedText = false;
  let blocked = false;
  function consume(chunk: GroqChunk) {
    if (typeof chunk.model === 'string') modelId = chunk.model;
    const tokens = chunk.usage?.total_tokens ?? chunk.x_groq?.usage?.total_tokens;
    if (typeof tokens === 'number' && Number.isFinite(tokens)) usage.totalTokens = tokens;
    const choice = chunk.choices?.[0];
    const text = typeof choice?.delta?.content === 'string' ? choice.delta.content : undefined;
    if (text?.trim()) receivedText = true;
    if (choice?.finish_reason === 'content_filter' || choice?.delta?.refusal) {
      blocked = true;
      throw new GroqError(`${name} declined to complete this request.`);
    }
    onUpdate({ text, modelId, usage: { ...usage }, shortened: choice?.finish_reason === 'length' });
  }
  try {
    await readGroqStream(response.body, consume);
  } catch (error) {
    if (signal.aborted) return;
    if (blocked) throw new GroqError(`${name} declined to complete this request.`);
    if (error instanceof GroqStreamError) throw groqStreamFailure(error.detail, name);
    throw new GroqError(`The ${name} reply was interrupted. Try again.`, 'alternate');
  }
  if (!receivedText) throw new GroqError(`${name} returned an empty reply. Try again.`, 'alternate');
}
