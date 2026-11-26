import type { Json, TypedSupabaseClient } from '@timeos/database';
import {
  mapDbAttendanceAdjustmentRow,
  mapDbAttendanceEventRow,
  mapDbRuleSetRow,
  type DbAttendanceAdjustmentRow,
  type DbAttendanceEventRow,
  type DbRuleSetRow,
} from './db-mappers';
import { ENGINE_VERSION, calculateAttendancePeriod } from './engine';
import { normalizeRawPunches } from './raw-punch-processor';
import { addDaysToIsoDate } from './timezone';
import type {
  CalculatedExceptionDraft,
  CalculationInput,
  CalculationResult,
  EngineDeviceMapping,
  EngineEmployeeProfile,
  NormalizedPunchDraft,
  RawPunchInput,
} from './types';

export interface PersistedRawNormalizationResult {
  eventsInserted: number;
  rawMarkedProcessed: number;
  affectedEmployeeIds: string[];
  minDate: string | null;
  maxDate: string | null;
}

export interface OrganizationNormalizationContext {
  organizationId: string;
  fallbackOrganizationTimezone: string;
  branchTimezones: Record<string, string>;
  employees: EngineEmployeeProfile[];
  deviceMappings: EngineDeviceMapping[];
  dedupWindowSeconds: number;
  delayedSyncThresholdSeconds: number;
  rawPunches: RawPunchInput[];
}

export interface ExecuteRecalculationParams {
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  triggerType: 'worker_batch' | 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
  triggeredBy?: string | null;
  branchId?: string;
  employeeIds?: string[];
  referenceNowUtc?: Date;
}

export interface ExecutedRecalculationResult {
  runId: string;
  engineVersion: string;
  ruleSnapshotHash: string;
  inputDigest: string;
  outputDigest: string;
  eventsProcessed: number;
  summariesWritten: number;
  exceptionsRaised: number;
}

/**
 * Shared Supabase persistence adapter used by backend services (apps/worker & apps/api).
 * Requires a backend-privileged Supabase client when writing immutable/derived attendance tables.
 */
export class SupabaseAttendanceStore {
  constructor(private readonly supabase: TypedSupabaseClient) {}

  async listOrganizationsWithPendingRawPunches(limit = 25): Promise<string[]> {
    const { data, error } = await this.supabase
      .from('device_raw_transactions')
      .select('organization_id')
      .eq('processing_status', 'pending')
      .order('server_received_at', { ascending: true })
      .limit(limit * 4);

    if (error) {
      throw new Error(`Failed to scan pending raw punches: ${error.message}`);
    }

    const orgIds = new Set<string>();
    for (const row of data ?? []) {
      orgIds.add(row.organization_id);
      if (orgIds.size >= limit) break;
    }
    return Array.from(orgIds);
  }

  async loadNormalizationContext(
    organizationId: string,
    batchLimit = 200,
  ): Promise<OrganizationNormalizationContext> {
    const [settingsRes, branchesRes, employeesRes, mappingsRes, rulesRes, devicesRes, rawRes] =
      await Promise.all([
        this.supabase
          .from('organization_settings')
          .select('timezone')
          .eq('organization_id', organizationId)
          .maybeSingle(),
        this.supabase
          .from('branches')
          .select('id, timezone')
          .eq('organization_id', organizationId),
        this.supabase
          .from('employees')
          .select(
            'id, organization_id, branch_id, department_id, employee_code, first_name, last_name, timezone, status, hire_date, termination_date, is_active',
          )
          .eq('organization_id', organizationId),
        this.supabase
          .from('device_employee_mappings')
          .select('device_id, device_employee_identifier, employee_id')
          .eq('organization_id', organizationId),
        this.supabase
          .from('attendance_rule_sets')
          .select('dedup_window_seconds, delayed_sync_threshold_seconds, is_default')
          .eq('organization_id', organizationId)
          .eq('is_active', true)
          .eq('scope_type', 'organization')
          .order('is_default', { ascending: false })
          .limit(1),
        this.supabase
          .from('devices')
          .select('id, branch_id')
          .eq('organization_id', organizationId),
        this.supabase
          .from('device_raw_transactions')
          .select(
            'id, organization_id, device_id, employee_id, employee_device_identifier, device_timestamp_raw, device_timestamp_utc, device_timezone, server_received_at, punch_type, verification_mode, device_transaction_id, payload_hash, raw_payload',
          )
          .eq('organization_id', organizationId)
          .eq('processing_status', 'pending')
          .order('device_timestamp_utc', { ascending: true })
          .limit(batchLimit),
      ]);

    if (rawRes.error) {
      throw new Error(`Failed to load pending raw punches: ${rawRes.error.message}`);
    }
    if (employeesRes.error) {
      throw new Error(`Failed to load employees: ${employeesRes.error.message}`);
    }

    const branchTimezones: Record<string, string> = {};
    for (const b of branchesRes.data ?? []) {
      branchTimezones[b.id] = b.timezone;
    }

    const deviceBranchMap = new Map<string, string | null>();
    for (const dev of devicesRes.data ?? []) {
      deviceBranchMap.set(dev.id, dev.branch_id);
    }

    const employees: EngineEmployeeProfile[] = (employeesRes.data ?? []).map((e) => ({
      id: e.id,
      organizationId: e.organization_id,
      branchId: e.branch_id,
      departmentId: e.department_id,
      employeeCode: e.employee_code,
      fullName: `${e.first_name} ${e.last_name}`.trim(),
      timezone: e.timezone,
      status: e.status,
      hireDate: e.hire_date,
      terminationDate: e.termination_date,
      isActive: e.is_active,
    }));

    const deviceMappings: EngineDeviceMapping[] = (mappingsRes.data ?? []).map((m) => ({
      deviceId: m.device_id,
      employeeDeviceIdentifier: m.device_employee_identifier,
      employeeId: m.employee_id,
    }));

    const rawPunches: RawPunchInput[] = (rawRes.data ?? []).map((r) => ({
      rawTransactionId: r.id,
      organizationId: r.organization_id,
      deviceId: r.device_id,
      branchId: deviceBranchMap.get(r.device_id) ?? null,
      employeeId: r.employee_id,
      employeeDeviceIdentifier: r.employee_device_identifier,
      deviceTimestampRaw: r.device_timestamp_raw,
      deviceTimestampUtc: new Date(r.device_timestamp_utc),
      deviceTimezone: r.device_timezone,
      deviceTimezoneOffset: null,
      serverReceivedAtUtc: new Date(r.server_received_at),
      punchType: r.punch_type,
      verificationMode: r.verification_mode,
      deviceTransactionId: r.device_transaction_id,
      payloadHash: r.payload_hash,
      rawPayload: { rawText: r.raw_payload, pin: r.employee_device_identifier },
    }));

    const defaultOrgRule = rulesRes.data?.[0];

    return {
      organizationId,
      fallbackOrganizationTimezone: settingsRes.data?.timezone ?? 'UTC',
      branchTimezones,
      employees,
      deviceMappings,
      dedupWindowSeconds: defaultOrgRule?.dedup_window_seconds ?? 60,
      delayedSyncThresholdSeconds: defaultOrgRule?.delayed_sync_threshold_seconds ?? 300,
      rawPunches,
    };
  }

  async persistNormalizedPunches(
    organizationId: string,
    drafts: NormalizedPunchDraft[],
  ): Promise<PersistedRawNormalizationResult> {
    if (drafts.length === 0) {
      return {
        eventsInserted: 0,
        rawMarkedProcessed: 0,
        affectedEmployeeIds: [],
        minDate: null,
        maxDate: null,
      };
    }

    const rawToEventId = new Map<string, string>();
    const affectedEmployees = new Set<string>();
    let eventsInserted = 0;
    let rawMarkedProcessed = 0;
    let minDate: string | null = null;
    let maxDate: string | null = null;

    for (const draft of drafts) {
      const duplicateOfEventId = draft.duplicateOfRawTransactionId
        ? (rawToEventId.get(draft.duplicateOfRawTransactionId) ?? null)
        : null;

      const { data: inserted, error: insertErr } = await this.supabase
        .from('attendance_events')
        .upsert(
          {
            organization_id: organizationId,
            branch_id: draft.branchId,
            employee_id: draft.employeeId,
            device_id: draft.deviceId,
            raw_transaction_id: draft.rawTransactionId,
            event_source: draft.eventSource,
            verification_mode: draft.verificationMode,
            occurred_at_utc: draft.occurredAtUtc.toISOString(),
            server_received_at_utc: draft.serverReceivedAtUtc.toISOString(),
            device_local_timestamp: draft.deviceLocalTimestamp,
            device_timezone: draft.deviceTimezone,
            device_timezone_offset: draft.deviceTimezoneOffset,
            employee_timezone: draft.employeeTimezone,
            employee_local_date: draft.employeeLocalDate,
            device_direction: draft.deviceDirection,
            classified_direction: draft.classifiedDirection,
            classification_reason: draft.classificationReason,
            is_duplicate: draft.isDuplicate,
            duplicate_of_event_id: duplicateOfEventId,
            sync_delay_seconds: draft.syncDelaySeconds,
            device_transaction_id: draft.deviceTransactionId,
            payload_hash: draft.payloadHash,
            raw_payload: draft.rawPayload as Json,
          },
          { onConflict: 'raw_transaction_id', ignoreDuplicates: true },
        )
        .select('id')
        .maybeSingle();

      if (insertErr) {
        throw new Error(`Failed to persist normalized attendance event: ${insertErr.message}`);
      }

      if (inserted?.id) {
        rawToEventId.set(draft.rawTransactionId, inserted.id);
        eventsInserted += 1;
      }

      const nextStatus = draft.isDuplicate ? 'duplicate' : 'processed';
      const { error: updErr } = await this.supabase
        .from('device_raw_transactions')
        .update({ processing_status: nextStatus })
        .eq('id', draft.rawTransactionId);

      if (updErr) {
        throw new Error(`Failed to mark raw transaction processed: ${updErr.message}`);
      }
      rawMarkedProcessed += 1;

      if (draft.employeeId) affectedEmployees.add(draft.employeeId);
      if (!minDate || draft.employeeLocalDate < minDate) minDate = draft.employeeLocalDate;
      if (!maxDate || draft.employeeLocalDate > maxDate) maxDate = draft.employeeLocalDate;
    }

    return {
      eventsInserted,
      rawMarkedProcessed,
      affectedEmployeeIds: Array.from(affectedEmployees),
      minDate,
      maxDate,
    };
  }

  async ingestPendingRawForOrganization(
    organizationId: string,
    batchLimit = 200,
  ): Promise<PersistedRawNormalizationResult> {
    const ctx = await this.loadNormalizationContext(organizationId, batchLimit);
    if (ctx.rawPunches.length === 0) {
      return {
        eventsInserted: 0,
        rawMarkedProcessed: 0,
        affectedEmployeeIds: [],
        minDate: null,
        maxDate: null,
      };
    }

    const drafts = normalizeRawPunches({
      rawPunches: ctx.rawPunches,
      employees: ctx.employees,
      deviceMappings: ctx.deviceMappings,
      branchTimezones: ctx.branchTimezones,
      organizationTimezone: ctx.fallbackOrganizationTimezone,
      dedupWindowSeconds: ctx.dedupWindowSeconds,
      delayedSyncThresholdSeconds: ctx.delayedSyncThresholdSeconds,
    });

    return this.persistNormalizedPunches(organizationId, drafts);
  }

  async loadCalculationInputs(params: {
    organizationId: string;
    periodStart: string;
    periodEnd: string;
    branchId?: string;
    employeeIds?: string[];
  }): Promise<Omit<CalculationInput, 'referenceNowUtc'>> {
    const paddedStart = addDaysToIsoDate(params.periodStart, -1);
    const paddedEnd = addDaysToIsoDate(params.periodEnd, 1);

    let empQuery = this.supabase
      .from('employees')
      .select(
        'id, organization_id, branch_id, department_id, employee_code, first_name, last_name, timezone, status, hire_date, termination_date, is_active',
      )
      .eq('organization_id', params.organizationId);

    if (params.branchId) empQuery = empQuery.eq('branch_id', params.branchId);
    if (params.employeeIds && params.employeeIds.length > 0) {
      empQuery = empQuery.in('id', params.employeeIds);
    }

    const [settingsRes, branchesRes, empRes, rulesRes, eventsRes, adjRes] = await Promise.all([
      this.supabase
        .from('organization_settings')
        .select('timezone')
        .eq('organization_id', params.organizationId)
        .maybeSingle(),
      this.supabase
        .from('branches')
        .select('id, timezone')
        .eq('organization_id', params.organizationId),
      empQuery,
      this.supabase
        .from('attendance_rule_sets')
        .select('*')
        .eq('organization_id', params.organizationId)
        .eq('is_active', true),
      this.supabase
        .from('attendance_events')
        .select('*')
        .eq('organization_id', params.organizationId)
        .gte('employee_local_date', paddedStart)
        .lte('employee_local_date', paddedEnd)
        .order('occurred_at_utc', { ascending: true }),
      this.supabase
        .from('attendance_adjustments')
        .select('*')
        .eq('organization_id', params.organizationId)
        .eq('status', 'approved')
        .gte('work_date', params.periodStart)
        .lte('work_date', params.periodEnd),
    ]);

    if (empRes.error) throw new Error(`Failed to load employees: ${empRes.error.message}`);
    if (rulesRes.error) throw new Error(`Failed to load rule sets: ${rulesRes.error.message}`);
    if (eventsRes.error) throw new Error(`Failed to load attendance events: ${eventsRes.error.message}`);
    if (adjRes.error) throw new Error(`Failed to load adjustments: ${adjRes.error.message}`);

    const branchTimezones: Record<string, string> = {};
    for (const b of branchesRes.data ?? []) {
      branchTimezones[b.id] = b.timezone;
    }

    const employees: EngineEmployeeProfile[] = (empRes.data ?? []).map((e) => ({
      id: e.id,
      organizationId: e.organization_id,
      branchId: e.branch_id,
      departmentId: e.department_id,
      employeeCode: e.employee_code,
      fullName: `${e.first_name} ${e.last_name}`.trim(),
      timezone: e.timezone,
      status: e.status,
      hireDate: e.hire_date,
      terminationDate: e.termination_date,
      isActive: e.is_active,
    }));

    return {
      organizationId: params.organizationId,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      fallbackOrganizationTimezone: settingsRes.data?.timezone ?? 'UTC',
      branchTimezones,
      employees,
      ruleSets: (rulesRes.data ?? []).map((r) => mapDbRuleSetRow(r as DbRuleSetRow)),
      events: (eventsRes.data ?? []).map((e) => mapDbAttendanceEventRow(e as DbAttendanceEventRow)),
      adjustments: (adjRes.data ?? []).map((a) =>
        mapDbAttendanceAdjustmentRow(a as DbAttendanceAdjustmentRow),
      ),
    };
  }

  async createCalculationRun(params: {
    organizationId: string;
    branchId?: string | null;
    triggeredBy?: string | null;
    triggerType: 'worker_batch' | 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
    periodStart: string;
    periodEnd: string;
    employeeIds: string[];
    engineVersion: string;
  }): Promise<string> {
    const { data, error } = await this.supabase
      .from('attendance_calculation_runs')
      .insert({
        organization_id: params.organizationId,
        branch_id: params.branchId ?? null,
        triggered_by: params.triggeredBy ?? null,
        trigger_type: params.triggerType,
        period_start: params.periodStart,
        period_end: params.periodEnd,
        employee_ids: params.employeeIds,
        engine_version: params.engineVersion,
        rule_snapshot_hash: 'pending',
        input_digest: 'pending',
        output_digest: 'pending',
        status: 'running',
      })
      .select('id')
      .single();

    if (error) {
      throw new Error(`Failed to create calculation run record: ${error.message}`);
    }
    return data.id;
  }

  async persistCalculationResult(params: {
    runId: string;
    organizationId: string;
    result: CalculationResult;
  }): Promise<{ summariesWritten: number; exceptionsRaised: number }> {
    let summariesWritten = 0;
    let exceptionsRaised = 0;

    for (const summary of params.result.summaries) {
      const { data: upserted, error: sumErr } = await this.supabase
        .from('attendance_daily_summaries')
        .upsert(
          {
            organization_id: summary.organizationId,
            branch_id: summary.branchId,
            employee_id: summary.employeeId,
            work_date: summary.workDate,
            employee_timezone: summary.employeeTimezone,
            rule_set_id: summary.ruleSetId,
            calculation_run_id: params.runId,
            shift_type: summary.shiftType,
            shift_label: summary.shiftLabel,
            scheduled_start_utc: summary.scheduledStartUtc?.toISOString() ?? null,
            scheduled_end_utc: summary.scheduledEndUtc?.toISOString() ?? null,
            scheduled_minutes: summary.scheduledMinutes,
            first_in_utc: summary.firstInUtc?.toISOString() ?? null,
            first_in_local: summary.firstInLocal,
            first_in_offset: summary.firstInOffset,
            last_out_utc: summary.lastOutUtc?.toISOString() ?? null,
            last_out_local: summary.lastOutLocal,
            last_out_offset: summary.lastOutOffset,
            gross_work_minutes: summary.grossWorkMinutes,
            break_minutes: summary.breakMinutes,
            net_work_minutes: summary.netWorkMinutes,
            overtime_minutes: summary.overtimeMinutes,
            late_minutes: summary.lateMinutes,
            early_leave_minutes: summary.earlyLeaveMinutes,
            punch_count: summary.punchCount,
            duplicate_punch_count: summary.duplicatePunchCount,
            status: summary.status,
            is_holiday: summary.isHoliday,
            holiday_name: summary.holidayName,
            is_weekly_off: summary.isWeeklyOff,
            has_open_exception: summary.hasOpenException,
            has_adjustments: summary.hasAdjustments,
            applied_adjustment_ids: summary.appliedAdjustmentIds,
            calculation_notes: summary.calculationNotes as Json,
            calculated_at: new Date().toISOString(),
          },
          { onConflict: 'organization_id,employee_id,work_date' },
        )
        .select('id')
        .single();

      if (sumErr || !upserted) {
        throw new Error(`Failed to upsert daily summary: ${sumErr?.message ?? 'missing row'}`);
      }
      summariesWritten += 1;

      await this.supabase
        .from('attendance_segments')
        .delete()
        .eq('daily_summary_id', upserted.id);

      if (summary.segments.length > 0) {
        const { error: segErr } = await this.supabase.from('attendance_segments').insert(
          summary.segments.map((seg) => ({
            organization_id: seg.organizationId,
            branch_id: seg.branchId,
            daily_summary_id: upserted.id,
            employee_id: seg.employeeId,
            calculation_run_id: params.runId,
            work_date: seg.workDate,
            segment_index: seg.segmentIndex,
            segment_type: seg.segmentType,
            shift_block_label: seg.shiftBlockLabel,
            start_event_id: seg.startEventId,
            end_event_id: seg.endEventId,
            start_time_utc: seg.startTimeUtc?.toISOString() ?? null,
            end_time_utc: seg.endTimeUtc?.toISOString() ?? null,
            start_local_timestamp: seg.startLocalTimestamp,
            end_local_timestamp: seg.endLocalTimestamp,
            duration_minutes: seg.durationMinutes,
            is_paid: seg.isPaid,
            is_auto_deducted: seg.isAutoDeducted,
            is_incomplete: seg.isIncomplete,
            metadata: seg.metadata as Json,
          })),
        );
        if (segErr) {
          throw new Error(`Failed to write attendance segments: ${segErr.message}`);
        }
      }

      await this.supabase
        .from('attendance_exceptions')
        .delete()
        .eq('daily_summary_id', upserted.id);

      if (summary.exceptions.length > 0) {
        const { error: excErr } = await this.supabase.from('attendance_exceptions').insert(
          summary.exceptions.map((ex) => ({
            organization_id: ex.organizationId,
            branch_id: ex.branchId,
            daily_summary_id: upserted.id,
            employee_id: ex.employeeId,
            event_id: ex.eventId,
            calculation_run_id: params.runId,
            work_date: ex.workDate,
            exception_type: ex.exceptionType,
            severity: ex.severity,
            status: ex.status,
            minutes_impact: ex.minutesImpact,
            description: ex.description,
            resolved_by_adjustment_id: ex.resolvedByAdjustmentId,
            metadata: ex.metadata as Json,
          })),
        );
        if (excErr) {
          throw new Error(`Failed to write attendance exceptions: ${excErr.message}`);
        }
        exceptionsRaised += summary.exceptions.length;
      }
    }

    exceptionsRaised += await this.recordUnmappedExceptions(
      params.runId,
      params.result.unmappedEventExceptions,
    );

    const { error: completeErr } = await this.supabase
      .from('attendance_calculation_runs')
      .update({
        status: 'completed',
        rule_snapshot_hash: params.result.ruleSnapshotHash,
        input_digest: params.result.inputDigest,
        output_digest: params.result.outputDigest,
        events_processed: params.result.eventsProcessed,
        summaries_written: summariesWritten,
        exceptions_raised: exceptionsRaised,
        completed_at: new Date().toISOString(),
      })
      .eq('id', params.runId);

    if (completeErr) {
      throw new Error(`Failed to finalize calculation run: ${completeErr.message}`);
    }

    return { summariesWritten, exceptionsRaised };
  }

  async failCalculationRun(runId: string, errorMessage: string): Promise<void> {
    await this.supabase
      .from('attendance_calculation_runs')
      .update({
        status: 'failed',
        error_message: errorMessage,
        completed_at: new Date().toISOString(),
      })
      .eq('id', runId);
  }

  async recordUnmappedExceptions(
    runId: string,
    exceptions: CalculatedExceptionDraft[],
  ): Promise<number> {
    if (exceptions.length === 0) return 0;

    let count = 0;
    for (const ex of exceptions) {
      if (ex.eventId) {
        const { data: existing } = await this.supabase
          .from('attendance_exceptions')
          .select('id')
          .eq('organization_id', ex.organizationId)
          .eq('event_id', ex.eventId)
          .eq('exception_type', ex.exceptionType)
          .maybeSingle();
        if (existing) continue;
      }

      const { error } = await this.supabase.from('attendance_exceptions').insert({
        organization_id: ex.organizationId,
        branch_id: ex.branchId,
        daily_summary_id: null,
        employee_id: null,
        event_id: ex.eventId,
        calculation_run_id: runId,
        work_date: ex.workDate,
        exception_type: ex.exceptionType,
        severity: ex.severity,
        status: ex.status,
        minutes_impact: ex.minutesImpact,
        description: ex.description,
        metadata: ex.metadata as Json,
      });

      if (!error) count += 1;
    }
    return count;
  }

  async executeRecalculation(
    params: ExecuteRecalculationParams,
  ): Promise<ExecutedRecalculationResult> {
    const runId = await this.createCalculationRun({
      organizationId: params.organizationId,
      branchId: params.branchId ?? null,
      triggeredBy: params.triggeredBy ?? null,
      triggerType: params.triggerType,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      employeeIds: params.employeeIds ?? [],
      engineVersion: ENGINE_VERSION,
    });

    try {
      const inputs = await this.loadCalculationInputs({
        organizationId: params.organizationId,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        branchId: params.branchId,
        employeeIds: params.employeeIds,
      });

      const result = calculateAttendancePeriod({
        ...inputs,
        referenceNowUtc: params.referenceNowUtc ?? new Date(),
      });

      const persisted = await this.persistCalculationResult({
        runId,
        organizationId: params.organizationId,
        result,
      });

      return {
        runId,
        engineVersion: result.engineVersion,
        ruleSnapshotHash: result.ruleSnapshotHash,
        inputDigest: result.inputDigest,
        outputDigest: result.outputDigest,
        eventsProcessed: result.eventsProcessed,
        summariesWritten: persisted.summariesWritten,
        exceptionsRaised: persisted.exceptionsRaised,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      await this.failCalculationRun(runId, msg);
      throw error;
    }
  }
}
