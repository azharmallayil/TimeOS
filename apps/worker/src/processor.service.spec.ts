import type {
  AttendanceRuleSet,
  CalculatedExceptionDraft,
  CalculationInput,
  CalculationResult,
  EngineAttendanceAdjustment,
  EngineAttendanceEvent,
  EngineDeviceMapping,
  EngineEmployeeProfile,
  NormalizedPunchDraft,
  RawPunchInput,
} from '@timeos/attendance-engine';
import { DailyAttendanceStatus } from '@timeos/shared';
import { AttendanceWorkerService } from './processor.service';
import type {
  AttendanceWorkerRepository,
  OrganizationNormalizationContext,
  PersistedRawNormalizationResult,
} from './repository/attendance-repository';

class InMemoryWorkerRepository implements AttendanceWorkerRepository {
  public rawTransactions: Array<RawPunchInput & { processingStatus: 'pending' | 'processed' | 'duplicate' }> = [];
  public employees: EngineEmployeeProfile[] = [];
  public deviceMappings: EngineDeviceMapping[] = [];
  public ruleSets: AttendanceRuleSet[] = [];
  public events: EngineAttendanceEvent[] = [];
  public adjustments: EngineAttendanceAdjustment[] = [];
  public summaries = new Map<string, CalculationResult['summaries'][number]>();
  public exceptions: CalculatedExceptionDraft[] = [];
  public runs: Array<{ id: string; status: string; outputDigest?: string }> = [];

  async listOrganizationsWithPendingRawPunches(): Promise<string[]> {
    return Array.from(
      new Set(
        this.rawTransactions
          .filter((r) => r.processingStatus === 'pending')
          .map((r) => r.organizationId),
      ),
    );
  }

  async loadNormalizationContext(organizationId: string): Promise<OrganizationNormalizationContext> {
    return {
      organizationId,
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: this.employees,
      deviceMappings: this.deviceMappings,
      dedupWindowSeconds: 60,
      delayedSyncThresholdSeconds: 300,
      rawPunches: this.rawTransactions.filter(
        (r) => r.organizationId === organizationId && r.processingStatus === 'pending',
      ),
    };
  }

  async persistNormalizedPunches(
    _organizationId: string,
    drafts: NormalizedPunchDraft[],
  ): Promise<PersistedRawNormalizationResult> {
    const affected = new Set<string>();
    let minDate: string | null = null;
    let maxDate: string | null = null;

    for (const draft of drafts) {
      const eventId = `ev-${draft.rawTransactionId}`;
      this.events.push({
        id: eventId,
        organizationId: draft.organizationId,
        branchId: draft.branchId,
        employeeId: draft.employeeId,
        deviceId: draft.deviceId,
        rawTransactionId: draft.rawTransactionId,
        eventSource: draft.eventSource,
        verificationMode: draft.verificationMode,
        occurredAtUtc: draft.occurredAtUtc,
        serverReceivedAtUtc: draft.serverReceivedAtUtc,
        deviceLocalTimestamp: draft.deviceLocalTimestamp,
        deviceTimezone: draft.deviceTimezone,
        deviceTimezoneOffset: draft.deviceTimezoneOffset,
        employeeTimezone: draft.employeeTimezone,
        employeeLocalDate: draft.employeeLocalDate,
        deviceDirection: draft.deviceDirection,
        classifiedDirection: draft.classifiedDirection,
        isDuplicate: draft.isDuplicate,
        syncDelaySeconds: draft.syncDelaySeconds,
      });

      const raw = this.rawTransactions.find((r) => r.rawTransactionId === draft.rawTransactionId);
      if (raw) {
        raw.processingStatus = draft.isDuplicate ? 'duplicate' : 'processed';
      }

      if (draft.employeeId) affected.add(draft.employeeId);
      if (!minDate || draft.employeeLocalDate < minDate) minDate = draft.employeeLocalDate;
      if (!maxDate || draft.employeeLocalDate > maxDate) maxDate = draft.employeeLocalDate;
    }

    return {
      eventsInserted: drafts.length,
      rawMarkedProcessed: drafts.length,
      affectedEmployeeIds: Array.from(affected),
      minDate,
      maxDate,
    };
  }

  async loadCalculationInputs(params: {
    organizationId: string;
    periodStart: string;
    periodEnd: string;
    employeeIds?: string[];
  }): Promise<Omit<CalculationInput, 'referenceNowUtc'>> {
    return {
      organizationId: params.organizationId,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      fallbackOrganizationTimezone: 'Asia/Riyadh',
      branchTimezones: {},
      employees: this.employees.filter(
        (e) => !params.employeeIds || params.employeeIds.includes(e.id),
      ),
      ruleSets: this.ruleSets,
      events: this.events,
      adjustments: this.adjustments,
    };
  }

  async createCalculationRun(): Promise<string> {
    const id = `run-${this.runs.length + 1}`;
    this.runs.push({ id, status: 'running' });
    return id;
  }

  async persistCalculationResult(params: {
    runId: string;
    organizationId: string;
    result: CalculationResult;
  }): Promise<{ summariesWritten: number; exceptionsRaised: number }> {
    let exceptionsRaised = 0;
    for (const s of params.result.summaries) {
      this.summaries.set(`${s.employeeId}:${s.workDate}`, s);
      exceptionsRaised += s.exceptions.length;
      this.exceptions.push(...s.exceptions);
    }
    const run = this.runs.find((r) => r.id === params.runId);
    if (run) {
      run.status = 'completed';
      run.outputDigest = params.result.outputDigest;
    }
    return { summariesWritten: params.result.summaries.length, exceptionsRaised };
  }

  async failCalculationRun(runId: string): Promise<void> {
    const run = this.runs.find((r) => r.id === runId);
    if (run) run.status = 'failed';
  }

  async recordUnmappedExceptions(): Promise<number> {
    return 0;
  }
}

describe('AttendanceWorkerService', () => {
  it('ingests pending raw transactions without mutating raw punches and calculates reproducible summaries', async () => {
    const repo = new InMemoryWorkerRepository();
    const orgId = '11111111-1111-4111-8111-111111111111';
    const empId = 'e1111111-1111-4111-8111-111111111111';
    const devId = 'd1111111-1111-4111-8111-111111111111';

    repo.employees.push({
      id: empId,
      organizationId: orgId,
      branchId: null,
      departmentId: null,
      employeeCode: 'E1001',
      fullName: 'Tariq Hassan',
      timezone: 'Asia/Riyadh',
      status: 'active',
      hireDate: '2026-01-01',
      terminationDate: null,
      isActive: true,
    });
    repo.deviceMappings.push({
      deviceId: devId,
      employeeDeviceIdentifier: '1001',
      employeeId: empId,
    });
    repo.rawTransactions.push(
      {
        rawTransactionId: 'raw-in',
        organizationId: orgId,
        deviceId: devId,
        branchId: null,
        employeeId: null,
        employeeDeviceIdentifier: '1001',
        deviceTimestampRaw: '2026-11-24 09:00:00',
        deviceTimestampUtc: new Date('2026-11-24T06:00:00Z'),
        deviceTimezone: 'Asia/Riyadh',
        deviceTimezoneOffset: null,
        serverReceivedAtUtc: new Date('2026-11-24T06:00:02Z'),
        punchType: 'check_in',
        verificationMode: 'face',
        deviceTransactionId: 'tx-in',
        payloadHash: 'hash-in',
        rawPayload: {},
        processingStatus: 'pending',
      },
      {
        rawTransactionId: 'raw-out',
        organizationId: orgId,
        deviceId: devId,
        branchId: null,
        employeeId: null,
        employeeDeviceIdentifier: '1001',
        deviceTimestampRaw: '2026-11-24 17:00:00',
        deviceTimestampUtc: new Date('2026-11-24T14:00:00Z'),
        deviceTimezone: 'Asia/Riyadh',
        deviceTimezoneOffset: null,
        serverReceivedAtUtc: new Date('2026-11-24T14:00:02Z'),
        punchType: 'check_out',
        verificationMode: 'face',
        deviceTransactionId: 'tx-out',
        payloadHash: 'hash-out',
        rawPayload: {},
        processingStatus: 'pending',
      },
    );

    const worker = new AttendanceWorkerService(repo);
    const sweepRes = await worker.sweepPendingRawPunches(50, new Date('2026-11-25T00:00:00Z'));

    expect(sweepRes.organizationsProcessed).toBe(1);
    expect(sweepRes.eventsInserted).toBe(2);
    expect(sweepRes.summariesWritten).toBe(2); // 2026-11-23 padded + 2026-11-24

    const summary24 = repo.summaries.get(`${empId}:2026-11-24`)!;
    expect(summary24.netWorkMinutes).toBe(480);
    expect(summary24.status).toBe(DailyAttendanceStatus.PRESENT);
    expect(repo.rawTransactions.every((r) => r.processingStatus === 'processed')).toBe(true);
    expect(repo.runs[0]?.status).toBe('completed');
    expect(repo.runs[0]?.outputDigest).toBeTruthy();
  });
});
