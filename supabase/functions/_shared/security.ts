import schoolSite from '../../../src/school-site.json' with { type: 'json' };
export const securityHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: securityHeaders });

/** Origins are exact matches, never suffix matches or reflected wildcards. */
export function allowedOrigins(configured = '', local = false) {
  const origins = new Set([schoolSite.site]);
  for (const value of configured
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)) {
    try {
      const url = new URL(value);
      if (url.origin === value && ['https:', 'http:'].includes(url.protocol)) origins.add(value);
    } catch {
      /* A malformed configuration must never expand access. */
    }
  }
  if (local)
    for (const host of ['localhost', '127.0.0.1'])
      for (const port of [3000, 5173]) origins.add(`http://${host}:${port}`);
  return origins;
}

export function secureHandler(
  handler: (request: Request) => Promise<Response>,
  origins: Set<string>,
) {
  return async (request: Request) => {
    const origin = request.headers.get('origin');
    if (origin && !origins.has(origin)) return json({ error: 'Origin is not allowed' }, 403);
    let response: Response;
    if (request.method === 'OPTIONS') response = new Response(null, { status: 204 });
    else if (request.method !== 'POST') response = json({ error: 'Method not allowed' }, 405);
    else {
      try {
        response = await handler(request);
      } catch (error) {
        response = errorResponse(error);
      }
    }
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(securityHeaders))
      if (!headers.has(name)) headers.set(name, value);
    headers.set('Vary', 'Origin');
    if (origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set(
        'Access-Control-Allow-Headers',
        'authorization, x-client-info, apikey, content-type',
      );
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Expose-Headers', 'Retry-After');
    }
    if (response.status === 429) headers.set('Retry-After', '60');
    return new Response(response.body, { status: response.status, headers });
  };
}

/** Bound the actual stream, including chunked bodies with no Content-Length. */
export async function readJson(request: Request, maximumBytes: number): Promise<any> {
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    throw new HttpError(415, 'Content-Type must be application/json');
  const advertised = Number(request.headers.get('content-length'));
  if (Number.isFinite(advertised) && advertised > maximumBytes)
    throw new HttpError(413, 'Request too large');
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'Invalid request');
  let bytes = 0;
  let raw = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumBytes) {
        await reader.cancel();
        throw new HttpError(413, 'Request too large');
      }
      raw += decoder.decode(value, { stream: true });
    }
    const value = JSON.parse(raw + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Invalid JSON request');
  } finally {
    reader.releaseLock();
  }
}

/** Database/provider errors may contain SQL details or identifiers. Never echo them. */
export function errorResponse(error: unknown, fallback = 'Request failed') {
  if (error instanceof HttpError)
    return json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      error.status,
    );
  const code = (error as { code?: unknown } | null)?.code;
  // PT409 is the intentional stale-revision signal. Accept the former code
  // during rollout too; only the client can refresh/rebase these arguments.
  if (code === 'PT409' || code === '40001')
    return json({ error: 'Conflict: records changed. Reload and try again.', code }, 409);
  if (['57014', '55P03', '53300'].includes(String(code)))
    return json({ error: 'Service is busy. Please try again.', code }, 503);
  if ((error as { name?: string } | null)?.name === 'ZodError')
    return json({ error: 'Invalid request fields' }, 400);
  // Application validation uses plain Error; SDK errors and programming exceptions are hidden.
  if (error instanceof Error && error.constructor === Error && !code) {
    const message = error.message.slice(0, 300);
    return json({ error: message }, message.includes('Conflict') ? 409 : 400);
  }
  return json({ error: fallback }, 500);
}
