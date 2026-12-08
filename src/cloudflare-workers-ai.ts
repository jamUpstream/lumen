export type ImageConnection = { accountId: string; token: string };

export const imageModels = {
  'FLUX.1 Schnell': '@cf/black-forest-labs/flux-1-schnell',
  'FLUX.2 Klein 4B': '@cf/black-forest-labs/flux-2-klein-4b',
} as const;

export type ImageModel = keyof typeof imageModels;
export type ImageGeneration = { model: ImageModel; prompt: string };
export const maxImagePromptLength = 2048;
export const maxImageReferenceBase64 = 384 * 1024;

export function imageCredentials(accountId: string, token: string): ImageConnection | undefined {
  accountId = accountId.trim();
  token = token.trim();
  return /^[a-f\d]{32}$/iu.test(accountId) && /^[a-z\d_-]{20,256}$/iu.test(token) ? { accountId, token } : undefined;
}

export function requestWorkersAI(connection: ImageConnection, signal: AbortSignal, generation?: ImageGeneration, reference?: Blob) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${connection.accountId}/ai`;
  const headers: Record<string, string> = { Authorization: `Bearer ${connection.token}` };
  if (!generation) return fetch(`${endpoint}/models/search?per_page=1`, { headers, signal, redirect: 'error' });

  let body: FormData | string;
  if (generation.model === 'FLUX.2 Klein 4B') {
    body = new FormData();
    body.append('prompt', generation.prompt);
    body.append('width', '1024');
    body.append('height', '1024');
    if (reference) body.append('input_image_0', reference, 'reference.jpg');
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ prompt: generation.prompt, steps: 4 });
  }
  return fetch(`${endpoint}/run/${imageModels[generation.model]}`, { method: 'POST', headers, body, signal, redirect: 'error' });
}
