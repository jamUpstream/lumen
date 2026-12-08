import type { OnlineProvider } from './groq';

export async function readOnlineKey(_provider: OnlineProvider | 'cloudflare'): Promise<string | null> {
  return null;
}

// Browser credentials only live in the current Lumen provider instance.
export async function persistOnlineKey(_provider: OnlineProvider | 'cloudflare', _key: string | null) {}
