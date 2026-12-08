import type { ReplyAlertKind } from './model-alerts';

const reminderInterval = 7 * 24 * 60 * 60 * 1000;
const questionStarter = /^(?:can|could|would|will) you\b|^(?:which|what|when|where|who|how)\b/iu;

export function shouldOfferReplyAlerts(lastOfferedAt: number, now: number, chance: number) {
  return now - lastOfferedAt >= reminderInterval && chance < 0.25;
}

export function replyAlertKind({ answer, failed }: { answer?: string; failed?: boolean }): ReplyAlertKind | undefined {
  if (failed) return 'failed';
  if (!answer?.trim()) return;
  const lastLine = answer.trim().split('\n').at(-1)?.trim() ?? '';
  const question = lastLine.split(/(?<=[.!?])\s+/u).at(-1) ?? '';
  return question.endsWith('?') && questionStarter.test(question) ? 'input' : 'ready';
}
