import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import { clearLegacyPreferences, readLegacyPreferences } from './local-preferences';
import type { MemoryFile } from './memory';
import type { LocalModelId } from './models';
import type { StoredModel } from './offline-model-types';
import type { ChatWorkspace } from './projects';
import { clearChatDatabase, deleteDatabaseMemory, initializeChatDatabase, readDatabaseHistory, readDatabaseMemory, readDatabasePreferences,
  readDatabaseProjects, saveDatabaseMemory, writeDatabaseHistory, writeDatabasePreferences } from './sqlite-history';
import type { Preferences } from './state';

let database: Promise<SQLiteDatabase> | undefined;
let operations = Promise.resolve();

function withDatabase<T>(operation: (db: SQLiteDatabase) => Promise<T>) {
  const result = operations.then(async () => {
    database ??= openDatabaseAsync('lumen.db').then(async (db) => {
      try {
        await initializeChatDatabase(db);
        return db;
      } catch (error) {
        await db.closeAsync().catch(() => {});
        throw error;
      }
    }).catch((error) => {
      database = undefined;
      throw error;
    });
    return operation(await database);
  });
  // Only this queue uses the connection, so settings writes can't join a history transaction.
  operations = result.then(() => {}, () => {});
  return result;
}

export async function readPreferences() {
  return withDatabase(async (db) => {
    const saved = await readDatabasePreferences(db);
    if (saved) return saved;
    const previous = await readLegacyPreferences();
    if (previous) await writeDatabasePreferences(db, previous);
    return previous;
  });
}

export function writePreferences(preferences: Preferences) {
  return withDatabase((db) => writeDatabasePreferences(db, preferences));
}

export function readHistory(): Promise<ChatWorkspace> {
  return withDatabase(async (db) => ({ threads: await readDatabaseHistory(db), projects: await readDatabaseProjects(db) }));
}

export function writeHistory(previous: ChatWorkspace, next: ChatWorkspace) {
  return withDatabase((db) => writeDatabaseHistory(db, previous.threads, next.threads, { previous: previous.projects, next: next.projects }));
}

export function readMemoryFiles() {
  return withDatabase(readDatabaseMemory);
}

export function saveMemoryFile(file: MemoryFile) {
  return withDatabase((db) => saveDatabaseMemory(db, file));
}

export function deleteMemoryFile(id: string) {
  return withDatabase((db) => deleteDatabaseMemory(db, id));
}

export function readInstalledModels() {
  return withDatabase(async (db) => {
    const rows = await db.getAllAsync<{ data: string }>('SELECT data FROM offline_models');
    return rows.map(({ data }) => JSON.parse(data) as StoredModel);
  });
}

export function writeInstalledModel(id: LocalModelId, entry?: StoredModel) {
  return withDatabase(async (db) => {
    if (entry) {
      await db.runAsync('INSERT INTO offline_models (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', id, JSON.stringify(entry));
    } else {
      await db.runAsync('DELETE FROM offline_models WHERE id = ?', id);
    }
  });
}

export function clearLocalData() {
  return withDatabase(async (db) => {
    for (const directory of [new Directory(Paths.document, 'offline-models'), new Directory(Paths.cache, 'artifact-exports')]) {
      if (directory.exists) directory.delete();
    }
    for (const entry of Paths.document.list()) {
      if (entry instanceof File && /^lumen-profile-\d+\.[a-z0-9]+$/i.test(entry.name)) entry.delete();
    }
    await clearLegacyPreferences();
    await clearChatDatabase(db);
  });
}
