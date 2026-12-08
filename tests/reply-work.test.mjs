import assert from 'node:assert/strict';
import test from 'node:test';
import { changeMemoryFile, conversationMemory, conversationMemoryTurns, memoryCategory, memoryChangeRequest, memoryInstructions,
  newMemoryFile, relevantMemories, rememberFacts, shouldArchiveConversation } from '../src/memory.ts';
import { summarizeModelActivity } from '../src/model-activity.ts';
import { answerWithOutline, planLargeRequest, stopReplySteps, taskOutlinePrompt } from '../src/reply-work.ts';

test('memory surfaces matching facts and standing reply preferences within the request budget', () => {
  const files = [
    { id: '1', title: 'Companion', content: 'My dog is named Pepper.', updatedAt: 3 },
    { id: '2', title: 'Style', content: 'I prefer short replies.', updatedAt: 2 },
    { id: '3', title: 'Travel', content: 'Summer hike in Sagada.', updatedAt: 1 },
  ];
  const memories = relevantMemories('What is my dog called?', files, 300);
  assert.deepEqual(memories.map(({ title }) => title), ['Companion', 'Style']);
  assert.deepEqual(relevantMemories('Hello!', files, 300).map(({ title }) => title), ['Style']);
  assert.match(memoryInstructions(memories), /My dog is named Pepper/);
  const bounded = relevantMemories('Where is Pepper?', [{ ...files[0], content: 'Pepper '.repeat(100) }], 60);
  assert.equal(bounded.length, 1);
  assert.ok(bounded.every(({ title, content }) => title.length + content.length <= 60));
});

test('conversation notes keep relevant questions and reply takeaways across chats', () => {
  const turns = [
    { prompt: 'Create a GUI for an HTML calculator.', answer: 'A four-column keypad preserves operator alignment.\n```html\n<button>Do not put raw code in memory</button>\n```', source: 'gemini' },
    { prompt: 'I prefer brief replies. My current project uses TypeScript.', answer: 'I’ll keep it brief.', source: 'groq' },
    { prompt: 'My password is test-only-123.', answer: 'Sensitive details should stay private.', source: 'local' },
    { prompt: 'This stream has not finished.', answer: 'Partial', generating: true },
    { prompt: 'What do you remember?', answer: 'Recalled output', source: 'memory' },
  ];
  const file = conversationMemory('chat', conversationMemoryTurns(turns));
  assert.equal(file.id, 'conversation-chat');
  assert.match(file.content, /four-column keypad/);
  assert.match(file.content, /User context: My current project uses TypeScript/);
  assert.doesNotMatch(file.content, /raw code|test-only|Partial|Recalled output/);
  const related = relevantMemories('Help me improve the interface for another project.', [file], 420);
  assert.match(related[0].content, /operator alignment/);
  assert.equal(relevantMemories('When do flowers bloom?', [file], 420)[0].content, 'Preference: I prefer brief replies.');
  assert.equal(relevantMemories('HTML calculator', [file], 420, { currentMemoryId: file.id })[0].content, 'Preference: I prefer brief replies.');
  const update = conversationMemory('chat', conversationMemoryTurns([...turns, {
    prompt: 'Add keyboard shortcuts.', answer: 'Enter evaluates the expression.', source: 'local',
  }]));
  assert.equal(update.id, file.id);
  assert.match(update.content, /Enter evaluates the expression/);
  assert.match(relevantMemories('Keyboard shortcuts', [update], 500, { route: 'local' })[0].content, /Enter evaluates the expression/);
  assert.doesNotMatch(relevantMemories('Keyboard shortcuts', [update], 500)[0].content, /Enter evaluates the expression/);
});

test('planning targets deliverable requests and carries a bounded checklist into the final answer', () => {
  const request = 'Create a basic calculator on HTML';
  assert.equal(planLargeRequest(request), true);
  assert.equal(planLargeRequest('How do binary numbers work?'), false);
  assert.match(taskOutlinePrompt(request), /public checklist/);
  const longOutline = 'x'.repeat(900);
  assert.equal(answerWithOutline(request, longOutline).match(/x+/g).at(-1).length, 700);
});

test('memory learns categorized facts, combines turns, and recalls current details without stale values', () => {
  const seed = rememberFacts("I'm building Lumen, an offline chat app. Jan is my teammate. For frontend work, I prefer React.", [], '', new Set(), 1);
  assert.deepEqual(seed.files.map(memoryCategory), ['area', 'person', 'topic']);
  const next = rememberFacts("Lumen uses React Native. Lumen's deadline moved to Friday. Jan now handles QA.", seed.files, '', new Set(), 2);
  const correction = rememberFacts('Its deadline moved to Monday. We added swipe gestures.', next.files, 'Lumen uses React Native.', new Set(), 3);
  const project = correction.files[0];
  assert.equal(project.id, seed.files[0].id);
  assert.match(project.content, /React Native[\s\S]+deadline: Monday[\s\S]+swipe gestures/);
  assert.doesNotMatch(project.content, /Friday/);
  assert.match(next.files[1].content, /teammate[\s\S]+handles QA/);
  assert.equal(rememberFacts('Lumen uses React Native.', [project]).files.length, 0);
  assert.equal(rememberFacts('Lumen uses Svelte.', [], '', new Set([project.id])).files.length, 0);
  assert.equal(rememberFacts('Lumen uses Svelte.', [project], '', new Set(), 2).files.length, 0);
  assert.equal(rememberFacts('Its deadline moved to Monday.', []), undefined);
  assert.equal(rememberFacts('My password is a private code.', seed.files), undefined);
  assert.deepEqual(relevantMemories('When do flowers bloom?', seed.files, 800), []);
  assert.match(relevantMemories('What is the Lumen deadline?', [project], 800)[0].content, /Monday/);
  assert.equal(shouldArchiveConversation('What is the Lumen deadline?', [project]), false);
  assert.equal(shouldArchiveConversation('How do binary number conversions work?', [project]), true);
  assert.equal(memoryChangeRequest('Forget Jan', next.files).title, 'Jan');
  assert.equal(changeMemoryFile(project, 'move to Topics').category, 'topic');
  assert.equal(newMemoryFile('Person: Jan\nTeam lead').content, 'Team lead');
  assert.equal(conversationMemoryTurns([{ prompt: 'This was paused.', answer: 'Paused.', memorySkipped: true }]).length, 0);
});

test('model usage groups by provider and model and counts only reported tokens', () => {
  const entry = { provider: 'groq', model: 'Model A', kind: 'reply', status: 'completed', startedAt: 10, durationMs: 40 };
  const summary = summarizeModelActivity([
    { ...entry, tokens: 14 }, { ...entry, status: 'failed' }, { ...entry, kind: 'context', tokens: 20 },
    { ...entry, provider: 'local' },
  ]);
  assert.deepEqual(summary, [
    { provider: 'groq', model: 'Model A', requests: 3, completed: 2, tokens: 34 },
    { provider: 'local', model: 'Model A', requests: 1, completed: 1 },
  ]);
});

test('stopping a reply keeps completed activity and marks the outstanding step', () => {
  const steps = [{ title: 'Load memory', status: 'done' }, { title: 'Prepare outline', status: 'running' }];
  assert.deepEqual(stopReplySteps(steps).map(({ status }) => status), ['done', 'stopped']);
  assert.equal(steps[1].status, 'running');
});
