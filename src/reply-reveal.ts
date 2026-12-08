import type { Turn } from './state';

const thinkingMs = 650;

export function createReplyReveal(publish: (patch: Partial<Turn>, complete: boolean) => void) {
  let showAfter = Date.now() + thinkingMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queued: { patch: Partial<Turn>; complete: boolean } | undefined;
  let answerVisible = false;

  function remaining() {
    return Math.max(0, showAfter - Date.now());
  }

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    queued = undefined;
  }

  function show(patch: Partial<Turn>, complete: boolean) {
    if (patch.answer) answerVisible = true;
    publish(patch, complete);
  }

  return {
    remaining,
    restart() {
      clear();
      answerVisible = false;
      showAfter = Date.now() + thinkingMs;
    },
    write(patch: Partial<Turn>, complete = false) {
      const wait = remaining();
      if (!patch.answer || wait === 0) {
        clear();
        show(patch, complete);
        return;
      }
      queued = { patch, complete };
      timer ??= setTimeout(() => {
        const ready = queued;
        clear();
        if (ready) show(ready.patch, ready.complete);
      }, wait);
    },
    stop(snapshot: Partial<Turn> = {}) {
      clear();
      return answerVisible ? snapshot : { ...snapshot, answer: undefined, answeredAt: undefined };
    },
  };
}
