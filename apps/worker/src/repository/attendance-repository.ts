import type {
  CalculatedExceptionDraft,
  CalculationInput,
  CalculationResult,
  EngineDeviceMapping,
  EngineEmployeeProfile,
  NormalizedPunchDraft,
  RawPunchInput,
} from '@timeos/attendance-engine';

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

export interface AttendanceWorkerRepository {
  listOrganizationsWithPendingRawPunches(limit?: number): Promise<string[]>;

  loadNormalizationContext(
    organizationId: string,
    batchLimit?: number,
  ): Promise<OrganizationNormalizationContext>;

  persistNormalizedPunches(
    organizationId: string,
    drafts: NormalizedPunchDraft[],
  ): Promise<PersistedRawNormalizationResult>;

  loadCalculationInputs(params: {
    organizationId: string;
    periodStart: string;
    periodEnd: string;
    branchId?: string;
    employeeIds?: string[];
  }): Promise<Omit<CalculationInput, 'referenceNowUtc'>>;

  createCalculationRun(params: {
    organizationId: string;
    branchId?: string | null;
    triggeredBy?: string | null;
    triggerType: 'worker_batch' | 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
    periodStart: string;
    periodEnd: string;
    employeeIds: string[];
    engineVersion: string;
  }): Promise<string>;

  persistCalculationResult(params: {
    runId: string;
    organizationId: string;
    result: CalculationResult;
  }): Promise<{ summariesWritten: number; exceptionsRaised: number }>;

  failCalculationRun(runId: string, errorMessage: string): Promise<void>;

  recordUnmappedExceptions(
    runId: string,
    exceptions: CalculatedExceptionDraft[],
  ): Promise<number>;
}
