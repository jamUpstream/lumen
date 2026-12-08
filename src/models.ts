import { totalMemory } from 'expo-device';
import { Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { geminiModel, openRouterModel } from './groq';
import type { Model } from './state';
import type { RoutingMode } from './theme';

const catalog = {
  compact: {
    id: 'compact', choice: 'SmolLM2 Compact', tier: 'Compact', name: 'SmolLM2 360M', size: '271 MB',
    use: 'Short answers and simple drafts', minStorage: 0.65, bytes: 270590560,
    filename: 'SmolLM2-360M-Instruct-Q4_K_M.gguf',
    sha256: '16c7f1667fea34bacad196a57b548effcb37614db4ab5677a20c8c7b823b9e63',
    url: 'https://huggingface.co/unsloth/SmolLM2-360M-Instruct-GGUF/resolve/391ed11137586e383b1be0fab9acf01d282c2e11/SmolLM2-360M-Instruct-Q4_K_M.gguf',
  },
  light: {
    id: 'light', choice: 'Qwen Small', tier: 'Light', name: 'Qwen3 0.6B', size: '397 MB',
    use: 'Everyday questions', minStorage: 1, bytes: 396705472,
    filename: 'Qwen3-0.6B-Q4_K_M.gguf',
    sha256: 'ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a',
    url: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf',
  },
  standard: {
    id: 'standard', choice: 'Qwen Standard', tier: 'Standard', name: 'Qwen3 1.7B', size: '1.11 GB',
    use: 'Everyday chat with more detail', minStorage: 2, bytes: 1107409472,
    filename: 'Qwen3-1.7B-Q4_K_M.gguf',
    sha256: 'b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897',
    url: 'https://huggingface.co/unsloth/Qwen3-1.7B-GGUF/resolve/d7f544eead698dbd1f15126ef60b45a1e1933222/Qwen3-1.7B-Q4_K_M.gguf',
  },
  advanced: {
    id: 'advanced', choice: 'Qwen Advanced', tier: 'Advanced', name: 'Qwen3 4B', size: '2.50 GB',
    use: 'Harder questions and help with code', minStorage: 4, bytes: 2497281120,
    filename: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    sha256: '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
    url: 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
  },
} as const;

const { compact, light, standard, advanced } = catalog;
export const offlineModels = Object.values(catalog);
export type OfflineModel = (typeof offlineModels)[number];
export type LocalModelId = OfflineModel['id'];
export type LocalChatModel = OfflineModel['choice'];

export const moreOnlineModels = [
  { name: 'Qwen 3.8 27B', badge: 'Online', description: 'Chat in different languages and get help with code' },
] as const;

export const modelChoices: { name: Model; badge: string; description: string }[] = [
  { name: 'Auto', badge: 'Recommended', description: 'Lumen picks a model for you' },
  { name: 'GPT-OSS 120B', badge: 'Online', description: 'Harder questions and help with code' },
  { name: 'GPT-OSS 20B', badge: 'Online', description: 'Quick answers to everyday questions' },
  { name: openRouterModel, badge: 'Online', description: 'OpenRouter picks a free model for you' },
  { name: geminiModel, badge: 'Online', description: 'Quick help with everyday tasks and photo questions' },
  ...offlineModels.map(({ choice, use }) => ({ name: choice, badge: 'On phone', description: use })),
];

export function localModel(model: Model) {
  return offlineModels.find(({ choice }) => choice === model);
}

export function preferredInstalledModel(isReady: (id: LocalModelId) => boolean) {
  return [light, standard, compact, advanced].find(({ id }) => isReady(id));
}

export function deviceModels() {
  const gb = 1_000_000_000;
  let storage: number | null = null;
  if (Platform.OS !== 'web') {
    try {
      const bytes = Paths.availableDiskSpace;
      if (Number.isFinite(bytes) && bytes > 0) storage = bytes / gb;
    } catch {
      // A recommendation can still use memory when storage is unavailable.
    }
  }
  const ram = totalMemory ? totalMemory / gb : null;
  let recommended: OfflineModel = light;
  if ((ram !== null && ram < 3.5) || (storage !== null && storage < light.minStorage)) {
    recommended = compact;
  } else if (ram !== null && ram >= 5.5 && storage !== null && storage >= standard.minStorage) {
    recommended = standard;
  }
  return { ram, storage, recommended };
}

export function previewModel(mode: RoutingMode, simulatedOffline: boolean, chosen: Model, text: string, installed?: LocalChatModel): Model {
  if (mode === 'Offline only' || (mode === 'Auto' && simulatedOffline)) return localModel(chosen)?.choice ?? installed ?? light.choice;
  if (chosen !== 'Auto' && !(mode === 'Online only' && localModel(chosen))) return chosen;
  return text.length > 180 || /\b(code|reason|debug)\b/i.test(text) ? 'GPT-OSS 120B' : 'GPT-OSS 20B';
}
