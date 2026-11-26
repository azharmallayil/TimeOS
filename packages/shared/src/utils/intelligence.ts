import {
  AI_PREDICTION_LABEL,
  type AiQueryIntent,
  type AttendanceTrendPoint,
  type BranchComparisonItem,
  type DocumentExpiryReminderItem,
  type IntelligenceAnomalyCategory,
  type IntelligenceSeverity,
  type ShiftRecommendationItem,
  type StaffingAnalyticsSummary,
} from '../types/phase8';
import { haversineDistanceMeters } from './geofence';

export interface IntelligenceEmployeeRow {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  branchId: string | null;
  branchName: string;
  isActive: boolean;
}

export interface IntelligenceBranchRow {
  id: string;
  name: string;
  code: string;
}

export interface IntelligenceDailySummaryRow {
  employeeId: string;
  branchId: string | null;
  workDate: string;
  status: string;
  overtimeMinutes: number;
  lateMinutes: number;
  netWorkMinutes: number;
  punchCount: number;
  shiftLabel: string | null;
  hasOpenException: boolean;
}

export interface IntelligenceMobileEventRow {
  id: string;
  employeeId: string;
  branchId: string | null;
  mobileDeviceId: string | null;
  occurredAtUtc: string;
  latitude: number | null;
  longitude: number | null;
  verificationStatus: string;
  locationName: string | null;
}

export interface IntelligenceDocumentRow {
  id: string;
  employeeId: string;
  documentType: string;
  title: string;
  expiresOn: string | null;
  status: string;
}

export interface IntelligenceRosterRow {
  branchId: string | null;
  rosterDate: string;
  shiftName: string;
  isOffDay: boolean;
}

export interface IntelligenceShiftTemplateRow {
  branchId: string | null;
  name: string;
  minStaffCount: number;
  isActive: boolean;
}

export interface DetectedInsightDraft {
  branchId: string | null;
  employeeId: string | null;
  category: IntelligenceAnomalyCategory;
  severity: IntelligenceSeverity;
  fingerprint: string;
  title: string;
  summary: string;
  recommendation: string;
  confidenceScore: number;
  evidenceJson: Record<string, unknown>;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function fullName(emp: IntelligenceEmployeeRow): string {
  return `${emp.firstName} ${emp.lastName}`.trim();
}

function normalizePhone(phone: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}

function normalizePersonName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectAttendanceAndPunchAnomalies(params: {
  employees: IntelligenceEmployeeRow[];
  summaries: IntelligenceDailySummaryRow[];
  periodStart: string;
  periodEnd: string;
  overtimeSpikeMinutesThreshold?: number;
  missedPunchThreshold?: number;
}): DetectedInsightDraft[] {
  const empMap = new Map(params.employees.map((e) => [e.id, e]));
  const otThreshold = params.overtimeSpikeMinutesThreshold ?? 240;
  const missedThreshold = params.missedPunchThreshold ?? 2;
  const drafts: DetectedInsightDraft[] = [];

  const byEmployee = new Map<string, IntelligenceDailySummaryRow[]>();
  for (const row of params.summaries) {
    const list = byEmployee.get(row.employeeId) ?? [];
    list.push(row);
    byEmployee.set(row.employeeId, list);
  }

  for (const [employeeId, rows] of byEmployee.entries()) {
    const emp = empMap.get(employeeId);
    if (!emp) continue;

    const absentRows = rows.filter((r) => r.status === 'absent');
    const lateRows = rows.filter((r) => r.status === 'late' || r.lateMinutes >= 20);
    if (absentRows.length >= 3 || (rows.length >= 4 && lateRows.length / rows.length >= 0.5)) {
      const severity: IntelligenceSeverity =
        absentRows.length >= 5 ? 'high' : absentRows.length >= 3 ? 'medium' : 'low';
      drafts.push({
        branchId: emp.branchId,
        employeeId: emp.id,
        category: 'attendance_anomaly',
        severity,
        fingerprint: `att_anomaly:${emp.id}:${params.periodStart}:${params.periodEnd}`,
        title: `Attendance anomaly detected for ${emp.employeeCode} (${fullName(emp)})`,
        summary: `${fullName(emp)} recorded ${absentRows.length} absences and ${lateRows.length} significant late arrivals across ${rows.length} evaluated workdays (${params.periodStart} to ${params.periodEnd}).`,
        recommendation:
          'Review shift assignment alignment, verify approved leave filings, and confirm terminal assignment with HR.',
        confidenceScore: roundTwo(Math.min(0.97, 0.72 + absentRows.length * 0.05)),
        evidenceJson: {
          employeeCode: emp.employeeCode,
          absentDays: absentRows.length,
          lateDays: lateRows.length,
          evaluatedDays: rows.length,
        },
      });
    }

    const missedRows = rows.filter(
      (r) =>
        r.status === 'incomplete' ||
        (r.punchCount > 0 && r.punchCount % 2 === 1 && !r.shiftLabel?.toLowerCase().includes('off')),
    );
    if (missedRows.length >= missedThreshold) {
      drafts.push({
        branchId: emp.branchId,
        employeeId: emp.id,
        category: 'repeated_missed_punch',
        severity: missedRows.length >= 4 ? 'high' : 'medium',
        fingerprint: `missed_punch:${emp.id}:${params.periodStart}:${params.periodEnd}`,
        title: `Repeated missed punches: ${emp.employeeCode} (${fullName(emp)})`,
        summary: `${fullName(emp)} has ${missedRows.length} unpaired/incomplete punch days between ${params.periodStart} and ${params.periodEnd}.`,
        recommendation:
          'Prompt employee to submit attendance adjustment requests and inspect biometric terminal scan quality.',
        confidenceScore: roundTwo(Math.min(0.98, 0.78 + missedRows.length * 0.04)),
        evidenceJson: {
          employeeCode: emp.employeeCode,
          missedDates: missedRows.map((r) => r.workDate).slice(0, 10),
          missedCount: missedRows.length,
        },
      });
    }

    const totalOt = rows.reduce((sum, r) => sum + r.overtimeMinutes, 0);
    const maxDailyOt = rows.reduce((max, r) => Math.max(max, r.overtimeMinutes), 0);
    if (maxDailyOt >= otThreshold || totalOt >= otThreshold * 4) {
      drafts.push({
        branchId: emp.branchId,
        employeeId: emp.id,
        category: 'unusual_overtime',
        severity: totalOt >= otThreshold * 6 ? 'high' : 'medium',
        fingerprint: `unusual_ot:${emp.id}:${params.periodStart}:${params.periodEnd}`,
        title: `Unusual overtime pattern: ${emp.employeeCode} (${fullName(emp)})`,
        summary: `${fullName(emp)} accumulated ${roundTwo(totalOt / 60)}h total overtime (peak ${roundTwo(maxDailyOt / 60)}h in a single day) vs ${roundTwo(otThreshold / 60)}h daily spike threshold.`,
        recommendation:
          'Audit overtime approvals and verify employees did not miss check-out punches causing extended sessions.',
        confidenceScore: 0.89,
        evidenceJson: {
          employeeCode: emp.employeeCode,
          totalOvertimeHours: roundTwo(totalOt / 60),
          maxDailyOvertimeHours: roundTwo(maxDailyOt / 60),
        },
      });
    }
  }

  return drafts;
}

export function detectDuplicateIdentities(params: {
  employees: IntelligenceEmployeeRow[];
  periodStart: string;
  periodEnd: string;
}): DetectedInsightDraft[] {
  const drafts: DetectedInsightDraft[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < params.employees.length; i += 1) {
    for (let j = i + 1; j < params.employees.length; j += 1) {
      const a = params.employees[i]!;
      const b = params.employees[j]!;
      if (a.id === b.id) continue;

      const reasons: string[] = [];
      if (a.email && b.email && a.email.trim().toLowerCase() === b.email.trim().toLowerCase()) {
        reasons.push(`identical email (${a.email.toLowerCase()})`);
      }
      const phoneA = normalizePhone(a.phone);
      const phoneB = normalizePhone(b.phone);
      if (phoneA && phoneB && phoneA === phoneB) {
        reasons.push(`matching phone suffix (${phoneA})`);
      }
      const nameA = normalizePersonName(a.firstName, a.lastName);
      const nameB = normalizePersonName(b.firstName, b.lastName);
      if (nameA.length >= 5 && nameA === nameB) {
        reasons.push(`identical normalized name (${nameA})`);
      }

      if (reasons.length === 0) continue;

      const pairKey = [a.id, b.id].sort().join(':');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      drafts.push({
        branchId: a.branchId ?? b.branchId,
        employeeId: a.id,
        category: 'duplicate_identity',
        severity: reasons.length >= 2 ? 'high' : 'medium',
        fingerprint: `dup_identity:${pairKey}`,
        title: `Potential duplicate profile: ${a.employeeCode} & ${b.employeeCode}`,
        summary: `Employees ${a.employeeCode} (${fullName(a)}) and ${b.employeeCode} (${fullName(b)}) share ${reasons.join(', ')}.`,
        recommendation:
          'Review both employee records manually in HR directory. TimeOS never merges profiles automatically.',
        confidenceScore: reasons.length >= 2 ? 0.94 : 0.78,
        evidenceJson: {
          employeeA: { id: a.id, code: a.employeeCode, name: fullName(a) },
          employeeB: { id: b.id, code: b.employeeCode, name: fullName(b) },
          reasons,
        },
      });
    }
  }

  return drafts;
}

export function detectSuspiciousLocationPatterns(params: {
  employees: IntelligenceEmployeeRow[];
  mobileEvents: IntelligenceMobileEventRow[];
  periodStart: string;
  periodEnd: string;
}): DetectedInsightDraft[] {
  const empMap = new Map(params.employees.map((e) => [e.id, e]));
  const drafts: DetectedInsightDraft[] = [];

  const byEmployee = new Map<string, IntelligenceMobileEventRow[]>();
  const byDevice = new Map<string, IntelligenceMobileEventRow[]>();

  for (const evt of params.mobileEvents) {
    const empList = byEmployee.get(evt.employeeId) ?? [];
    empList.push(evt);
    byEmployee.set(evt.employeeId, empList);

    if (evt.mobileDeviceId) {
      const devList = byDevice.get(evt.mobileDeviceId) ?? [];
      devList.push(evt);
      byDevice.set(evt.mobileDeviceId, devList);
    }
  }

  for (const [employeeId, events] of byEmployee.entries()) {
    const emp = empMap.get(employeeId);
    if (!emp) continue;

    const outsideOrInaccurate = events.filter(
      (e) => e.verificationStatus === 'outside-geofence' || e.verificationStatus === 'inaccurate-location',
    );
    if (outsideOrInaccurate.length >= 3) {
      drafts.push({
        branchId: emp.branchId,
        employeeId: emp.id,
        category: 'suspicious_location',
        severity: 'medium',
        fingerprint: `loc_geofence:${emp.id}:${params.periodStart}:${params.periodEnd}`,
        title: `Repeated off-site mobile punches: ${emp.employeeCode} (${fullName(emp)})`,
        summary: `${outsideOrInaccurate.length} mobile punches by ${fullName(emp)} landed outside authorized geofences or with degraded GPS accuracy.`,
        recommendation:
          'Verify authorized work site assignments and confirm GPS verification disclaimers with branch supervisors.',
        confidenceScore: 0.84,
        evidenceJson: {
          employeeCode: emp.employeeCode,
          flaggedCount: outsideOrInaccurate.length,
          totalMobileEvents: events.length,
        },
      });
    }

    const withCoords = events
      .filter((e) => e.latitude !== null && e.longitude !== null)
      .sort((a, b) => new Date(a.occurredAtUtc).getTime() - new Date(b.occurredAtUtc).getTime());

    for (let i = 1; i < withCoords.length; i += 1) {
      const prev = withCoords[i - 1]!;
      const curr = withCoords[i]!;
      const hoursApart =
        (new Date(curr.occurredAtUtc).getTime() - new Date(prev.occurredAtUtc).getTime()) /
        3_600_000;
      if (hoursApart <= 0 || hoursApart > 4) continue;

      const meters = haversineDistanceMeters(
        prev.latitude as number,
        prev.longitude as number,
        curr.latitude as number,
        curr.longitude as number,
      );
      const kmh = meters / 1000 / hoursApart;
      if (meters >= 10_000 && kmh > 250) {
        drafts.push({
          branchId: emp.branchId,
          employeeId: emp.id,
          category: 'suspicious_location',
          severity: 'high',
          fingerprint: `loc_velocity:${emp.id}:${curr.occurredAtUtc.slice(0, 10)}`,
          title: `Impossible mobile travel jump: ${emp.employeeCode} (${fullName(emp)})`,
          summary: `${roundTwo(meters / 1000)} km coordinate shift recorded within ${roundTwo(hoursApart * 60)} minutes (~${Math.round(kmh)} km/h).`,
          recommendation:
            'Inspect device session bindings and request manual verification; GPS proximity does not prove identity.',
          confidenceScore: 0.92,
          evidenceJson: {
            employeeCode: emp.employeeCode,
            distanceKm: roundTwo(meters / 1000),
            elapsedMinutes: roundTwo(hoursApart * 60),
            impliedSpeedKmh: Math.round(kmh),
          },
        });
        break;
      }
    }
  }

  for (const [deviceId, events] of byDevice.entries()) {
    const uniqueEmpIds = new Set(events.map((e) => e.employeeId).filter((id) => empMap.has(id)));
    if (uniqueEmpIds.size > 1) {
      const firstEmp = empMap.get([...uniqueEmpIds][0]!)!;
      drafts.push({
        branchId: firstEmp.branchId,
        employeeId: firstEmp.id,
        category: 'suspicious_location',
        severity: 'high',
        fingerprint: `loc_shared_device:${deviceId}:${params.periodStart}:${params.periodEnd}`,
        title: `Shared mobile device detected across ${uniqueEmpIds.size} employees`,
        summary: `Mobile device ${deviceId.slice(0, 8)}… submitted mobile punches for ${uniqueEmpIds.size} distinct employees (${[...uniqueEmpIds].map((id) => empMap.get(id)?.employeeCode).join(', ')}).`,
        recommendation:
          'Verify whether shared kiosk mode is intentional or revoke unauthorized mobile device bindings.',
        confidenceScore: 0.91,
        evidenceJson: {
          mobileDeviceId: deviceId,
          employeeCodes: [...uniqueEmpIds].map((id) => empMap.get(id)?.employeeCode),
        },
      });
    }
  }

  return drafts;
}

export function evaluateDocumentExpiryReminders(params: {
  employees: IntelligenceEmployeeRow[];
  documents: IntelligenceDocumentRow[];
  referenceDateIso: string;
  horizonDays?: number;
}): {
  reminders: DocumentExpiryReminderItem[];
  insights: DetectedInsightDraft[];
} {
  const empMap = new Map(params.employees.map((e) => [e.id, e]));
  const horizon = params.horizonDays ?? 60;
  const [ry, rm, rd] = params.referenceDateIso.split('-').map(Number);
  const refMs = Date.UTC(ry ?? 2026, (rm ?? 1) - 1, rd ?? 1);

  const reminders: DocumentExpiryReminderItem[] = [];
  const insights: DetectedInsightDraft[] = [];

  for (const doc of params.documents) {
    if (doc.status === 'archived' || !doc.expiresOn) continue;
    const emp = empMap.get(doc.employeeId);
    if (!emp) continue;

    const [ey, em, ed] = doc.expiresOn.split('-').map(Number);
    const expMs = Date.UTC(ey ?? 2026, (em ?? 1) - 1, ed ?? 1);
    const daysRemaining = Math.round((expMs - refMs) / 86_400_000);
    if (daysRemaining > horizon) continue;

    const urgency: DocumentExpiryReminderItem['urgency'] =
      daysRemaining < 0
        ? 'expired'
        : daysRemaining <= 7
          ? 'critical_7d'
          : daysRemaining <= 30
            ? 'warning_30d'
            : 'upcoming_60d';

    reminders.push({
      documentId: doc.id,
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      employeeName: fullName(emp),
      branchId: emp.branchId,
      branchName: emp.branchName,
      documentType: doc.documentType,
      title: doc.title,
      expiresOn: doc.expiresOn,
      daysRemaining,
      urgency,
    });

    if (daysRemaining <= 30) {
      const severity: IntelligenceSeverity =
        daysRemaining < 0 ? 'critical' : daysRemaining <= 7 ? 'high' : 'medium';
      insights.push({
        branchId: emp.branchId,
        employeeId: emp.id,
        category: 'document_expiry',
        severity,
        fingerprint: `doc_expiry:${doc.id}`,
        title: `${daysRemaining < 0 ? 'Expired' : 'Expiring'} document: ${doc.title} (${emp.employeeCode})`,
        summary: `${doc.documentType} "${doc.title}" for ${fullName(emp)} (${emp.employeeCode}) ${
          daysRemaining < 0
            ? `expired ${Math.abs(daysRemaining)} day(s) ago on ${doc.expiresOn}.`
            : `expires in ${daysRemaining} day(s) on ${doc.expiresOn}.`
        }`,
        recommendation:
          'Notify the employee and HR administrator to renew and upload updated verification documents.',
        confidenceScore: 1,
        evidenceJson: {
          documentId: doc.id,
          documentType: doc.documentType,
          expiresOn: doc.expiresOn,
          daysRemaining,
        },
      });
    }
  }

  reminders.sort((a, b) => a.daysRemaining - b.daysRemaining);
  return { reminders, insights };
}

export function computeWorkforceAnalytics(params: {
  branches: IntelligenceBranchRow[];
  employees: IntelligenceEmployeeRow[];
  summaries: IntelligenceDailySummaryRow[];
  rosterEntries: IntelligenceRosterRow[];
  shiftTemplates: IntelligenceShiftTemplateRow[];
  approvedOvertimeHoursTotal: number;
  openExceptionsCount: number;
  expiringDocumentsCount: number;
  periodStart: string;
  periodEnd: string;
  dataScopeLabel: string;
}): {
  staffing: StaffingAnalyticsSummary;
  branchComparisons: BranchComparisonItem[];
  trends: AttendanceTrendPoint[];
  shiftRecommendations: ShiftRecommendationItem[];
} {
  const activeEmployees = params.employees.filter((e) => e.isActive);
  const empById = new Map(params.employees.map((e) => [e.id, e]));

  const branchAgg = new Map<
    string,
    {
      branchId: string;
      branchName: string;
      branchCode: string;
      activeEmployees: number;
      scheduledDays: number;
      presentDays: number;
      absentDays: number;
      lateCount: number;
      missedPunchCount: number;
      overtimeMinutes: number;
    }
  >();

  for (const branch of params.branches) {
    branchAgg.set(branch.id, {
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
      activeEmployees: activeEmployees.filter((e) => e.branchId === branch.id).length,
      scheduledDays: 0,
      presentDays: 0,
      absentDays: 0,
      lateCount: 0,
      missedPunchCount: 0,
      overtimeMinutes: 0,
    });
  }

  const trendAgg = new Map<
    string,
    {
      presentCount: number;
      absentCount: number;
      lateCount: number;
      missedPunchCount: number;
      overtimeMinutes: number;
      evaluatedCount: number;
    }
  >();

  const shiftDistribution: Record<string, number> = {};
  let totalOtMinutes = 0;

  for (const s of params.summaries) {
    const resolvedBranchId = s.branchId ?? empById.get(s.employeeId)?.branchId ?? null;
    const isWorkingDay = s.status !== 'holiday' && s.status !== 'weekend';
    const isPresent =
      s.status === 'present' ||
      s.status === 'late' ||
      s.status === 'early_leave' ||
      s.status === 'half_day';
    const isMissed = s.status === 'incomplete' || (s.punchCount > 0 && s.punchCount % 2 === 1);

    if (s.shiftLabel) {
      shiftDistribution[s.shiftLabel] = (shiftDistribution[s.shiftLabel] ?? 0) + 1;
    }
    totalOtMinutes += s.overtimeMinutes;

    if (resolvedBranchId) {
      const b = branchAgg.get(resolvedBranchId);
      if (b) {
        if (isWorkingDay) b.scheduledDays += 1;
        if (isPresent) b.presentDays += 1;
        if (s.status === 'absent') b.absentDays += 1;
        if (s.status === 'late' || s.lateMinutes > 0) b.lateCount += 1;
        if (isMissed) b.missedPunchCount += 1;
        b.overtimeMinutes += s.overtimeMinutes;
      }
    }

    const t = trendAgg.get(s.workDate) ?? {
      presentCount: 0,
      absentCount: 0,
      lateCount: 0,
      missedPunchCount: 0,
      overtimeMinutes: 0,
      evaluatedCount: 0,
    };
    if (isWorkingDay) t.evaluatedCount += 1;
    if (isPresent) t.presentCount += 1;
    if (s.status === 'absent') t.absentCount += 1;
    if (s.status === 'late' || s.lateMinutes > 0) t.lateCount += 1;
    if (isMissed) t.missedPunchCount += 1;
    t.overtimeMinutes += s.overtimeMinutes;
    trendAgg.set(s.workDate, t);
  }

  const branchComparisons: BranchComparisonItem[] = [...branchAgg.values()]
    .map((b) => {
      const denom = Math.max(b.scheduledDays, b.presentDays + b.absentDays, 1);
      return {
        branchId: b.branchId,
        branchName: b.branchName,
        branchCode: b.branchCode,
        activeEmployees: b.activeEmployees,
        scheduledDays: b.scheduledDays,
        presentDays: b.presentDays,
        absentDays: b.absentDays,
        lateCount: b.lateCount,
        missedPunchCount: b.missedPunchCount,
        overtimeHours: roundTwo(b.overtimeMinutes / 60),
        attendanceRatePct: roundTwo((b.presentDays / denom) * 100),
        absenteeismRatePct: roundTwo((b.absentDays / denom) * 100),
      };
    })
    .sort((a, b) => b.absenteeismRatePct - a.absenteeismRatePct);

  const trends: AttendanceTrendPoint[] = [...trendAgg.entries()]
    .sort(([d1], [d2]) => d1.localeCompare(d2))
    .map(([date, t]) => {
      const denom = Math.max(t.evaluatedCount, t.presentCount + t.absentCount, 1);
      return {
        date,
        presentCount: t.presentCount,
        absentCount: t.absentCount,
        lateCount: t.lateCount,
        missedPunchCount: t.missedPunchCount,
        overtimeHours: roundTwo(t.overtimeMinutes / 60),
        attendanceRatePct: roundTwo((t.presentCount / denom) * 100),
      };
    });

  const nonOffRoster = params.rosterEntries.filter((r) => !r.isOffDay);
  const scheduledEmployeeDays =
    nonOffRoster.length > 0
      ? nonOffRoster.length
      : branchComparisons.reduce((acc, b) => acc + b.scheduledDays, 0);
  const coveredEmployeeDays = branchComparisons.reduce((acc, b) => acc + b.presentDays, 0);

  const staffing: StaffingAnalyticsSummary = {
    totalActiveEmployees: activeEmployees.length,
    scheduledEmployeeDays,
    coveredEmployeeDays,
    staffingCoveragePct:
      scheduledEmployeeDays > 0
        ? roundTwo(Math.min(100, (coveredEmployeeDays / scheduledEmployeeDays) * 100))
        : 0,
    totalOvertimeHours: roundTwo(totalOtMinutes / 60),
    totalApprovedOvertimeHours: roundTwo(params.approvedOvertimeHoursTotal),
    openExceptionsCount: params.openExceptionsCount,
    expiringDocumentsCount: params.expiringDocumentsCount,
    shiftDistribution,
  };

  const shiftRecommendations: ShiftRecommendationItem[] = [];
  for (const branch of branchComparisons) {
    const branchTemplates = params.shiftTemplates.filter(
      (st) => st.isActive && (st.branchId === branch.branchId || st.branchId === null),
    );
    const topTemplate = branchTemplates[0];
    if (branch.absenteeismRatePct >= 15 || branch.absentDays >= 3) {
      shiftRecommendations.push({
        branchId: branch.branchId,
        branchName: branch.branchName,
        recommendedAction: 'Add rotational stand-by float coverage',
        targetShiftName: topTemplate?.name ?? 'Primary Operational Shift',
        rationale: `${branch.branchName} recorded ${branch.absenteeismRatePct}% absenteeism (${branch.absentDays} absent workdays) and ${branch.lateCount} late arrivals.`,
        estimatedGapCount: Math.max(1, Math.ceil(branch.absentDays / 3)),
        isPrediction: true,
        label: AI_PREDICTION_LABEL,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        dataScopeLabel: params.dataScopeLabel,
      });
    } else if (branch.overtimeHours >= 20) {
      shiftRecommendations.push({
        branchId: branch.branchId,
        branchName: branch.branchName,
        recommendedAction: 'Rebalance peak shift load to cut overtime dependency',
        targetShiftName: topTemplate?.name ?? 'Balanced Split Shift',
        rationale: `${branch.branchName} accumulated ${branch.overtimeHours}h overtime during the period.`,
        estimatedGapCount: Math.max(1, Math.round(branch.overtimeHours / 16)),
        isPrediction: true,
        label: AI_PREDICTION_LABEL,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        dataScopeLabel: params.dataScopeLabel,
      });
    }
  }

  return {
    staffing,
    branchComparisons,
    trends,
    shiftRecommendations,
  };
}

export function parseWorkforceQuestionIntent(question: string): {
  intent: AiQueryIntent;
  overtimeHoursThreshold: number;
} {
  const q = question.toLowerCase();

  const hoursMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)/i);
  const overtimeHoursThreshold = hoursMatch ? Number(hoursMatch[1]) : 20;

  if (
    (q.includes('highest') || q.includes('most') || q.includes('worst') || q.includes('top')) &&
    (q.includes('absent') || q.includes('absenteeism')) &&
    q.includes('branch')
  ) {
    return { intent: 'highest_absenteeism_branch', overtimeHoursThreshold };
  }

  if (q.includes('overtime') || q.includes('approved ot')) {
    return { intent: 'approved_overtime_threshold', overtimeHoursThreshold };
  }

  if (q.includes('missed punch') || q.includes('missed punches') || q.includes('incomplete punch')) {
    return { intent: 'repeated_missed_punches', overtimeHoursThreshold };
  }

  if (q.includes('compare') && q.includes('branch')) {
    return { intent: 'compare_branches', overtimeHoursThreshold };
  }

  if (
    q.includes('expir') ||
    q.includes('document') ||
    q.includes('iqama') ||
    q.includes('passport')
  ) {
    return { intent: 'expiring_documents', overtimeHoursThreshold };
  }

  if (q.includes('recommend') || q.includes('shift')) {
    return { intent: 'shift_recommendations', overtimeHoursThreshold };
  }

  if (q.includes('anomal') || q.includes('suspicious') || q.includes('duplicate')) {
    return { intent: 'attendance_anomalies', overtimeHoursThreshold };
  }

  if (q.includes('staff') || q.includes('coverage') || q.includes('headcount')) {
    return { intent: 'staffing_overview', overtimeHoursThreshold };
  }

  return { intent: 'general_summary', overtimeHoursThreshold };
}
