import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replyAlertKind, shouldOfferReplyAlerts } from '../src/reply-alert-policy.ts';

test('reply prompts are intermittent and wait a week between offers', () => {
  const now = Date.UTC(2026, 11, 8);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(shouldOfferReplyAlerts(0, now, 0.1), true);
  assert.equal(shouldOfferReplyAlerts(0, now, 0.25), false);
  assert.equal(shouldOfferReplyAlerts(now - 6 * day, now, 0.1), false);
  assert.equal(shouldOfferReplyAlerts(now - 7 * day, now, 0.1), true);
});

test('reply alerts distinguish a response, a clarification and an error', () => {
  assert.equal(replyAlertKind({ answer: 'The answer is 42.' }), 'ready');
  assert.equal(replyAlertKind({ answer: 'I can update the sheet. Which file should I use?' }), 'input');
  assert.equal(replyAlertKind({ answer: 'The heading is “What is Wi-Fi?”' }), 'ready');
  assert.equal(replyAlertKind({ answer: 'Partial reply', failed: true }), 'failed');
  assert.equal(replyAlertKind({ answer: '   ' }), undefined);
});
