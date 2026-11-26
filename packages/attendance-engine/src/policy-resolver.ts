import type {
  AttendanceRuleSet,
  HolidayDefinition,
  RoundingMode,
  ScheduleBlockDefinition,
  ShiftType,
} from '@timeos/shared';
import {
  diffIsoDays,
  diffMinutesUtc,
  getDayOfWeekFromIsoDate,
  localDateTimeToUtc,
} from './timezone';
import type {
  EngineEmployeeProfile,
  ResolvedDailySchedule,
  ResolvedShiftBlock,
} from './types';

export function buildFallbackRuleSet(organizationId: string): AttendanceRuleSet {
  const epoch = new Date(0);
  return {
    id: '00000000-0000-4000-8000-000000000000',
    organizationId,
    name: 'Default Fixed Schedule (09:00-17:00)',
    code: 'SYSTEM_DEFAULT_FIXED',
    description: 'Built-in fallback policy when no custom organization rule set exists',
    scopeType: 'organization',
    branchId: null,
    departmentId: null,
    employeeId: null,
    shiftType: 'fixed',
    priority: 0,
    isDefault: true,
    isActive: true,
    effectiveFrom: null,
    effectiveTo: null,
    timezone: null,
    punchClassificationMode: 'hybrid',
    dedupWindowSeconds: 60,
    delayedSyncThresholdSeconds: 300,
    lateGraceMinutes: 15,
    earlyLeaveGraceMinutes: 10,
    graceDeductionMode: 'excess_only',
    roundingMode: 'none',
    roundingIntervalMinutes: 15,
    roundPunches: false,
    roundWorkMinutes: false,
    roundOvertimeMinutes: true,
    breakMode: 'unpaid_punched',
    autoDeductBreakMinutes: 0,
    autoDeductAfterMinutes: 360,
    halfDayThresholdMinutes: 240,
    minPresentMinutes: 60,
    overtimeEnabled: true,
    overtimeThresholdMinutes: 480,
    overtimeGraceMinutes: 15,
    holidayWorkAsOvertime: true,
    weeklyOffWorkAsOvertime: true,
    weeklyOffDays: [5, 6],
    scheduleBlocks: [
      {
        label: 'Regular Shift',
        startTime: '09:00',
        endTime: '17:00',
        isOvernight: false,
        targetMinutes: 480,
        preShiftWindowMinutes: 180,
        postShiftWindowMinutes: 240,
      },
    ],
    rotationAnchorDate: null,
    rotationCycle: [],
    holidays: [],
    createdBy: null,
    createdAt: epoch,
    updatedAt: epoch,
  };
}

function scopeRank(rule: AttendanceRuleSet): number {
  switch (rule.scopeType) {
    case 'employee':
      return 40;
    case 'department':
      return 30;
    case 'branch':
      return 20;
    case 'organization':
    default:
      return 10;
  }
}

export function resolveRuleSetForEmployeeDate(
  ruleSets: AttendanceRuleSet[],
  employee: EngineEmployeeProfile,
  workDate: string,
): AttendanceRuleSet {
  const candidates = ruleSets.filter((rule) => {
    if (!rule.isActive) return false;
    if (rule.organizationId !== employee.organizationId) return false;
    if (rule.effectiveFrom && workDate < rule.effectiveFrom) return false;
    if (rule.effectiveTo && workDate > rule.effectiveTo) return false;

    switch (rule.scopeType) {
      case 'employee':
        return rule.employeeId === employee.id;
      case 'department':
        return Boolean(employee.departmentId && rule.departmentId === employee.departmentId);
      case 'branch':
        return Boolean(employee.branchId && rule.branchId === employee.branchId);
      case 'organization':
        return true;
      default:
        return false;
    }
  });

  if (candidates.length === 0) {
    return buildFallbackRuleSet(employee.organizationId);
  }

  candidates.sort((a, b) => {
    const scopeDiff = scopeRank(b) - scopeRank(a);
    if (scopeDiff !== 0) return scopeDiff;
    const prioDiff = b.priority - a.priority;
    if (prioDiff !== 0) return prioDiff;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return candidates[0]!;
}

export function resolveHolidayForDate(
  ruleSets: AttendanceRuleSet[],
  primaryRule: AttendanceRuleSet,
  employee: EngineEmployeeProfile,
  workDate: string,
): HolidayDefinition | null {
  const allHolidays = [
    ...primaryRule.holidays,
    ...ruleSets
      .filter((r) => r.id !== primaryRule.id && r.isActive && r.organizationId === employee.organizationId)
      .flatMap((r) => r.holidays),
  ];

  const matching = allHolidays.filter((h) => {
    if (h.date !== workDate) return false;
    if (h.scope === 'employee') return h.employeeId === employee.id;
    if (h.scope === 'branch') return Boolean(employee.branchId && h.branchId === employee.branchId);
    return true; // national / company
  });

  if (matching.length === 0) return null;
  const scopePriority: Record<HolidayDefinition['scope'], number> = {
    employee: 4,
    branch: 3,
    company: 2,
    national: 1,
  };
  matching.sort((a, b) => scopePriority[b.scope] - scopePriority[a.scope]);
  return matching[0]!;
}

function buildResolvedBlock(
  workDate: string,
  timeZone: string,
  block: ScheduleBlockDefinition,
): ResolvedShiftBlock {
  const isOvernight =
    block.isOvernight || block.endTime <= block.startTime;

  const startConv = localDateTimeToUtc(workDate, block.startTime, timeZone);
  const endDate = isOvernight
    ? addDateByOne(workDate)
    : workDate;
  const endConv = localDateTimeToUtc(endDate, block.endTime, timeZone);

  const preMs = (block.preShiftWindowMinutes ?? 180) * 60_000;
  const postMs = (block.postShiftWindowMinutes ?? 240) * 60_000;

  let coreStartUtc: Date | null = null;
  let coreEndUtc: Date | null = null;
  if (block.coreStartTime) {
    coreStartUtc = localDateTimeToUtc(workDate, block.coreStartTime, timeZone).utcDate;
  }
  if (block.coreEndTime) {
    const coreEndDate =
      block.coreStartTime && block.coreEndTime <= block.coreStartTime
        ? addDateByOne(workDate)
        : workDate;
    coreEndUtc = localDateTimeToUtc(coreEndDate, block.coreEndTime, timeZone).utcDate;
  }

  const elapsedTarget = diffMinutesUtc(startConv.utcDate, endConv.utcDate);
  return {
    label: block.label,
    startUtc: startConv.utcDate,
    endUtc: endConv.utcDate,
    startLocal: startConv.resolvedLocalTimestamp,
    endLocal: endConv.resolvedLocalTimestamp,
    isOvernight,
    targetMinutes: block.targetMinutes ?? elapsedTarget,
    coreStartUtc,
    coreEndUtc,
    windowStartUtc: new Date(startConv.utcDate.getTime() - preMs),
    windowEndUtc: new Date(endConv.utcDate.getTime() + postMs),
  };
}

function addDateByOne(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + 1)).toISOString().slice(0, 10);
}

export function resolveDailySchedule(
  allRuleSets: AttendanceRuleSet[],
  primaryRule: AttendanceRuleSet,
  employee: EngineEmployeeProfile,
  workDate: string,
  employeeTimezone: string,
): ResolvedDailySchedule {
  const holiday = resolveHolidayForDate(allRuleSets, primaryRule, employee, workDate);
  const dayOfWeek = getDayOfWeekFromIsoDate(workDate);

  let effectiveShiftType: ShiftType = primaryRule.shiftType;
  let shiftLabel = primaryRule.name;
  let rawBlocks: ScheduleBlockDefinition[] = primaryRule.scheduleBlocks;
  let isWeeklyOff = primaryRule.weeklyOffDays.includes(dayOfWeek);

  if (
    primaryRule.shiftType === 'rotational' &&
    primaryRule.rotationAnchorDate &&
    primaryRule.rotationCycle.length > 0
  ) {
    const dayDelta = diffIsoDays(primaryRule.rotationAnchorDate, workDate);
    const cycleLen = primaryRule.rotationCycle.length;
    const cycleIdx = ((dayDelta % cycleLen) + cycleLen) % cycleLen;
    const cycleDay =
      primaryRule.rotationCycle.find((c) => c.dayIndex === cycleIdx) ??
      primaryRule.rotationCycle[cycleIdx];

    if (cycleDay) {
      shiftLabel = `${primaryRule.name} (${cycleDay.label})`;
      if (cycleDay.isOffDay) {
        isWeeklyOff = true;
        rawBlocks = [];
      } else {
        isWeeklyOff = false;
        rawBlocks = cycleDay.blocks.length > 0 ? cycleDay.blocks : primaryRule.scheduleBlocks;
        if (rawBlocks.some((b) => b.isOvernight || b.endTime <= b.startTime)) {
          effectiveShiftType = 'rotational';
        }
      }
    }
  }

  const blocks =
    isWeeklyOff || holiday !== null
      ? []
      : rawBlocks.map((block) => buildResolvedBlock(workDate, employeeTimezone, block));

  const scheduledMinutes =
    effectiveShiftType === 'flexible'
      ? blocks.reduce((acc, b) => acc + b.targetMinutes, 0)
      : blocks.reduce((acc, b) => acc + diffMinutesUtc(b.startUtc, b.endUtc), 0);

  return {
    workDate,
    employeeTimezone,
    ruleSet: primaryRule,
    shiftType: effectiveShiftType,
    shiftLabel,
    isHoliday: holiday !== null,
    holiday,
    isWeeklyOff: isWeeklyOff && holiday === null,
    blocks,
    scheduledMinutes,
    scheduledStartUtc: blocks.length > 0 ? blocks[0]!.startUtc : null,
    scheduledEndUtc: blocks.length > 0 ? blocks[blocks.length - 1]!.endUtc : null,
  };
}

export function roundMinutes(
  minutes: number,
  mode: RoundingMode,
  intervalMinutes: number,
): number {
  if (mode === 'none' || intervalMinutes <= 1 || minutes <= 0) {
    return Math.max(0, Math.round(minutes));
  }
  const ratio = minutes / intervalMinutes;
  switch (mode) {
    case 'nearest':
      return Math.round(ratio) * intervalMinutes;
    case 'floor':
      return Math.floor(ratio) * intervalMinutes;
    case 'ceil':
      return Math.ceil(ratio) * intervalMinutes;
    default:
      return Math.round(minutes);
  }
}

export function roundUtcDate(
  utcDate: Date,
  mode: RoundingMode,
  intervalMinutes: number,
): Date {
  if (mode === 'none' || intervalMinutes <= 1) {
    return utcDate;
  }
  const intervalMs = intervalMinutes * 60_000;
  const ratio = utcDate.getTime() / intervalMs;
  let rounded = ratio;
  if (mode === 'nearest') rounded = Math.round(ratio);
  else if (mode === 'floor') rounded = Math.floor(ratio);
  else if (mode === 'ceil') rounded = Math.ceil(ratio);
  return new Date(rounded * intervalMs);
}
