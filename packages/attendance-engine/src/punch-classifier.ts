import type { ClassifiedPunchDirection, PunchClassificationMode } from '@timeos/shared';
import { addDaysToIsoDate, toZonedWallClock } from './timezone';
import type {
  EffectivePunch,
  EngineAttendanceAdjustment,
  EngineAttendanceEvent,
  ResolvedDailySchedule,
} from './types';

function normalizeExplicitDirection(raw: string): ClassifiedPunchDirection {
  switch (raw) {
    case 'check_in':
    case 'in':
      return 'in';
    case 'check_out':
    case 'out':
      return 'out';
    case 'break_out':
    case 'break_start':
      return 'break_start';
    case 'break_in':
    case 'break_end':
      return 'break_end';
    case 'overtime_in':
    case 'overtime_start':
      return 'overtime_start';
    case 'overtime_out':
    case 'overtime_end':
      return 'overtime_end';
    case 'ignored_duplicate':
      return 'ignored_duplicate';
    default:
      return 'unknown';
  }
}

function classifyByScheduledWindow(
  occurredAtUtc: Date,
  schedule: ResolvedDailySchedule | undefined,
): { direction: ClassifiedPunchDirection; reason: string } {
  if (!schedule || schedule.blocks.length === 0) {
    return { direction: 'unknown', reason: 'no_schedule_blocks_for_window_classification' };
  }

  let bestDistanceMs = Number.POSITIVE_INFINITY;
  let bestDirection: ClassifiedPunchDirection = 'unknown';

  for (const block of schedule.blocks) {
    const distToStart = Math.abs(occurredAtUtc.getTime() - block.startUtc.getTime());
    const distToEnd = Math.abs(occurredAtUtc.getTime() - block.endUtc.getTime());

    if (distToStart < bestDistanceMs) {
      bestDistanceMs = distToStart;
      bestDirection = 'in';
    }
    if (distToEnd < bestDistanceMs) {
      bestDistanceMs = distToEnd;
      bestDirection = 'out';
    }
  }

  return {
    direction: bestDirection,
    reason: `scheduled_window_proximity:${bestDirection}`,
  };
}

export interface AssignAndClassifyResult {
  punchesByDate: Map<string, EffectivePunch[]>;
  appliedAdjustmentsByDate: Map<string, string[]>;
  ambiguousEventIdsByDate: Map<string, string[]>;
}

/**
 * Combines immutable attendance events with approved HR punch-level adjustments,
 * attaches punches to shift work dates (supporting cross-midnight overnight shifts),
 * and classifies IN/OUT directions without blindly assuming earliest=IN or latest=OUT.
 */
export function assignAndClassifyEmployeePunches(params: {
  employeeId: string;
  organizationId: string;
  branchId: string | null;
  employeeTimezone: string;
  events: EngineAttendanceEvent[];
  adjustments: EngineAttendanceAdjustment[];
  schedulesByDate: Map<string, ResolvedDailySchedule>;
}): AssignAndClassifyResult {
  const approvedAdjustments = params.adjustments
    .filter((adj) => adj.employeeId === params.employeeId && adj.status === 'approved')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));

  const ignoreAdjustmentByEvent = new Map<string, EngineAttendanceAdjustment>();
  const reclassifyAdjustmentByEvent = new Map<string, EngineAttendanceAdjustment>();
  const overrideTimeAdjustmentByEvent = new Map<string, EngineAttendanceAdjustment>();
  const appliedAdjustmentsByDate = new Map<string, string[]>();

  const recordAppliedAdj = (date: string, adjId: string) => {
    const existing = appliedAdjustmentsByDate.get(date) ?? [];
    if (!existing.includes(adjId)) {
      existing.push(adjId);
      appliedAdjustmentsByDate.set(date, existing);
    }
  };

  for (const adj of approvedAdjustments) {
    recordAppliedAdj(adj.workDate, adj.id);
    if (adj.targetEventId) {
      if (adj.adjustmentType === 'ignore_punch') {
        ignoreAdjustmentByEvent.set(adj.targetEventId, adj);
      } else if (adj.adjustmentType === 'reclassify_punch') {
        reclassifyAdjustmentByEvent.set(adj.targetEventId, adj);
      } else if (adj.adjustmentType === 'override_punch_time') {
        overrideTimeAdjustmentByEvent.set(adj.targetEventId, adj);
      }
    }
  }

  interface CandidatePunch {
    punch: EffectivePunch;
    pinnedWorkDate: string | null;
    explicitOverride: boolean;
  }

  const candidates: CandidatePunch[] = [];

  for (const ev of params.events) {
    if (ev.employeeId !== params.employeeId) continue;

    const ignoreAdj = ignoreAdjustmentByEvent.get(ev.id);
    if (ignoreAdj) {
      continue;
    }

    const timeAdj = overrideTimeAdjustmentByEvent.get(ev.id);
    let occurredAtUtc = ev.occurredAtUtc;
    if (timeAdj && typeof timeAdj.adjustmentPayload.punchTimeUtc === 'string') {
      const parsed = new Date(timeAdj.adjustmentPayload.punchTimeUtc);
      if (!Number.isNaN(parsed.getTime())) {
        occurredAtUtc = parsed;
      }
    }

    const reclassifyAdj = reclassifyAdjustmentByEvent.get(ev.id);
    const zoned = toZonedWallClock(occurredAtUtc, params.employeeTimezone);

    let initialDirection: ClassifiedPunchDirection = normalizeExplicitDirection(
      ev.deviceDirection !== 'unknown' ? ev.deviceDirection : ev.classifiedDirection,
    );
    let classificationReason =
      ev.deviceDirection !== 'unknown'
        ? `device_direction:${ev.deviceDirection}`
        : ev.classifiedDirection !== 'unknown'
          ? `normalized:${ev.classifiedDirection}`
          : 'device_direction_unknown';
    let explicitOverride = false;

    if (reclassifyAdj && typeof reclassifyAdj.adjustmentPayload.newDirection === 'string') {
      initialDirection = normalizeExplicitDirection(reclassifyAdj.adjustmentPayload.newDirection);
      classificationReason = `adjustment_reclassify:${reclassifyAdj.id}`;
      explicitOverride = true;
    }

    if (ev.isDuplicate && !explicitOverride) {
      initialDirection = 'ignored_duplicate';
      classificationReason = 'duplicate_within_dedup_window';
    }

    candidates.push({
      pinnedWorkDate: reclassifyAdj?.workDate ?? timeAdj?.workDate ?? null,
      explicitOverride,
      punch: {
        sourceEventId: ev.id,
        syntheticAdjustmentId: null,
        organizationId: ev.organizationId,
        branchId: ev.branchId ?? params.branchId,
        employeeId: params.employeeId,
        occurredAtUtc,
        serverReceivedAtUtc: ev.serverReceivedAtUtc,
        localTimestamp: zoned.localTimestamp,
        localOffset: zoned.offsetString,
        employeeLocalDate: zoned.isoDate,
        direction: initialDirection,
        classificationReason,
        isDuplicate: ev.isDuplicate && !explicitOverride,
        isIgnored: false,
        syncDelaySeconds: ev.syncDelaySeconds,
      },
    });
  }

  for (const adj of approvedAdjustments) {
    if (adj.adjustmentType !== 'add_punch') continue;
    const rawTime = adj.adjustmentPayload.punchTimeUtc;
    const rawDir = adj.adjustmentPayload.direction;
    if (typeof rawTime !== 'string' || typeof rawDir !== 'string') continue;
    const parsedTime = new Date(rawTime);
    if (Number.isNaN(parsedTime.getTime())) continue;

    const zoned = toZonedWallClock(parsedTime, params.employeeTimezone);
    const direction = normalizeExplicitDirection(rawDir);

    candidates.push({
      pinnedWorkDate: adj.workDate,
      explicitOverride: true,
      punch: {
        sourceEventId: null,
        syntheticAdjustmentId: adj.id,
        organizationId: params.organizationId,
        branchId: adj.branchId ?? params.branchId,
        employeeId: params.employeeId,
        occurredAtUtc: parsedTime,
        serverReceivedAtUtc: parsedTime,
        localTimestamp: zoned.localTimestamp,
        localOffset: zoned.offsetString,
        employeeLocalDate: zoned.isoDate,
        direction,
        classificationReason: `adjustment_add_punch:${adj.id}`,
        isDuplicate: false,
        isIgnored: false,
        syncDelaySeconds: 0,
      },
    });
  }

  // Assign each punch to the best matching schedule workDate (prev/same/next date check for overnight support)
  const punchesByDate = new Map<string, EffectivePunch[]>();

  for (const candidate of candidates) {
    let assignedDate = candidate.pinnedWorkDate ?? candidate.punch.employeeLocalDate;

    if (!candidate.pinnedWorkDate) {
      const localDate = candidate.punch.employeeLocalDate;
      const candidateDates = [addDaysToIsoDate(localDate, -1), localDate, addDaysToIsoDate(localDate, 1)];
      let bestScore = Number.POSITIVE_INFINITY;
      let matchedDate: string | null = null;

      for (const dateKey of candidateDates) {
        const sched = params.schedulesByDate.get(dateKey);
        if (!sched || sched.blocks.length === 0) continue;

        for (const block of sched.blocks) {
          const punchMs = candidate.punch.occurredAtUtc.getTime();
          if (punchMs < block.windowStartUtc.getTime() || punchMs > block.windowEndUtc.getTime()) {
            continue;
          }

          // Compute fit distance: inside active block = 0, otherwise closeness to start/end
          let dist = 0;
          if (punchMs < block.startUtc.getTime()) {
            dist = block.startUtc.getTime() - punchMs;
          } else if (punchMs > block.endUtc.getTime()) {
            dist = punchMs - block.endUtc.getTime();
          } else if (block.isOvernight && dateKey !== localDate) {
            // Inside overnight shift window spanning midnight -> prioritize overnight start date!
            dist = -1;
          }

          if (dist < bestScore) {
            bestScore = dist;
            matchedDate = dateKey;
          }
        }
      }

      if (matchedDate) {
        assignedDate = matchedDate;
      }
    }

    const bucket = punchesByDate.get(assignedDate) ?? [];
    bucket.push(candidate.punch);
    punchesByDate.set(assignedDate, bucket);
  }

  // Chronologically sort and classify unknown directions per workDate rule mode
  const ambiguousEventIdsByDate = new Map<string, string[]>();

  for (const [dateKey, bucket] of punchesByDate.entries()) {
    bucket.sort((a, b) => a.occurredAtUtc.getTime() - b.occurredAtUtc.getTime());
    const sched = params.schedulesByDate.get(dateKey);
    const mode: PunchClassificationMode = sched?.ruleSet.punchClassificationMode ?? 'hybrid';

    let alternatingIndex = 0;
    for (const punch of bucket) {
      if (punch.isDuplicate || punch.isIgnored) continue;

      if (punch.direction === 'unknown') {
        if (mode === 'respect_device_direction') {
          if (punch.sourceEventId) {
            const list = ambiguousEventIdsByDate.get(dateKey) ?? [];
            list.push(punch.sourceEventId);
            ambiguousEventIdsByDate.set(dateKey, list);
          }
          continue;
        }

        if (mode === 'scheduled_window') {
          const inferred = classifyByScheduledWindow(punch.occurredAtUtc, sched);
          punch.direction = inferred.direction;
          punch.classificationReason = inferred.reason;
        } else if (mode === 'alternating_pairs') {
          punch.direction = alternatingIndex % 2 === 0 ? 'in' : 'out';
          punch.classificationReason = `alternating_pair_index_${alternatingIndex}`;
          alternatingIndex += 1;
        } else {
          // hybrid: prefer scheduled_window if schedule blocks exist, else alternating pairs
          if (sched && sched.blocks.length > 0) {
            const inferred = classifyByScheduledWindow(punch.occurredAtUtc, sched);
            punch.direction = inferred.direction;
            punch.classificationReason = `hybrid_${inferred.reason}`;
          } else {
            punch.direction = alternatingIndex % 2 === 0 ? 'in' : 'out';
            punch.classificationReason = `hybrid_alternating_${alternatingIndex}`;
            alternatingIndex += 1;
          }
        }
      } else if (mode === 'alternating_pairs' && (punch.direction === 'in' || punch.direction === 'out')) {
        // Explicit reclassify overrides keep their direction; non-override respects pair sequence if configured
        if (!punch.classificationReason.startsWith('adjustment_')) {
          punch.direction = alternatingIndex % 2 === 0 ? 'in' : 'out';
          punch.classificationReason = `alternating_pair_index_${alternatingIndex}`;
        }
        alternatingIndex += 1;
      } else if (punch.direction === 'in' || punch.direction === 'out') {
        alternatingIndex += 1;
      }
    }
  }

  return {
    punchesByDate,
    appliedAdjustmentsByDate,
    ambiguousEventIdsByDate,
  };
}
