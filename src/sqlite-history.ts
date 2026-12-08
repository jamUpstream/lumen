import type { SQLiteDatabase } from 'expo-sqlite';
import type { MemoryFile } from './memory';
import type { Project } from './projects';
import type { Preferences, Thread, Turn } from './state';

type ThreadRow = { id: string; title: string; renamed: number; pinned_at: number | null; unread: number; updated_at: number; project_id: string | null };

export async function initializeChatDatabase(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  if (version > 6) throw new Error('This version of Lumen cannot read the chat database.');
  if (version === 6) return;

  await db.withTransactionAsync(async () => {
    if (version === 1) await db.execAsync('ALTER TABLE threads ADD COLUMN unread INTEGER NOT NULL DEFAULT 0;');
    if (version === 0) await db.execAsync(`
    CREATE TABLE IF NOT EXISTS preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      renamed INTEGER NOT NULL,
      pinned_at INTEGER,
      unread INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS turns (
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (thread_id, position)
    );
    `);
    if (version < 5) await db.execAsync(`
      CREATE TABLE IF NOT EXISTS memory_files (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS offline_models (
        id TEXT PRIMARY KEY NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        instructions TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      ALTER TABLE threads ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;
    `);
    await db.execAsync(`
      ALTER TABLE memory_files ADD COLUMN category TEXT CHECK (category IN ('topic', 'area', 'person'));
      PRAGMA user_version = 6;
    `);
  });
}

export function clearChatDatabase(db: SQLiteDatabase) {
  return db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM threads; DELETE FROM projects; DELETE FROM memory_files; DELETE FROM offline_models; DELETE FROM preferences;');
  });
}

export function readDatabaseMemory(db: SQLiteDatabase) {
  return db.getAllAsync<MemoryFile>('SELECT id, title, content, updated_at AS updatedAt, category FROM memory_files ORDER BY updated_at DESC, id DESC');
}

export async function saveDatabaseMemory(db: SQLiteDatabase, file: MemoryFile) {
  await db.runAsync(`
    INSERT INTO memory_files (id, title, content, updated_at, category) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title = excluded.title, content = excluded.content, updated_at = excluded.updated_at, category = excluded.category
  `, file.id, file.title, file.content, file.updatedAt, file.category ?? null);
}

export async function deleteDatabaseMemory(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM memory_files WHERE id = ?', id);
}

export async function readDatabasePreferences(db: SQLiteDatabase): Promise<Partial<Preferences> | null> {
  const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM preferences WHERE id = 1');
  return row ? JSON.parse(row.data) : null;
}

export async function writeDatabasePreferences(db: SQLiteDatabase, preferences: Partial<Preferences>) {
  await db.runAsync('INSERT INTO preferences (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    JSON.stringify(preferences));
}

export async function readDatabaseHistory(db: SQLiteDatabase): Promise<Thread[]> {
  const rows = await db.getAllAsync<ThreadRow>('SELECT * FROM threads ORDER BY updated_at DESC, id DESC');
  const messages = await db.getAllAsync<{ thread_id: string; data: string }>('SELECT thread_id, data FROM turns ORDER BY thread_id, position');
  const turnsByThread = new Map<string, Turn[]>();
  for (const { thread_id, data } of messages) {
    const turns = turnsByThread.get(thread_id) ?? [];
    turns.push(JSON.parse(data) as Turn);
    turnsByThread.set(thread_id, turns);
  }
  return rows.map(({ id, title, renamed, pinned_at, unread, updated_at, project_id }) => ({
    id, title, renamed: Boolean(renamed), pinnedAt: pinned_at ?? undefined, unread: Boolean(unread), updatedAt: updated_at,
    projectId: project_id ?? undefined, turns: turnsByThread.get(id) ?? [],
  }));
}

export function readDatabaseProjects(db: SQLiteDatabase) {
  return db.getAllAsync<Project>('SELECT id, name, instructions, updated_at AS updatedAt FROM projects ORDER BY updated_at DESC, id DESC');
}

export async function writeDatabaseHistory(db: SQLiteDatabase, previous: Thread[], next: Thread[], projects?: {
  previous: Project[]; next: Project[];
}) {
  const oldThreads = new Map(previous.map((thread) => [thread.id, thread]));
  const nextIds = new Set(next.map(({ id }) => id));

  await db.withTransactionAsync(async () => {
    if (projects && projects.previous !== projects.next) {
      const oldProjects = new Map(projects.previous.map((project) => [project.id, project]));
      for (const project of projects.next) {
        if (oldProjects.get(project.id) === project) continue;
        await db.runAsync(`
          INSERT INTO projects (id, name, instructions, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET name = excluded.name, instructions = excluded.instructions, updated_at = excluded.updated_at
        `, project.id, project.name, project.instructions, project.updatedAt);
      }
    }
    for (const id of oldThreads.keys()) {
      if (!nextIds.has(id)) await db.runAsync('DELETE FROM threads WHERE id = ?', id);
    }
    for (const thread of next) {
      const old = oldThreads.get(thread.id);
      if (old === thread) continue;
      await db.runAsync(`
        INSERT INTO threads (id, title, renamed, pinned_at, unread, updated_at, project_id) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title, renamed = excluded.renamed, pinned_at = excluded.pinned_at, unread = excluded.unread,
          updated_at = excluded.updated_at, project_id = excluded.project_id
      `, thread.id, thread.title, thread.renamed ? 1 : 0, thread.pinnedAt ?? null, thread.unread ? 1 : 0, thread.updatedAt, thread.projectId ?? null);

      if (old && old.turns.length > thread.turns.length) {
        await db.runAsync('DELETE FROM turns WHERE thread_id = ? AND position >= ?', thread.id, thread.turns.length);
      }
      for (const [index, turn] of thread.turns.entries()) {
        if (old?.turns[index] === turn) continue;
        await db.runAsync(`
          INSERT INTO turns (thread_id, position, data) VALUES (?, ?, ?)
          ON CONFLICT(thread_id, position) DO UPDATE SET data = excluded.data
        `, thread.id, index, JSON.stringify(turn));
      }
    }
    if (projects && projects.previous !== projects.next) {
      const ids = new Set(projects.next.map(({ id }) => id));
      for (const { id } of projects.previous) {
        if (!ids.has(id)) await db.runAsync('DELETE FROM projects WHERE id = ?', id);
      }
    }
  });
}
