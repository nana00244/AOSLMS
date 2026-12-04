import { describe, expect, it, vi } from 'vitest';
import {
  allowedOrigins,
  errorResponse,
  HttpError,
  json,
  readJson,
  secureHandler,
} from '../supabase/functions/_shared/security';

const origin = 'https://aoslms-liard.vercel.app';
const request = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://project.supabase.co/functions/v1/workspace', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

describe('API security boundary', () => {
  it('blocks foreign and null origins before any handler work, including deceptive suffixes', async () => {
    const handler = vi.fn(async () => json({ ok: true }));
    const serve = secureHandler(handler, allowedOrigins());
    for (const value of ['https://evil.example', origin + '.evil.example', 'null']) {
      const response = await serve(request('{}', { Origin: value }));
      expect(response.status).toBe(403);
      expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
    }
    expect(handler).not.toHaveBeenCalled();
  });
  it('supports exact allowed origins and non-browser clients without reflecting untrusted values', async () => {
    const serve = secureHandler(
      async () => json({ ok: true }),
      allowedOrigins('https://custom.school.example,*,https://school.example/path'),
    );
    const response = await serve(request('{}', { Origin: origin }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect((await serve(request('{}'))).headers.has('Access-Control-Allow-Origin')).toBe(false);
    expect(allowedOrigins().has('http://localhost:5173')).toBe(false);
    expect(allowedOrigins('', true).has('http://localhost:5173')).toBe(true);
    expect(allowedOrigins('https://school.example/path').has('https://school.example')).toBe(false);
  });
  it('handles preflight and rejects unsupported methods without calling business code', async () => {
    const handler = vi.fn(async () => json({}));
    const serve = secureHandler(handler, allowedOrigins());
    const preflight = await serve(
      new Request('https://api.example', { method: 'OPTIONS', headers: { Origin: origin } }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    expect((await serve(new Request('https://api.example'))).status).toBe(405);
    expect(handler).not.toHaveBeenCalled();
  });
  it('limits streamed bodies even when the declared length is absent or false', async () => {
    await expect(readJson(request('{"name":"one"}'), 100)).resolves.toEqual({ name: 'one' });
    for (const headers of [{}, { 'Content-Length': '1' }] as Record<string, string>[])
      await expect(
        readJson(request('{"name":"' + 'x'.repeat(100) + '"}', headers), 32),
      ).rejects.toMatchObject({ status: 413 });
    await expect(readJson(request('{}', { 'Content-Length': '1000' }), 32)).rejects.toMatchObject({
      status: 413,
    });
  });
  it('rejects malformed JSON and unexpected root shapes or content types', async () => {
    for (const body of ['null', '[]', '"text"', '{'])
      await expect(readJson(request(body), 100)).rejects.toMatchObject({ status: 400 });
    await expect(
      readJson(request('{}', { 'Content-Type': 'text/plain' }), 100),
    ).rejects.toMatchObject({ status: 415 });
  });
  it('hides provider/database/programming details while preserving safe validation and retry statuses', async () => {
    for (const error of [
      { message: 'SQL SELECT secret FROM table', code: '42501' },
      new TypeError('internal implementation'),
    ]) {
      const response = errorResponse(error);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: 'Request failed' });
    }
    expect(errorResponse({ name: 'ZodError', message: 'untrusted input' }).status).toBe(400);
    expect(errorResponse(new Error('Conflict: records changed')).status).toBe(409);
    for (const code of ['PT409', '40001']) {
      const conflict = errorResponse({ code, message: 'SQL details must not escape' });
      expect(conflict.status).toBe(409);
      expect(await conflict.json()).toEqual({
        error: 'Conflict: records changed. Reload and try again.',
        code,
      });
    }
    expect(errorResponse(new HttpError(401, 'Unauthorized')).status).toBe(401);
    const serve = secureHandler(async () => {
      throw new HttpError(429, 'Rate limit reached');
    }, allowedOrigins());
    const response = await serve(request('{}', { Origin: origin }));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
  });
});
