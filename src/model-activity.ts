import type { OnlineProvider } from './groq';

export type ModelActivity = {
  provider: OnlineProvider | 'local' | 'cloudflare';
  model: string;
  kind: 'reply' | 'context' | 'plan' | 'image';
  status: 'completed' | 'failed' | 'stopped';
  tokens?: number;
  startedAt: number;
  durationMs: number;
};

export const modelActivityLimit = 200;

export function summarizeModelActivity(entries: readonly ModelActivity[]) {
  const models = new Map<string, { provider: ModelActivity['provider']; model: string; requests: number; completed: number; tokens?: number }>();
  for (const entry of entries) {
    const { provider, model, tokens } = entry;
    const id = `${provider}:${model}`;
    const summary = models.get(id) ?? { provider, model, requests: 0, completed: 0 };
    summary.requests++;
    if (entry.status === 'completed') summary.completed++;
    if (tokens !== undefined) summary.tokens = (summary.tokens ?? 0) + tokens;
    models.set(id, summary);
  }
  return [...models.values()].sort((a, b) => b.requests - a.requests || a.model.localeCompare(b.model));
}
