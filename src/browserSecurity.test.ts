import { describe, expect, it } from 'vitest';
import { validatePublicEnvironment } from '../scripts/public-environment';
import { buildQuestionBankDocument } from './learningHub/questionBankExport';
import type { NaccaQuestion } from './nacca/types';

describe('browser security boundaries', () => {
  it('rejects private/public misconfiguration without echoing secret values', () => {
    for (const env of [
      { VITE_SERVICE_ROLE_KEY: 'private-value' },
      { VITE_SUPABASE_ANON_KEY: 'sb_secret_example' },
      {
        VITE_SUPABASE_ANON_KEY: `header.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.signature`,
      },
      { VITE_DEMO_MODE: 'true' },
      { VITE_SUPABASE_URL: 'https://user:password@example.com' },
    ])
      expect(() => validatePublicEnvironment(env)).toThrow();
    expect(() =>
      validatePublicEnvironment({
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_example',
        VITE_SUPABASE_URL: 'https://project.supabase.co',
        VITE_DEMO_MODE: 'false',
      }),
    ).not.toThrow();
  });
  it('escapes unexpected markup even in nominally numeric export fields', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const questions = [
      {
        stem: attack,
        type: 'short_answer',
        difficulty: attack,
        rubric: { criteria: [{ description: attack, marks: attack }] },
      },
    ] as unknown as NaccaQuestion[];
    const html = buildQuestionBankDocument(questions, attack, attack);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});
