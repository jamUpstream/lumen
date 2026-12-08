import type { Thread, Turn } from './state';

const untitled = 'New conversation';
const greetingOnly = /^(?:hi+|hey+|hello+|hiya|good (?:morning|afternoon|evening))(?:[\s,]+(?:there|lumen))?[\s\p{P}\p{S}]*$/iu;

export function conversationTitle(turns: Turn[]): string {
  const subject = turns.map(({ prompt }) => prompt.trim().replace(/\s+/gu, ' '))
    .find((prompt) => prompt && !greetingOnly.test(prompt));
  if (!subject) return untitled;

  const characters = Array.from(subject);
  if (characters.length <= 72) return subject;
  const preview = characters.slice(0, 71).join('');
  const lastSpace = preview.lastIndexOf(' ');
  return (lastSpace > 48 ? preview.slice(0, lastSpace) : preview.trimEnd()) + '…';
}

export function threadTitle(thread: Thread): string {
  if (thread.renamed || (thread.title !== untitled && !greetingOnly.test(thread.title))) return thread.title;
  return conversationTitle(thread.turns);
}
