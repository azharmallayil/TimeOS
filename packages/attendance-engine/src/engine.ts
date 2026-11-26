import { calculateEmployeeDay } from './day-calculator';
import { sha256Digest } from './digest';
import { resolveDailySchedule, resolveRuleSetForEmployeeDate } from './policy-resolver';
import { assignAndClassifyEmployeePunches } from './punch-classifier';
import {
  addDaysToIsoDate,
  enumerateIsoDates,
  resolveEmployeeTimezone,
} from './timezone';
import type {
  CalculatedDailySummaryDraft,
  CalculatedExceptionDraft,
  CalculationInput,
  CalculationResult,
  ResolvedDailySchedule,
} from './types';

export const ENGINE_VERSION = '1.0.0';

/**
 * Pure, frontend-independent, deterministic attendance calculation entrypoint.
 * Executing twice with identical inputs yields identical calculation digests and outputs.
 */
export function calculateAttendancePeriod(input: CalculationInput): CalculationResult {
  const sortedRuleSets = [...input.ruleSets].sort((a, b) => a.id.localeCompare(b.id));
  const sortedEmployees = [...input.employees]
    .filter((emp) => emp.organizationId === input.organizationId)
    .sort((a, b) => a.id.localeCompare(b.id));
  const sortedEvents = [...input.events]
    .filter((ev) => ev.organizationId === input.organizationId)
    .sort((a, b) => a.occurredAtUtc.getTime() - b.occurredAtUtc.getTime() || a.id.localeCompare(b.id));
  const sortedAdjustments = [...input.adjustments]
    .filter((adj) => adj.organizationId === input.organizationId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));

  const ruleSnapshotHash = sha256Digest(sortedRuleSets);
  const inputDigest = sha256Digest({
    organizationId: input.organizationId,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    fallbackOrganizationTimezone: input.fallbackOrganizationTimezone,
    branchTimezones: input.branchTimezones,
    employeeIds: sortedEmployees.map((e) => e.id),
    eventIds: sortedEvents.map((e) => [e.id, e.occurredAtUtc.toISOString(), e.deviceDirection]),
    adjustmentIds: sortedAdjustments.map((a) => [a.id, a.status, a.adjustmentType, a.adjustmentPayload]),
    ruleSnapshotHash,
  });

  const unmappedEventExceptions: CalculatedExceptionDraft[] = sortedEvents
    .filter((ev) => ev.employeeId === null)
    .filter((ev) => ev.employeeLocalDate >= input.periodStart && ev.employeeLocalDate <= input.periodEnd)
    .map((ev) => ({
      organizationId: ev.organizationId,
      branchId: ev.branchId,
      employeeId: null,
      eventId: ev.id,
      workDate: ev.employeeLocalDate,
      exceptionType: 'unmapped_employee',
      severity: 'critical',
      status: 'open',
      minutesImpact: 0,
      description: `Terminal punch at ${ev.deviceLocalTimestamp ?? ev.occurredAtUtc.toISOString()} could not be matched to an active employee`,
      resolvedByAdjustmentId: null,
      metadata: {
        deviceId: ev.deviceId,
        rawTransactionId: ev.rawTransactionId,
      },
    }));

  const targetDates = enumerateIsoDates(input.periodStart, input.periodEnd);
  const expandedDates =
    targetDates.length > 0
      ? [
          addDaysToIsoDate(input.periodStart, -1),
          ...targetDates,
          addDaysToIsoDate(input.periodEnd, 1),
        ]
      : [];

  const summaries: CalculatedDailySummaryDraft[] = [];

  for (const employee of sortedEmployees) {
    const branchTz = employee.branchId ? input.branchTimezones[employee.branchId] : undefined;
    const empTz = resolveEmployeeTimezone(
      employee.timezone,
      branchTz,
      input.fallbackOrganizationTimezone,
    );

    const schedulesByDate = new Map<string, ResolvedDailySchedule>();
    for (const dateKey of expandedDates) {
      const ruleSet = resolveRuleSetForEmployeeDate(sortedRuleSets, employee, dateKey);
      const effectiveTz = resolveEmployeeTimezone(
        employee.timezone,
        ruleSet.timezone ?? branchTz,
        input.fallbackOrganizationTimezone,
      );
      schedulesByDate.set(
        dateKey,
        resolveDailySchedule(sortedRuleSets, ruleSet, employee, dateKey, effectiveTz),
      );
    }

    const assigned = assignAndClassifyEmployeePunches({
      employeeId: employee.id,
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeTimezone: empTz,
      events: sortedEvents,
      adjustments: sortedAdjustments,
      schedulesByDate,
    });

    for (const workDate of targetDates) {
      const schedule = schedulesByDate.get(workDate);
      if (!schedule) continue;

      const summary = calculateEmployeeDay({
        employee,
        workDate,
        schedule,
        punches: assigned.punchesByDate.get(workDate) ?? [],
        adjustments: sortedAdjustments,
        appliedAdjustmentIds: assigned.appliedAdjustmentsByDate.get(workDate) ?? [],
        ambiguousEventIds: assigned.ambiguousEventIdsByDate.get(workDate) ?? [],
      });
      summaries.push(summary);
    }
  }

  const outputDigest = sha256Digest({
    engineVersion: ENGINE_VERSION,
    summaries: summaries.map((s) => ({
      employeeId: s.employeeId,
      workDate: s.workDate,
      status: s.status,
      firstInUtc: s.firstInUtc,
      lastOutUtc: s.lastOutUtc,
      grossWorkMinutes: s.grossWorkMinutes,
      breakMinutes: s.breakMinutes,
      netWorkMinutes: s.netWorkMinutes,
      overtimeMinutes: s.overtimeMinutes,
      lateMinutes: s.lateMinutes,
      earlyLeaveMinutes: s.earlyLeaveMinutes,
      segments: s.segments.map((seg) => [seg.segmentType, seg.durationMinutes, seg.isIncomplete]),
      exceptions: s.exceptions.map((ex) => [ex.exceptionType, ex.status, ex.minutesImpact]),
    })),
    unmappedCount: unmappedEventExceptions.length,
  });

  return {
    engineVersion: ENGINE_VERSION,
    ruleSnapshotHash,
    inputDigest,
    outputDigest,
    eventsProcessed: sortedEvents.length,
    summaries,
    unmappedEventExceptions,
  };
}
