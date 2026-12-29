import { expect, it } from 'vitest';
import { resourceFileError, webLink, youtubeEmbed } from './resourceMedia';

it('embeds only YouTube video IDs, including short and mobile links', () => {
  const id = 'abc_123-xyz';
  const embed = 'https://www.youtube-nocookie.com/embed/' + id;
  for (const link of [
    'www.youtube.com/watch?v=',
    'm.youtube.com/shorts/',
    'youtube.com/live/',
    'www.youtube-nocookie.com/embed/',
  ])
    expect(youtubeEmbed('https://' + link + id)).toBe(embed);
  expect(youtubeEmbed('https://youtu.be/' + id + '?t=1m5s')).toBe(embed + '?start=65');
  expect(youtubeEmbed('https://youtube.com.example/watch?v=' + id)).toBeUndefined();
  expect(youtubeEmbed('https://youtu.be/not-valid')).toBeUndefined();
  expect(webLink('javascript:alert(1)')).toBeUndefined();
});
it('accepts a 50 MB resource and rejects larger, empty or unsupported files', () => {
  const size = 50 * 1024 ** 2;
  const check = (name: string, size: number) => resourceFileError({ name, size } as File);
  expect(check('file.PDF', size)).toBe('');
  expect(check('file.mp4', size + 1)).toMatch(/50 MB/);
  expect(check('file.txt', 0)).toBeTruthy();
  expect(check('file.html', 100)).toBeTruthy();
});
