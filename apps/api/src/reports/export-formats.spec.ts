import { inflateRawSync } from 'node:zlib';
import { PAYROLL_COMPLIANCE_DISCLAIMER, type ReportDataset } from '@timeos/shared';
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from './export-formats';

function extractXlsxXmlEntries(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const count = buf.readUInt16LE(eocdOffset + 10);
  let cursor = cdOffset;

  for (let i = 0; i < count; i += 1) {
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOff = buf.readUInt32LE(cursor + 42);
    const name = buf.toString('utf8', cursor + 46, cursor + 46 + nameLen);

    const localNameLen = buf.readUInt16LE(localOff + 26);
    const localExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const raw = inflateRawSync(buf.subarray(dataStart, dataStart + compressedSize));
    out.set(name, raw.toString('utf8'));
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

describe('Phase 7 Native Excel (.xlsx), PDF, and CSV Report Exporters', () => {
  const sampleDataset: ReportDataset = {
    reportType: 'payroll_summary',
    title: 'Payroll Preparation Summary',
    subtitle: 'PAY-2026-11 (2026-11-01 to 2026-11-30)',
    generatedAtUtc: '2026-11-25T12:00:00.000Z',
    disclaimer: PAYROLL_COMPLIANCE_DISCLAIMER,
    columns: [
      { key: 'employeeCode', label: 'Emp Code' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'payableDays', label: 'Payable Days', align: 'right' },
      { key: 'overtimeHours', label: 'OT Hours', align: 'right' },
    ],
    rows: [
      { employeeCode: 'E1001', employeeName: 'Amina Al-Harbi', payableDays: 22, overtimeHours: 6.5 },
      { employeeCode: '=CMD()', employeeName: 'Tariq Hassan', payableDays: 20, overtimeHours: 0 },
    ],
  };

  it('produces valid ZIP/OOXML .xlsx workbook containing title, disclaimer, headers, and cells', () => {
    const xlsx = buildXlsxBuffer(sampleDataset);
    expect(xlsx.readUInt32LE(0)).toBe(0x04034b50); // ZIP local header

    const entries = extractXlsxXmlEntries(xlsx);
    expect(entries.has('[Content_Types].xml')).toBe(true);
    expect(entries.has('xl/workbook.xml')).toBe(true);
    const sheetXml = entries.get('xl/worksheets/sheet1.xml') ?? '';
    expect(sheetXml).toContain('Payroll Preparation Summary');
    expect(sheetXml).toContain('not a certified Saudi labor');
    expect(sheetXml).toContain('Amina Al-Harbi');
    expect(sheetXml).toContain('<v>22</v>');
  });

  it('produces multi-page valid PDF 1.4 buffer with disclaimer and tabular lines', () => {
    const largeDataset: ReportDataset = {
      ...sampleDataset,
      rows: Array.from({ length: 60 }, (_, idx) => ({
        employeeCode: `E${idx + 1}`,
        employeeName: `Staff Member ${idx + 1}`,
        payableDays: 22,
        overtimeHours: 2,
      })),
    };
    const pdf = buildPdfBuffer(largeDataset);
    const pdfText = pdf.toString('utf8');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfText).toContain('Page 1 of 2');
    expect(pdfText).toContain('Page 2 of 2');
    expect(pdfText).toContain('Staff Member 60');
  });

  it('escapes formula injection cleanly in CSV exports', () => {
    const csv = buildCsvBuffer(sampleDataset).toString('utf8');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD()");
  });
});
