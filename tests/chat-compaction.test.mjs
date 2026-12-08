import assert from 'node:assert/strict';
import test from 'node:test';
import { clearLaterSummaries, historyBefore, latestCodeReply, localChatSummary, nextSummaryBatch, recentChat, savedChatSummary, summaryContext } from '../src/chat-compaction.ts';

const turns = (count) => Array.from({ length: count }, (_, index) => ({
  id: `turn-${index}`, prompt: `Question ${index}`, answer: `Answer ${index}`, source: 'groq', model: 'Auto',
}));

test('compacts a batch on overflow and reuses the summary without repeating covered turns', () => {
  const before = turns(13);
  const recent = recentChat(before, 'online', 12, 24000);
  const remaining = recentChat(before, 'online', 8, 24000);
  const batch = nextSummaryBatch(before, 'online', undefined, recent[0].index, remaining[0].index, 8000);
  assert.equal(batch.through, 5);
  assert.match(batch.earlier, /Question 0/);
  assert.match(batch.earlier, /Question 4/);
  assert.doesNotMatch(batch.earlier, /Question 5/);

  const saved = { through: batch.through, turnId: batch.turnId, text: 'They chose a blue calculator.' };
  before.push({ ...turns(14)[13], contextSummaries: { online: saved } });
  const current = turns(15)[14];
  assert.equal(savedChatSummary(current, before, 'online'), saved);
  assert.match(summaryContext(saved), /blue calculator/);
  const nextRecent = recentChat(before, 'online', 12, 24000, saved);
  assert.equal(nextRecent[0].index, 5);
  assert.equal(nextSummaryBatch(before, 'online', saved, nextRecent[0].index, 6, 8000), undefined);
});

test('large history batches remain bounded, advance in order, and respect route visibility', () => {
  const before = turns(8);
  before[0] = { ...before[0], prompt: 'first detail ' + 'x'.repeat(15000) + ' last correction', source: 'local', answer: 'local-only output' };
  before[1].source = 'memory';
  const batch = nextSummaryBatch(before, 'online', undefined, 2, 6, 240);
  assert.ok(batch.earlier.length <= 240);
  assert.match(batch.earlier, /first detail[\s\S]*last correction/);
  assert.doesNotMatch(batch.earlier, /local-only output|Question 1/);
  assert.ok(batch.through < 6, 'a bounded batch leaves remaining history eligible for future summaries');
  const local = nextSummaryBatch(before, 'local', undefined, 2, 6, 240);
  assert.match(local.earlier, /local-only output/);
  const saved = { through: batch.through, turnId: batch.turnId, text: 'Summary so far' };
  const next = nextSummaryBatch(before, 'online', saved, 6, 6, 240);
  assert.ok(next.through > saved.through);
  assert.match(next.earlier, new RegExp(`Question ${saved.through}`));
});

test('changing an older turn invalidates only checkpoints that cover it', () => {
  const before = turns(13);
  const online = { through: 3, turnId: 'turn-2', text: 'Earlier answer' };
  const local = { through: 5, turnId: 'turn-4', text: 'Includes the changed turn' };
  before[9].contextSummaries = { online };
  before[10].contextSummaries = { local };
  const next = clearLaterSummaries(before, 'turn-3');
  assert.equal(savedChatSummary(next[12], next, 'online'), online);
  assert.equal(savedChatSummary(next[12], next, 'local'), undefined);
  assert.equal(savedChatSummary(next[2], next, 'online'), undefined);
  assert.equal(historyBefore(next[2], next).length, 2);
  assert.equal(before[10].contextSummaries.local, local);
});

test('code revision finds the prior online artifact across providers and excludes private on-device outputs', () => {
  const html = '```html\n<html><button>Calculate</button></html>\n```';
  const before = [
    { id: '1', prompt: 'Create a calculator', answer: html, model: 'OpenRouter Free', source: 'openrouter' },
    { id: '2', prompt: 'Try this on device', answer: '```html\n<h1>On device</h1>\n```', model: 'Qwen Small', source: 'local' },
    { id: '3', prompt: 'What can change?', answer: 'impeccable polish calculator.html', model: 'Auto', source: 'groq' },
  ];
  assert.deepEqual(latestCodeReply(before, 'online'), { index: 0, prompt: 'Create a calculator', answer: html });
  assert.equal(latestCodeReply(before, 'local').index, 1);
});

test('offline handoff can seed compaction from online history without losing on-device replies', () => {
  const before = turns(5);
  const online = { through: 3, turnId: 'turn-2', text: 'Keep keyboard support.' };
  const local = { through: 2, turnId: 'turn-1', text: 'Local implementation decisions.' };
  assert.equal(localChatSummary(before, undefined, online), online);
  assert.equal(localChatSummary(before, local, online), local);
  before[1].source = 'local';
  assert.equal(localChatSummary(before, undefined, online), undefined);
  assert.equal(localChatSummary(turns(2), undefined, online), undefined);
});
