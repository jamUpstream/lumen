import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  clearChatDatabase, deleteDatabaseMemory, initializeChatDatabase, readDatabaseHistory, readDatabaseMemory, readDatabasePreferences, readDatabaseProjects,
  saveDatabaseMemory, writeDatabaseHistory, writeDatabasePreferences,
} from '../src/sqlite-history.ts';

function connect(path) {
  const db = new DatabaseSync(path);
  return {
    close: () => db.close(),
    execAsync: async (sql) => db.exec(sql),
    getFirstAsync: async (sql, ...params) => db.prepare(sql).get(...params),
    getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
    runAsync: async (sql, ...params) => db.prepare(sql).run(...params),
    async withTransactionAsync(operation) {
      db.exec('BEGIN');
      try {
        await operation();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('reset clears all local records and leaves the database ready for onboarding', async () => {
  const db = connect(':memory:');
  try {
    await initializeChatDatabase(db);
    await writeDatabasePreferences(db, { onboarded: true, name: 'Fixture' });
    await writeDatabaseHistory(db, [], [{ id: 'chat', title: 'Fixture', updatedAt: 1, turns: [
      { id: 'turn', prompt: 'Fixture chat', model: 'Gemini 3.5 Flash-Lite' },
    ], projectId: 'project' }], { previous: [], next: [{ id: 'project', name: 'Fixture', instructions: '', updatedAt: 1 }] });
    await saveDatabaseMemory(db, { id: 'memory', title: 'Fixture', content: 'Fixture memory', updatedAt: 1 });
    await db.runAsync('INSERT INTO offline_models (id, data) VALUES (?, ?)', 'light', '{}');
    await clearChatDatabase(db);
    assert.equal(await readDatabasePreferences(db), null);
    assert.deepEqual(await readDatabaseHistory(db), []);
    assert.deepEqual(await readDatabaseProjects(db), []);
    assert.deepEqual(await readDatabaseMemory(db), []);
    assert.deepEqual(await db.getAllAsync('SELECT * FROM offline_models'), []);
    assert.deepEqual(await db.getAllAsync('SELECT * FROM turns'), []);
    await writeDatabasePreferences(db, { onboarded: true, name: 'New setup' });
    assert.equal((await readDatabasePreferences(db)).name, 'New setup');
  } finally {
    db.close();
  }
});

test('SQLite preserves ordered turns, summaries, settings and pins across reopening, then cascades deletion', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lumen-sqlite-'));
  const path = join(directory, 'history.db');
  let db = connect(path);
  try {
    await initializeChatDatabase(db);
    assert.equal(await readDatabasePreferences(db), null);
    await writeDatabasePreferences(db, { name: 'Local profile', theme: 'Dark' });
    const first = { id: '1', prompt: 'A quote: \'hello\'', answer: '**First**', model: 'GPT-OSS 20B' };
    const pending = {
      id: '2', prompt: 'Pending response', model: 'GPT-OSS 20B', generating: true,
      contextSummaries: { online: { through: 1, turnId: '1', text: 'They used hello as the quote.' } },
    };
    const thread = { id: 'chat', title: 'Example', pinnedAt: 2, updatedAt: 3, turns: [first, pending] };
    await writeDatabaseHistory(db, [], [thread]);

    db.close();
    db = connect(path);
    await initializeChatDatabase(db);
    const history = await readDatabaseHistory(db);
    assert.deepEqual(history[0].turns, [first, pending]);
    assert.equal(history[0].pinnedAt, 2);
    assert.deepEqual(await readDatabasePreferences(db), { name: 'Local profile', theme: 'Dark' });

    const edited = { ...history[0], turns: [{ ...first, prompt: 'Edited' }, pending] };
    await assert.rejects(writeDatabaseHistory(db, history, [edited, { ...thread, id: 'invalid', updatedAt: null }]));
    assert.deepEqual(await readDatabaseHistory(db), history);
    await writeDatabaseHistory(db, history, [edited]);
    assert.equal((await readDatabaseHistory(db))[0].turns[0].prompt, 'Edited');
    await writeDatabaseHistory(db, [edited], []);
    assert.deepEqual(await readDatabaseHistory(db), []);
    assert.equal((await db.getFirstAsync('SELECT count(*) AS count FROM turns')).count, 0);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('version 1 history survives migration and unread remains durable', async () => {
  const db = connect(':memory:');
  try {
    await db.execAsync(`
      CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT, renamed INTEGER, pinned_at INTEGER, updated_at INTEGER);
      CREATE TABLE turns (thread_id TEXT, position INTEGER, data TEXT, PRIMARY KEY (thread_id, position));
      INSERT INTO threads VALUES ('existing', 'Existing chat', 0, 1, 2);
      INSERT INTO turns VALUES ('existing', 0, '{"id":"message","prompt":"Keep me","model":"Auto"}');
      PRAGMA user_version = 1;
    `);
    await initializeChatDatabase(db);
    const history = await readDatabaseHistory(db);
    assert.equal(history[0].turns[0].prompt, 'Keep me');
    assert.equal(history[0].unread, false);
    await writeDatabaseHistory(db, history, [{ ...history[0], unread: true }]);
    assert.equal((await readDatabaseHistory(db))[0].unread, true);
  } finally {
    db.close();
  }
});

test('version 2 adds editable memory files independently of existing chats', async () => {
  const db = connect(':memory:');
  try {
    await initializeChatDatabase(db);
    await writeDatabasePreferences(db, { name: 'Local profile' });
    const thread = { id: 'source', title: 'A chat', updatedAt: 1, turns: [{ id: '1', prompt: 'Old chat' }] };
    await writeDatabaseHistory(db, [], [thread]);
    await db.execAsync('ALTER TABLE threads DROP COLUMN project_id; DROP TABLE projects; DROP TABLE memory_files; PRAGMA user_version = 2;');
    await initializeChatDatabase(db);
    assert.deepEqual(await readDatabaseMemory(db), []);
    const note = { id: 'memory', title: 'Build defaults', content: 'Use TypeScript.', updatedAt: 2, category: 'topic' };
    await saveDatabaseMemory(db, note);
    const updated = { ...note, content: 'Use Expo.', updatedAt: 3, category: 'area' };
    await saveDatabaseMemory(db, updated);
    assert.deepEqual((await readDatabaseMemory(db)).map((file) => ({ ...file })), [updated]);
    await deleteDatabaseMemory(db, note.id);
    assert.deepEqual(await readDatabaseMemory(db), []);
    assert.equal((await readDatabaseHistory(db))[0].title, thread.title);
    assert.deepEqual(await readDatabasePreferences(db), { name: 'Local profile' });
  } finally {
    db.close();
  }
});

test('version 3 keeps memory and settings when adding offline model records', async () => {
  const db = connect(':memory:');
  try {
    await initializeChatDatabase(db);
    const note = { id: 'memory', title: 'Build defaults', content: 'Use Expo.', updatedAt: 2 };
    await saveDatabaseMemory(db, note);
    await writeDatabasePreferences(db, { mode: 'Offline only' });
    await db.execAsync('ALTER TABLE threads DROP COLUMN project_id; DROP TABLE projects; DROP TABLE offline_models; ALTER TABLE memory_files DROP COLUMN category; PRAGMA user_version = 3;');
    await initializeChatDatabase(db);
    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 6);
    assert.equal((await readDatabaseMemory(db))[0].content, note.content);
    assert.deepEqual(await readDatabasePreferences(db), { mode: 'Offline only' });
    assert.deepEqual(await db.getAllAsync('SELECT data FROM offline_models'), []);
  } finally {
    db.close();
  }
});

test('upgrading the existing version 5 database preserves legacy memory and accepts categorized edits', async () => {
  const db = connect(':memory:');
  try {
    await initializeChatDatabase(db);
    await db.execAsync('ALTER TABLE memory_files DROP COLUMN category; PRAGMA user_version = 5;');
    await db.runAsync('INSERT INTO memory_files (id, title, content, updated_at) VALUES (?, ?, ?, ?)',
      'legacy', 'Release work', 'Use the Android signing key.', 1);
    await initializeChatDatabase(db);
    assert.deepEqual({ ...(await readDatabaseMemory(db))[0] }, {
      id: 'legacy', title: 'Release work', content: 'Use the Android signing key.', updatedAt: 1, category: null,
    });
    await saveDatabaseMemory(db, { id: 'legacy', title: 'Release work', content: 'Keep release signing consistent.', updatedAt: 2, category: 'area' });
    assert.equal((await readDatabaseMemory(db))[0].category, 'area');
  } finally {
    db.close();
  }
});

test('version 4 migrates chats into a workspace and deleting a project keeps its conversations', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'lumen-projects-'));
  const path = join(directory, 'history.db');
  let db = connect(path);
  try {
    await initializeChatDatabase(db);
    const chat = { id: 'chat', title: 'Seed catalog', updatedAt: 1, turns: [{ id: 'turn', prompt: 'Keep this chat' }] };
    await writeDatabaseHistory(db, [], [chat]);
    await db.execAsync('ALTER TABLE threads DROP COLUMN project_id; DROP TABLE projects; ALTER TABLE memory_files DROP COLUMN category; PRAGMA user_version = 4;');
    await initializeChatDatabase(db);
    const history = await readDatabaseHistory(db);
    assert.equal(history[0].projectId, undefined);
    assert.deepEqual(history[0].turns, chat.turns);

    const projects = [{ id: 'garden', name: 'Garden', instructions: 'Use metric units.', updatedAt: 10 }];
    const filed = [{ ...history[0], projectId: 'garden' }];
    await assert.rejects(writeDatabaseHistory(db, history, [{ ...history[0], projectId: 'unknown' }],
      { previous: [], next: projects }));
    assert.deepEqual(await readDatabaseProjects(db), []);
    assert.deepEqual(await readDatabaseHistory(db), history);
    await writeDatabaseHistory(db, history, filed, { previous: [], next: projects });
    db.close();
    db = connect(path);
    await initializeChatDatabase(db);
    assert.deepEqual((await readDatabaseProjects(db)).map((project) => ({ ...project })), projects);
    assert.equal((await readDatabaseHistory(db))[0].projectId, 'garden');

    await writeDatabaseHistory(db, filed, history, { previous: projects, next: [] });
    assert.deepEqual(await readDatabaseProjects(db), []);
    assert.deepEqual(await readDatabaseHistory(db), history);
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
