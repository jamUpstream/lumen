import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReplyReveal } from '../src/reply-reveal.ts';

test('holds fast replies until Thinking has been visible and publishes the latest buffered text', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const published = [];
  const reveal = createReplyReveal((patch, complete) => published.push({ patch, complete }));

  reveal.write({ answer: 'Fast' });
  t.mock.timers.tick(100);
  reveal.write({ answer: 'Fast reply.' }, true);
  t.mock.timers.tick(549);
  assert.deepEqual(published, []);
  t.mock.timers.tick(1);
  assert.deepEqual(published, [{ patch: { answer: 'Fast reply.' }, complete: true }]);
});

test('shows slow first tokens immediately and preserves a visible partial reply on Stop', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const published = [];
  const reveal = createReplyReveal((patch) => published.push(patch));

  t.mock.timers.tick(800);
  const partial = { answer: 'The reply is streaming.', answeredAt: Date.now() };
  reveal.write(partial);
  assert.deepEqual(published, [partial]);
  assert.deepEqual(reveal.stop(partial), partial);
});

test('discards hidden text on Stop and restart, and reports errors with no reply immediately', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
  const published = [];
  const reveal = createReplyReveal((patch) => published.push(patch));

  const held = { answer: 'Hidden text.', answeredAt: 1000 };
  reveal.write(held, true);
  assert.equal(reveal.stop(held).answer, undefined);
  t.mock.timers.tick(1000);
  reveal.restart();
  reveal.write({ answer: 'Abandoned model output.' });
  t.mock.timers.tick(400);
  reveal.restart();
  reveal.write({ answer: 'Replacement model output.' }, true);
  t.mock.timers.tick(649);
  assert.deepEqual(published, []);
  t.mock.timers.tick(1);
  assert.deepEqual(published, [{ answer: 'Replacement model output.' }]);

  reveal.restart();
  const failure = { failed: true, error: 'Model unavailable.' };
  reveal.write(failure, true);
  assert.deepEqual(published.at(-1), failure);
});
