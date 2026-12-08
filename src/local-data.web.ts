import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearLegacyPreferences } from './local-preferences';
import type { MemoryFile } from './memory';
import { type LocalModelId, offlineModels } from './models';
import type { StoredModel } from './offline-model-types';
import type { ChatWorkspace } from './projects';

export { readLegacyPreferences as readPreferences, writeLegacyPreferences as writePreferences } from './local-preferences';

const historyKey = 'lumen.history.v1';
const memoryKey = 'lumen.memory.v1';
let memoryWrites = Promise.resolve();

export async function readHistory(): Promise<ChatWorkspace> {
  const snapshot = await AsyncStorage.getItem(historyKey);
  const stored = snapshot ? JSON.parse(snapshot) : [];
  return Array.isArray(stored) ? { threads: stored, projects: [] } : stored;
}

export function writeHistory(_previous: ChatWorkspace, next: ChatWorkspace) {
  return AsyncStorage.setItem(historyKey, JSON.stringify(next));
}

export async function readMemoryFiles(): Promise<MemoryFile[]> {
  const snapshot = await AsyncStorage.getItem(memoryKey);
  return snapshot ? JSON.parse(snapshot) : [];
}

function changeMemoryFiles(change: (files: MemoryFile[]) => MemoryFile[]) {
  const write = memoryWrites.then(async () => AsyncStorage.setItem(memoryKey, JSON.stringify(change(await readMemoryFiles()))));
  memoryWrites = write.catch(() => {});
  return write;
}

export function saveMemoryFile(file: MemoryFile) {
  return changeMemoryFiles((files) => [file, ...files.filter(({ id }) => id !== file.id)]);
}

export function deleteMemoryFile(id: string) {
  return changeMemoryFiles((files) => files.filter((file) => file.id !== id));
}

export async function readInstalledModels() {
  const rows = await AsyncStorage.multiGet(offlineModels.map(({ id }) => modelStorageKey(id)));
  return rows.flatMap(([, data]) => data ? [JSON.parse(data) as StoredModel] : []);
}

function modelStorageKey(id: LocalModelId) {
  return 'lumen.model.' + id;
}

export async function writeInstalledModel(id: LocalModelId, entry?: StoredModel) {
  const key = modelStorageKey(id);
  if (entry) await AsyncStorage.setItem(key, JSON.stringify(entry));
  else await AsyncStorage.removeItem(key);
}

export async function clearLocalData() {
  await memoryWrites;
  await AsyncStorage.multiRemove([historyKey, memoryKey, ...offlineModels.map(({ id }) => modelStorageKey(id))]);
  await clearLegacyPreferences();
}
