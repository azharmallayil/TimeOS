import { inflateRawSync } from 'node:zlib';
import { ValidationError } from '@timeos/shared';
import { bulkEmployeeRowSchema, type BulkImportEmployeesInput } from '@timeos/validation';
import { z } from 'zod';

type ParsedRow = z.infer<typeof bulkEmployeeRowSchema>;

const MAX_XML_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_XML_BYTES = 16 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 64;
const MAX_IMPORT_ROWS = 1000;

function unescapeXml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function normalizeHeader(raw: string): string {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  switch (key) {
    case 'employeecode':
    case 'employeenumber':
    case 'empcode':
    case 'code':
    case 'id':
      return 'employeeCode';
    case 'firstname':
    case 'first':
      return 'firstName';
    case 'lastname':
    case 'last':
    case 'surname':
      return 'lastName';
    case 'email':
    case 'emailaddress':
      return 'email';
    case 'phone':
    case 'phonenumber':
    case 'mobile':
      return 'phone';
    case 'branchcode':
    case 'branch':
      return 'branchCode';
    case 'departmentcode':
    case 'department':
    case 'dept':
      return 'departmentCode';
    case 'positiontitle':
    case 'designation':
    case 'title':
    case 'role':
      return 'positionTitle';
    case 'timezone':
    case 'tz':
      return 'timezone';
    case 'hiredate':
    case 'joiningdate':
    case 'startdate':
      return 'hireDate';
    default:
      return raw.trim();
  }
}

function excelSerialToIsoDate(serial: number): string {
  // Excel epoch with 1900 leap-year bug adjustment -> Unix epoch offset 25569 days
  const utcMs = Math.round((serial - 25569) * 86_400_000);
  return new Date(utcMs).toISOString().slice(0, 10);
}

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function extractZipEntries(zipBuffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65_557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new ValidationError('Invalid .xlsx archive: missing ZIP end-of-central-directory');
  }

  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entryCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new ValidationError('Spreadsheet archive exceeds maximum allowed ZIP entry count');
  }
  let cursor = cdOffset;
  let totalDecompressedBytes = 0;

  for (let idx = 0; idx < entryCount && cursor + 46 <= zipBuffer.length; idx += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileName = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (
      fileName !== 'xl/sharedStrings.xml' &&
      fileName !== 'xl/worksheets/sheet1.xml'
    ) {
      continue;
    }

    if (uncompressedSize > MAX_XML_ENTRY_BYTES) {
      throw new ValidationError('Spreadsheet exceeds maximum safe decompressed XML size');
    }
    totalDecompressedBytes += uncompressedSize;
    if (totalDecompressedBytes > MAX_TOTAL_XML_BYTES) {
      throw new ValidationError('Spreadsheet exceeds total safe archive size');
    }

    if (
      localHeaderOffset + 30 > zipBuffer.length ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new ValidationError(`Corrupt ZIP local file header for '${fileName}'`);
    }

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > zipBuffer.length) {
      throw new ValidationError(`Corrupt ZIP payload bounds for '${fileName}'`);
    }
    const compressedSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    let output: Buffer;
    if (method === 0) {
      output = compressedSlice;
    } else if (method === 8) {
      output = inflateRawSync(compressedSlice, { maxOutputLength: MAX_XML_ENTRY_BYTES });
    } else {
      throw new ValidationError(`Unsupported ZIP compression method (${method}) in .xlsx file`);
    }
    entries.set(fileName, output);
  }

  return entries;
}

function columnLettersToIndex(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const items: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const inner = siMatch[1] ?? '';
    const texts: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(inner)) !== null) {
      texts.push(unescapeXml(tMatch[1] ?? ''));
    }
    items.push(texts.join(''));
  }
  return items;
}

function parseXlsxMatrix(zipBuffer: Buffer): string[][] {
  const entries = extractZipEntries(zipBuffer);
  const sheetBuf = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBuf) {
    throw new ValidationError('Invalid .xlsx archive: xl/worksheets/sheet1.xml not found');
  }

  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml')?.toString('utf8'));
  const sheetXml = sheetBuf.toString('utf8');

  const matrix: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    if (matrix.length > MAX_IMPORT_ROWS + 1) break;
    const rowInner = rowMatch[1] ?? '';
    const cells: string[] = [];

    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowInner)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1]!) : cells.length;
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch?.[1] ?? 'n';

      let value = '';
      if (cellType === 'inlineStr') {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
        value = unescapeXml(tMatch?.[1] ?? '');
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const rawVal = unescapeXml(vMatch?.[1] ?? '').trim();
        if (cellType === 's') {
          value = sharedStrings[Number(rawVal)] ?? '';
        } else {
          value = rawVal;
        }
      }

      cells[colIdx] = value.trim();
    }

    for (let c = 0; c < cells.length; c += 1) {
      if (cells[c] === undefined) cells[c] = '';
    }
    if (cells.some((c) => c.length > 0)) {
      matrix.push(cells);
    }
  }

  return matrix;
}

export interface RawSpreadsheetRow {
  rowNumber: number;
  data: Partial<ParsedRow> & Record<string, unknown>;
}

export function extractSpreadsheetEmployeeRows(input: BulkImportEmployeesInput): RawSpreadsheetRow[] {
  if (input.rows && input.rows.length > 0) {
    return input.rows.map((row, idx) => ({
      rowNumber: idx + 1,
      data: row,
    }));
  }

  let matrix: string[][];
  if (input.fileType === 'xlsx') {
    if (!input.fileBase64) {
      throw new ValidationError('fileBase64 is required when fileType is xlsx');
    }
    const base64Clean = input.fileBase64.includes(',')
      ? input.fileBase64.split(',').pop()!
      : input.fileBase64;
    const buffer = Buffer.from(base64Clean, 'base64');
    matrix = parseXlsxMatrix(buffer);
  } else {
    const text = input.csvText
      ? input.csvText
      : input.fileBase64
        ? Buffer.from(
            input.fileBase64.includes(',')
              ? input.fileBase64.split(',').pop()!
              : input.fileBase64,
            'base64',
          ).toString('utf8')
        : '';
    matrix = parseCsvMatrix(text);
  }

  if (matrix.length < 2) {
    throw new ValidationError('Spreadsheet must include a header row and at least one employee row');
  }

  const headers = matrix[0]!.map(normalizeHeader);
  const parsed: RawSpreadsheetRow[] = [];

  for (let r = 1; r < matrix.length; r += 1) {
    if (parsed.length >= MAX_IMPORT_ROWS) {
      throw new ValidationError(`Bulk import supports at most ${MAX_IMPORT_ROWS} rows per upload`);
    }
    const rowCells = matrix[r]!;
    const record: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (!key) continue;
      let cellVal = rowCells[c]?.trim() ?? '';
      if (key === 'hireDate' && /^\d{5}(\.\d+)?$/.test(cellVal)) {
        cellVal = excelSerialToIsoDate(Number(cellVal));
      }
      if (cellVal.length > 0) {
        record[key] = cellVal;
      }
    }
    parsed.push({ rowNumber: r + 1, data: record });
  }

  return parsed;
}
