import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Pencil,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  EmployeeStatus,
  type Branch,
  type BulkEmployeeImportResult,
  type CostCenter,
  type Department,
  type Employee,
  type EmployeeDocumentRecord,
  type Location,
} from '@timeos/shared';
import { createEmployeeSchema, updateEmployeeSchema } from '@timeos/validation';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  FilterBar,
  GlassModal,
  GlassPanel,
  Input,
  Label,
  LoadingState,
  type DataTableColumn,
} from '@timeos/ui';
import { PdfPreviewModal } from '@/components/common/PdfPreviewModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { formatPdfSizeKb, readPdfFileAsUploadPayload, triggerPdfBlobDownload } from '@/lib/pdf';
import { useAuth } from '@/providers/auth-context';

function docStatusVariant(
  status: EmployeeDocumentRecord['status'],
): 'emerald' | 'amber' | 'red' | 'outline' {
  switch (status) {
    case 'valid':
      return 'emerald';
    case 'expiring_soon':
      return 'amber';
    case 'expired':
      return 'red';
    default:
      return 'outline';
  }
}

export function EmployeesPage() {
  const { accessToken, authContext, branches: authBranches, selectedBranchId, hasPermission } =
    useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canReadEmployees = hasPermission('employees.read');
  const canManageEmployees = hasPermission('employees.manage');

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Employee Documents modal
  const [docsEmployee, setDocsEmployee] = useState<Employee | null>(null);
  const [documents, setDocuments] = useState<EmployeeDocumentRecord[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docForm, setDocForm] = useState({
    documentType: 'National ID / Passport',
    title: '',
    documentNumber: '',
    issuedOn: '',
    expiresOn: '',
  });
  const [docPdfFile, setDocPdfFile] = useState<File | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    employeeId: string;
    doc: EmployeeDocumentRecord;
    objectUrl: string;
  } | null>(null);

  // Optional initial Worker ID PDF collected during employee onboarding
  const [workerIdForm, setWorkerIdForm] = useState<{
    documentType: string;
    documentNumber: string;
    expiresOn: string;
    file: File | null;
  }>({
    documentType: 'National ID / Passport',
    documentNumber: '',
    expiresOn: '',
    file: null,
  });

  // Bulk Excel/CSV import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFileType, setImportFileType] = useState<'csv' | 'xlsx'>('csv');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importCsvText, setImportCsvText] = useState(
    'employeeCode,firstName,lastName,email,phone,branchCode,departmentCode,positionTitle,timezone,hireDate\nEMP-2001,Tariq,Mansoor,tariq@example.com,+966500000101,HQ,ENG,Operations Lead,Asia/Riyadh,2026-11-01',
  );
  const [importBase64, setImportBase64] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<BulkEmployeeImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [formState, setFormState] = useState({
    employeeCode: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    branchId: '',
    departmentId: '',
    locationId: '',
    costCenterId: '',
    positionTitle: '',
    managerId: '',
    timezone: 'UTC',
    status: EmployeeStatus.ACTIVE,
    hireDate: new Date().toISOString().slice(0, 10),
  });

  const branchNameMap = useMemo(() => {
    const map = new Map<string, Branch>();
    for (const branch of authBranches) {
      map.set(branch.id, branch);
    }
    return map;
  }, [authBranches]);

  const deptNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const dept of departments) {
      map.set(dept.id, dept.name);
    }
    return map;
  }, [departments]);

  const employeeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of employees) {
      map.set(emp.id, `${emp.firstName} ${emp.lastName} (${emp.employeeCode})`);
    }
    return map;
  }, [employees]);

  const loadDirectory = useCallback(async () => {
    if (!accessToken || !orgId || !canReadEmployees) {
      setEmployees([]);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const [empRes, deptRes, locRes, ccRes] = await Promise.all([
        timeosApi.listEmployees(accessToken, orgId, {
          q: search.trim() || undefined,
          branchId: selectedBranchId !== 'all' ? selectedBranchId : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          limit: 50,
        }),
        timeosApi.listDepartments(accessToken, orgId),
        timeosApi.listLocations(accessToken, orgId),
        timeosApi.listCostCenters(accessToken, orgId),
      ]);
      setEmployees(empRes.items);
      setDepartments(deptRes);
      setLocations(locRes);
      setCostCenters(ccRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load employees');
    } finally {
      setLoading(false);
    }
  }, [accessToken, canReadEmployees, orgId, search, selectedBranchId, statusFilter]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const closePdfPreview = useCallback(() => {
    setPreviewDoc((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) URL.revokeObjectURL(previewDoc.objectUrl);
    };
  }, [previewDoc]);

  const handleOpenCreate = () => {
    setFormError(null);
    setEditingEmployee(null);
    setWorkerIdForm({
      documentType: 'National ID / Passport',
      documentNumber: '',
      expiresOn: '',
      file: null,
    });
    setFormState({
      employeeCode: '',
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      branchId:
        selectedBranchId !== 'all' ? selectedBranchId : (authBranches[0]?.id ?? ''),
      departmentId: '',
      locationId: '',
      costCenterId: '',
      positionTitle: '',
      managerId: '',
      timezone:
        (selectedBranchId !== 'all'
          ? branchNameMap.get(selectedBranchId)?.timezone
          : authBranches[0]?.timezone) ?? 'UTC',
      status: EmployeeStatus.ACTIVE,
      hireDate: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (emp: Employee) => {
    setFormError(null);
    setEditingEmployee(emp);
    setFormState({
      employeeCode: emp.employeeCode,
      firstName: emp.firstName,
      lastName: emp.lastName,
      email: emp.email ?? '',
      phone: emp.phone ?? '',
      branchId: emp.branchId ?? '',
      departmentId: emp.departmentId ?? '',
      locationId: emp.locationId ?? '',
      costCenterId: emp.costCenterId ?? '',
      positionTitle: emp.positionTitle ?? '',
      managerId: emp.managerId ?? '',
      timezone: emp.timezone ?? 'UTC',
      status: emp.status,
      hireDate:
        emp.hireDate instanceof Date
          ? emp.hireDate.toISOString().slice(0, 10)
          : String(emp.hireDate).slice(0, 10),
    });
    setModalOpen(true);
  };

  const handleSaveEmployee = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;

    setFormError(null);

    if (editingEmployee) {
      const parsed = updateEmployeeSchema.safeParse({
        firstName: formState.firstName,
        lastName: formState.lastName,
        email: formState.email.trim() || null,
        phone: formState.phone.trim() || null,
        branchId: formState.branchId || null,
        departmentId: formState.departmentId || null,
        locationId: formState.locationId || null,
        costCenterId: formState.costCenterId || null,
        positionTitle: formState.positionTitle.trim() || null,
        managerId: formState.managerId || null,
        timezone: formState.timezone.trim() || null,
        status: formState.status,
      });

      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Invalid employee update fields');
        return;
      }

      setSubmitting(true);
      try {
        await timeosApi.updateEmployee(accessToken, orgId, editingEmployee.id, parsed.data);
        setModalOpen(false);
        await loadDirectory();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Unable to update employee');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const parsed = createEmployeeSchema.safeParse({
      employeeCode: formState.employeeCode,
      firstName: formState.firstName,
      lastName: formState.lastName,
      email: formState.email.trim() || null,
      phone: formState.phone.trim() || null,
      branchId: formState.branchId || null,
      departmentId: formState.departmentId || null,
      locationId: formState.locationId || null,
      costCenterId: formState.costCenterId || null,
      positionTitle: formState.positionTitle.trim() || null,
      managerId: formState.managerId || null,
      timezone: formState.timezone.trim() || null,
      hireDate: formState.hireDate,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid employee fields');
      return;
    }

    setSubmitting(true);
    try {
      const pdfFile = workerIdForm.file
        ? await readPdfFileAsUploadPayload(workerIdForm.file)
        : undefined;
      const created = await timeosApi.createEmployee(accessToken, orgId, parsed.data);
      if (pdfFile || workerIdForm.documentNumber.trim()) {
        await timeosApi.createEmployeeDocument(accessToken, orgId, created.id, {
          documentType: workerIdForm.documentType.trim() || 'National ID / Passport',
          title: `${workerIdForm.documentType.trim() || 'National ID'} (${created.employeeCode})`,
          documentNumber: workerIdForm.documentNumber.trim() || null,
          expiresOn: workerIdForm.expiresOn || null,
          pdfFile: pdfFile ?? null,
        });
      }
      setModalOpen(false);
      await loadDirectory();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to create employee');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (emp: Employee) => {
    if (!accessToken || !orgId || !canManageEmployees) return;
    const nextStatus =
      emp.status === EmployeeStatus.ACTIVE ? EmployeeStatus.INACTIVE : EmployeeStatus.ACTIVE;
    try {
      await timeosApi.updateEmployee(accessToken, orgId, emp.id, { status: nextStatus });
      await loadDirectory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update employee status');
    }
  };

  const handleOpenDocs = async (emp: Employee) => {
    if (!accessToken || !orgId) return;
    setDocsEmployee(emp);
    setDocuments([]);
    setDocError(null);
    setDocPdfFile(null);
    setDocForm({
      documentType: 'National ID / Passport',
      title: '',
      documentNumber: '',
      issuedOn: '',
      expiresOn: '',
    });
    setDocsLoading(true);
    try {
      const list = await timeosApi.listEmployeeDocuments(accessToken, orgId, emp.id);
      setDocuments(list);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to load documents');
    } finally {
      setDocsLoading(false);
    }
  };

  const handleAddDocument = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId || !docsEmployee) return;
    setDocError(null);
    setSavingDoc(true);
    try {
      const pdfFile = docPdfFile ? await readPdfFileAsUploadPayload(docPdfFile) : null;
      await timeosApi.createEmployeeDocument(accessToken, orgId, docsEmployee.id, {
        documentType: docForm.documentType.trim(),
        title: docForm.title.trim(),
        documentNumber: docForm.documentNumber.trim() || null,
        issuedOn: docForm.issuedOn || null,
        expiresOn: docForm.expiresOn || null,
        pdfFile,
      });
      const list = await timeosApi.listEmployeeDocuments(accessToken, orgId, docsEmployee.id);
      setDocuments(list);
      setDocPdfFile(null);
      setDocForm((s) => ({ ...s, title: '', documentNumber: '', issuedOn: '', expiresOn: '' }));
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to save worker document');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleAttachExistingDocPdf = async (
    docId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !accessToken || !orgId || !docsEmployee) return;
    setDocError(null);
    setUploadingDocId(docId);
    try {
      const payload = await readPdfFileAsUploadPayload(file);
      const updated = await timeosApi.uploadEmployeeDocumentFile(
        accessToken,
        orgId,
        docsEmployee.id,
        docId,
        payload,
      );
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to upload worker PDF');
    } finally {
      setUploadingDocId(null);
    }
  };

  const handleViewWorkerDocument = async (employeeId: string, doc: EmployeeDocumentRecord) => {
    if (!accessToken || !orgId) return;
    setDocError(null);
    try {
      const { blob } = await timeosApi.fetchEmployeeDocumentBlob(
        accessToken,
        orgId,
        employeeId,
        doc.id,
        false,
      );
      closePdfPreview();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({ employeeId, doc, objectUrl });
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to preview worker PDF');
    }
  };

  const handleDownloadWorkerDocument = async (
    employeeId: string,
    doc: EmployeeDocumentRecord,
  ) => {
    if (!accessToken || !orgId) return;
    setDocError(null);
    try {
      const { blob } = await timeosApi.fetchEmployeeDocumentBlob(
        accessToken,
        orgId,
        employeeId,
        doc.id,
        true,
      );
      triggerPdfBlobDownload(blob, doc.fileName || `${doc.title}.pdf`);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to download worker PDF');
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!accessToken || !orgId || !docsEmployee) return;
    setDocError(null);
    try {
      await timeosApi.deleteEmployeeDocument(accessToken, orgId, docsEmployee.id, docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to delete document');
    }
  };

  const handleDownloadTemplate = async () => {
    if (!accessToken || !orgId) return;
    setImportError(null);
    try {
      const csv = await timeosApi.downloadEmployeeImportTemplate(accessToken, orgId);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'timeos-employee-import-template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to download template');
    }
  };

  const handleSelectImportFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportResult(null);
    setImportFileName(file.name);

    const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
    setImportFileType(isXlsx ? 'xlsx' : 'csv');

    const reader = new FileReader();
    if (isXlsx) {
      reader.onload = () => {
        const resultStr = String(reader.result ?? '');
        const commaIdx = resultStr.indexOf(',');
        setImportBase64(commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr);
      };
      reader.readAsDataURL(file);
    } else {
      reader.onload = () => {
        setImportBase64(null);
        setImportCsvText(String(reader.result ?? ''));
      };
      reader.readAsText(file);
    }
  };

  const handleRunImport = async (dryRun: boolean) => {
    if (!accessToken || !orgId) return;
    setImporting(true);
    setImportError(null);
    try {
      const result = await timeosApi.bulkImportEmployees(accessToken, orgId, {
        dryRun,
        fileType: importFileType,
        fileBase64: importFileType === 'xlsx' && importBase64 ? importBase64 : undefined,
        csvText: importFileType === 'csv' ? importCsvText : undefined,
      });
      setImportResult(result);
      if (!dryRun && result.createdCount > 0) {
        await loadDirectory();
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Bulk import failed');
    } finally {
      setImporting(false);
    }
  };

  const columns: DataTableColumn<Employee>[] = [
    {
      key: 'employeeCode',
      header: 'Employee ID',
      sortable: true,
      render: (row) => <span className="font-mono text-xs">{row.employeeCode}</span>,
    },
    {
      key: 'fullName',
      header: 'Full Name',
      sortable: true,
      render: (row) => (
        <div>
          <span className="font-medium text-slate-900 dark:text-white">
            {row.firstName} {row.lastName}
          </span>
          {row.email && <p className="text-[11px] text-slate-500">{row.email}</p>}
        </div>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (row.departmentId ? deptNameMap.get(row.departmentId) ?? '—' : '—'),
    },
    {
      key: 'branch',
      header: 'Branch',
      render: (row) => (row.branchId ? branchNameMap.get(row.branchId)?.name ?? '—' : 'All'),
    },
    {
      key: 'positionTitle',
      header: 'Role & Manager',
      render: (row) => (
        <div className="text-xs">
          <p>{row.positionTitle ?? '—'}</p>
          {row.managerId && (
            <p className="text-[11px] text-slate-500">
              Mgr: {employeeNameMap.get(row.managerId) ?? row.managerId.slice(0, 8)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === EmployeeStatus.ACTIVE ? 'emerald' : 'outline'}>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row: Employee) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void handleOpenDocs(row)}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Docs
          </Button>
          {canManageEmployees && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenEdit(row)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleToggleStatus(row)}
              >
                {row.status === EmployeeStatus.ACTIVE ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'all';

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Organization directory, reporting hierarchy, compliance documents, and bulk Excel/CSV onboarding."
        phaseBadge="Phase 5 · HR Directory, Docs & Bulk Import"
        actions={
          canManageEmployees ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setImportError(null);
                  setImportResult(null);
                  setImportOpen(true);
                }}
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                Bulk Import
              </Button>
              <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Add Employee
              </Button>
            </div>
          ) : undefined
        }
      />

      {!canReadEmployees ? (
        <GlassPanel title="Access Restricted">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Your current role ({authContext?.activeMembership?.roleName ?? 'Member'}) does not
            include <code className="font-mono">employees.read</code> directory access.
          </p>
        </GlassPanel>
      ) : (
        <>
          <FilterBar
            className="mb-5"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by name, email, or employee code..."
            hasActiveFilters={hasActiveFilters}
            onResetFilters={() => {
              setSearch('');
              setStatusFilter('all');
            }}
            filters={
              <select
                aria-label="Filter employee status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
                className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value={EmployeeStatus.ACTIVE}>Active</option>
                <option value={EmployeeStatus.INACTIVE}>Inactive</option>
                <option value={EmployeeStatus.ON_PROBATION}>On Probation</option>
                <option value={EmployeeStatus.SUSPENDED}>Suspended</option>
              </select>
            }
          />

          <GlassPanel noPadding className="p-4">
            {errorMsg ? (
              <ErrorState
                title="Failed to load employee directory"
                message={errorMsg}
                onRetry={() => void loadDirectory()}
              />
            ) : loading ? (
              <LoadingState label="Loading tenant employee directory..." />
            ) : (
              <DataTable
                columns={columns}
                data={employees}
                getRowKey={(row) => row.id}
                emptyTitle="No employees in this scope"
                emptyDescription="Add your first employee record or import a CSV/Excel roster under this organization."
                emptyAction={
                  canManageEmployees ? (
                    <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                      <Users className="h-4 w-4" aria-hidden="true" />
                      Enroll Employee
                    </Button>
                  ) : undefined
                }
              />
            )}
          </GlassPanel>
        </>
      )}

      {/* Create / Edit Employee Modal */}
      <GlassModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        size="lg"
        title={editingEmployee ? `Edit ${editingEmployee.firstName} ${editingEmployee.lastName}` : 'Enroll Employee'}
        description="Creates or updates an organization-scoped employee record enforced by PostgreSQL RLS."
      >
        <form onSubmit={handleSaveEmployee} className="space-y-3.5" noValidate>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empCode">Employee Code</Label>
              <Input
                id="empCode"
                disabled={Boolean(editingEmployee)}
                value={formState.employeeCode}
                onChange={(e) => setFormState((s) => ({ ...s, employeeCode: e.target.value }))}
                placeholder="EMP-1001"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hireDate">Hire Date</Label>
              <Input
                id="hireDate"
                type="date"
                disabled={Boolean(editingEmployee)}
                value={formState.hireDate}
                onChange={(e) => setFormState((s) => ({ ...s, hireDate: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empFirstName">First Name</Label>
              <Input
                id="empFirstName"
                value={formState.firstName}
                onChange={(e) => setFormState((s) => ({ ...s, firstName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="empLastName">Last Name</Label>
              <Input
                id="empLastName"
                value={formState.lastName}
                onChange={(e) => setFormState((s) => ({ ...s, lastName: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empEmail">Work Email (Optional)</Label>
              <Input
                id="empEmail"
                type="email"
                value={formState.email}
                onChange={(e) => setFormState((s) => ({ ...s, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="empPhone">Phone (Optional)</Label>
              <Input
                id="empPhone"
                value={formState.phone}
                onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
                placeholder="+966500000001"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empTitle">Position Title</Label>
              <Input
                id="empTitle"
                value={formState.positionTitle}
                onChange={(e) => setFormState((s) => ({ ...s, positionTitle: e.target.value }))}
                placeholder="Shift Supervisor"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="empManager">Reporting Manager</Label>
              <select
                id="empManager"
                value={formState.managerId}
                onChange={(e) => setFormState((s) => ({ ...s, managerId: e.target.value }))}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
              >
                <option value="">No direct manager</option>
                {employees
                  .filter((candidate) => candidate.id !== editingEmployee?.id)
                  .map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.firstName} {candidate.lastName} ({candidate.employeeCode})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empBranch">Branch</Label>
              <select
                id="empBranch"
                value={formState.branchId}
                onChange={(e) => setFormState((s) => ({ ...s, branchId: e.target.value }))}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
              >
                {authContext?.activeMembership?.branchScopeMode !== 'assigned' && (
                  <option value="">No specific branch</option>
                )}
                {authBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} ({branch.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="empDepartment">Department</Label>
              <select
                id="empDepartment"
                value={formState.departmentId}
                onChange={(e) => setFormState((s) => ({ ...s, departmentId: e.target.value }))}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
              >
                <option value="">Unassigned</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name} ({dept.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="empTimezone">Timezone</Label>
              <Input
                id="empTimezone"
                value={formState.timezone}
                onChange={(e) => setFormState((s) => ({ ...s, timezone: e.target.value }))}
                placeholder="Asia/Riyadh"
              />
            </div>
            {editingEmployee && (
              <div className="space-y-1">
                <Label htmlFor="empEditStatus">Employment Status</Label>
                <select
                  id="empEditStatus"
                  value={formState.status}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, status: e.target.value as EmployeeStatus }))
                  }
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                >
                  <option value={EmployeeStatus.ACTIVE}>Active</option>
                  <option value={EmployeeStatus.ON_PROBATION}>On Probation</option>
                  <option value={EmployeeStatus.INACTIVE}>Inactive</option>
                  <option value={EmployeeStatus.SUSPENDED}>Suspended</option>
                  <option value={EmployeeStatus.TERMINATED}>Terminated</option>
                </select>
              </div>
            )}
          </div>

          {(locations.length > 0 || costCenters.length > 0) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="empLocation">Location</Label>
                <select
                  id="empLocation"
                  value={formState.locationId}
                  onChange={(e) => setFormState((s) => ({ ...s, locationId: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                >
                  <option value="">Default site</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} ({loc.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="empCostCenter">Cost Center</Label>
                <select
                  id="empCostCenter"
                  value={formState.costCenterId}
                  onChange={(e) => setFormState((s) => ({ ...s, costCenterId: e.target.value }))}
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                >
                  <option value="">None</option>
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.name} ({cc.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {!editingEmployee && (
            <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/75 p-3 dark:border-white/[0.08] dark:bg-slate-900/40">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Worker ID Document (Optional PDF)
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="empIdDocType">ID Type</Label>
                  <select
                    id="empIdDocType"
                    value={workerIdForm.documentType}
                    onChange={(e) =>
                      setWorkerIdForm((s) => ({ ...s, documentType: e.target.value }))
                    }
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-2.5 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                  >
                    <option value="National ID / Passport">National ID / Passport</option>
                    <option value="Iqama / Residency">Iqama / Residency</option>
                    <option value="Passport">Passport</option>
                    <option value="Work Permit">Work Permit</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="empIdDocNumber">ID Number</Label>
                  <Input
                    id="empIdDocNumber"
                    value={workerIdForm.documentNumber}
                    onChange={(e) =>
                      setWorkerIdForm((s) => ({ ...s, documentNumber: e.target.value }))
                    }
                    placeholder="1092837465"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="empIdDocExpires">ID Expiry</Label>
                  <Input
                    id="empIdDocExpires"
                    type="date"
                    value={workerIdForm.expiresOn}
                    onChange={(e) =>
                      setWorkerIdForm((s) => ({ ...s, expiresOn: e.target.value }))
                    }
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="empIdDocPdf">Attach Worker ID PDF (.pdf)</Label>
                <input
                  id="empIdDocPdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setWorkerIdForm((s) => ({ ...s, file }));
                  }}
                  className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-600 file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-white dark:text-slate-300"
                />
                {workerIdForm.file && (
                  <p className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                    Attached: {workerIdForm.file.name} (
                    {formatPdfSizeKb(workerIdForm.file.size) ?? 'PDF'})
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : editingEmployee
                  ? 'Save Changes'
                  : 'Create Employee'}
            </Button>
          </div>
        </form>
      </GlassModal>

      {/* Employee Documents Modal */}
      <GlassModal
        open={Boolean(docsEmployee)}
        onOpenChange={(open) => {
          if (!open) setDocsEmployee(null);
        }}
        size="lg"
        title={
          docsEmployee
            ? `Documents · ${docsEmployee.firstName} ${docsEmployee.lastName}`
            : 'Employee Documents'
        }
        description="Track IDs, contracts, visas, and compliance certificates with automatic expiry alerting."
      >
        <div className="space-y-4">
          {docError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
              {docError}
            </div>
          )}

          {docsLoading ? (
            <LoadingState label="Loading compliance documents..." />
          ) : documents.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300/80 p-4 text-center text-xs text-slate-500 dark:border-white/10">
              No employee documents registered yet.
            </p>
          ) : (
            <div className="space-y-2">
              {documents.map((doc) => {
                const sizeLabel = formatPdfSizeKb(doc.fileSizeBytes);
                const replaceInputId = `worker-doc-file-${doc.id}`;
                return (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {doc.title}
                        </span>
                        <Badge variant="outline">{doc.documentType}</Badge>
                        <Badge variant={docStatusVariant(doc.status)}>{doc.status}</Badge>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {doc.documentNumber ? `#${doc.documentNumber} · ` : ''}
                        Issued: {doc.issuedOn ?? '—'} · Expires: {doc.expiresOn ?? 'No expiry'}
                        {doc.storagePath
                          ? ` · PDF: ${doc.fileName ?? 'Stored PDF'}${sizeLabel ? ` (${sizeLabel})` : ''}`
                          : ' · No PDF attached'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {doc.storagePath && docsEmployee && (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label={`View PDF for ${doc.title}`}
                            onClick={() => void handleViewWorkerDocument(docsEmployee.id, doc)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View PDF
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Download PDF for ${doc.title}`}
                            onClick={() => void handleDownloadWorkerDocument(docsEmployee.id, doc)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                      {canManageEmployees && (
                        <>
                          <label
                            htmlFor={replaceInputId}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Upload className="h-3 w-3" />
                            {uploadingDocId === doc.id
                              ? 'Uploading...'
                              : doc.storagePath
                                ? 'Replace PDF'
                                : 'Upload PDF'}
                          </label>
                          <input
                            id={replaceInputId}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="sr-only"
                            onChange={(e) => void handleAttachExistingDocPdf(doc.id, e)}
                          />
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${doc.title}`}
                            onClick={() => void handleDeleteDocument(doc.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {canManageEmployees && (
            <form
              onSubmit={handleAddDocument}
              className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-slate-900/40"
            >
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Register New Document &amp; PDF
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="docType">Category</Label>
                  <select
                    id="docType"
                    value={docForm.documentType}
                    onChange={(e) => setDocForm((s) => ({ ...s, documentType: e.target.value }))}
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                  >
                    <option value="National ID / Passport">National ID / Passport</option>
                    <option value="Iqama / Residency">Iqama / Residency</option>
                    <option value="Passport">Passport</option>
                    <option value="Work Permit">Work Permit</option>
                    <option value="Employment Contract">Employment Contract</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="docTitle">Document Title</Label>
                  <Input
                    id="docTitle"
                    value={docForm.title}
                    onChange={(e) => setDocForm((s) => ({ ...s, title: e.target.value }))}
                    placeholder="National ID Copy 2026"
                  />
                </div>
                <div>
                  <Label htmlFor="docNumber">Reference / ID Number</Label>
                  <Input
                    id="docNumber"
                    value={docForm.documentNumber}
                    onChange={(e) => setDocForm((s) => ({ ...s, documentNumber: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="docIssued">Issued</Label>
                    <Input
                      id="docIssued"
                      type="date"
                      value={docForm.issuedOn}
                      onChange={(e) => setDocForm((s) => ({ ...s, issuedOn: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label htmlFor="docExpires">Expires</Label>
                    <Input
                      id="docExpires"
                      type="date"
                      value={docForm.expiresOn}
                      onChange={(e) => setDocForm((s) => ({ ...s, expiresOn: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="docPdfAttachment">Attach PDF Document (Optional, .pdf)</Label>
                <input
                  id="docPdfAttachment"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setDocPdfFile(file);
                  }}
                  className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-600 file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-white dark:text-slate-300"
                />
                {docPdfFile && (
                  <p className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                    Attached: {docPdfFile.name} ({formatPdfSizeKb(docPdfFile.size) ?? 'PDF'})
                  </p>
                )}
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={savingDoc || docForm.title.trim().length < 2}
                >
                  {savingDoc ? 'Saving...' : 'Save Document'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </GlassModal>

      {/* Bulk Excel (.xlsx) / CSV Import Modal */}
      <GlassModal
        open={importOpen}
        onOpenChange={setImportOpen}
        size="lg"
        title="Bulk Employee Import (.xlsx / .csv)"
        description="Upload an Excel workbook (.xlsx) or CSV sheet, dry-run validation first, and commit valid employee profiles."
      >
        <div className="space-y-4">
          {importError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
              {importError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/60 p-3 dark:border-white/[0.08] dark:bg-slate-900/50">
            <div className="space-y-1">
              <Label htmlFor="bulkFileUpload">Upload .xlsx or .csv file</Label>
              <input
                id="bulkFileUpload"
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleSelectImportFile}
                className="block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-500/15 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700 dark:text-slate-300"
              />
              {importFileName && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  Loaded {importFileType.toUpperCase()} file: {importFileName}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleDownloadTemplate()}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download CSV Template
            </Button>
          </div>

          {importFileType === 'csv' && (
            <div className="space-y-1">
              <Label htmlFor="bulkCsvPaste">CSV Rows Preview / Editor</Label>
              <textarea
                id="bulkCsvPaste"
                rows={5}
                value={importCsvText}
                onChange={(e) => {
                  setImportBase64(null);
                  setImportFileName(null);
                  setImportCsvText(e.target.value);
                }}
                className="w-full rounded-xl border border-slate-200/90 bg-white/80 p-2.5 font-mono text-[11px] text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
              />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={importing}
              onClick={() => void handleRunImport(true)}
            >
              Dry-Run Preview
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={importing}
              onClick={() => void handleRunImport(false)}
            >
              {importing ? 'Importing...' : 'Commit Import'}
            </Button>
          </div>

          {importResult && (
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/70 p-3 dark:border-white/[0.08] dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={importResult.dryRun ? 'amber' : 'emerald'}>
                  {importResult.dryRun ? 'Dry-Run Preview' : 'Committed'}
                </Badge>
                <span>Total: {importResult.totalRows}</span>
                <span>Created/Valid: {importResult.createdCount}</span>
                <span>Errors: {importResult.errorCount}</span>
              </div>
              <div className="max-h-44 space-y-1 overflow-y-auto text-[11px]">
                {importResult.results.map((r) => (
                  <div key={`${r.rowNumber}-${r.employeeCode}`} className="flex items-center gap-2">
                    <span className="font-mono text-slate-500">#{r.rowNumber}</span>
                    <Badge
                      variant={
                        r.status === 'error'
                          ? 'red'
                          : r.status === 'created'
                            ? 'emerald'
                            : 'teal'
                      }
                    >
                      {r.status}
                    </Badge>
                    <span className="font-mono">{r.employeeCode || '—'}</span>
                    <span className="text-slate-600 dark:text-slate-300">{r.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </GlassModal>

      <PdfPreviewModal
        open={Boolean(previewDoc)}
        title={
          previewDoc && docsEmployee
            ? `${docsEmployee.firstName} ${docsEmployee.lastName} · ${previewDoc.doc.title}`
            : ''
        }
        fileName={previewDoc?.doc.fileName ?? `${previewDoc?.doc.title ?? 'document'}.pdf`}
        objectUrl={previewDoc?.objectUrl ?? null}
        onDownload={
          previewDoc
            ? () => void handleDownloadWorkerDocument(previewDoc.employeeId, previewDoc.doc)
            : undefined
        }
        onClose={closePdfPreview}
      />
    </div>
  );
}
