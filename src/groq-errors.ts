export type GroqCooldown = { until: number; rateLimit?: { retryAt?: number } };

export class GroqError extends Error {
  readonly recovery?: 'alternate' | 'offline';
  readonly cooldownMs: number;
  readonly rateLimit?: GroqCooldown['rateLimit'];

  constructor(message: string, recovery?: 'alternate' | 'offline', cooldownMs = 0, rateLimit?: GroqCooldown['rateLimit']) {
    super(message);
    this.recovery = recovery;
    this.cooldownMs = cooldownMs;
    this.rateLimit = rateLimit;
  }
}

export function groqRequestError(status: number, retryAfter?: string, now = Date.now(), name = 'Groq') {
  if (status === 401 || status === 403) return new GroqError(`${name} rejected this key. Check it in Settings.`);
  if (status === 402 && name === 'OpenRouter') return new GroqError('OpenRouter blocked this request due to its account or key limit. Check your OpenRouter settings.');
  if (status === 429) {
    const delay = /^\d+$/u.test(retryAfter ?? '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '') - now;
    const seconds = Number.isFinite(delay) && delay > 0 ? Math.ceil(delay / 1000) : undefined;
    return new GroqError(seconds
      ? `${name}’s rate limit was reached. Try again in ${seconds} seconds.`
      : `${name}’s rate limit was reached. Try again later.`, 'alternate', seconds ? seconds * 1000 : 30_000,
    { retryAt: seconds ? now + seconds * 1000 : undefined });
  }
  if (status === 404) return new GroqError(`This model is unavailable on ${name}. Choose another model and retry.`, 'alternate', 60_000);
  if (status === 413) return new GroqError(`This request is too large for ${name}. Shorten the message and retry.`);
  if (status === 400) return new GroqError(`${name} could not process this request. Check the message and try again.`);
  if (status === 408 || status === 409 || status === 498 || status >= 500) {
    return new GroqError(`${name} is temporarily unavailable. Try again later.`, 'alternate', 10_000);
  }
  return new GroqError(`${name} could not complete this request.`);
}

export function activeRateLimit<Model>(models: Model[], cooldowns: ReadonlyMap<Model, GroqCooldown>, now = Date.now()) {
  let firstAvailable: GroqCooldown | undefined;
  for (const model of models) {
    const cooldown = cooldowns.get(model);
    if (!cooldown?.rateLimit || cooldown.until <= now) return undefined;
    if (!firstAvailable || cooldown.until < firstAvailable.until) firstAvailable = cooldown;
  }
  return firstAvailable;
}

export function groqStreamFailure(error: unknown, name = 'Groq') {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  switch (code) {
    case 429:
    case 'rate_limit_exceeded': return groqRequestError(429, undefined, Date.now(), name);
    case 402: return groqRequestError(402, undefined, Date.now(), name);
    case 404:
    case 'model_not_found':
    case 'model_decommissioned': return groqRequestError(404, undefined, Date.now(), name);
    case 500:
    case 502:
    case 503:
    case 504:
    case 'internal_server_error':
    case 'server_error':
    case 'service_unavailable': return groqRequestError(503, undefined, Date.now(), name);
    default: return new GroqError(`${name} could not complete this request.`);
  }
}
