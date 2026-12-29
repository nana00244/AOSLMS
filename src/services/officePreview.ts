import { strFromU8, unzipSync } from 'fflate';
import Papa from 'papaparse';

const parts = {
  docx: /^word\/document\.xml$/,
  pptx: /^ppt\/slides\/slide\d+\.xml$/,
  xlsx: /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/,
};
const unavailable = 'No readable text found. Download the original file to view it.';
const oversized = 'This document is too large to preview. Download the original file to view it.';
const mb = 1024 * 1024;

function xml(bytes: Uint8Array) {
  const text = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text)) throw new Error(unavailable);
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error(unavailable);
  return doc;
}

function elements(parent: Document | Element, tag: string) {
  return Array.from(parent.getElementsByTagNameNS('*', tag));
}

function paragraphs(doc: Document) {
  const lines = [];
  for (const el of elements(doc, '*')) {
    if (el.localName === 'p' || el.localName === 'br' || el.localName === 'cr') lines.push('\n');
    if (el.localName === 'tab') lines.push('\t');
    if (el.localName === 't' && !el.childElementCount) lines.push(el.textContent);
  }
  return lines.join('');
}

function cellText(cell: Element, strings: string[]) {
  const type = cell.getAttribute('t');
  const cached = elements(cell, 'v')[0]?.textContent ?? '';
  if (type === 'inlineStr')
    return elements(cell, 't')
      .map((t) => t.textContent)
      .join('');
  if (type === 's' && cached) return strings[Number(cached)] ?? '';
  if (type === 'b' && cached) return cached === '1' ? 'TRUE' : 'FALSE';
  return cached;
}

function worksheet(doc: Document, strings: string[]) {
  const rows = [];
  let length = 0;
  for (const row of elements(doc, 'row')) {
    const cells = [];
    for (const cell of row.children) {
      if (cell.localName !== 'c') continue;
      const value = cellText(cell, strings);
      // Excel omits empty cells. Keep later values under their original columns.
      const letters = cell.getAttribute('r')?.match(/^[A-Z]{1,3}(?=\d)/)?.[0] ?? '';
      let column = 0;
      for (const letter of letters) column = column * 26 + letter.charCodeAt(0) - 64;
      const gap = Math.max(0, column - cells.length - 1);
      // Sparse rows and repeated string references can expand well beyond the XML size.
      length += value.length + (gap + 1) * 5;
      if (length > 500000) throw new Error(oversized);
      if (gap) cells.push(...Array(gap).fill(''));
      cells.push(value);
    }
    if (cells.some(Boolean)) rows.push(cells.join('  |  '));
  }
  return rows.join('\n');
}

export async function officePreview(blob: Blob, extension: string): Promise<string> {
  if (extension === 'csv') {
    if (blob.size > mb) throw new Error(oversized);
    const { data } = Papa.parse<string[]>(await blob.text(), { skipEmptyLines: 'greedy' });
    const csv = data.map((row) => row.join('  |  ')).join('\n');
    if (!csv.trim()) throw new Error(unavailable);
    return csv;
  }
  if (!Object.hasOwn(parts, extension)) throw new Error(unavailable);
  if (blob.size > 50 * mb) throw new Error(oversized);
  const pattern = parts[extension as keyof typeof parts];
  let size = 0,
    entries = 0;
  let files;
  try {
    // Inflate only text parts. Embedded media and other archive entries stay compressed.
    files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
      filter(file) {
        if (++entries > 5000) throw new Error(oversized);
        if (!pattern.test(file.name)) return false;
        size += Math.max(file.originalSize, file.size);
        if (size > 8 * mb) throw new Error(oversized);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === oversized) throw error;
    throw new Error(unavailable);
  }
  const shared = files['xl/sharedStrings.xml'];
  const strings = shared ? elements(xml(shared), 'si').map((s) => s.textContent ?? '') : [];
  const paths = Object.keys(files)
    .filter((name) => name !== 'xl/sharedStrings.xml')
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const sections = [];
  let length = 0;
  for (const path of paths) {
    const doc = xml(files[path]);
    const body = (extension === 'xlsx' ? worksheet(doc, strings) : paragraphs(doc)).trim();
    if (!body) continue;
    length += body.length;
    if (length > 500000) throw new Error(oversized);
    const number = path.match(/\d+/)?.[0];
    const label = extension === 'pptx' ? 'Slide' : 'Sheet';
    sections.push(number ? `${label} ${number}\n${body}` : body);
  }
  if (!sections.length) throw new Error(unavailable);
  return sections.join('\n\n');
}
