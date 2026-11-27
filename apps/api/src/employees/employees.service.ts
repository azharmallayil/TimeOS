import { Injectable, Optional } from '@nestjs/common';
import type { TablesUpdate, TypedSupabaseClient } from '@timeos/database';
import {
  AppError,
  DuplicateError,
  EmployeeStatus,
  ForbiddenError,
  NotFoundError,
  OrganizationIsolationError,
  ValidationError,
  type AuthContext,
  type BulkEmployeeImportResult,
  type BulkEmployeeImportRowResult,
  type Employee,
  type EmployeeDocumentRecord,
  type EmployeeDocumentStatus,
} from '@timeos/shared';
import {
  bulkEmployeeRowSchema,
  uuidSchema,
  type BulkImportEmployeesInput,
  type CreateEmployeeDocumentInput,
  type CreateEmployeeInput,
  type PaginationInput,
  type UpdateEmployeeDocumentInput,
  type UpdateEmployeeInput,
  type UploadEmployeeDocumentPdfInput,
} from '@timeos/validation';
import { AuditService } from '../audit/audit.service';
import {
  downloadPdfFromStorageBucket,
  removePdfFromStorageBucket,
  uploadPdfToStorageBucket,
} from '../common/storage/pdf-storage.helper';
import { SubscriptionEnforcementService } from '../platform/subscription-enforcement.service';
import { SupabaseService } from '../supabase/supabase.service';
import { extractSpreadsheetEmployeeRows } from './spreadsheet-parser';

export interface EmployeeListQuery extends PaginationInput {
  q?: string;
  branchId?: string;
  departmentId?: string;
  status?: EmployeeStatus;
}

const EMPLOYEE_SELECT =
  'id, organization_id, employee_code, first_name, last_name, email, phone, status, department_id, branch_id, location_id, cost_center_id, position_title, manager_id, timezone, hire_date, termination_date, user_id, is_active, created_at, updated_at';

function mapEmployeeRow(row: {
  id: string;
  organization_id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  status: string;
  department_id: string | null;
  branch_id: string | null;
  location_id: string | null;
  cost_center_id: string | null;
  position_title: string | null;
  manager_id: string | null;
  timezone: string | null;
  hire_date: string;
  termination_date: string | null;
  user_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}): Employee {
  return {
    id: row.id,
    organizationId: row.organization_id,
    employeeCode: row.employee_code,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    status: row.status as EmployeeStatus,
    departmentId: row.department_id,
    branchId: row.branch_id,
    locationId: row.location_id,
    costCenterId: row.cost_center_id,
    positionTitle: row.position_title,
    managerId: row.manager_id,
    timezone: row.timezone,
    hireDate: new Date(row.hire_date),
    terminationDate: row.termination_date ? new Date(row.termination_date) : null,
    userId: row.user_id,
    isActive: row.is_active,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly auditService: AuditService,
    @Optional() private readonly subscriptionEnforcement?: SubscriptionEnforcementService,
    @Optional() private readonly supabaseService?: SupabaseService,
  ) {}

  private getStorageClient(fallback: TypedSupabaseClient): TypedSupabaseClient {
    return this.supabaseService?.hasAdminClient()
      ? this.supabaseService.getAdminClient()
      : fallback;
  }

  private assertBranchAccess(authContext: AuthContext, branchId: string | null | undefined): void {
    const membership = authContext.activeMembership;
    if (!membership || membership.branchScopeMode !== 'assigned') {
      return;
    }
    if (!branchId || !membership.branchIds.includes(branchId)) {
      throw new ForbiddenError('Access denied for the specified branch scope');
    }
  }

  private async verifyRelatedOrgEntities(
    supabase: TypedSupabaseClient,
    organizationId: string,
    refs: {
      branchId?: string | null;
      departmentId?: string | null;
      locationId?: string | null;
      costCenterId?: string | null;
      managerId?: string | null;
    },
  ): Promise<void> {
    if (refs.branchId) {
      const { data } = await supabase
        .from('branches')
        .select('id')
        .eq('id', refs.branchId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
    if (refs.departmentId) {
      const { data } = await supabase
        .from('departments')
        .select('id')
        .eq('id', refs.departmentId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
    if (refs.locationId) {
      const { data } = await supabase
        .from('locations')
        .select('id')
        .eq('id', refs.locationId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
    if (refs.costCenterId) {
      const { data } = await supabase
        .from('cost_centers')
        .select('id')
        .eq('id', refs.costCenterId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
    if (refs.managerId) {
      const { data } = await supabase
        .from('employees')
        .select('id')
        .eq('id', refs.managerId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (!data) {
        throw new OrganizationIsolationError();
      }
    }
  }

  async listEmployees(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    query: EmployeeListQuery,
  ): Promise<{ items: Employee[]; total: number; page: number; limit: number }> {
    const organizationId = authContext.activeOrganizationId as string;
    const membership = authContext.activeMembership!;

    if (query.branchId) {
      this.assertBranchAccess(authContext, query.branchId);
    }

    if (membership.branchScopeMode === 'assigned' && membership.branchIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
      };
    }

    let dbQuery = supabase
      .from('employees')
      .select(EMPLOYEE_SELECT, { count: 'exact' })
      .eq('organization_id', organizationId);

    if (membership.branchScopeMode === 'assigned') {
      dbQuery = dbQuery.in('branch_id', membership.branchIds);
    }
    if (query.branchId) {
      dbQuery = dbQuery.eq('branch_id', query.branchId);
    }
    if (query.departmentId) {
      dbQuery = dbQuery.eq('department_id', query.departmentId);
    }
    if (query.status) {
      dbQuery = dbQuery.eq('status', query.status);
    }
    if (query.q) {
      const cleanTerm = query.q.replace(/[,()*%]/g, '').trim();
      if (cleanTerm.length > 0) {
        const pattern = `%${cleanTerm}%`;
        dbQuery = dbQuery.or(
          `first_name.ilike.${pattern},last_name.ilike.${pattern},employee_code.ilike.${pattern},email.ilike.${pattern}`,
        );
      }
    }

    const from = (query.page - 1) * query.limit;
    const to = from + query.limit - 1;
    const sortColumn =
      query.sortBy === 'employeeCode'
        ? 'employee_code'
        : query.sortBy === 'firstName'
          ? 'first_name'
          : 'created_at';

    const { data, error, count } = await dbQuery
      .order(sortColumn, { ascending: query.sortOrder === 'asc' })
      .range(from, to);

    if (error) {
      throw new AppError(error.message, 'EMPLOYEE_QUERY_ERROR', 500);
    }

    const items = (data ?? []).map(mapEmployeeRow);
    return {
      items,
      total: count ?? items.length,
      page: query.page,
      limit: query.limit,
    };
  }

  async getEmployee(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    id: string,
  ): Promise<Employee> {
    if (!uuidSchema.safeParse(id).success) {
      throw new ValidationError('Invalid employee ID format');
    }

    const organizationId = authContext.activeOrganizationId as string;
    const { data, error } = await supabase
      .from('employees')
      .select(EMPLOYEE_SELECT)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) {
      throw new AppError(error.message, 'EMPLOYEE_QUERY_ERROR', 500);
    }
    if (!data) {
      throw new NotFoundError('Employee', id);
    }

    if (data.branch_id) {
      this.assertBranchAccess(authContext, data.branch_id);
    } else if (authContext.activeMembership?.branchScopeMode === 'assigned') {
      throw new ForbiddenError('Access denied for unassigned-branch employee');
    }

    return mapEmployeeRow(data);
  }

  async createEmployee(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: CreateEmployeeInput,
  ): Promise<Employee> {
    const organizationId = authContext.activeOrganizationId as string;
    this.assertBranchAccess(authContext, input.branchId);
    await this.subscriptionEnforcement?.assertWithinQuota(supabase, organizationId, 'employees', 1);

    await this.verifyRelatedOrgEntities(supabase, organizationId, {
      branchId: input.branchId,
      departmentId: input.departmentId,
      locationId: input.locationId,
      costCenterId: input.costCenterId,
      managerId: input.managerId,
    });

    const { data, error } = await supabase
      .from('employees')
      .insert({
        organization_id: organizationId,
        employee_code: input.employeeCode,
        first_name: input.firstName,
        last_name: input.lastName,
        email: input.email ?? null,
        phone: input.phone ?? null,
        department_id: input.departmentId ?? null,
        branch_id: input.branchId ?? null,
        location_id: input.locationId ?? null,
        cost_center_id: input.costCenterId ?? null,
        position_title: input.positionTitle ?? null,
        manager_id: input.managerId ?? null,
        timezone: input.timezone ?? null,
        hire_date: input.hireDate.toISOString().slice(0, 10),
        status: 'active',
        is_active: true,
      })
      .select(EMPLOYEE_SELECT)
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Employee', 'employeeCode');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'employee.created',
      entityType: 'employee',
      entityId: data.id,
      metadata: {
        employeeCode: data.employee_code,
        branchId: data.branch_id,
      },
    });

    return mapEmployeeRow(data);
  }

  async updateEmployee(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    id: string,
    input: UpdateEmployeeInput,
  ): Promise<Employee> {
    const organizationId = authContext.activeOrganizationId as string;
    const existing = await this.getEmployee(supabase, authContext, id);

    if (input.branchId !== undefined && input.branchId !== existing.branchId) {
      this.assertBranchAccess(authContext, input.branchId);
    }

    await this.verifyRelatedOrgEntities(supabase, organizationId, {
      branchId: input.branchId,
      departmentId: input.departmentId,
      locationId: input.locationId,
      costCenterId: input.costCenterId,
      managerId: input.managerId,
    });

    const updates: TablesUpdate<'employees'> = {};
    if (input.employeeCode !== undefined) updates.employee_code = input.employeeCode;
    if (input.firstName !== undefined) updates.first_name = input.firstName;
    if (input.lastName !== undefined) updates.last_name = input.lastName;
    if (input.email !== undefined) updates.email = input.email;
    if (input.phone !== undefined) updates.phone = input.phone;
    if (input.departmentId !== undefined) updates.department_id = input.departmentId;
    if (input.branchId !== undefined) updates.branch_id = input.branchId;
    if (input.locationId !== undefined) updates.location_id = input.locationId;
    if (input.costCenterId !== undefined) updates.cost_center_id = input.costCenterId;
    if (input.positionTitle !== undefined) updates.position_title = input.positionTitle;
    if (input.managerId !== undefined) updates.manager_id = input.managerId;
    if (input.timezone !== undefined) updates.timezone = input.timezone;
    if (input.hireDate !== undefined) {
      updates.hire_date = input.hireDate.toISOString().slice(0, 10);
    }
    if (input.status !== undefined) {
      updates.status = input.status;
      updates.is_active = input.status !== 'terminated' && input.status !== 'inactive';
    }
    if (input.terminationDate !== undefined) {
      updates.termination_date = input.terminationDate
        ? input.terminationDate.toISOString().slice(0, 10)
        : null;
    }

    if (Object.keys(updates).length === 0) {
      return existing;
    }

    const { data, error } = await supabase
      .from('employees')
      .update(updates)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .select(EMPLOYEE_SELECT)
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new DuplicateError('Employee', 'employeeCode');
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId,
      actorUserId: authContext.user.id,
      action: 'employee.updated',
      entityType: 'employee',
      entityId: data.id,
      metadata: { fields: Object.keys(updates) },
    });

    return mapEmployeeRow(data);
  }

  private computeDocumentStatus(expiresOn: string | null | undefined): EmployeeDocumentStatus {
    if (!expiresOn) return 'valid';
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (expiresOn < today) return 'expired';
    const thirtyDaysLater = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    if (expiresOn <= thirtyDaysLater) return 'expiring_soon';
    return 'valid';
  }

  private mapDocumentRow(row: {
    id: string;
    organization_id: string;
    employee_id: string;
    document_type: string;
    title: string;
    document_number: string | null;
    storage_path: string | null;
    storage_bucket?: string | null;
    file_name?: string | null;
    mime_type?: string | null;
    file_size_bytes?: number | null;
    issued_on: string | null;
    expires_on: string | null;
    status: string;
    uploaded_by: string | null;
    created_at: string;
    updated_at: string;
  }): EmployeeDocumentRecord {
    return {
      id: row.id,
      organizationId: row.organization_id,
      employeeId: row.employee_id,
      documentType: row.document_type,
      title: row.title,
      documentNumber: row.document_number,
      storagePath: row.storage_path,
      storageBucket: row.storage_bucket ?? null,
      fileName: row.file_name ?? null,
      mimeType: row.mime_type ?? null,
      fileSizeBytes: row.file_size_bytes ?? null,
      issuedOn: row.issued_on,
      expiresOn: row.expires_on,
      status: row.status as EmployeeDocumentStatus,
      uploadedBy: row.uploaded_by,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  async listDocuments(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
  ): Promise<EmployeeDocumentRecord[]> {
    const orgId = authContext.activeOrganizationId as string;
    const isSelf = authContext.activeMembership?.employeeId === employeeId;

    if (!isSelf) {
      if (!authContext.permissions.includes('employees.read')) {
        throw new ForbiddenError('Insufficient permissions to view employee documents');
      }
      await this.getEmployee(supabase, authContext, employeeId);
    }

    const { data, error } = await supabase
      .from('employee_documents')
      .select('*')
      .eq('organization_id', orgId)
      .eq('employee_id', employeeId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new AppError(error.message, 'EMPLOYEE_DOCUMENTS_QUERY_ERROR', 500);
    }

    return (data ?? []).map((row) => this.mapDocumentRow(row));
  }

  async createDocument(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
    input: CreateEmployeeDocumentInput,
  ): Promise<EmployeeDocumentRecord> {
    const orgId = authContext.activeOrganizationId as string;
    await this.getEmployee(supabase, authContext, employeeId);
    const storageClient = this.getStorageClient(supabase);

    let uploaded:
      | { bucket: string; path: string; safeFileName: string; sizeBytes: number }
      | null = null;
    if (input.pdfFile) {
      uploaded = await uploadPdfToStorageBucket(storageClient, {
        bucket: 'employee-documents',
        pathPrefix: `${orgId}/${employeeId}`,
        fileName: input.pdfFile.fileName,
        contentBase64: input.pdfFile.contentBase64,
      });
    }

    const status = this.computeDocumentStatus(input.expiresOn);
    const { data, error } = await supabase
      .from('employee_documents')
      .insert({
        organization_id: orgId,
        employee_id: employeeId,
        document_type: input.documentType,
        title: input.title,
        document_number: input.documentNumber ?? null,
        storage_bucket: uploaded ? uploaded.bucket : 'employee-documents',
        storage_path: uploaded ? uploaded.path : (input.storagePath ?? null),
        file_name: uploaded ? uploaded.safeFileName : null,
        mime_type: uploaded ? 'application/pdf' : null,
        file_size_bytes: uploaded ? uploaded.sizeBytes : null,
        issued_on: input.issuedOn ?? null,
        expires_on: input.expiresOn ?? null,
        status,
        uploaded_by: authContext.user.id,
      })
      .select('*')
      .single();

    if (error) {
      if (uploaded) {
        await removePdfFromStorageBucket(storageClient, uploaded.bucket, uploaded.path);
      }
      throw new ValidationError(error.message);
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee_document.created',
      entityType: 'employee_document',
      entityId: data.id,
      metadata: {
        employeeId,
        documentType: input.documentType,
        status,
        hasPdf: Boolean(uploaded),
      },
    });

    return this.mapDocumentRow(data);
  }

  async uploadDocumentFile(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
    documentId: string,
    input: UploadEmployeeDocumentPdfInput,
  ): Promise<EmployeeDocumentRecord> {
    const orgId = authContext.activeOrganizationId as string;
    await this.getEmployee(supabase, authContext, employeeId);

    const { data: existing, error: fetchErr } = await supabase
      .from('employee_documents')
      .select('*')
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (fetchErr) throw new ValidationError(fetchErr.message);
    if (!existing) throw new NotFoundError('EmployeeDocument', documentId);

    const storageClient = this.getStorageClient(supabase);
    const uploaded = await uploadPdfToStorageBucket(storageClient, {
      bucket: 'employee-documents',
      pathPrefix: `${orgId}/${employeeId}`,
      fileName: input.fileName,
      contentBase64: input.contentBase64,
      previousBucket: existing.storage_bucket,
      previousPath: existing.storage_path,
    });

    const { data: updated, error: updateErr } = await supabase
      .from('employee_documents')
      .update({
        storage_bucket: uploaded.bucket,
        storage_path: uploaded.path,
        file_name: uploaded.safeFileName,
        mime_type: 'application/pdf',
        file_size_bytes: uploaded.sizeBytes,
        uploaded_by: authContext.user.id,
      })
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId)
      .select('*')
      .single();

    if (updateErr || !updated) {
      throw new ValidationError(updateErr?.message ?? 'Unable to save worker document PDF metadata');
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee_document.pdf_uploaded',
      entityType: 'employee_document',
      entityId: documentId,
      metadata: {
        employeeId,
        documentType: updated.document_type,
        fileName: uploaded.safeFileName,
        fileSizeBytes: uploaded.sizeBytes,
      },
    });

    return this.mapDocumentRow(updated);
  }

  async downloadDocumentFile(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
    documentId: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: 'application/pdf' }> {
    const orgId = authContext.activeOrganizationId as string;
    const isSelf = authContext.activeMembership?.employeeId === employeeId;

    if (!isSelf) {
      if (!authContext.permissions.includes('employees.read')) {
        throw new ForbiddenError('Insufficient permissions to view employee documents');
      }
      await this.getEmployee(supabase, authContext, employeeId);
    }

    const { data: doc, error } = await supabase
      .from('employee_documents')
      .select('*')
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!doc || !doc.storage_path) {
      throw new NotFoundError('EmployeeDocumentFile', documentId);
    }

    const storageClient = this.getStorageClient(supabase);
    const buffer = await downloadPdfFromStorageBucket(storageClient, {
      bucket: doc.storage_bucket || 'employee-documents',
      path: doc.storage_path,
      resourceName: 'EmployeeDocumentFile',
      resourceId: documentId,
    });

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee_document.pdf_viewed',
      entityType: 'employee_document',
      entityId: doc.id,
      metadata: { employeeId, documentType: doc.document_type },
    });

    return {
      buffer,
      fileName: doc.file_name || `${doc.title}.pdf`,
      mimeType: 'application/pdf',
    };
  }

  async updateDocument(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
    documentId: string,
    input: UpdateEmployeeDocumentInput,
  ): Promise<EmployeeDocumentRecord> {
    const orgId = authContext.activeOrganizationId as string;
    await this.getEmployee(supabase, authContext, employeeId);

    const updates: TablesUpdate<'employee_documents'> = {};
    if (input.documentType !== undefined) updates.document_type = input.documentType;
    if (input.title !== undefined) updates.title = input.title;
    if (input.documentNumber !== undefined) updates.document_number = input.documentNumber;
    if (input.storagePath !== undefined) updates.storage_path = input.storagePath;
    if (input.issuedOn !== undefined) updates.issued_on = input.issuedOn;
    if (input.expiresOn !== undefined) {
      updates.expires_on = input.expiresOn;
      updates.status = input.status ?? this.computeDocumentStatus(input.expiresOn);
    } else if (input.status !== undefined) {
      updates.status = input.status;
    }

    const { data, error } = await supabase
      .from('employee_documents')
      .update(updates)
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId)
      .select('*')
      .maybeSingle();

    if (error) throw new ValidationError(error.message);
    if (!data) throw new NotFoundError('EmployeeDocument', documentId);

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee_document.updated',
      entityType: 'employee_document',
      entityId: documentId,
      metadata: { employeeId, fields: Object.keys(updates) },
    });

    return this.mapDocumentRow(data);
  }

  async deleteDocument(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    employeeId: string,
    documentId: string,
  ): Promise<void> {
    const orgId = authContext.activeOrganizationId as string;
    await this.getEmployee(supabase, authContext, employeeId);

    const { data: existing } = await supabase
      .from('employee_documents')
      .select('storage_bucket, storage_path')
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId)
      .maybeSingle();

    const { error } = await supabase
      .from('employee_documents')
      .delete()
      .eq('id', documentId)
      .eq('employee_id', employeeId)
      .eq('organization_id', orgId);

    if (error) throw new AppError(error.message, 'EMPLOYEE_DOCUMENT_DELETE_ERROR', 400);

    if (existing?.storage_path) {
      await removePdfFromStorageBucket(
        this.getStorageClient(supabase),
        existing.storage_bucket || 'employee-documents',
        existing.storage_path,
      );
    }

    await this.auditService.logAction(supabase, {
      organizationId: orgId,
      actorUserId: authContext.user.id,
      action: 'employee_document.deleted',
      entityType: 'employee_document',
      entityId: documentId,
      metadata: { employeeId },
    });
  }

  getImportTemplateCsv(): string {
    return [
      'employeeCode,firstName,lastName,email,phone,branchCode,departmentCode,positionTitle,timezone,hireDate',
      'EMP-1001,Amina,Al-Harbi,amina@example.com,+966500000001,HQ,ENG,Systems Engineer,Asia/Riyadh,2026-11-01',
    ].join('\n');
  }

  async bulkImportEmployees(
    supabase: TypedSupabaseClient,
    authContext: AuthContext,
    input: BulkImportEmployeesInput,
  ): Promise<BulkEmployeeImportResult> {
    const orgId = authContext.activeOrganizationId as string;
    const rawRows = extractSpreadsheetEmployeeRows(input);

    const [branchesRes, deptsRes, existingEmpRes] = await Promise.all([
      supabase.from('branches').select('id, code').eq('organization_id', orgId),
      supabase.from('departments').select('id, code').eq('organization_id', orgId),
      supabase.from('employees').select('employee_code').eq('organization_id', orgId),
    ]);

    const branchByCode = new Map<string, string>();
    for (const b of branchesRes.data ?? []) {
      branchByCode.set(b.code.toLowerCase(), b.id);
    }

    const deptByCode = new Map<string, string>();
    for (const d of deptsRes.data ?? []) {
      deptByCode.set(d.code.toLowerCase(), d.id);
    }

    const existingCodes = new Set<string>(
      (existingEmpRes.data ?? []).map((e) => e.employee_code.toLowerCase()),
    );
    const seenCodes = new Set<string>();

    const results: BulkEmployeeImportRowResult[] = [];
    const insertBatch: Array<{
      rowNumber: number;
      employee_code: string;
      first_name: string;
      last_name: string;
      email: string | null;
      phone: string | null;
      branch_id: string | null;
      department_id: string | null;
      position_title: string | null;
      timezone: string | null;
      hire_date: string;
    }> = [];

    for (const entry of rawRows) {
      const parsed = bulkEmployeeRowSchema.safeParse(entry.data);
      const rawCode = String(entry.data.employeeCode ?? '');
      if (!parsed.success) {
        results.push({
          rowNumber: entry.rowNumber,
          employeeCode: rawCode || '—',
          status: 'error',
          message: parsed.error.issues[0]?.message ?? 'Invalid employee row',
        });
        continue;
      }

      const row = parsed.data;
      const lowerCode = row.employeeCode.toLowerCase();
      if (existingCodes.has(lowerCode) || seenCodes.has(lowerCode)) {
        results.push({
          rowNumber: entry.rowNumber,
          employeeCode: row.employeeCode,
          status: 'error',
          message: `Duplicate employeeCode '${row.employeeCode}'`,
        });
        continue;
      }

      let branchId: string | null = null;
      if (row.branchCode) {
        branchId = branchByCode.get(row.branchCode.toLowerCase()) ?? null;
        if (!branchId) {
          results.push({
            rowNumber: entry.rowNumber,
            employeeCode: row.employeeCode,
            status: 'error',
            message: `Unknown branchCode '${row.branchCode}'`,
          });
          continue;
        }
      } else if (
        authContext.activeMembership?.branchScopeMode === 'assigned' &&
        authContext.activeMembership.branchIds.length === 1
      ) {
        branchId = authContext.activeMembership.branchIds[0]!;
      }

      if (authContext.activeMembership?.branchScopeMode === 'assigned') {
        if (!branchId || !authContext.activeMembership.branchIds.includes(branchId)) {
          results.push({
            rowNumber: entry.rowNumber,
            employeeCode: row.employeeCode,
            status: 'error',
            message: 'Access denied for target branch scope',
          });
          continue;
        }
      }

      let departmentId: string | null = null;
      if (row.departmentCode) {
        departmentId = deptByCode.get(row.departmentCode.toLowerCase()) ?? null;
        if (!departmentId) {
          results.push({
            rowNumber: entry.rowNumber,
            employeeCode: row.employeeCode,
            status: 'error',
            message: `Unknown departmentCode '${row.departmentCode}'`,
          });
          continue;
        }
      }

      seenCodes.add(lowerCode);
      insertBatch.push({
        rowNumber: entry.rowNumber,
        employee_code: row.employeeCode,
        first_name: row.firstName,
        last_name: row.lastName,
        email: row.email ?? null,
        phone: row.phone ?? null,
        branch_id: branchId,
        department_id: departmentId,
        position_title: row.positionTitle ?? null,
        timezone: row.timezone ?? null,
        hire_date: row.hireDate,
      });

      if (input.dryRun) {
        results.push({
          rowNumber: entry.rowNumber,
          employeeCode: row.employeeCode,
          status: 'preview',
          message: 'Validated and ready to import',
        });
      }
    }

    let createdCount = 0;
    if (!input.dryRun && insertBatch.length > 0) {
      await this.subscriptionEnforcement?.assertWithinQuota(
        supabase,
        orgId,
        'employees',
        insertBatch.length,
      );
      const { error } = await supabase.from('employees').insert(
        insertBatch.map(({ rowNumber: _r, ...cols }) => ({
          organization_id: orgId,
          status: 'active',
          is_active: true,
          ...cols,
        })),
      );

      if (error) {
        throw new ValidationError(`Bulk import failed: ${error.message}`);
      }

      createdCount = insertBatch.length;
      for (const item of insertBatch) {
        results.push({
          rowNumber: item.rowNumber,
          employeeCode: item.employee_code,
          status: 'created',
          message: 'Employee enrolled',
        });
      }

      await this.auditService.logAction(supabase, {
        organizationId: orgId,
        actorUserId: authContext.user.id,
        action: 'employee.bulk_imported',
        entityType: 'employee',
        entityId: null,
        metadata: {
          createdCount,
          errorCount: results.filter((r) => r.status === 'error').length,
          fileType: input.fileType,
        },
      });
    }

    results.sort((a, b) => a.rowNumber - b.rowNumber);
    return {
      dryRun: input.dryRun,
      totalRows: rawRows.length,
      createdCount,
      errorCount: results.filter((r) => r.status === 'error').length,
      results,
    };
  }
}
