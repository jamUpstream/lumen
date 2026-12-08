import { toByteArray } from 'base64-js';
import { File } from 'expo-file-system';
import { Image, Platform } from 'react-native';
import { imageCredentials, requestWorkersAI, type ImageConnection, type ImageGeneration, type ImageModel } from './cloudflare-workers-ai';
import { imageExtension, type ImageExtension } from './media';
import { imageSource } from './media-storage';
import type { ModelActivity } from './model-activity';

export { imageCredentials, imageModels, maxImagePromptLength, type ImageConnection, type ImageModel } from './cloudflare-workers-ai';
export type ImageChoice = 'Auto' | ImageModel;
export type ImageReference = { id: string; extension: ImageExtension };
export type ImageJob = { id: string; prompt: string; choice: ImageChoice; createdAt: number;
  reference?: ImageReference; output?: { model: ImageModel; extension: ImageExtension } };

async function prepareReference(reference: ImageReference) {
  const source = await imageSource(reference.id, reference.extension).catch(() => {
    throw new Error('The original image is unavailable. Generate a new image to continue.');
  });
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator').catch(() => {
    throw new Error('Update Lumen to edit images on this device.');
  });
  const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    void Image.getSize(source, (width, height) => resolve({ width, height }), reject);
  });
  const editor = ImageManipulator.manipulate(source);
  try {
    // Cloudflare requires reference images smaller than 512 pixels on both sides.
    const ratio = Math.min(1, 480 / Math.max(size.width, size.height));
    const resized = await editor.resize({
      width: Math.max(1, Math.round(size.width * ratio)), height: Math.max(1, Math.round(size.height * ratio)),
    }).renderAsync();
    try {
      return await resized.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: Platform.OS === 'web' });
    } finally {
      resized.release();
    }
  } finally {
    editor.release();
  }
}

async function requestImage(connection: ImageConnection, signal: AbortSignal, generation?: ImageGeneration, reference?: { uri: string; base64?: string }) {
  if (Platform.OS !== 'web') return requestWorkersAI(connection, signal, generation,
    reference ? new File(reference.uri) : undefined);
  if (reference && !reference.base64) throw new Error('Could not prepare the original image.');

  const response = await fetch('/api/cloudflare-images', {
    method: 'POST',
    headers: { Authorization: `Bearer ${connection.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: connection.accountId, generation: reference ? { ...generation, referenceImage: reference.base64 } : generation }),
    signal,
    redirect: 'error',
  }).catch((error) => {
    if (signal.aborted) throw error;
    throw new Error('Could not reach the Lumen web server. Check your connection and try again.');
  });
  if (!response.headers.get('content-type')?.match(/^(?:application\/json\b|image\/)/u)) {
    throw new Error('Image generation requires the Lumen web server. Open Lumen from its Expo server and try again.');
  }
  return response;
}

export function readImageCredentials(stored: string | null) {
  try {
    const parsed = stored ? JSON.parse(stored) : undefined;
    return typeof parsed?.accountId === 'string' && typeof parsed.token === 'string'
      ? imageCredentials(parsed.accountId, parsed.token) : undefined;
  } catch {
    return undefined;
  }
}

export async function validateImageConnection(connection: ImageConnection, signal: AbortSignal) {
  const response = await requestImage(connection, signal);
  if (response.status >= 500) throw new Error('Cloudflare is unavailable. Try the connection check again in a moment.');
  const body = await response.json().catch(() => undefined);
  if (!response.ok || body?.success !== true) throw new Error('Cloudflare could not validate this account and token. Check both and try again.');
}

function generationError(status: number, retryAfter: string | null) {
  if (status === 401 || status === 403) return 'Cloudflare denied this request. Check your account, token permissions and model access.';
  if (status === 402) return 'Cloudflare blocked this request due to an account limit.';
  if (status === 429) return retryAfter && /^\d+$/u.test(retryAfter)
    ? `Cloudflare’s rate limit was reached. Try again in ${retryAfter} seconds.` : 'Cloudflare’s rate limit was reached. Try again later.';
  if (status === 400 || status === 422) return 'Cloudflare could not use this prompt. Edit it and try again.';
  return 'Cloudflare could not generate this image. Try again later.';
}

type RecordActivity = (entry: Omit<ModelActivity, 'durationMs'>) => void;

export async function generateWorkersImage(connection: ImageConnection, job: ImageJob, signal: AbortSignal, record: RecordActivity) {
  const reference = job.reference && await prepareReference(job.reference);
  try {
    return await runGeneration(connection, job, signal, record, reference);
  } finally {
    if (reference) {
      if (Platform.OS === 'web') URL.revokeObjectURL(reference.uri);
      else { try { new File(reference.uri).delete(); } catch { /* The resized reference is in the temporary cache. */ } }
    }
  }
}

async function runGeneration(connection: ImageConnection, job: ImageJob, signal: AbortSignal, record: RecordActivity, reference?: { uri: string; base64?: string }) {
  signal.throwIfAborted?.();
  const choice = reference ? 'FLUX.2 Klein 4B' : job.choice;
  const candidates: ImageModel[] = choice === 'Auto' ? ['FLUX.1 Schnell', 'FLUX.2 Klein 4B'] : [choice];
  for (const [index, model] of candidates.entries()) {
    const startedAt = Date.now();
    let completed = false;
    try {
      const response = await requestImage(connection, signal, { model, prompt: job.prompt }, reference);
      if (!response.ok) {
        const retryAfter = response.headers.get('retry-after');
        if (index + 1 < candidates.length && !retryAfter && [404, 503].includes(response.status)) continue;
        throw new Error(generationError(response.status, retryAfter));
      }
      let bytes: Uint8Array;
      if (response.headers.get('content-type')?.startsWith('image/')) {
        bytes = new Uint8Array(await response.arrayBuffer());
      } else {
        const payload = await response.json();
        const image = payload?.result?.image ?? payload?.image;
        if (payload?.success === false || typeof image !== 'string' || image.length > 16 * 1024 * 1024) {
          throw new Error('Cloudflare did not return an image for this prompt.');
        }
        bytes = toByteArray(image);
      }
      const extension = imageExtension(bytes);
      if (!extension) throw new Error('Cloudflare returned an unsupported image.');
      completed = true;
      return { bytes, output: { model, extension } };
    } finally {
      record({ provider: 'cloudflare', model, kind: 'image', startedAt,
        status: completed ? 'completed' : signal.aborted ? 'stopped' : 'failed' });
    }
  }
  throw new Error('No image model could generate this prompt.');
}
