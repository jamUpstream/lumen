export type GroqUsage = {
  remainingRequests?: number;
  remainingTokens?: number;
  resetRequests?: string;
  resetTokens?: string;
  retryAfter?: string;
  totalTokens?: number;
};

type Usage = { total_tokens?: number };
export type GroqChunk = {
  model?: string;
  choices?: { delta?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  usage?: Usage | null;
  x_groq?: { usage?: Usage };
  error?: unknown;
};

export class GroqStreamError extends Error {
  readonly detail: unknown;

  constructor(detail: unknown) {
    super('Groq stream error');
    this.detail = detail;
  }
}

export async function readGroqStream(body: ReadableStream<Uint8Array>, onChunk: (chunk: GroqChunk) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const events = buffer.split(/\r?\n\r?\n/u);
      buffer = events.pop() ?? '';
      if (done && buffer.trim()) events.push(buffer);
      for (const event of events) {
        const data = event.split(/\r?\n/u).filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart()).join('\n').trim();
        if (!data) continue;
        if (data === '[DONE]') return;
        const chunk = JSON.parse(data) as GroqChunk;
        if (!chunk || typeof chunk !== 'object') throw new Error('Groq stream error');
        if (chunk.error) throw new GroqStreamError(chunk.error);
        onChunk(chunk);
      }
      if (done) throw new Error('Groq stream ended early');
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
