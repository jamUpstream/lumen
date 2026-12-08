import { toByteArray } from 'base64-js';
import { imageCredentials, imageModels, maxImagePromptLength, maxImageReferenceBase64, requestWorkersAI, type ImageGeneration, type ImageModel } from '../../src/cloudflare-workers-ai';
import { imageExtension } from '../../src/media';

const responseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function failure(status: number) {
  return Response.json({ success: false }, { status, headers: responseHeaders });
}

async function readPayload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return;
  let length = 0;
  const decoder = new TextDecoder();
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(text + decoder.decode());
      length += chunk.value.byteLength;
      if (length > maxImageReferenceBase64 + 16 * 1024) {
        void reader.cancel().catch(() => undefined);
        return;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    return undefined;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  if (!/^application\/json\b/iu.test(request.headers.get('content-type') ?? '')) return failure(415);
  const token = /^Bearer ([a-z\d_-]{20,256})$/iu.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return failure(401);

  const payload = await readPayload(request);
  const connection = typeof payload?.accountId === 'string' ? imageCredentials(payload.accountId, token) : undefined;
  if (!connection) return failure(400);

  let generation: ImageGeneration | undefined;
  let reference: Blob | undefined;
  if (payload.generation !== undefined) {
    const { model, prompt, referenceImage } = payload.generation ?? {};
    if (typeof model !== 'string' || !Object.hasOwn(imageModels, model)
      || typeof prompt !== 'string' || !prompt.trim() || prompt.length > maxImagePromptLength) return failure(400);
    generation = { model: model as ImageModel, prompt };
    if (referenceImage !== undefined) {
      if (model !== 'FLUX.2 Klein 4B' || typeof referenceImage !== 'string' || referenceImage.length > maxImageReferenceBase64
        || referenceImage.length % 4 || !/^[a-z\d+/]+={0,2}$/iu.test(referenceImage)) return failure(400);
      const bytes = new Uint8Array(toByteArray(referenceImage));
      if (imageExtension(bytes) !== 'jpeg') return failure(400);
      reference = new Blob([bytes], { type: 'image/jpeg' });
    }
  }

  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(generation ? 90_000 : 15_000)]);
    const upstream = await requestWorkersAI(connection, signal, generation, reference);
    const headers = new Headers(responseHeaders);
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) headers.set('Retry-After', retryAfter);
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => undefined);
      return Response.json({ success: false }, { status: upstream.status, headers });
    }

    const type = upstream.headers.get('content-type')?.split(';')[0].toLowerCase();
    if (type !== 'application/json' && !(generation && type && ['image/jpeg', 'image/png', 'image/webp'].includes(type))) {
      void upstream.body?.cancel().catch(() => undefined);
      return failure(502);
    }
    headers.set('Content-Type', type);
    return new Response(upstream.body, { status: 200, headers });
  } catch {
    return failure(502);
  }
}
