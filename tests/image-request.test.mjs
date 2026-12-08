import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatImagePrompt, imageRevisionPrompt, imageRevisionTarget } from '../src/image-request.ts';

test('direct image requests use the composer text and text questions stay in chat', () => {
  for (const prompt of ['Generate an image of a paper boat', 'Can you create a picture of a fox?', 'Please make me an illustration of a forest']) {
    assert.equal(chatImagePrompt(prompt), prompt);
  }
  for (const prompt of ['How do I generate an image?', 'Generate an image prompt for a fox', 'Create an image generator',
    'Generate an image of the layout in HTML', 'What is in this photo?', 'Write code to generate an image']) {
    assert.equal(chatImagePrompt(prompt), undefined);
  }
});

test('image requests that point to a previous turn carry its context', () => {
  const previous = { prompt: 'Design a lantern', answer: 'A blue lantern with star-shaped cutouts' };
  const request = 'Generate an image for this';
  assert.equal(chatImagePrompt(request), request);
  assert.match(chatImagePrompt(request, previous), /Design a lantern\nA blue lantern with star-shaped cutouts$/);
  assert.equal(chatImagePrompt('Make an image of a boat', previous), 'Make an image of a boat');
});

test('image follow-ups target the latest image and recover from earlier text replies to an image edit', () => {
  const original = { prompt: 'Generate an image of a blue paper boat', imageJobId: 'blue-boat' };
  const revision = { prompt: 'Change the color into red' };
  assert.equal(imageRevisionTarget(revision.prompt, [original]), 'blue-boat');
  assert.equal(imageRevisionTarget('Can you make it red instead?', [original, revision]), 'blue-boat');
  assert.equal(imageRevisionTarget('Make the background white', [original, { ...revision, imageJobId: 'red-boat' }]), 'red-boat');
  const afterDifferentTopic = [original, { prompt: 'Build a website' }];
  assert.equal(imageRevisionTarget('Make it red', afterDifferentTopic), undefined);
  assert.equal(imageRevisionTarget('Change the previous image to red', afterDifferentTopic), 'blue-boat');
  for (const prompt of ['Change the button color to red', 'Change the color using CSS', 'Why is the boat blue?', 'Make me a calculator']) {
    assert.equal(imageRevisionTarget(prompt, [original]), undefined);
  }
  assert.equal(imageRevisionTarget(revision.prompt, []), undefined);
});

test('corrections in prose can edit the last image, including after an older text reply', () => {
  const boat = { prompt: 'Generate an image of blue paper boat', imageJobId: 'paper-boat' };
  const correction = 'That was not a blue paper boat, it was yellow. Kindly update it';
  assert.equal(imageRevisionTarget(correction, [boat]), 'paper-boat');
  assert.equal(imageRevisionTarget('Please fix it', [boat, { prompt: correction }]), 'paper-boat');
  for (const prompt of ['The boat is yellow. Fix it.', 'That came out yellow; can you make it blue?',
    'That came out yellow please fix it', 'I asked for a blue boat, not yellow.', 'It should be blue.',
    'No, blue paper, not yellow.']) {
    assert.equal(imageRevisionTarget(prompt, [boat]), 'paper-boat', prompt);
  }
  for (const prompt of ['That is yellow. Why did that happen?', 'I like it. Can you explain the colors?',
    'Do not update it.', 'Please explain how to change the color.', 'The button is yellow. Kindly update it.']) {
    assert.equal(imageRevisionTarget(prompt, [boat]), undefined, prompt);
  }
  assert.equal(imageRevisionTarget(correction, [{ prompt: 'Write a poem' }]), undefined);
  assert.equal(imageRevisionTarget('It should be blue', [boat, { prompt: 'Build a website' }]), undefined);
  const editPrompt = imageRevisionPrompt(correction, boat.prompt, 2048);
  assert.ok(editPrompt.startsWith(correction));
  assert.ok(editPrompt.includes(boat.prompt));
  const chainedPrompt = imageRevisionPrompt('Make it a darker shade', editPrompt, 170);
  assert.ok(chainedPrompt.length <= 170);
  assert.ok(chainedPrompt.startsWith('Make it a darker shade'));
});
