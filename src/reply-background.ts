import { AppRegistry, AppState, NativeModules, Platform } from 'react-native';

type BackgroundReply = {
  id: string;
  done: Promise<void>;
  release: () => void;
  detach: () => boolean;
  active: boolean;
  detached: boolean;
};

type ReplyService = { start: (id: string) => Promise<void>; isChatVisible?: () => boolean };
const service = Platform.OS === 'android' ? NativeModules.LumenReplyService as ReplyService | undefined : undefined;
const replies = new Map<string, BackgroundReply>();
let sequence = 0;
let detachedThreadId: string | undefined;

if (service) {
  AppRegistry.registerHeadlessTask('LumenReply', () => async ({ id }: { id: string }) => {
    await replies.get(id)?.done;
  });
}

export function backgroundReplyPending() {
  return [...replies.values()].some((reply) => reply.detached);
}

export function waitForBackgroundReply() {
  return Promise.all([...replies.values()].map((reply) => reply.done));
}

export function takeDetachedReplyThread() {
  const threadId = detachedThreadId;
  detachedThreadId = undefined;
  return threadId;
}

export function isReplyAway() {
  // Activity teardown can reach React before the queued AppState event.
  if (service?.isChatVisible) return !service.isChatVisible();
  return AppState.currentState === 'background' || AppState.currentState === 'inactive';
}

export function startBackgroundReply(id: string, threadId: string, timeout: (message: string) => void): BackgroundReply | undefined {
  if (!service || isReplyAway()) return;
  const taskId = id + ':' + ++sequence;
  let releaseDone: () => void = () => {};
  const done = new Promise<void>((resolve) => { releaseDone = resolve; });
  function endBackgroundReply(message: string) {
    if (!reply.active) return;
    if (reply.detached || isReplyAway()) timeout(message);
    else reply.release();
  }

  const reply: BackgroundReply = {
    id: taskId, done, active: true, detached: false,
    release() {
      reply.active = false;
      clearTimeout(deadline);
      replies.delete(taskId);
      releaseDone();
    },
    detach() {
      reply.detached = reply.active && isReplyAway();
      if (reply.detached) detachedThreadId = threadId;
      return reply.detached;
    },
  };
  const deadline = setTimeout(() => endBackgroundReply('The background reply timed out. Try again in chat.'), 150_000);
  replies.set(taskId, reply);
  void service.start(taskId).catch(() => endBackgroundReply('Could not keep this reply running in the background. Try again in chat.'));
  return reply;
}
