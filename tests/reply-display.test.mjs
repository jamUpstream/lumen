import assert from 'node:assert/strict';
import test from 'node:test';
import { fencedReplyArtifact, isLongReply, replyExcerpt, replyPages } from '../src/reply-display.ts';

test('large saved replies use bounded pages without losing text or splitting UTF-16 pairs', () => {
  const unicode = 'x'.repeat(4_999) + '😀' + 'other content '.repeat(1_300);
  const pages = replyPages(unicode);
  assert.equal(pages.join(''), unicode);
  assert.equal(pages[0].length, 4_999);
  assert.ok(pages[1].startsWith('😀'));
  assert.ok(pages.every((page) => page.length <= 5_000));
  assert.ok(isLongReply(unicode));
});

test('short-line replies and inline code are limited by line count as well as size', () => {
  const source = 'x\n'.repeat(301);
  assert.ok(isLongReply(source));
  assert.equal(isLongReply('A normal reply.'), false);
  assert.equal(replyExcerpt(source), 'x\n'.repeat(36));
  assert.equal(replyExcerpt('z'.repeat(30_000)).length, 2_400);
  const pages = replyPages(source);
  assert.equal(pages.join(''), source);
  assert.deepEqual(pages.map((page) => page.length), [200, 200, 200, 2]);
});

test('large HTML and Markdown artifacts retain source inside their matching fences', () => {
  const code = '<main>\r\n' + '  <p>Text</p>\r\n'.repeat(1_000) + '</main>';
  const wrapped = ['Here is your page.', '```html', code, '```', 'Done.'].join('\r\n');
  assert.equal(fencedReplyArtifact(wrapped, 'html'), code);
  const markdown = ['# Guide', '```js', 'let value = 1;', '```'].join('\n');
  assert.equal(fencedReplyArtifact(['````md', markdown, '````'].join('\n'), 'markdown'), markdown);
  assert.equal(fencedReplyArtifact(['````text', '```html', '<p>Example</p>', '```', '````'].join('\n'), 'html'), undefined);
  assert.equal(fencedReplyArtifact('```html\n<p>unfinished</p>', 'html'), undefined);
});
