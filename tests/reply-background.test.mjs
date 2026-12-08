import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const { outputText } = ts.transpileModule(readFileSync(new URL('../src/reply-background.ts', import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});

function setup() {
  let visible = true;
  let startTask;
  let rejectStart;
  const appState = { currentState: 'active' };
  const native = {
    Platform: { OS: 'android' },
    AppState: appState,
    AppRegistry: {
      registerHeadlessTask(name, factory) {
        assert.equal(name, 'LumenReply');
        startTask = factory();
      },
    },
    NativeModules: {
      LumenReplyService: {
        isChatVisible: () => visible,
        start: () => new Promise((_resolve, reject) => { rejectStart = reject; }),
      },
    },
  };
  const replies = {};
  runInNewContext(outputText, { exports: replies, require: () => native, setTimeout: () => 0, clearTimeout: () => {} });
  return { replies, appState, setVisible: (value) => { visible = value; }, startTask, rejectStart: (error) => rejectStart(error) };
}

test('activity removal detaches a live reply despite a stale active AppState', async () => {
  const { replies, startTask, setVisible } = setup();
  const reply = replies.startBackgroundReply('turn', 'chat', () => assert.fail('The service should keep running'));
  let finished = false;
  const task = startTask({ id: reply.id }).then(() => { finished = true; });
  setVisible(false);
  assert.equal(reply.detach(), true);
  await Promise.resolve();
  assert.equal(finished, false);
  assert.equal(replies.backgroundReplyPending(), true);
  reply.release();
  await task;
  assert.equal(replies.takeDetachedReplyThread(), 'chat');
  assert.equal(replies.takeDetachedReplyThread(), undefined);
});

test('an active activity can start a reply and cancel it on unmount despite stale background AppState', async () => {
  const { replies, appState, rejectStart } = setup();
  appState.currentState = 'background';
  const reply = replies.startBackgroundReply('turn', 'chat', () => assert.fail('Foreground fallback should keep the chat running'));
  assert.equal(reply.detach(), false);
  rejectStart(new Error('Native service failed'));
  await reply.done;
  assert.equal(reply.active, false);
});

test('a native service failure after leaving the task completes the background reply with a recoverable error', async () => {
  const { replies, rejectStart, setVisible } = setup();
  let failure;
  const reply = replies.startBackgroundReply('turn', 'chat', (message) => {
    failure = message;
    reply.release();
  });
  setVisible(false);
  assert.equal(reply.detach(), true);
  rejectStart(new Error('Native service failed'));
  await reply.done;
  assert.match(failure, /Could not keep this reply running in the background/u);
});
