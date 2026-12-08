import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeRateLimit, groqRequestError, groqStreamFailure } from '../src/groq-errors.ts';
import { GroqStreamError, readGroqStream } from '../src/groq-stream.ts';

test('retryable provider errors can switch models and preserve Retry-After', () => {
  assert.equal(groqRequestError(429, '7').recovery, 'alternate');
  assert.equal(groqRequestError(429, '7').cooldownMs, 7000);
  assert.equal(groqRequestError(429, 'Wed, 01 Jan 2025 00:00:07 GMT', Date.UTC(2025, 0, 1)).cooldownMs, 7000);
  assert.equal(groqRequestError(429, 'invalid').cooldownMs, 30_000);
  for (const status of [404, 408, 409, 498, 500, 503]) assert.equal(groqRequestError(status).recovery, 'alternate');
  for (const status of [400, 401, 403, 413, 422]) assert.equal(groqRequestError(status).recovery, undefined);
});

test('a limit banner requires every eligible online model to have an active rate limit', () => {
  const first = { until: 4000, rateLimit: groqRequestError(429, '3', 1000).rateLimit };
  const second = { until: 5100, rateLimit: groqRequestError(429, '4', 1100).rateLimit };
  const cooldowns = new Map([['first', first], ['second', second], ['outage', { until: 6000 }]]);
  assert.deepEqual(activeRateLimit(['first', 'second'], cooldowns, 1100), first);
  assert.equal(first.rateLimit.retryAt, 4000);
  assert.equal(activeRateLimit(['first', 'second'], cooldowns, 4000), undefined);
  assert.equal(activeRateLimit(['first', 'outage'], cooldowns, 1100), undefined);
  assert.equal(activeRateLimit(['first', 'unknown'], cooldowns, 1100), undefined);
  assert.deepEqual(groqStreamFailure({ code: 'rate_limit_exceeded' }).rateLimit, { retryAt: undefined });
});

test('OpenRouter errors keep the provider name and distinguish usage limits from key errors', () => {
  const rateLimit = groqStreamFailure({ code: 429 }, 'OpenRouter');
  assert.match(rateLimit.message, /OpenRouter.*rate limit/);
  assert.deepEqual(rateLimit.rateLimit, { retryAt: undefined });
  assert.equal(groqRequestError(402, undefined, 0, 'OpenRouter').recovery, undefined);
  assert.match(groqRequestError(401, undefined, 0, 'OpenRouter').message, /OpenRouter rejected this key/);
});

test('stream errors preserve the provider code and only known transient errors can switch models', async () => {
  const detail = { code: 'rate_limit_exceeded' };
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ error: detail })}\n\n`));
      controller.close();
    },
  });
  await assert.rejects(readGroqStream(stream, () => {}), (error) => {
    assert.ok(error instanceof GroqStreamError);
    assert.deepEqual(error.detail, detail);
    assert.equal(groqStreamFailure(error.detail).recovery, 'alternate');
    return true;
  });
  assert.equal(groqStreamFailure({ code: 'content_filter' }).recovery, undefined);
  assert.equal(groqStreamFailure({ code: 'unknown' }).recovery, undefined);
});
