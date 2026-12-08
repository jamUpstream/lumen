import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGroqStream } from '../src/groq-stream.ts';

function stream(...parts) {
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
}

test('reads streaming text and usage across arbitrary network and UTF-8 boundaries', async () => {
  const encoder = new TextEncoder();
  const payload = ': keepalive\r\n\r\ndata: {"choices":[{"delta":{"content":"Hi 🌿"}}]}\r\n\r\n'
    + 'data: {"choices":[],\n' + 'data: "usage":{"total_tokens":18}}\n\n' + 'data: [DONE]';
  const packets = Array.from(encoder.encode(payload), (byte) => Uint8Array.of(byte));
  const events = [];
  await readGroqStream(stream(...packets), (event) => events.push(event));
  assert.equal(events[0].choices[0].delta.content, 'Hi 🌿');
  assert.equal(events[1].usage.total_tokens, 18);
});

test('rejects interrupted and provider-error streams while preserving already emitted text', async () => {
  const encoder = new TextEncoder();
  const text = encoder.encode('data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n');
  const received = [];
  await assert.rejects(readGroqStream(stream(text), (event) => received.push(event)), /ended early/);
  assert.equal(received[0].choices[0].delta.content, 'Partial');
  const error = encoder.encode('data: {"error":{"message":"provider detail"}}\n\ndata: [DONE]\n\n');
  await assert.rejects(readGroqStream(stream(error), () => assert.fail()), /Groq stream error/);
});
