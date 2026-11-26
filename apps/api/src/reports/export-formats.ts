import { deflateRawSync } from 'node:zlib';
import type { ReportDataset } from '@timeos/shared';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnIndexToLetters(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = (CRC32_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = deflateRawSync(entry.data);
    const checksum = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function makeInlineCellXml(colIdxZeroBased: number, rowNum: number, value: string | number | boolean | null, styleIdx = 0): string {
  const ref = `${columnIndexToLetters(colIdxZeroBased)}${rowNum}`;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${styleIdx}"><v>${value}</v></c>`;
  }
  const text = value === null || value === undefined ? '' : String(value);
  return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
}

/**
 * Generates a native Office Open XML (.xlsx) workbook buffer without third-party dependencies.
 */
export function buildXlsxBuffer(dataset: ReportDataset): Buffer {
  const xmlRows: string[] = [];
  let rowIndex = 1;

  // Title + Metadata header rows
  xmlRows.push(
    `<row r="${rowIndex}">${makeInlineCellXml(0, rowIndex, dataset.title, 1)}</row>`,
  );
  rowIndex += 1;
  xmlRows.push(
    `<row r="${rowIndex}">${makeInlineCellXml(0, rowIndex, `${dataset.subtitle} | Generated ${dataset.generatedAtUtc}`, 0)}</row>`,
  );
  rowIndex += 1;
  if (dataset.disclaimer) {
    xmlRows.push(
      `<row r="${rowIndex}">${makeInlineCellXml(0, rowIndex, `NOTICE: ${dataset.disclaimer}`, 0)}</row>`,
    );
    rowIndex += 1;
  }
  rowIndex += 1; // blank separator row

  // Column headers
  const headerCells = dataset.columns
    .map((col, idx) => makeInlineCellXml(idx, rowIndex, col.label, 1))
    .join('');
  xmlRows.push(`<row r="${rowIndex}">${headerCells}</row>`);
  rowIndex += 1;

  // Data rows
  for (const row of dataset.rows) {
    const cells = dataset.columns
      .map((col, idx) => makeInlineCellXml(idx, rowIndex, row[col.key] ?? '', 0))
      .join('');
    xmlRows.push(`<row r="${rowIndex}">${cells}</row>`);
    rowIndex += 1;
  }

  const colWidths = dataset.columns
    .map((_, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="20" customWidth="1"/>`)
    .join('');

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>${colWidths}</cols>` +
    `<sheetData>${xmlRows.join('')}</sheetData>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
    `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
    `</styleSheet>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="TimeOS Report" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(relsXml, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheetXml, 'utf8') },
  ]);
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function padCell(val: unknown, width: number): string {
  const s = val === null || val === undefined ? '' : String(val);
  return s.length >= width ? s.slice(0, Math.max(1, width - 1)) + ' ' : s.padEnd(width, ' ');
}

/**
 * Generates a valid multi-page PDF 1.4 buffer containing report headers, disclaimers, and formatted rows.
 */
export function buildPdfBuffer(dataset: ReportDataset): Buffer {
  const colWidth = Math.max(10, Math.min(22, Math.floor(118 / Math.max(1, dataset.columns.length))));
  const headerLine = dataset.columns.map((c) => padCell(c.label, colWidth)).join('');
  const dividerLine = '-'.repeat(Math.min(125, headerLine.length));

  const lines: string[] = [
    dataset.title,
    `${dataset.subtitle} | Generated: ${dataset.generatedAtUtc}`,
  ];
  if (dataset.disclaimer) {
    lines.push(`NOTICE: ${dataset.disclaimer}`);
  }
  lines.push('', headerLine, dividerLine);

  if (dataset.rows.length === 0) {
    lines.push('(No matching records in selected period / scope)');
  } else {
    for (const row of dataset.rows) {
      lines.push(dataset.columns.map((c) => padCell(row[c.key] ?? '', colWidth)).join(''));
    }
  }

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([dataset.title]);

  // Objects: 1=Catalog, 2=Pages, 3=Font(/Courier for crisp tabular alignment), 4=BoldFont(/Helvetica-Bold), then per page (pageObj + contentObj)
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let p = 0; p < pages.length; p += 1) {
    const pageObjId = 5 + p * 2;
    const contentObjId = 6 + p * 2;
    pageObjNums.push(pageObjId);

    const pageLines = pages[p]!;
    const streamCmds: string[] = ['BT'];
    let y = 560; // Landscape letter height ~612

    for (let li = 0; li < pageLines.length; li += 1) {
      const text = pageLines[li]!;
      const isTitle = p === 0 && li === 0;
      const fontRef = isTitle ? '/F2' : '/F1';
      const fontSize = isTitle ? 13 : 8;
      streamCmds.push(`${fontRef} ${fontSize} Tf 1 0 0 1 36 ${y} Tm (${escapePdfText(text)}) Tj`);
      y -= isTitle ? 18 : 11;
    }
    streamCmds.push(
      `/F1 7 Tf 1 0 0 1 36 24 Tm (TimeOS Report Export - Page ${p + 1} of ${pages.length}) Tj`,
    );
    streamCmds.push('ET');
    const streamStr = streamCmds.join('\n');

    objects[pageObjId - 1] =
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`;
    objects[contentObjId - 1] =
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(streamStr, 'utf8')} >>\nstream\n${streamStr}\nendstream\nendobj\n`;
  }

  objects[0] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`;
  objects[2] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`;
  objects[3] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`;

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'utf8')];
  const offsets: number[] = [];
  let byteLen = chunks[0]!.length;

  for (const objStr of objects) {
    offsets.push(byteLen);
    const b = Buffer.from(objStr, 'utf8');
    chunks.push(b);
    byteLen += b.length;
  }

  const xrefStart = byteLen;
  const xrefRows = [
    `xref\n0 ${objects.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n \n`),
  ];
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefRows.join('') + trailer, 'utf8'));

  return Buffer.concat(chunks);
}

function escapeCsvCell(value: string | number | boolean | null): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvBuffer(dataset: ReportDataset): Buffer {
  const header = dataset.columns.map((c) => escapeCsvCell(c.label)).join(',');
  const body = dataset.rows.map((row) =>
    dataset.columns.map((c) => escapeCsvCell(row[c.key] ?? '')).join(','),
  );
  return Buffer.from(`\uFEFF${[header, ...body].join('\n')}\n`, 'utf8');
}
