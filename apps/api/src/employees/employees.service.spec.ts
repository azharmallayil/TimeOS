import { deflateRawSync } from 'node:zlib';
import { ForbiddenError, OrganizationIsolationError, type AuthContext } from '@timeos/shared';
import type { AuditService } from '../audit/audit.service';
import { EmployeesService } from './employees.service';
import { extractSpreadsheetEmployeeRows } from './spreadsheet-parser';

function buildMinimalZip(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = deflateRawSync(entry.content);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);

    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function makeAuthContext(branchScopeMode: 'all' | 'assigned', branchIds: string[]): AuthContext {
  const orgId = '11111111-1111-4111-8111-111111111111';
  return {
    user: { id: 'u-1', email: 'admin@acme.com', isActive: true, isPlatformAdmin: false },
    profile: {
      id: 'u-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      displayName: null,
      phone: null,
      avatarUrl: null,
      preferredLocale: 'en',
      preferredTimezone: null,
      defaultOrganizationId: orgId,
    },
    memberships: [
      {
        id: 'm-1',
        organizationId: orgId,
        organizationName: 'Acme',
        organizationSlug: 'acme',
        roleCode: 'branch_admin',
        roleName: 'Branch Administrator',
        hierarchyLevel: 60,
        branchScopeMode,
        branchIds,
        employeeId: null,
        status: 'active',
        isActive: true,
        permissions: ['employees.read', 'employees.manage'],
      },
    ],
    activeOrganizationId: orgId,
    activeMembership: {
      id: 'm-1',
      organizationId: orgId,
      organizationName: 'Acme',
      organizationSlug: 'acme',
      roleCode: 'branch_admin',
      roleName: 'Branch Administrator',
      hierarchyLevel: 60,
      branchScopeMode,
      branchIds,
      employeeId: null,
      status: 'active',
      isActive: true,
      permissions: ['employees.read', 'employees.manage'],
    },
    permissions: ['employees.read', 'employees.manage'],
  };
}

describe('EmployeesService', () => {
  const auditService = { logAction: jest.fn() } as unknown as AuditService;

  it('blocks assigned-branch managers from creating employees in unassigned branches', async () => {
    const allowedBranch = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const otherBranch = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const service = new EmployeesService(auditService);

    await expect(
      service.createEmployee(
        {} as never,
        makeAuthContext('assigned', [allowedBranch]),
        {
          employeeCode: 'E101',
          firstName: 'Grace',
          lastName: 'Hopper',
          branchId: otherBranch,
          hireDate: new Date('2026-01-10'),
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('blocks linking a foreign organization branch when creating an employee', async () => {
    const foreignBranch = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      }),
    } as never;

    const service = new EmployeesService(auditService);
    await expect(
      service.createEmployee(mockSupabase, makeAuthContext('all', []), {
        employeeCode: 'E102',
        firstName: 'Alan',
        lastName: 'Turing',
        branchId: foreignBranch,
        hireDate: new Date('2026-01-10'),
      }),
    ).rejects.toBeInstanceOf(OrganizationIsolationError);
  });

  it('parses real OOXML .xlsx and CSV spreadsheets cleanly for bulk employee onboarding', () => {
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <si><t>employeeCode</t></si>
        <si><t>firstName</t></si>
        <si><t>lastName</t></si>
        <si><t>hireDate</t></si>
        <si><t>EMP-777</t></si>
        <si><t>Lina</t></si>
        <si><t>Al-Rashid</t></si>
      </sst>`;

    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1">
            <c r="A1" t="s"><v>0</v></c>
            <c r="B1" t="s"><v>1</v></c>
            <c r="C1" t="s"><v>2</v></c>
            <c r="D1" t="s"><v>3</v></c>
          </row>
          <row r="2">
            <c r="A2" t="s"><v>4</v></c>
            <c r="B2" t="s"><v>5</v></c>
            <c r="C2" t="s"><v>6</v></c>
            <c r="D2" t="n"><v>46326</v></c>
          </row>
        </sheetData>
      </worksheet>`;

    const xlsxBuf = buildMinimalZip([
      { name: 'xl/sharedStrings.xml', content: Buffer.from(sharedStringsXml, 'utf8') },
      { name: 'xl/worksheets/sheet1.xml', content: Buffer.from(sheetXml, 'utf8') },
    ]);

    const parsedXlsx = extractSpreadsheetEmployeeRows({
      dryRun: true,
      fileType: 'xlsx',
      fileBase64: xlsxBuf.toString('base64'),
    });
    expect(parsedXlsx).toHaveLength(1);
    expect(parsedXlsx[0]!.data.employeeCode).toBe('EMP-777');
    expect(parsedXlsx[0]!.data.firstName).toBe('Lina');
    expect(parsedXlsx[0]!.data.lastName).toBe('Al-Rashid');
    expect(parsedXlsx[0]!.data.hireDate).toBe('2026-10-31');

    const parsedCsv = extractSpreadsheetEmployeeRows({
      dryRun: true,
      fileType: 'csv',
      csvText: 'employee_code,first_name,last_name,hire_date\nEMP-888,Omar,Saleh,2026-11-01',
    });
    expect(parsedCsv).toHaveLength(1);
    expect(parsedCsv[0]!.data.employeeCode).toBe('EMP-888');
  });
});
