import { strToU8, zipSync } from 'fflate';
import type { Cell, Context, Sheet } from './types';

function captions(s: Sheet, ctx: Context) {
  return [
    s.name,
    ctx.school +
      '  ·  Academic year ' +
      ctx.year +
      '  ·  Term ' +
      ctx.term +
      (ctx.attendanceFrom ? '  ·  Attendance from ' + ctx.attendanceFrom : ''),
    ctx.status + '  ·  As of ' + ctx.asOf + '  ·  Generated ' + ctx.generated,
    s.note,
  ];
}

function check(s: Sheet) {
  if (
    !s.headers.length ||
    s.headers.length > 16384 ||
    s.rows.length > 1048571 ||
    s.rows.some((row) => row.length !== s.headers.length)
  )
    throw new Error('Check the number of columns and rows in ' + s.name + '.');
}

function numeric(n: number) {
  if (!Number.isFinite(n)) throw new Error('Check the report for an invalid number.');
  return String(n);
}

function csvCell(value: Cell) {
  if (value === null) return '';
  if (typeof value === 'number') return numeric(value);
  // Quotes protect separators. A separate prefix prevents spreadsheet formula interpretation.
  const prefix = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(value) ? "'" : '';
  return '"' + prefix + value.replaceAll('"', '""') + '"';
}
export function csvText(s: Sheet, ctx: Context) {
  check(s);
  const cover = captions(s, ctx).map((title) => [title, ...s.headers.slice(1).map(() => '')]);
  return (
    '\uFEFF' +
    [...cover, s.headers, ...s.rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
  );
}

// XLSX is a ZIP of XML parts. Never emit formula or hyperlink elements from school data.
const preamble = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const part = (xml: string) => strToU8(preamble + xml);
function xml(s: string) {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu, '')
    .replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
function tabs(sheets: Sheet[]) {
  const used = new Set(['history']);
  return sheets.map(({ name }) => {
    const base =
      name
        .replace(/[\\/:?*\[\]\p{Cc}]/gu, ' ')
        .trim()
        .replace(/^'+|'+$/g, '')
        .trim() || 'Report';
    for (let i = 1; ; i++) {
      const suffix = i === 1 ? '' : ' (' + i + ')';
      const result =
        base
          .slice(0, 31 - suffix.length)
          .replace(/[\ud800-\udbff]$/, '')
          .trimEnd()
          .replace(/'+$/, '') + suffix;
      if (!used.has(result.toLowerCase())) {
        used.add(result.toLowerCase());
        return result;
      }
    }
  });
}
function column(index: number) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function cell(ref: string, value: Cell, style: number) {
  const start = '<c r="' + ref + '" s="' + style + '"';
  if (value === null) return start + '/>';
  if (typeof value === 'number') return start + ' t="n"><v>' + numeric(value) + '</v></c>';
  if (value.length > 32767) throw new Error('Shorten the text in ' + ref + ' before exporting.');
  return start + ' t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
}
function height(values: Cell[], widths: number[], min: number) {
  const lines = values.reduce<number>(
    (largest, v, i) =>
      Math.max(
        largest,
        String(v ?? '')
          .split(/\r?\n/)
          .reduce(
            (n, line) =>
              n + Math.max(1, Math.ceil(line.length / Math.max(1, Math.floor(widths[i] * 0.85)))),
            0,
          ),
      ),
    1,
  );
  return Math.min(409, Math.max(min, lines * 16 + 9));
}
function worksheet(s: Sheet, ctx: Context) {
  check(s);
  const cover = captions(s, ctx);
  const widths = s.headers.map((title, i) => {
    const max = s.rows.reduce((w, row) => Math.max(w, String(row[i] ?? '').length), title.length);
    return Math.max(Math.ceil(76 / s.headers.length), 14, Math.min(max + 4, 44));
  });
  const labels = s.headers.map((_, i) => column(i));
  const last = labels[labels.length - 1];
  const combined = [widths.reduce((a, b) => a + b, 0)];
  const header = cover.length + 1;
  const range = 'A' + header + ':' + last + (header + s.rows.length);
  const columns = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  function row(values: Cell[], n: number, style: number, title = false) {
    const h = height(values, title ? combined : widths, title || n === header ? 32 : 24);
    const cells = values.map((v, i) => cell(labels[i] + n, v, style)).join('');
    return `<row r="${n}" ht="${h}" customHeight="1">${cells}</row>`;
  }
  const rows =
    cover.map((title, i) => row([title], i + 1, i + 1, true)).join('') +
    row(s.headers, header, 5) +
    s.rows.map((values, i) => row(values, header + 1 + i, 6 + (i % 2))).join('');
  const merges = cover.map((_, i) => `<mergeCell ref="A${i + 1}:${last}${i + 1}"/>`).join('');
  return part(`<worksheet xmlns="${main}">
    <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
    <dimension ref="A1:${last}${header + s.rows.length}"/>
    <sheetViews><sheetView showGridLines="0" workbookViewId="0">
      <pane ySplit="${header}" topLeftCell="A${header + 1}" activePane="bottomLeft" state="frozen"/>
    </sheetView></sheetViews>
    <cols>${columns}</cols><sheetData>${rows}</sheetData>
    ${s.rows.length ? `<autoFilter ref="${range}"/>` : ''}
    ${last === 'A' ? '' : `<mergeCells count="${cover.length}">${merges}</mergeCells>`}
    <pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
    <pageSetup paperSize="9" orientation="${combined[0] > 100 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>
    <headerFooter><oddFooter>&amp;L&amp;A&amp;R&amp;P / &amp;N</oddFooter></headerFooter>
  </worksheet>`);
}

function styles() {
  const fonts = ['17345C', 'FFFFFF', '124580', 'FFFFFF']
    .map(
      (colour, i) =>
        `<font>${i ? '<b/>' : ''}<sz val="${i === 1 ? 16 : 11}"/><color rgb="FF${colour}"/><name val="Calibri"/></font>`,
    )
    .join('');
  const fills = ['103465', 'E4F0FF', 'F2F7FC', '1863A0']
    .map(
      (c) =>
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`,
    )
    .join('');
  // Font and fill for default, four captions, table headings and alternating body rows.
  const formats = [
    [0, 0],
    [1, 2],
    [2, 3],
    [2, 3],
    [0, 4],
    [3, 5],
    [0, 0],
    [0, 4],
  ];
  const xfs = formats
    .map(
      ([font, fill]) =>
        `<xf numFmtId="0" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`,
    )
    .join('');
  return part(`<styleSheet xmlns="${main}">
   <fonts count="4">${fonts}</fonts>
   <fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills}</fills>
   <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
   <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
   <cellXfs count="${formats.length}">${xfs}</cellXfs>
   <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
 </styleSheet>`);
}

function relationships(links: string[][]) {
  const entries = links
    .map(
      ([kind, target], i) =>
        `<Relationship Id="rId${i + 1}" Type="${rel}/${kind}" Target="${target}"/>`,
    )
    .join('');
  return part(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`,
  );
}

export function workbook(sheets: Sheet[], ctx: Context): Uint8Array<ArrayBuffer> {
  if (!sheets.length) throw new Error('Choose a report to export.');
  const names = tabs(sheets);
  const paths = sheets.map((_, i) => `worksheets/sheet${i + 1}.xml`);
  const kinds = [
    ['workbook.xml', 'sheet.main'],
    ['styles.xml', 'styles'],
    ...paths.map((p) => [p, 'worksheet']),
  ];
  const overrides = kinds
    .map(
      ([path, kind]) =>
        `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${kind}+xml"/>`,
    )
    .join('');
  const index = names
    .map((name, i) => `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml':
      part(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
   <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
   <Default Extension="xml" ContentType="application/xml"/>
   ${overrides}
 </Types>`),
    '_rels/.rels': relationships([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': part(`<workbook xmlns="${main}" xmlns:r="${rel}">
   <bookViews><workbookView/></bookViews><sheets>${index}</sheets>
 </workbook>`),
    'xl/_rels/workbook.xml.rels': relationships([
      ...paths.map((p) => ['worksheet', p]),
      ['styles', 'styles.xml'],
    ]),
    'xl/styles.xml': styles(),
  };
  sheets.forEach((s, i) => {
    files['xl/' + paths[i]] = worksheet(s, ctx);
  });
  return zipSync(files, { level: 4 });
}

export function saveBook(name: string, sheets: Sheet[], ctx: Context) {
  const file = new Blob([workbook(sheets, ctx)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
