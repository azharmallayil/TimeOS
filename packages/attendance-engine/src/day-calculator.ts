import { DailyAttendanceStatus } from '@timeos/shared';
import { roundMinutes, roundUtcDate } from './policy-resolver';
import { diffMinutesUtc } from './timezone';
import type {
  CalculatedDailySummaryDraft,
  CalculatedExceptionDraft,
  CalculatedSegmentDraft,
  EffectivePunch,
  EngineAttendanceAdjustment,
  EngineEmployeeProfile,
  ResolvedDailySchedule,
} from './types';

function computeGracePenaltyMinutes(
  rawMinutes: number,
  graceMinutes: number,
  mode: 'excess_only' | 'full_after_grace',
): number {
  if (rawMinutes <= graceMinutes) {
    return 0;
  }
  return mode === 'excess_only' ? rawMinutes - graceMinutes : rawMinutes;
}

export function calculateEmployeeDay(params: {
  employee: EngineEmployeeProfile;
  workDate: string;
  schedule: ResolvedDailySchedule;
  punches: EffectivePunch[];
  adjustments: EngineAttendanceAdjustment[];
  appliedAdjustmentIds: string[];
  ambiguousEventIds: string[];
}): CalculatedDailySummaryDraft {
  const { employee, workDate, schedule } = params;
  const rule = schedule.ruleSet;
  const notes: string[] = [];

  const dateAdjustments = params.adjustments.filter(
    (adj) =>
      adj.employeeId === employee.id &&
      adj.workDate === workDate &&
      adj.status === 'approved',
  );

  const waivedExceptionTypes = new Set<string>();
  const waivedExceptionIds = new Set<string>();
  let summaryOverrideAdj: EngineAttendanceAdjustment | null = null;
  let excusedAbsenceAdj: EngineAttendanceAdjustment | null = null;

  for (const adj of dateAdjustments) {
    if (adj.adjustmentType === 'waive_exception') {
      if (adj.targetExceptionId) {
        waivedExceptionIds.add(adj.targetExceptionId);
      }
      if (typeof adj.adjustmentPayload.exceptionType === 'string') {
        waivedExceptionTypes.add(adj.adjustmentPayload.exceptionType);
      }
    } else if (adj.adjustmentType === 'excuse_absence') {
      excusedAbsenceAdj = adj;
    } else if (adj.adjustmentType === 'override_daily_summary') {
      summaryOverrideAdj = adj;
    }
  }

  const activePunches = params.punches.filter((p) => !p.isDuplicate && !p.isIgnored);
  const duplicatePunches = params.punches.filter((p) => p.isDuplicate);
  const exceptions: CalculatedExceptionDraft[] = [];
  const segments: CalculatedSegmentDraft[] = [];

  const pushException = (draft: Omit<CalculatedExceptionDraft, 'status' | 'resolvedByAdjustmentId'>) => {
    const waiveAdj = dateAdjustments.find(
      (a) =>
        a.adjustmentType === 'waive_exception' &&
        (a.adjustmentPayload.exceptionType === draft.exceptionType ||
          (a.targetExceptionId && waivedExceptionIds.has(a.targetExceptionId))),
    );
    const isWaived = Boolean(waiveAdj) || waivedExceptionTypes.has(draft.exceptionType);
    exceptions.push({
      ...draft,
      status: isWaived ? 'waived' : 'open',
      resolvedByAdjustmentId: waiveAdj?.id ?? null,
    });
  };

  // Record delayed sync or duplicate diagnostics without hiding punches
  for (const dup of duplicatePunches) {
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: dup.sourceEventId,
      workDate,
      exceptionType: 'duplicate_punch',
      severity: 'info',
      minutesImpact: 0,
      description: `Rapid duplicate punch at ${dup.localTimestamp} (${dup.localOffset}) ignored in work duration calculation`,
      metadata: {
        localTimestamp: dup.localTimestamp,
        classificationReason: dup.classificationReason,
      },
    });
  }

  for (const punch of activePunches) {
    if (punch.syncDelaySeconds > rule.delayedSyncThresholdSeconds) {
      pushException({
        organizationId: employee.organizationId,
        branchId: employee.branchId,
        employeeId: employee.id,
        eventId: punch.sourceEventId,
        workDate,
        exceptionType: 'delayed_sync',
        severity: 'info',
        minutesImpact: 0,
        description: `Delayed terminal sync (${punch.syncDelaySeconds}s latency) recorded at ${punch.localTimestamp}`,
        metadata: {
          syncDelaySeconds: punch.syncDelaySeconds,
          thresholdSeconds: rule.delayedSyncThresholdSeconds,
        },
      });
    }
  }

  for (const ambiguousId of params.ambiguousEventIds) {
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: ambiguousId,
      workDate,
      exceptionType: 'ambiguous_direction',
      severity: 'warning',
      minutesImpact: 0,
      description: 'Device punch arrived with unknown direction under strict hardware-direction mode',
      metadata: {},
    });
  }

  // Pair work, break, and explicit overtime punches chronologically (never assume earliest=IN)
  let openIn: EffectivePunch | null = null;
  let openBreak: EffectivePunch | null = null;
  let openOvertime: EffectivePunch | null = null;
  let firstInPunch: EffectivePunch | null = null;
  let lastOutPunch: EffectivePunch | null = null;
  let missingInCount = 0;
  let missingOutCount = 0;
  let missingBreakEndCount = 0;
  let segmentIndex = 0;

  let grossWorkMinutes = 0;
  let punchedBreakMinutes = 0;
  let explicitOvertimeMinutes = 0;

  const roundPunchIfConfigured = (date: Date): Date =>
    rule.roundPunches
      ? roundUtcDate(date, rule.roundingMode, rule.roundingIntervalMinutes)
      : date;

  for (const punch of activePunches) {
    if (punch.direction === 'in') {
      if (!firstInPunch) {
        firstInPunch = punch;
      }
      if (openIn) {
        missingOutCount += 1;
        pushException({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          eventId: openIn.sourceEventId,
          workDate,
          exceptionType: 'missing_out',
          severity: 'critical',
          minutesImpact: 0,
          description: `Check-IN at ${openIn.localTimestamp} has no matching check-OUT before next check-IN`,
          metadata: { localTimestamp: openIn.localTimestamp },
        });
        segments.push({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          workDate,
          segmentIndex: segmentIndex++,
          segmentType: 'work',
          shiftBlockLabel: schedule.blocks[0]?.label ?? schedule.shiftLabel,
          startEventId: openIn.sourceEventId,
          endEventId: null,
          startTimeUtc: openIn.occurredAtUtc,
          endTimeUtc: null,
          startLocalTimestamp: openIn.localTimestamp,
          endLocalTimestamp: null,
          durationMinutes: 0,
          isPaid: true,
          isAutoDeducted: false,
          isIncomplete: true,
          metadata: { syntheticAdjustmentId: openIn.syntheticAdjustmentId },
        });
      }
      openIn = punch;
    } else if (punch.direction === 'out') {
      lastOutPunch = punch;
      if (!openIn) {
        missingInCount += 1;
        pushException({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          eventId: punch.sourceEventId,
          workDate,
          exceptionType: 'missing_in',
          severity: 'critical',
          minutesImpact: 0,
          description: `Check-OUT at ${punch.localTimestamp} has no preceding check-IN`,
          metadata: { localTimestamp: punch.localTimestamp },
        });
        segments.push({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          workDate,
          segmentIndex: segmentIndex++,
          segmentType: 'work',
          shiftBlockLabel: schedule.blocks[0]?.label ?? schedule.shiftLabel,
          startEventId: null,
          endEventId: punch.sourceEventId,
          startTimeUtc: null,
          endTimeUtc: punch.occurredAtUtc,
          startLocalTimestamp: null,
          endLocalTimestamp: punch.localTimestamp,
          durationMinutes: 0,
          isPaid: true,
          isAutoDeducted: false,
          isIncomplete: true,
          metadata: { syntheticAdjustmentId: punch.syntheticAdjustmentId },
        });
      } else {
        const startEff = roundPunchIfConfigured(openIn.occurredAtUtc);
        const endEff = roundPunchIfConfigured(punch.occurredAtUtc);
        const mins = diffMinutesUtc(startEff, endEff);
        grossWorkMinutes += mins;

        const matchingBlock =
          schedule.blocks.find(
            (b) =>
              openIn!.occurredAtUtc.getTime() >= b.windowStartUtc.getTime() &&
              openIn!.occurredAtUtc.getTime() <= b.windowEndUtc.getTime(),
          ) ?? schedule.blocks[0];

        segments.push({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          workDate,
          segmentIndex: segmentIndex++,
          segmentType: 'work',
          shiftBlockLabel: matchingBlock?.label ?? schedule.shiftLabel,
          startEventId: openIn.sourceEventId,
          endEventId: punch.sourceEventId,
          startTimeUtc: openIn.occurredAtUtc,
          endTimeUtc: punch.occurredAtUtc,
          startLocalTimestamp: openIn.localTimestamp,
          endLocalTimestamp: punch.localTimestamp,
          durationMinutes: mins,
          isPaid: true,
          isAutoDeducted: false,
          isIncomplete: false,
          metadata: {
            startOffset: openIn.localOffset,
            endOffset: punch.localOffset,
          },
        });
        openIn = null;
      }
    } else if (punch.direction === 'break_start') {
      openBreak = punch;
    } else if (punch.direction === 'break_end') {
      if (openBreak) {
        const mins = diffMinutesUtc(openBreak.occurredAtUtc, punch.occurredAtUtc);
        punchedBreakMinutes += mins;
        const paidBreak = rule.breakMode === 'paid_punched';
        segments.push({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          workDate,
          segmentIndex: segmentIndex++,
          segmentType: 'break',
          shiftBlockLabel: 'Punched Break',
          startEventId: openBreak.sourceEventId,
          endEventId: punch.sourceEventId,
          startTimeUtc: openBreak.occurredAtUtc,
          endTimeUtc: punch.occurredAtUtc,
          startLocalTimestamp: openBreak.localTimestamp,
          endLocalTimestamp: punch.localTimestamp,
          durationMinutes: mins,
          isPaid: paidBreak,
          isAutoDeducted: false,
          isIncomplete: false,
          metadata: {},
        });
        openBreak = null;
      }
    } else if (punch.direction === 'overtime_start') {
      openOvertime = punch;
    } else if (punch.direction === 'overtime_end') {
      if (openOvertime) {
        const mins = diffMinutesUtc(openOvertime.occurredAtUtc, punch.occurredAtUtc);
        explicitOvertimeMinutes += mins;
        segments.push({
          organizationId: employee.organizationId,
          branchId: employee.branchId,
          employeeId: employee.id,
          workDate,
          segmentIndex: segmentIndex++,
          segmentType: 'overtime',
          shiftBlockLabel: 'Overtime Session',
          startEventId: openOvertime.sourceEventId,
          endEventId: punch.sourceEventId,
          startTimeUtc: openOvertime.occurredAtUtc,
          endTimeUtc: punch.occurredAtUtc,
          startLocalTimestamp: openOvertime.localTimestamp,
          endLocalTimestamp: punch.localTimestamp,
          durationMinutes: mins,
          isPaid: true,
          isAutoDeducted: false,
          isIncomplete: false,
          metadata: {},
        });
        openOvertime = null;
      }
    }
  }

  // Handle trailing unclosed punches
  if (openIn) {
    missingOutCount += 1;
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: openIn.sourceEventId,
      workDate,
      exceptionType: 'missing_out',
      severity: 'critical',
      minutesImpact: 0,
      description: `Check-IN at ${openIn.localTimestamp} is missing a closing check-OUT punch`,
      metadata: { localTimestamp: openIn.localTimestamp },
    });
    segments.push({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      workDate,
      segmentIndex: segmentIndex++,
      segmentType: 'work',
      shiftBlockLabel: schedule.blocks[0]?.label ?? schedule.shiftLabel,
      startEventId: openIn.sourceEventId,
      endEventId: null,
      startTimeUtc: openIn.occurredAtUtc,
      endTimeUtc: null,
      startLocalTimestamp: openIn.localTimestamp,
      endLocalTimestamp: null,
      durationMinutes: 0,
      isPaid: true,
      isAutoDeducted: false,
      isIncomplete: true,
      metadata: {},
    });
  }

  if (openBreak) {
    missingBreakEndCount += 1;
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: openBreak.sourceEventId,
      workDate,
      exceptionType: 'missing_break_end',
      severity: 'warning',
      minutesImpact: 0,
      description: `Break start at ${openBreak.localTimestamp} has no closing break-END punch`,
      metadata: {},
    });
  }

  if (openOvertime) {
    missingOutCount += 1;
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: openOvertime.sourceEventId,
      workDate,
      exceptionType: 'missing_out',
      severity: 'warning',
      minutesImpact: 0,
      description: `Overtime start at ${openOvertime.localTimestamp} has no closing overtime-END punch`,
      metadata: {},
    });
  }

  // Break deduction logic
  let breakMinutes = punchedBreakMinutes;
  let unpaidBreakDeduction = rule.breakMode === 'paid_punched' ? 0 : punchedBreakMinutes;

  if (
    rule.breakMode === 'auto_deduct' &&
    punchedBreakMinutes === 0 &&
    rule.autoDeductBreakMinutes > 0 &&
    grossWorkMinutes >= rule.autoDeductAfterMinutes
  ) {
    const deducted = Math.min(rule.autoDeductBreakMinutes, grossWorkMinutes);
    breakMinutes = deducted;
    unpaidBreakDeduction = deducted;
    notes.push(`Auto-deducted ${deducted}m break after ${rule.autoDeductAfterMinutes}m threshold`);
    segments.push({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      workDate,
      segmentIndex: segmentIndex++,
      segmentType: 'break',
      shiftBlockLabel: 'Auto-Deducted Break',
      startEventId: null,
      endEventId: null,
      startTimeUtc: null,
      endTimeUtc: null,
      startLocalTimestamp: null,
      endLocalTimestamp: null,
      durationMinutes: deducted,
      isPaid: false,
      isAutoDeducted: true,
      isIncomplete: false,
      metadata: { autoDeductAfterMinutes: rule.autoDeductAfterMinutes },
    });
  }

  // Subtract unpaid punched break minutes ONLY if punched inside work interval (avoid double-deducting split gap breaks)
  let breakOverlapMinutes = 0;
  if (rule.breakMode !== 'paid_punched' && punchedBreakMinutes > 0) {
    for (const seg of segments) {
      if (seg.segmentType !== 'break' || !seg.startTimeUtc || !seg.endTimeUtc) continue;
      for (const workSeg of segments) {
        if (workSeg.segmentType !== 'work' || !workSeg.startTimeUtc || !workSeg.endTimeUtc) continue;
        const overlapStart = Math.max(seg.startTimeUtc.getTime(), workSeg.startTimeUtc.getTime());
        const overlapEnd = Math.min(seg.endTimeUtc.getTime(), workSeg.endTimeUtc.getTime());
        if (overlapEnd > overlapStart) {
          breakOverlapMinutes += Math.round((overlapEnd - overlapStart) / 60_000);
        }
      }
    }
    unpaidBreakDeduction = breakOverlapMinutes;
  }

  const rawNetWork = Math.max(0, grossWorkMinutes - unpaidBreakDeduction);
  const netWorkMinutes = rule.roundWorkMinutes
    ? roundMinutes(rawNetWork, rule.roundingMode, rule.roundingIntervalMinutes)
    : rawNetWork;

  // Late Arrival & Early Departure calculation
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;

  if (!schedule.isHoliday && !schedule.isWeeklyOff && schedule.blocks.length > 0 && activePunches.length > 0) {
    if (schedule.shiftType === 'flexible') {
      const firstBlock = schedule.blocks[0]!;
      if (firstInPunch && firstBlock.coreStartUtc) {
        const rawLate = Math.max(
          0,
          Math.round((firstInPunch.occurredAtUtc.getTime() - firstBlock.coreStartUtc.getTime()) / 60_000),
        );
        lateMinutes = computeGracePenaltyMinutes(
          rawLate,
          rule.lateGraceMinutes,
          rule.graceDeductionMode,
        );
      }
      if (lastOutPunch && firstBlock.coreEndUtc) {
        const rawEarly = Math.max(
          0,
          Math.round((firstBlock.coreEndUtc.getTime() - lastOutPunch.occurredAtUtc.getTime()) / 60_000),
        );
        earlyLeaveMinutes = computeGracePenaltyMinutes(
          rawEarly,
          rule.earlyLeaveGraceMinutes,
          rule.graceDeductionMode,
        );
      }
    } else if (schedule.shiftType === 'split' || schedule.shiftType === 'multiple') {
      // Evaluate per scheduled block if punches fall cleanly in blocks, else use first/last anchor
      const completedWorkSegs = segments.filter((s) => s.segmentType === 'work' && !s.isIncomplete && s.startTimeUtc && s.endTimeUtc);
      for (const block of schedule.blocks) {
        const segForBlock = completedWorkSegs.find(
          (s) =>
            s.startTimeUtc!.getTime() >= block.windowStartUtc.getTime() &&
            s.startTimeUtc!.getTime() <= block.windowEndUtc.getTime(),
        );
        if (segForBlock?.startTimeUtc && segForBlock?.endTimeUtc) {
          const rawLate = Math.max(
            0,
            Math.round((segForBlock.startTimeUtc.getTime() - block.startUtc.getTime()) / 60_000),
          );
          const rawEarly = Math.max(
            0,
            Math.round((block.endUtc.getTime() - segForBlock.endTimeUtc.getTime()) / 60_000),
          );
          lateMinutes += computeGracePenaltyMinutes(
            rawLate,
            rule.lateGraceMinutes,
            rule.graceDeductionMode,
          );
          earlyLeaveMinutes += computeGracePenaltyMinutes(
            rawEarly,
            rule.earlyLeaveGraceMinutes,
            rule.graceDeductionMode,
          );
        }
      }
    } else {
      if (firstInPunch && schedule.scheduledStartUtc) {
        const rawLate = Math.max(
          0,
          Math.round((firstInPunch.occurredAtUtc.getTime() - schedule.scheduledStartUtc.getTime()) / 60_000),
        );
        lateMinutes = computeGracePenaltyMinutes(
          rawLate,
          rule.lateGraceMinutes,
          rule.graceDeductionMode,
        );
      }
      if (lastOutPunch && schedule.scheduledEndUtc) {
        const rawEarly = Math.max(
          0,
          Math.round((schedule.scheduledEndUtc.getTime() - lastOutPunch.occurredAtUtc.getTime()) / 60_000),
        );
        earlyLeaveMinutes = computeGracePenaltyMinutes(
          rawEarly,
          rule.earlyLeaveGraceMinutes,
          rule.graceDeductionMode,
        );
      }
    }
  }

  if (lateMinutes > 0 && firstInPunch) {
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: firstInPunch.sourceEventId,
      workDate,
      exceptionType: 'late_arrival',
      severity: 'warning',
      minutesImpact: lateMinutes,
      description: `Arrived ${lateMinutes}m late past ${rule.lateGraceMinutes}m grace period`,
      metadata: { firstInLocal: firstInPunch.localTimestamp, graceMinutes: rule.lateGraceMinutes },
    });
  }

  if (earlyLeaveMinutes > 0 && lastOutPunch) {
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: lastOutPunch.sourceEventId,
      workDate,
      exceptionType: 'early_departure',
      severity: 'warning',
      minutesImpact: earlyLeaveMinutes,
      description: `Departed ${earlyLeaveMinutes}m early before ${rule.earlyLeaveGraceMinutes}m grace cutoff`,
      metadata: { lastOutLocal: lastOutPunch.localTimestamp, graceMinutes: rule.earlyLeaveGraceMinutes },
    });
  }

  // Overtime Calculation
  let rawOvertime = explicitOvertimeMinutes;
  if (rule.overtimeEnabled) {
    if (schedule.isHoliday && rule.holidayWorkAsOvertime && netWorkMinutes > 0) {
      rawOvertime = Math.max(rawOvertime, netWorkMinutes);
      notes.push(`Holiday work (${schedule.holiday?.name ?? 'Holiday'}) credited as overtime`);
    } else if (schedule.isWeeklyOff && rule.weeklyOffWorkAsOvertime && netWorkMinutes > 0) {
      rawOvertime = Math.max(rawOvertime, netWorkMinutes);
      notes.push('Weekly-off work credited as overtime');
    } else if (netWorkMinutes > rule.overtimeThresholdMinutes) {
      const excess = netWorkMinutes - rule.overtimeThresholdMinutes;
      if (excess > rule.overtimeGraceMinutes) {
        rawOvertime = Math.max(rawOvertime, excess);
      }
    }
  }

  const overtimeMinutes = rule.roundOvertimeMinutes
    ? roundMinutes(rawOvertime, rule.roundingMode, rule.roundingIntervalMinutes)
    : rawOvertime;

  // Determine Daily Status
  const isEmployedOnDate =
    employee.isActive &&
    employee.status !== 'terminated' &&
    workDate >= employee.hireDate &&
    (!employee.terminationDate || workDate <= employee.terminationDate);

  let status: DailyAttendanceStatus = DailyAttendanceStatus.PRESENT;

  if (schedule.isHoliday) {
    status = netWorkMinutes > 0 ? DailyAttendanceStatus.PRESENT : DailyAttendanceStatus.HOLIDAY;
    if (netWorkMinutes > 0) {
      pushException({
        organizationId: employee.organizationId,
        branchId: employee.branchId,
        employeeId: employee.id,
        eventId: firstInPunch?.sourceEventId ?? null,
        workDate,
        exceptionType: 'unscheduled_work',
        severity: 'info',
        minutesImpact: netWorkMinutes,
        description: `Worked ${netWorkMinutes}m on holiday (${schedule.holiday?.name ?? 'Public Holiday'})`,
        metadata: { holidayName: schedule.holiday?.name ?? null },
      });
    }
  } else if (schedule.isWeeklyOff) {
    status = netWorkMinutes > 0 ? DailyAttendanceStatus.PRESENT : DailyAttendanceStatus.WEEKEND;
    if (netWorkMinutes > 0) {
      pushException({
        organizationId: employee.organizationId,
        branchId: employee.branchId,
        employeeId: employee.id,
        eventId: firstInPunch?.sourceEventId ?? null,
        workDate,
        exceptionType: 'unscheduled_work',
        severity: 'info',
        minutesImpact: netWorkMinutes,
        description: `Worked ${netWorkMinutes}m on scheduled weekly off`,
        metadata: {},
      });
    }
  } else if (missingInCount > 0 || missingOutCount > 0 || missingBreakEndCount > 0 || params.ambiguousEventIds.length > 0) {
    status = DailyAttendanceStatus.INCOMPLETE;
  } else if (activePunches.length === 0) {
    if (!isEmployedOnDate || excusedAbsenceAdj) {
      status = excusedAbsenceAdj ? DailyAttendanceStatus.ON_LEAVE : DailyAttendanceStatus.WEEKEND;
      if (excusedAbsenceAdj) {
        notes.push(`Absence excused by adjustment ${excusedAbsenceAdj.id}: ${excusedAbsenceAdj.reason}`);
      }
    } else {
      status = DailyAttendanceStatus.ABSENT;
      pushException({
        organizationId: employee.organizationId,
        branchId: employee.branchId,
        employeeId: employee.id,
        eventId: null,
        workDate,
        exceptionType: 'absence',
        severity: 'warning',
        minutesImpact: schedule.scheduledMinutes,
        description: `No valid punches recorded on scheduled ${schedule.shiftLabel} workday`,
        metadata: { scheduledMinutes: schedule.scheduledMinutes },
      });
    }
  } else if (
    netWorkMinutes > 0 &&
    rule.halfDayThresholdMinutes > 0 &&
    netWorkMinutes < rule.halfDayThresholdMinutes
  ) {
    status = DailyAttendanceStatus.HALF_DAY;
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: firstInPunch?.sourceEventId ?? null,
      workDate,
      exceptionType: 'half_day',
      severity: 'info',
      minutesImpact: Math.max(0, schedule.scheduledMinutes - netWorkMinutes),
      description: `Worked ${netWorkMinutes}m, below ${rule.halfDayThresholdMinutes}m full-day threshold (marked Half Day)`,
      metadata: { thresholdMinutes: rule.halfDayThresholdMinutes },
    });
  } else if (netWorkMinutes < rule.minPresentMinutes) {
    status = DailyAttendanceStatus.ABSENT;
    pushException({
      organizationId: employee.organizationId,
      branchId: employee.branchId,
      employeeId: employee.id,
      eventId: firstInPunch?.sourceEventId ?? null,
      workDate,
      exceptionType: 'absence',
      severity: 'warning',
      minutesImpact: schedule.scheduledMinutes,
      description: `Worked ${netWorkMinutes}m below minimum present threshold (${rule.minPresentMinutes}m)`,
      metadata: { minPresentMinutes: rule.minPresentMinutes },
    });
  } else if (lateMinutes > 0) {
    status = DailyAttendanceStatus.LATE;
  } else if (earlyLeaveMinutes > 0) {
    status = DailyAttendanceStatus.EARLY_LEAVE;
  } else {
    status = DailyAttendanceStatus.PRESENT;
  }

  // Apply explicit HR override_daily_summary adjustment if approved
  let finalNetWorkMinutes = netWorkMinutes;
  let finalOvertimeMinutes = overtimeMinutes;
  let finalLateMinutes = lateMinutes;
  let finalEarlyLeaveMinutes = earlyLeaveMinutes;
  let finalStatus = status;

  if (summaryOverrideAdj) {
    const payload = summaryOverrideAdj.adjustmentPayload;
    if (typeof payload.status === 'string') {
      finalStatus = payload.status as DailyAttendanceStatus;
    }
    if (typeof payload.netWorkMinutes === 'number' && payload.netWorkMinutes >= 0) {
      finalNetWorkMinutes = Math.round(payload.netWorkMinutes);
    }
    if (typeof payload.overtimeMinutes === 'number' && payload.overtimeMinutes >= 0) {
      finalOvertimeMinutes = Math.round(payload.overtimeMinutes);
    }
    if (typeof payload.lateMinutes === 'number' && payload.lateMinutes >= 0) {
      finalLateMinutes = Math.round(payload.lateMinutes);
    }
    if (typeof payload.earlyLeaveMinutes === 'number' && payload.earlyLeaveMinutes >= 0) {
      finalEarlyLeaveMinutes = Math.round(payload.earlyLeaveMinutes);
    }
    notes.push(`Daily summary overridden by adjustment ${summaryOverrideAdj.id}: ${summaryOverrideAdj.reason}`);
  }

  return {
    organizationId: employee.organizationId,
    branchId: employee.branchId,
    employeeId: employee.id,
    workDate,
    employeeTimezone: schedule.employeeTimezone,
    ruleSetId: rule.id === '00000000-0000-4000-8000-000000000000' ? null : rule.id,
    shiftType: schedule.shiftType,
    shiftLabel: schedule.shiftLabel,
    scheduledStartUtc: schedule.scheduledStartUtc,
    scheduledEndUtc: schedule.scheduledEndUtc,
    scheduledMinutes: schedule.scheduledMinutes,
    firstInUtc: firstInPunch ? firstInPunch.occurredAtUtc : null,
    firstInLocal: firstInPunch ? firstInPunch.localTimestamp : null,
    firstInOffset: firstInPunch ? firstInPunch.localOffset : null,
    lastOutUtc: lastOutPunch ? lastOutPunch.occurredAtUtc : null,
    lastOutLocal: lastOutPunch ? lastOutPunch.localTimestamp : null,
    lastOutOffset: lastOutPunch ? lastOutPunch.localOffset : null,
    grossWorkMinutes,
    breakMinutes,
    netWorkMinutes: finalNetWorkMinutes,
    overtimeMinutes: finalOvertimeMinutes,
    lateMinutes: finalLateMinutes,
    earlyLeaveMinutes: finalEarlyLeaveMinutes,
    punchCount: activePunches.length,
    duplicatePunchCount: duplicatePunches.length,
    status: finalStatus,
    isHoliday: schedule.isHoliday,
    holidayName: schedule.holiday?.name ?? null,
    isWeeklyOff: schedule.isWeeklyOff,
    hasOpenException: exceptions.some((ex) => ex.status === 'open'),
    hasAdjustments: params.appliedAdjustmentIds.length > 0,
    appliedAdjustmentIds: params.appliedAdjustmentIds,
    calculationNotes: notes,
    segments,
    exceptions,
  };
}
