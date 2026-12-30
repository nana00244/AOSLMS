// Convert the read-only print surface, including unsaved edits, into native text and tables.
type Line = {
  text: string;
  link?: string;
  bold?: boolean;
  size?: number;
  center?: boolean;
  heading?: boolean;
  newPage?: boolean;
};
type Grid = { widths: number[]; rows: Line[][][] };
type Picture = { image: string; width: number; height: number; alt: string };
type Block = Line | Grid | Picture;
const printable = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
function paragraphs(node: Element, header = false): Line[] {
  const inner = Array.from(node.children).filter((n) => n.matches('b,p'));
  if (inner.length) return inner.flatMap((el) => paragraphs(el, header));
  const text = printable(node.textContent ?? '');
  const heading = node.matches('h1,h2,h3,h4');
  const strong = node.querySelector('strong');
  if (strong && text.startsWith(strong.textContent + '\n')) {
    return [
      { text: strong.textContent, bold: true },
      { text: text.slice(strong.textContent.length).replace(/^\n/, '') },
    ];
  }
  return [
    {
      text,
      bold: header || heading || node.matches('b,th'),
      center: header,
      heading,
      size: node.matches('h1,h2')
        ? 24
        : node.matches('h3')
          ? 18
          : node.matches('h4')
            ? 14
            : node.matches('.lesson-meta')
              ? 10
              : 12,
    },
  ];
}

function blocks(root: HTMLElement): Block[] {
  return Array.from(root.children).flatMap<Block>((el) => {
    if (el.matches('figure')) {
      const img = el.querySelector('img');
      if (!img || !img.naturalWidth) return [];
      const ratio = Math.min(440 / img.naturalWidth, 230 / img.naturalHeight);
      const alt = printable(img.alt);
      return [
        { image: img.src, alt, width: img.naturalWidth * ratio, height: img.naturalHeight * ratio },
        { text: alt, center: true, size: 11 },
      ];
    }
    const link = el.querySelector(':scope > a');
    if (
      link instanceof HTMLAnchorElement &&
      link.protocol === 'https:' &&
      !link.username &&
      !link.password
    )
      return [{ text: printable(link.textContent), link: link.href }];
    if (el instanceof HTMLTableElement) {
      const rows = Array.from(el.rows, (row, i) =>
        Array.from(row.cells, (cell) => paragraphs(cell, i === 0)),
      );
      if (el.matches('.term-table'))
        for (const row of rows) for (const cell of row) for (const line of cell) line.size = 11;
      const columns = rows[0].length;
      const widths = el.matches('.lesson-info')
        ? [22, 78]
        : el.matches('.lesson-phases')
          ? [30, 40, 30]
          : el.matches('.lesson-levels')
            ? [22, ...Array(columns - 1).fill(78 / (columns - 1))]
            : Array(columns).fill(100 / columns);
      return [{ rows, widths }];
    }
    if (el.matches('ol'))
      return Array.from(el.children, (li, i) => ({
        text: i + 1 + '. ' + printable(li.textContent || ''),
      }));
    if (el instanceof HTMLDivElement && el.children.length) {
      const nested = blocks(el);
      if (el.matches('.term-next') && nested[0] && 'text' in nested[0]) nested[0].newPage = true;
      return nested;
    }
    return paragraphs(el);
  });
}

// Keep compact rows together but allow long teaching activities to span pages.
function shortRow(row: Line[][]) {
  return row.every(
    (cell) => cell.length === 1 && cell[0].text.length < 310 && cell[0].text.split('\n').length < 8,
  );
}
async function word(content: Block[]) {
  const {
    Document,
    ImageRun,
    ExternalHyperlink,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    TableLayoutType,
    WidthType,
    AlignmentType,
    BorderStyle,
  } = await import('docx');
  function line(p: Line) {
    return new Paragraph({
      keepNext: p.heading,
      pageBreakBefore: p.newPage,
      alignment: p.center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: p.heading ? 180 : 0, after: p.heading ? 130 : 65, line: 300 },
      children: p.link
        ? [
            new ExternalHyperlink({
              link: p.link,
              children: [new TextRun({ text: p.text, style: 'Hyperlink', size: 22 })],
            }),
          ]
        : p.text.split('\n').map(
            (text, i) =>
              new TextRun({
                text,
                break: i ? 1 : 0,
                bold: p.bold,
                size: 2 * (p.size ?? 12),
                font: 'Arial',
              }),
          ),
    });
  }
  const edge = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
  const children = content.map((b) => {
    if ('image' in b) {
      const data = Uint8Array.from(atob(b.image.split(',')[1]), (c) => c.charCodeAt(0));
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        children: [
          new ImageRun({
            data,
            type: b.image.startsWith('data:image/jpeg') ? 'jpg' : 'png',
            transformation: {
              width: Math.round((b.width * 4) / 3),
              height: Math.round((b.height * 4) / 3),
            },
            altText: { name: 'Lesson illustration', title: b.alt, description: b.alt },
          }),
        ],
      });
    }
    if (!('rows' in b)) return line(b);
    const columns = b.widths.map((w) => Math.round(w * 93.6));
    return new Table({
      width: { size: 9360, type: WidthType.DXA },
      columnWidths: columns,
      layout: TableLayoutType.FIXED,
      borders: {
        top: edge,
        bottom: edge,
        left: edge,
        right: edge,
        insideHorizontal: edge,
        insideVertical: edge,
      },
      margins: { left: 65, right: 65, top: 55, bottom: 20 },
      rows: b.rows.map(
        (row, i) =>
          new TableRow({
            tableHeader: i === 0,
            cantSplit: shortRow(row),
            children: row.map(
              (cell, j) =>
                new TableCell({
                  width: { size: columns[j], type: WidthType.DXA },
                  children: cell.map(line),
                }),
            ),
          }),
      ),
    });
  });
  return Packer.toBlob(
    new Document({
      creator: 'Teacher Planner',
      sections: [
        {
          properties: {
            page: {
              size: { width: 12240, height: 15840 },
              margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
            },
          },
          children,
        },
      ],
    }),
  );
}

async function pdf(content: Block[]) {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  pdfMake.addVirtualFileSystem(fonts);
  const arabic = /[\u0600-\u06ff]/;
  if (arabic.test(JSON.stringify(content))) {
    const { default: data } =
      await import('@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-400-normal.woff?inline');
    const name = 'Arabic.woff';
    pdfMake.addVirtualFileSystem({ [name]: data.split(',')[1] });
    pdfMake.addFonts({ Arabic: { normal: name, bold: name } });
  }
  function line(p: Line): import('pdfmake/interfaces').Content {
    const text = p.text
      .split(/([\u0600-\u06ff]+(?:[ \t]+[\u0600-\u06ff]+)*)/)
      .map((part) =>
        arabic.test(part) ? { text: part.split(/\s+/).reverse().join(' '), font: 'Arabic' } : part,
      );
    return {
      text,
      bold: p.bold,
      link: p.link,
      color: p.link ? '#164A83' : undefined,
      wordBreak: /\S{24}/.test(p.text) ? 'break-all' : 'normal',
      fontSize: p.size ?? 12,
      alignment: p.center ? 'center' : 'left',
      margin: [0, p.heading ? 10 : 0, 0, p.heading ? 7 : 3],
      headlineLevel: p.heading ? 1 : undefined,
      pageBreak: p.newPage ? 'before' : undefined,
    };
  }
  const doc = pdfMake.createPdf({
    pageSize: 'LETTER',
    pageMargins: [72, 72, 72, 72],
    defaultStyle: { fontSize: 12, lineHeight: 1.16 },
    pageBreakBefore: (node, ctx) =>
      node.headlineLevel === 1 && ctx.getFollowingNodesOnPage().length === 0,
    content: content.map((b): import('pdfmake/interfaces').Content => {
      if ('image' in b)
        return {
          image: b.image,
          headlineLevel: 1,
          width: b.width,
          height: b.height,
          alignment: 'center',
          margin: [0, 8, 0, 4],
        };
      if (!('rows' in b)) return line(b);
      return {
        table: {
          headerRows: 1,
          dontBreakRows: b.rows.every(shortRow),
          widths: b.widths.map((w) => w + '%'),
          body: b.rows.map((row) => row.map((cell) => ({ stack: cell.map(line) }))),
        },
        layout: { hLineWidth: () => 0.75, vLineWidth: () => 0.75 },
        margin: [0, 3, 0, 8],
      };
    }),
  });
  return doc.getBlob();
}

export async function downloadPlan(article: HTMLElement, format: 'docx' | 'pdf', name: string) {
  await Promise.all(Array.from(article.querySelectorAll('img'), (img) => img.decode()));
  const content = blocks(article);
  const blob = await (format === 'docx' ? word(content) : pdf(content));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name.replace(/[\\/:*?"<>|]/g, '-') + '.' + format;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
