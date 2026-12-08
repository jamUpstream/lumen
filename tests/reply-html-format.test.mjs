import assert from 'node:assert/strict';
import test from 'node:test';
import { hasHtmlMarkup, normalizeChatReply, requestedReplyFormat } from '../src/reply-html.ts';

test('ordinary questions and explicit chat-only requests do not ask for artifacts', () => {
  assert.equal(requestedReplyFormat('What is arithmetic sequence'), 'chat');
  assert.equal(requestedReplyFormat('How do I make a form in HTML?', true), 'chat');
  assert.equal(requestedReplyFormat('Summarize the attached HTML file'), 'chat');
  assert.equal(requestedReplyFormat('What is a Markdown file?'), 'chat');
  assert.equal(requestedReplyFormat('Update the page, but I don’t need it as an HTML file', true, true), 'chat');
});

test('requested HTML and Markdown files keep their formats', () => {
  assert.equal(requestedReplyFormat('Make a basic calculator in HTML with a GUI'), 'html');
  assert.equal(requestedReplyFormat('Build a dashboard', true), 'html');
  assert.equal(requestedReplyFormat('Explain arithmetic sequences as an HTML file'), 'html');
  assert.equal(requestedReplyFormat('Create a .html file'), 'html');
  assert.equal(requestedReplyFormat('Make the buttons bigger', false, true), 'html');
  assert.equal(requestedReplyFormat('Write the notes as a Markdown file'), 'markdown');
});

test('recovers prose and JavaScript from the reported malformed HTML reply', () => {
  const prose = ['An arithmetic sequence has a constant difference.', '', '```javascript',
    'const sequence = [1, 3, 5, 7];', '```', '', 'The common difference is 2.'];
  assert.equal(normalizeChatReply(['```html', ...prose].join('\n')), prose.join('\n'));
  assert.equal(normalizeChatReply(['```html', ...prose, '```'].join('\n')), prose.join('\n'));
});

test('unwraps prose fences and leaves unrelated code and actual HTML code intact', () => {
  const code = ['```html', '<button type="button">Add</button>', '```'].join('\n');
  const guide = ['````markdown', '```html', 'Plain text used as an example fence.', '```', '````'].join('\n');
  assert.equal(hasHtmlMarkup(code), true);
  assert.equal(hasHtmlMarkup('for (let i = 0; i < 10; i++) {}'), false);
  assert.equal(normalizeChatReply(`\x60\x60\x60html\nExample prose.\n\x60\x60\x60\n\n${code}\n\n${guide}`),
    `Example prose.\n\n${code}\n\n${guide}`);
});
