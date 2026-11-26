import {
  ENGINE_VERSION,
  addDaysToIsoDate,
  calculateAttendancePeriod,
  normalizeRawPunches,
} from '@timeos/attendance-engine';
import { Logger } from './logger';
import type { AttendanceWorkerRepository } from './repository/attendance-repository';

export interface RecalculateJobPayload {
  organizationId: string;
  periodStart: string;
  periodEnd: string;
  triggerType: 'worker_batch' | 'manual_recalculate' | 'adjustment_recalc' | 'api_on_demand';
  triggeredBy?: string | null;
  branchId?: string;
  employeeIds?: string[];
  referenceNowUtc?: Date;
}

export class AttendanceWorkerService {
  private readonly logger = new Logger('AttendanceWorkerService');

  constructor(private readonly repository: AttendanceWorkerRepository) {}

  async sweepPendingRawPunches(
    limitPerOrg = 200,
    referenceNowUtc: Date = new Date(),
  ): Promise<{ organizationsProcessed: number; eventsInserted: number; summariesWritten: number }> {
    const orgIds = await this.repository.listOrganizationsWithPendingRawPunches(25);
    let eventsInserted = 0;
    let summariesWritten = 0;

    for (const organizationId of orgIds) {
      const ctx = await this.repository.loadNormalizationContext(organizationId, limitPerOrg);
      if (ctx.rawPunches.length === 0) continue;

      const drafts = normalizeRawPunches({
        rawPunches: ctx.rawPunches,
        employees: ctx.employees,
        deviceMappings: ctx.deviceMappings,
        branchTimezones: ctx.branchTimezones,
        organizationTimezone: ctx.fallbackOrganizationTimezone,
        dedupWindowSeconds: ctx.dedupWindowSeconds,
        delayedSyncThresholdSeconds: ctx.delayedSyncThresholdSeconds,
      });

      const persisted = await this.repository.persistNormalizedPunches(organizationId, drafts);
      eventsInserted += persisted.eventsInserted;

      if (persisted.minDate && persisted.maxDate) {
        // Include 1-day margin on periodStart/periodEnd so cross-midnight overnight shifts recalculate cleanly
        const periodStart = addDaysToIsoDate(persisted.minDate, -1);
        const periodEnd = persisted.maxDate;
        const calcRes = await this.recalculatePeriod({
          organizationId,
          periodStart,
          periodEnd,
          triggerType: 'worker_batch',
          employeeIds:
            persisted.affectedEmployeeIds.length > 0
              ? persisted.affectedEmployeeIds
              : undefined,
          referenceNowUtc,
        });
        summariesWritten += calcRes.summariesWritten;
      }
    }

    if (eventsInserted > 0 || summariesWritten > 0) {
      this.logger.info('Completed raw punch ingestion & calculation sweep', {
        organizationsProcessed: orgIds.length,
        eventsInserted,
        summariesWritten,
      });
    }

    return {
      organizationsProcessed: orgIds.length,
      eventsInserted,
      summariesWritten,
    };
  }

  async recalculatePeriod(payload: RecalculateJobPayload): Promise<{
    runId: string;
    summariesWritten: number;
    exceptionsRaised: number;
    outputDigest: string;
  }> {
    const runId = await this.repository.createCalculationRun({
      organizationId: payload.organizationId,
      branchId: payload.branchId ?? null,
      triggeredBy: payload.triggeredBy ?? null,
      triggerType: payload.triggerType,
      periodStart: payload.periodStart,
      periodEnd: payload.periodEnd,
      employeeIds: payload.employeeIds ?? [],
      engineVersion: ENGINE_VERSION,
    });

    try {
      const calcInputs = await this.repository.loadCalculationInputs({
        organizationId: payload.organizationId,
        periodStart: payload.periodStart,
        periodEnd: payload.periodEnd,
        branchId: payload.branchId,
        employeeIds: payload.employeeIds,
      });

      const result = calculateAttendancePeriod({
        ...calcInputs,
        referenceNowUtc: payload.referenceNowUtc ?? new Date(),
      });

      const persisted = await this.repository.persistCalculationResult({
        runId,
        organizationId: payload.organizationId,
        result,
      });

      return {
        runId,
        summariesWritten: persisted.summariesWritten,
        exceptionsRaised: persisted.exceptionsRaised,
        outputDigest: result.outputDigest,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.failCalculationRun(runId, message);
      throw error;
    }
  }
}
