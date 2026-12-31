import { expect, it, vi, afterEach } from 'vitest';
vi.mock('../../supabase/functions/_shared/http.ts', () => ({
  json: (data, status = 200) => Response.json(data, { status }),
}));
import { fromSearch, researchRequest } from '../../supabase/functions/learning-hub/research.ts';
const source = { title: 'Teaching page', url: 'https://example.org/water' };
const video = { url: 'https://www.youtube.com/watch?v=B77sebHmfdk' };
function response(urls) {
  const text = JSON.stringify({
    explanation: 'Water evaporates.',
    example: 'A drying puddle.',
    activity: 'Sketch the stages.',
    question: 'Why?',
    answer: 'Heat.',
    keywords: ['water', 'rain'],
    urls,
  });
  return {
    output: [
      { type: 'web_search_call', action: { sources: [source, video] } },
      { type: 'message', content: [{ type: 'output_text', text }] },
    ],
  };
}
afterEach(() => vi.unstubAllGlobals());
it('only uses retrieved links and verifies the video through oEmbed', async () => {
  const fetch = vi.fn(async () => Response.json({ title: 'Water cycle' }));
  vi.stubGlobal('fetch', fetch);
  expect(await fromSearch(response(['https://madeup.example/page']))).toBeUndefined();
  const result = await fromSearch(response([source.url, video.url, 'https://unrelated.example/']));
  expect(result.sources).toEqual([source]);
  expect(result.video.id).toBe('B77sebHmfdk');
  expect(fetch.mock.calls[0][0]).toMatch(/^https:\/\/www.youtube.com\/oembed/);
});
it('limits research to teachers of the class and forwards only topic information', async () => {
  const fetch = vi.fn(async (url) =>
    Response.json(url.includes('openai') ? response([source.url]) : {}),
  );
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('Deno', { env: { get: () => 'fake' } });
  const user = { active: true, role: 'Administrator' };
  const skills = new Map([['official', { subject: 'Science' }]]);
  const input = {
    action: 'lesson-research',
    id: 'topic:B4:Water cycle',
    subject: 'Science',
    classId: 'room23',
    level: 'B4',
    topic: 'ignored',
    goal: 'ignored',
    standard: 'ignored',
  };
  for (const role of ['Student', 'Teacher'])
    expect(
      (
        await researchRequest(
          { ...user, role, classes: [], classAllowedSubjects: {} },
          input,
          skills,
        )
      ).status,
    ).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  const result = await researchRequest(user, input, skills);
  expect((await result.json()).reading.sources).toEqual([source]);
  expect(JSON.stringify(fetch.mock.calls)).not.toMatch(/ignored|room23/);
  expect(JSON.stringify(fetch.mock.calls)).toContain('Water cycle');
});

it('uses only credited Wikimedia thumbnails on approved hosts for reading illustrations', async () => {
  const { encyclopedia } = await import('../../supabase/functions/learning-hub/illustrations.ts');
  let host = 'thumb.wikimedia.org';
  const fetch = vi.fn(async (url) => {
    if (String(url).startsWith('https://en.wikipedia.org/'))
      return Response.json({
        query: {
          pages: [
            {
              pageid: 1,
              title: 'Water cycle',
              extract: 'The water cycle describes the movement of water.',
              pageimage: 'Cycle.png',
              thumbnail: { source: 'https://' + host + '/wikipedia/commons/thumb/Cycle.png' },
            },
          ],
        },
      });
    if (String(url).startsWith('https://commons.wikimedia.org/'))
      return Response.json({
        query: {
          pages: [
            {
              imageinfo: [
                {
                  extmetadata: {
                    Artist: { value: 'Example artist' },
                    LicenseShortName: { value: 'CC BY 4.0' },
                  },
                },
              ],
            },
          ],
        },
      });
    return new Response(new Uint8Array([255, 216, 255]), {
      headers: { 'content-type': 'image/jpeg' },
    });
  });
  vi.stubGlobal('fetch', fetch);
  const first = await encyclopedia('Water cycle');
  expect(first.image.credit).toContain('Example artist');
  expect(first.image.photo).toMatch(/^data:image/);
  host = 'untrusted.example';
  expect((await encyclopedia('Water cycle')).image).toBeUndefined();
  expect(fetch.mock.calls).toHaveLength(4);
});
