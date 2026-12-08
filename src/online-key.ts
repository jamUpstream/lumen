import type { OnlineProvider } from './groq';

export async function readOnlineKey(provider: OnlineProvider | 'cloudflare') {
  const store = await import('expo-secure-store');
  return store.getItemAsync(`lumen.${provider}.key`, { keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function persistOnlineKey(provider: OnlineProvider | 'cloudflare', key: string | null) {
  const storageKey = `lumen.${provider}.key`;
  const store = await import('expo-secure-store');
  if (key) await store.setItemAsync(storageKey, key, { keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  else await store.deleteItemAsync(storageKey);
}
