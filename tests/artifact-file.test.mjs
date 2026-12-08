import assert from 'node:assert/strict';
import test from 'node:test';
import { artifactFile } from '../src/artifact-file.ts';

test('exports the exact HTML or Markdown source with a portable filename and type', () => {
  const html = '<title>Calculator</title>\r\n<script>const plus = "＋"</script>\n';
  assert.deepEqual(artifactFile('HTML', 'Calculator.html', html), { name: 'calculator.html', mimeType: 'text/html', source: html });
  const markdown = '# Gabay\n\nMagandang araw!\n';
  assert.deepEqual(artifactFile('Markdown', '../Gabay sa Pag-aaral.md', markdown), {
    name: 'gabay-sa-pag-aaral.md', mimeType: 'text/markdown', source: markdown,
  });
  assert.equal(artifactFile('HTML', 'CON.html', '').name, 'lumen-con.html');
  assert.equal(artifactFile('Markdown', '📝', '').name, 'lumen-export.md');
});
