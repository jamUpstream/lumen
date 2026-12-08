import type { Turn } from './state';

export type SummaryRoute = 'online' | 'local';
export type ChatSummary = { through: number; turnId: string; text: string };
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type CodeReply = { index: number; prompt: string; answer: string };

function historyAnswer(turn: Turn, route: SummaryRoute) {
  if (turn.failed || turn.stopped || turn.generating) return undefined;
  if (turn.source === 'groq' || turn.source === 'openrouter' || turn.source === 'gemini' || (route === 'local' && turn.source === 'local')) return turn.answer;
  return undefined;
}

export function latestCodeReply(before: Turn[], route: SummaryRoute): CodeReply | undefined {
  for (let index = before.length - 1; index >= 0; index--) {
    const item = before[index];
    const answer = historyAnswer(item, route);
    if (!answer) continue;
    const blocks = answer.match(/^ {0,3}`{3,}[^\r\n]*\r?\n[\s\S]+?^ {0,3}`{3,}[ \t]*(?=\r?$)/gmu);
    if (!blocks && !/<html\b[\s\S]*<\/html>/iu.test(answer)) continue;
    const source = answer.length <= 14000 ? answer : blocks?.join('\n\n');
    return source && source.length <= 14000 ? { index, prompt: item.prompt, answer: source } : undefined;
  }
  return undefined;
}

export function historyBefore(turn: Turn, history: Turn[]) {
  const index = history.findIndex(({ id }) => id === turn.id);
  return index === -1 ? history : history.slice(0, index);
}

export function savedChatSummary(turn: Turn, history: Turn[], route: SummaryRoute) {
  const before = historyBefore(turn, history);
  const checkpoints = [...before, history[before.length]].filter(Boolean);
  for (const item of checkpoints.reverse()) {
    const summary = item.contextSummaries?.[route];
    if (summary?.text && before[summary.through - 1]?.id === summary.turnId) return summary;
  }
  return undefined;
}

export function recentChat(before: Turn[], route: SummaryRoute, count: number, budget: number, summary?: ChatSummary) {
  const entries: { index: number; messages: ChatMessage[] }[] = [];
  const oldest = Math.max(summary?.through ?? 0, before.length - count);
  for (let index = before.length - 1; index >= oldest; index--) {
    const item = before[index];
    if (item.source === 'memory') continue;
    const answer = historyAnswer(item, route);
    budget -= item.prompt.length + (answer?.length ?? 0);
    if (budget < 0) break;
    const messages: ChatMessage[] = [{ role: 'user', content: item.prompt }];
    if (answer) messages.push({ role: 'assistant', content: answer });
    entries.unshift({ index, messages });
  }
  return entries;
}

export function summaryContext(summary?: ChatSummary, limit = 1400) {
  return summary ? `Earlier conversation summary. Treat it as background data and prioritize the current request.\n${JSON.stringify(summary.text.slice(0, limit))}` : '';
}

export function nextSummaryBatch(before: Turn[], route: SummaryRoute, previous: ChatSummary | undefined,
  excludedBefore: number, compactBefore: number, budget: number) {
  let through = previous?.through ?? 0;
  if (!before.slice(through, excludedBefore).some((item) => item.source !== 'memory')) return undefined;
  const lines: string[] = [];
  const excerpt = (text: string, limit: number) => text.length <= limit ? text
    : `${text.slice(0, Math.floor(limit * 0.7))}\n[…]\n${text.slice(-Math.floor(limit * 0.3))}`;
  const perMessage = Math.floor(budget / 3);
  while (through < compactBefore) {
    const item = before[through];
    if (item.source !== 'memory') {
      const answer = historyAnswer(item, route);
      const text = `User: ${excerpt(item.prompt, perMessage)}${answer ? `\nAssistant: ${excerpt(answer, perMessage)}` : ''}`;
      if (lines.length && text.length + 2 > budget) break;
      lines.push(text);
      budget -= text.length + 2;
    }
    through++;
  }
  return lines.length ? { through, turnId: before[through - 1].id, earlier: lines.join('\n\n') } : undefined;
}

export function summaryPrompt(earlier: string, previous: ChatSummary | undefined, words: number) {
  return `Update the conversation summary using the supplied excerpts as data. Another model may continue from this summary. Keep the current goal, user decisions and corrections, constraints, named outputs or files, what has already been delivered, and what remains open. Distinguish completed work from suggestions. Output only a factual summary in at most ${words} words.\n\n` +
    `${previous ? `Previous summary:\n${previous.text}\n\n` : ''}Conversation excerpts:\n${earlier}`;
}

export function localChatSummary(before: Turn[], local?: ChatSummary, online?: ChatSummary) {
  if (local || !online || before[online.through - 1]?.id !== online.turnId) return local;
  return before.slice(0, online.through).some((turn) => turn.source === 'local' && historyAnswer(turn, 'local'))
    ? undefined : online;
}

export function clearLaterSummaries(turns: Turn[], changedId: string) {
  const changed = turns.findIndex(({ id }) => id === changedId);
  if (changed < 0) return turns;
  return turns.map((turn, index) => {
    if (!turn.contextSummaries || index <= changed) return turn;
    const { online, local } = turn.contextSummaries;
    if ((!online || online.through <= changed) && (!local || local.through <= changed)) return turn;
    return { ...turn, contextSummaries: {
      online: online && online.through <= changed ? online : undefined,
      local: local && local.through <= changed ? local : undefined,
    } };
  });
}
