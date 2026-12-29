import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { officePreview } from './officePreview';

function wordFile(xml: string) {
  const bytes = zipSync({ 'word/document.xml': strToU8(xml) });
  return new Blob([new Uint8Array(bytes)]);
}

describe('Office resource previews', () => {
  it('displays quoted spreadsheet values and preserves text literally', async () => {
    const csv = new Blob(['Topic,Note\n"Fractions, part 1",<b>Read</b>']);
    expect(await officePreview(csv, 'csv')).toBe(
      'Topic  |  Note\nFractions, part 1  |  <b>Read</b>',
    );
  });

  it('rejects invalid and unsupported archives with a download fallback', async () => {
    await expect(officePreview(new Blob(['invalid']), 'xlsx')).rejects.toThrow('Download');
    await expect(officePreview(wordFile('<doc/>'), 'pptx')).rejects.toThrow('Download');
    await expect(officePreview(new Blob(), 'doc')).rejects.toThrow('Download');
  });

  it('bounds expanded document size and rejects XML document type declarations', async () => {
    await expect(officePreview(wordFile(' '.repeat(8 * 1024 * 1024 + 1)), 'docx')).rejects.toThrow(
      'too large',
    );
    await expect(officePreview(wordFile('<!DOCTYPE doc><doc/>'), 'docx')).rejects.toThrow(
      'Download',
    );
  });
});
