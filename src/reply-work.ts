export type ReplyStep = {
  title: string;
  detail?: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
};

export const compactingContext = 'Compacting context';
export const contextCompacted = 'Context automatically compacted';

export function planLargeRequest(prompt: string) {
  const task = /\b(?:build|create|implement|make|design|debug|develop|refactor|generate|write|fix)\b/iu;
  const deliverable = /\b(?:app(?:lication)?|website|webpage|landing page|calculator|script|program|component|plugin|game|api|database|workflow|report|proposal|test suite|prototype|spreadsheet|dashboard)\b/iu;
  return (task.test(prompt) && deliverable.test(prompt))
    || /\b(?:plan (?:and|then) (?:build|write|implement)|draft and review|work through .* step by step)\b/iu.test(prompt)
    || (prompt.length >= 360 && (task.test(prompt) || /\n\s*(?:[-*]|\d+[.)])\s/u.test(prompt)));
}

export function taskOutlinePrompt(prompt: string) {
  return `${prompt}\n\nPrepare a short, public checklist of up to four deliverables or checks for this request. Return only the checklist. Keep it under 100 words. Do not write the answer yet or describe private reasoning.`;
}

export function answerWithOutline(prompt: string, outline: string) {
  return `${prompt}\n\nUse this proposed checklist only where it helps fulfill the original request. Check coverage as you write the final answer. Deliver the requested result without repeating the checklist unless the user asked for it.\n<task-checklist>\n${outline.trim().slice(0, 700)}\n</task-checklist>`;
}

export function stopReplySteps(steps: ReplyStep[] | undefined) {
  return steps?.map((step): ReplyStep => step.status === 'running' ? { ...step, status: 'stopped' } : step);
}
