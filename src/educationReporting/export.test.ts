import { expect, it } from 'vitest';
import read from 'read-excel-file/node';
import Papa from 'papaparse';
import { unzipSync, strFromU8 } from 'fflate';
import { workbook, csvText } from './export';
import type { Context, Sheet } from './types';

const ctx: Context = {
  school: 'AOS & friends',
  term: 1,
  year: '2026/2027',
  asOf: '2026-09-14',
  status: 'Draft',
  generated: '2026-09-15',
};
const sheet: Sheet = {
  name: 'Inventory',
  note: 'Verify usable stock before sharing.',
  headers: ['Code', 'Resource', 'Usable', 'Damaged', 'Share'],
  rows: [
    ['000012', 'English <B3> & Twi', 0, null, 4.5],
    ['007', '=1+2', 2, 1, 50],
  ],
};

it('opens each Excel tab with context, inert strings and distinct blank and zero counts', async () => {
  const data = workbook([sheet, { ...sheet, name: 'Improvement', rows: [] }], ctx);
  const loaded = await read(data);
  expect(loaded.map((s) => s.sheet)).toEqual(['Inventory', 'Improvement']);
  expect(loaded[0].data.slice(4)).toEqual([sheet.headers, ...sheet.rows]);
  for (const s of loaded) {
    const cover = s.data.slice(0, 4).flat().join(' ');
    for (const item of [
      s.sheet,
      ctx.school,
      ctx.year,
      'Term 1',
      ctx.asOf,
      ctx.generated,
      ctx.status,
      sheet.note,
    ])
      expect(cover).toContain(item);
  }
  const xml = strFromU8(unzipSync(data)['xl/worksheets/sheet1.xml']);
  expect(xml).toContain('t="inlineStr"');
  expect(xml).not.toContain('<f>');
  expect(xml).toContain('autoFilter ref="A5:E7"');
});
it('keeps tab labels legal and unique and handles more than 26 columns', async () => {
  const names = ['A/B', 'A:B', 'a b', 'History', 'A'.repeat(39), 'A'.repeat(37)];
  const headers = Array.from({ length: 28 }, (_, i) => 'Metric ' + i);
  const data = workbook(
    names.map((name) => ({ ...sheet, name, headers, rows: [headers] })),
    ctx,
  );
  const result = await read(data);
  expect(new Set(result.map((s) => s.sheet.toLowerCase())).size).toBe(names.length);
  expect(result.every((s) => s.sheet.length <= 31 && !/[/:]/.test(s.sheet))).toBe(true);
  expect(result[0].data.at(-1)).toEqual(headers);
});
it('quotes CSV cells, preserves Ghanaian characters and neutralises formula-like input', () => {
  const values = ['  =1+2', '\t +123', '\n@sum(A1)', '\u200b-1', 'Kɔfi, "Adwoa"\n2'];
  const csv = csvText({ ...sheet, rows: [values, ...sheet.rows] }, { ...ctx, status: 'Checked' });
  const parsed = Papa.parse<string[]>(csv);
  expect(parsed.errors).toEqual([]);
  expect(parsed.data[2][0]).toContain('Checked');
  expect(parsed.data[5]).toEqual(values.map((v, i) => (i === 4 ? v : "'" + v)));
  expect(parsed.data[6]).toEqual(['000012', 'English <B3> & Twi', '0', '', '4.5']);
  expect(parsed.data[7][1]).toBe("'=1+2");
});
it('rejects inconsistent tables and invalid numeric values before download', () => {
  expect(() => workbook([], ctx)).toThrow();
  expect(() => workbook([{ ...sheet, rows: [[1]] }], ctx)).toThrow();
  expect(() => csvText({ ...sheet, rows: [[0, 1, 2, NaN, 3]] }, ctx)).toThrow();
});
