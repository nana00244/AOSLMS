import type { Reading } from '../../../src/planner/validation.ts';
const agent = { 'User-Agent': 'AOSLessonPlanner/1.0 (https://aoslms-liard.vercel.app/)' };
async function wiki(site: string, params: Record<string, string>) {
  const url =
    'https://' +
    site +
    '.org/w/api.php?' +
    new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
  const response = await fetch(url, { headers: agent, signal: AbortSignal.timeout(5000) });
  if (response.ok) return (await response.json()).query?.pages ?? [];
  return [];
}
function clean(s: string = '') {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:[^; ]+);/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
async function picture(page: any) {
  const file = 'File:' + page.pageimage;
  const url = new URL(page.thumbnail.source);
  if (
    !['https://upload.wikimedia.org', 'https://thumb.wikimedia.org'].includes(url.origin) ||
    url.username ||
    url.password ||
    !url.pathname.startsWith('/wikipedia/commons/')
  )
    return;
  const [info] = await wiki('commons.wikimedia', {
    prop: 'imageinfo',
    titles: file,
    iiprop: 'extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist|Attribution',
  });
  const metadata = info?.imageinfo?.[0]?.extmetadata;
  const license = metadata?.LicenseShortName?.value;
  const artist = clean(metadata?.Attribution?.value || metadata?.Artist?.value);
  if (
    !license ||
    !/^(CC BY(-SA)? [\d.]+|Public domain|CC0)$/i.test(license) ||
    !artist ||
    artist.length > 220
  )
    return;
  const response = await fetch(url, {
    headers: agent,
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  const mime = response.headers.get('content-type')?.split(';')[0];
  if (
    !response.ok ||
    !mime ||
    !/^image\/(jpeg|png|webp)$/.test(mime) ||
    Number(response.headers.get('content-length')) > 800000
  )
    return;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 800000) return;
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return {
    photo: 'data:' + mime + ';base64,' + btoa(raw),
    credit:
      page.title.slice(0, 80) + ' · ' + artist + ' · ' + license + ' · Wikimedia Commons (resized)',
    url: 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(file.replaceAll(' ', '_')),
  };
}
export async function encyclopedia(topic: string) {
  const terms = topic
    .toLowerCase()
    .match(/[\p{L}\p{N}]{3,}/gu)
    ?.filter(
      (t) =>
        ![
          'the',
          'and',
          'for',
          'how',
          'are',
          'with',
          'from',
          'using',
          'our',
          'their',
          'what',
          'use',
          'can',
          'other',
          'about',
          'introduction',
          'basic',
        ].includes(t),
    );
  if (!terms?.length) return;
  const pages = await wiki('en.wikipedia', {
    generator: 'search',
    gsrsearch: terms.slice(0, 7).join(' '),
    gsrlimit: '4',
    gsrnamespace: '0',
    prop: 'extracts|pageimages',
    exintro: '1',
    exsentences: '3',
    exlimit: '4',
    explaintext: '1',
    piprop: 'thumbnail|name',
    pithumbsize: '500',
    pilicense: 'free',
  });
  const page = pages
    .sort((a: any, b: any) => a.index - b.index)
    .find(
      (p: any) =>
        p.extract &&
        !/may refer to/i.test(p.extract) &&
        terms.some((t) => p.title.toLowerCase().includes(t)) &&
        terms.filter((t) => (p.title + ' ' + p.extract).toLowerCase().includes(t)).length >=
          Math.ceil(terms.length * 0.65),
    );
  if (!page) return;
  const image =
    page.pageimage && page.thumbnail ? await picture(page).catch(() => undefined) : undefined;
  const extract = clean(page.extract);
  const sentences = extract.split(/(?<=[.!?])\s+/);
  const sentence =
    sentences.find(
      (s) =>
        s.split(/\s+/).length <= 24 &&
        s.length > 30 &&
        s.length < 260 &&
        s.toLowerCase().includes(page.title.toLowerCase()),
    ) || sentences[0];
  const excerpt = sentence.split(/\s+/);
  const quote =
    excerpt.slice(0, 24).join(' ').slice(0, 300) +
    (excerpt.length > 24 || sentence.length > 300 ? '…' : '');
  const gap = quote.toLowerCase().indexOf(page.title.toLowerCase());
  const clue =
    gap < 0 ? '' : quote.slice(0, gap) + '________' + quote.slice(gap + page.title.length);
  const reading: Reading = {
    sources: [
      {
        title: 'Wikipedia · ' + page.title.slice(0, 170) + ' (CC BY-SA)',
        url: 'https://en.wikipedia.org/?curid=' + page.pageid,
      },
    ],
    explanation: 'Read this excerpt from Wikipedia together. “' + quote + '”',
    example:
      'Model an evidence check. Underline “' +
      page.title +
      '” in the title and point out one detail from the introduction that helps explain ' +
      topic +
      '.',
    activity:
      'Read the introduction in pairs. Sketch the main idea and add two labels using the text. Swap sketches and ask another pair to point to evidence for each label.',
    question:
      clue && clue.length < 216
        ? 'Complete this line from the source and explain your choice. “' + clue + '”'
        : 'Which detail in the reading helps explain ' +
          topic +
          '? Give an example in your own words.',
    answer:
      clue && clue.length < 216
        ? page.title +
          '. Ask for one clue from the sentence and an example that illustrates the idea.'
        : 'Look for one specific detail supported by the cited introduction and a clear connection to ' +
          topic +
          '.',
    keywords: [page.title.slice(0, 50), ...terms.slice(0, 2).map((t) => t.slice(0, 50))],
  };
  return { reading, image, passage: clean(page.extract).slice(0, 2000) };
}
