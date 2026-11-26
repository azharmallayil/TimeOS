import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock, Layers, Plus, Repeat, Trash2, Users } from 'lucide-react';
import type {
  AttendanceRuleSet,
  Employee,
  RosterConflictRecord,
  RosterEntryRecord,
  RosterHistoryRecord,
  RoundingMode,
  RuleScopeType,
  ShiftPatternRecord,
  ShiftSwapRequestRecord,
  ShiftTemplateRecord,
  ShiftType,
} from '@timeos/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  GlassModal,
  GlassPanel,
  Input,
  Label,
  LoadingState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

const shiftCapabilities: Array<{ type: ShiftType; name: string; detail: string }> = [
  { type: 'fixed', name: 'Fixed Shifts', detail: 'Standard fixed start/end with configurable grace periods' },
  { type: 'flexible', name: 'Flexible Shifts', detail: 'Core hours and target daily duration tracking' },
  { type: 'rotational', name: 'Rotational & Overnight', detail: 'Cross-midnight rules and repeating rotation cycles' },
  { type: 'split', name: 'Split & Multiple Shifts', detail: 'Multi-segment work windows within a single workday' },
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days))
    .toISOString()
    .slice(0, 10);
}

function swapStatusVariant(
  status: ShiftSwapRequestRecord['status'],
): 'amber' | 'teal' | 'emerald' | 'red' | 'outline' {
  switch (status) {
    case 'approved':
      return 'emerald';
    case 'pending_manager':
      return 'teal';
    case 'pending_peer':
      return 'amber';
    case 'rejected':
      return 'red';
    default:
      return 'outline';
  }
}

export function ShiftsPage() {
  const { accessToken, authContext, branches, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canRead = hasPermission('attendance.read');
  const canManage = hasPermission('attendance.approve') || hasPermission('employees.manage');
  const canReadEmployees = hasPermission('employees.read');
  const selfEmployeeId = authContext?.activeMembership?.employeeId ?? null;

  const [ruleSets, setRuleSets] = useState<AttendanceRuleSet[]>([]);
  const [templates, setTemplates] = useState<ShiftTemplateRecord[]>([]);
  const [patterns, setPatterns] = useState<ShiftPatternRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [rosterEntries, setRosterEntries] = useState<RosterEntryRecord[]>([]);
  const [conflicts, setConflicts] = useState<RosterConflictRecord[]>([]);
  const [history, setHistory] = useState<RosterHistoryRecord[]>([]);
  const [swaps, setSwaps] = useState<ShiftSwapRequestRecord[]>([]);

  const [rosterStart, setRosterStart] = useState(() => todayIso());
  const [rosterEnd, setRosterEnd] = useState(() => addDaysIso(todayIso(), 6));

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Rule Set Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [scopeType, setScopeType] = useState<RuleScopeType>('organization');
  const [branchId, setBranchId] = useState('');
  const [shiftType, setShiftType] = useState<ShiftType>('fixed');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [isOvernight, setIsOvernight] = useState(false);
  const [lateGrace, setLateGrace] = useState('15');
  const [earlyGrace, setEarlyGrace] = useState('10');
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('none');
  const [saving, setSaving] = useState(false);

  // Shift Template Modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCode, setTplCode] = useState('');
  const [tplType, setTplType] = useState<ShiftType>('fixed');
  const [tplStart, setTplStart] = useState('09:00');
  const [tplEnd, setTplEnd] = useState('17:00');
  const [tplOvernight, setTplOvernight] = useState(false);
  const [tplMinStaff, setTplMinStaff] = useState('1');
  const [tplMinRest, setTplMinRest] = useState('10');
  const [tplColor, setTplColor] = useState('#10b981');

  // Bulk Assign Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [bulkTemplateId, setBulkTemplateId] = useState('');
  const [bulkPatternId, setBulkPatternId] = useState('');
  const [bulkOffDay, setBulkOffDay] = useState(false);
  const [bulkStart, setBulkStart] = useState(() => todayIso());
  const [bulkEnd, setBulkEnd] = useState(() => addDaysIso(todayIso(), 6));

  // Shift Pattern Modal
  const [patternModalOpen, setPatternModalOpen] = useState(false);
  const [patternName, setPatternName] = useState('');
  const [patternCode, setPatternCode] = useState('');
  const [patternAnchor, setPatternAnchor] = useState(() => todayIso());
  const [patternDays, setPatternDays] = useState('7');
  const [patternWorkDays, setPatternWorkDays] = useState('5');
  const [patternTemplateId, setPatternTemplateId] = useState('');

  // Shift Swap Modal
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [swapRequesterRosterId, setSwapRequesterRosterId] = useState('');
  const [swapTargetRosterId, setSwapTargetRosterId] = useState('');
  const [swapReason, setSwapReason] = useState('');

  const loadAll = useCallback(async () => {
    if (!accessToken || !orgId || !canRead) {
      setRuleSets([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const branchFilter = selectedBranchId !== 'all' ? selectedBranchId : undefined;
      const [rules, tplList, patList, rosterData, swapList, empRes] = await Promise.all([
        timeosApi.listAttendanceRuleSets(accessToken, orgId),
        timeosApi.listShiftTemplates(accessToken, orgId),
        timeosApi.listShiftPatterns(accessToken, orgId),
        timeosApi.getRosterGrid(accessToken, orgId, {
          startDate: rosterStart,
          endDate: rosterEnd,
          branchId: branchFilter,
        }),
        timeosApi.listShiftSwaps(accessToken, orgId),
        canReadEmployees
          ? timeosApi.listEmployees(accessToken, orgId, { branchId: branchFilter, limit: 100 })
          : Promise.resolve({ items: [], total: 0, page: 1, limit: 100 }),
      ]);
      setRuleSets(rules);
      setTemplates(tplList);
      setPatterns(patList);
      setRosterEntries(rosterData?.entries ?? []);
      setConflicts(rosterData?.conflicts ?? []);
      setHistory(rosterData?.history ?? []);
      setSwaps(swapList);
      setEmployees(empRes?.items ?? []);
      if (tplList[0] && !bulkTemplateId) setBulkTemplateId(tplList[0].id);
      if (tplList[0] && !patternTemplateId) setPatternTemplateId(tplList[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load shift & roster data');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    bulkTemplateId,
    canRead,
    canReadEmployees,
    orgId,
    patternTemplateId,
    rosterEnd,
    rosterStart,
    selectedBranchId,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateRuleSet = async () => {
    if (!accessToken || !orgId || !canManage) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const targetBranch =
        scopeType === 'branch'
          ? branchId || (selectedBranchId !== 'all' ? selectedBranchId : branches[0]?.id ?? '')
          : undefined;

      await timeosApi.createAttendanceRuleSet(accessToken, orgId, {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        scopeType,
        branchId: scopeType === 'branch' ? targetBranch || null : null,
        shiftType,
        priority: scopeType === 'branch' ? 200 : 100,
        isDefault: scopeType === 'organization' && ruleSets.length === 0,
        isActive: true,
        punchClassificationMode: 'hybrid',
        dedupWindowSeconds: 60,
        delayedSyncThresholdSeconds: 300,
        lateGraceMinutes: Number(lateGrace) || 0,
        earlyLeaveGraceMinutes: Number(earlyGrace) || 0,
        graceDeductionMode: 'excess_only',
        roundingMode,
        roundingIntervalMinutes: roundingMode === 'none' ? 1 : 15,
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
        rotationAnchorDate: null,
        rotationCycle: [],
        holidays: [],
        scheduleBlocks: [
          {
            label: shiftType === 'overnight' ? 'Night Shift' : 'Primary Shift',
            startTime,
            endTime,
            isOvernight,
            preShiftWindowMinutes: 60,
            postShiftWindowMinutes: 60,
          },
        ],
      });
      setModalOpen(false);
      setName('');
      setCode('');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create rule set');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRuleSet = async (id: string) => {
    if (!accessToken || !orgId || !canManage) return;
    try {
      await timeosApi.deleteAttendanceRuleSet(accessToken, orgId, id);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete rule set');
    }
  };

  const handleCreateTemplate = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await timeosApi.createShiftTemplate(accessToken, orgId, {
        name: tplName.trim(),
        code: tplCode.trim().toUpperCase(),
        shiftType: tplType,
        colorHex: tplColor,
        startTime: tplStart,
        endTime: tplEnd,
        isOvernight: tplOvernight,
        breakMinutes: 0,
        paidBreak: false,
        graceLateMinutes: 15,
        graceEarlyMinutes: 10,
        scheduleBlocks: [],
        minStaffCount: Number(tplMinStaff) || 0,
        minRestHoursBefore: Number(tplMinRest) || 8,
      });
      setTplModalOpen(false);
      setTplName('');
      setTplCode('');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create shift template');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePattern = async () => {
    if (!accessToken || !orgId) return;
    const cycle = Math.max(1, Math.min(90, Number(patternDays) || 7));
    const work = Math.max(1, Math.min(cycle, Number(patternWorkDays) || 5));
    const entries = Array.from({ length: cycle }, (_, dayIndex) => {
      const isOffDay = dayIndex >= work;
      return {
        dayIndex,
        isOffDay,
        shiftTemplateId: isOffDay ? null : patternTemplateId || null,
        label: isOffDay ? 'OFF' : 'WORK',
      };
    });

    setSaving(true);
    setErrorMsg(null);
    try {
      await timeosApi.createShiftPattern(accessToken, orgId, {
        name: patternName.trim(),
        code: patternCode.trim().toUpperCase(),
        anchorDate: patternAnchor,
        cycleDays: cycle,
        patternEntries: entries,
      });
      setPatternModalOpen(false);
      setPatternName('');
      setPatternCode('');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create rotation pattern');
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAssign = async () => {
    if (!accessToken || !orgId || selectedEmpIds.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const result = await timeosApi.bulkAssignRoster(accessToken, orgId, {
        employeeIds: selectedEmpIds,
        startDate: bulkStart,
        endDate: bulkEnd,
        shiftTemplateId: !bulkOffDay && !bulkPatternId ? bulkTemplateId || undefined : undefined,
        shiftPatternId: !bulkOffDay && bulkPatternId ? bulkPatternId : undefined,
        isOffDay: bulkOffDay,
      });
      setBulkModalOpen(false);
      setConflicts(result.conflicts);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk roster assignment failed');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSwap = async () => {
    if (!accessToken || !orgId) return;
    const reqEntry = rosterEntries.find((r) => r.id === swapRequesterRosterId);
    const tgtEntry = rosterEntries.find((r) => r.id === swapTargetRosterId);
    if (!reqEntry || !tgtEntry) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      await timeosApi.createShiftSwap(accessToken, orgId, {
        requesterEmployeeId: reqEntry.employeeId,
        requesterRosterId: reqEntry.id,
        targetEmployeeId: tgtEntry.employeeId,
        targetRosterId: tgtEntry.id,
        reason: swapReason.trim(),
      });
      setSwapModalOpen(false);
      setSwapReason('');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create swap request');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSwap = async (
    swapId: string,
    action: 'peer_accept' | 'peer_reject' | 'manager_approve' | 'manager_reject' | 'cancel',
  ) => {
    if (!accessToken || !orgId) return;
    try {
      await timeosApi.reviewShiftSwap(accessToken, orgId, swapId, { action });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update shift swap');
    }
  };

  return (
    <div>
      <PageHeader
        title="Shifts & Workforce Roster"
        description="Configure fixed, flexible, rotational, overnight, and split shift policies, assign weekly/monthly rosters, and resolve swaps."
        phaseBadge="Phase 5 · Templates, Roster & Swaps"
        actions={
          canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setTplModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Shift Template
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setPatternModalOpen(true)}>
                <Repeat className="h-4 w-4" aria-hidden="true" />
                Rotation Pattern
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setBulkModalOpen(true)}>
                <Users className="h-4 w-4" aria-hidden="true" />
                Bulk Assign
              </Button>
              <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
                <Layers className="h-4 w-4" aria-hidden="true" />
                Rule Policy
              </Button>
            </div>
          ) : null
        }
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadAll()} />}

      <Tabs defaultValue="roster">
        <TabsList>
          <TabsTrigger value="roster">
            Weekly &amp; Monthly Roster ({rosterEntries.length})
          </TabsTrigger>
          <TabsTrigger value="swaps">Shift Swaps ({swaps.length})</TabsTrigger>
          <TabsTrigger value="templates">Rule Engine Policies ({ruleSets.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="roster">
          <div className="space-y-4">
            <GlassPanel
              title="Roster Window & Shift Templates"
              description="Switch between weekly and monthly crew views, inspect staffing alerts, and review immutable roster history."
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <Label htmlFor="roster-start">Start Date</Label>
                    <Input
                      id="roster-start"
                      type="date"
                      value={rosterStart}
                      onChange={(e) => setRosterStart(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="roster-end">End Date</Label>
                    <Input
                      id="roster-end"
                      type="date"
                      value={rosterEnd}
                      onChange={(e) => setRosterEnd(e.target.value)}
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const start = todayIso();
                      setRosterStart(start);
                      setRosterEnd(addDaysIso(start, 6));
                    }}
                  >
                    7-Day Week
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const start = `${todayIso().slice(0, 7)}-01`;
                      setRosterStart(start);
                      setRosterEnd(addDaysIso(start, 29));
                    }}
                  >
                    30-Day Month
                  </Button>
                </div>

                {templates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {templates.map((tpl) => (
                      <span
                        key={tpl.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/75 px-2.5 py-1 text-[11px] font-medium dark:border-white/10 dark:bg-slate-900/60"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tpl.colorHex }}
                        />
                        {tpl.name} ({tpl.startTime}–{tpl.endTime})
                        {tpl.isOvernight && <Badge variant="teal">Overnight</Badge>}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {conflicts.length > 0 && (
                <div className="mt-4 space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    {conflicts.length} Roster Conflict{conflicts.length > 1 ? 's' : ''} Detected
                  </div>
                  <div className="space-y-1 text-xs">
                    {conflicts.slice(0, 8).map((c, idx) => (
                      <div key={`${c.type}-${c.rosterDate}-${idx}`} className="flex items-center gap-2">
                        <Badge variant={c.severity === 'critical' ? 'red' : 'amber'}>
                          {c.type}
                        </Badge>
                        <span className="font-mono text-[11px]">{c.rosterDate}</span>
                        <span>{c.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4">
                {loading ? (
                  <LoadingState label="Loading shift roster calendar..." />
                ) : rosterEntries.length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock className="h-5 w-5" />}
                    title="No shifts scheduled in this window"
                    description="Create a Shift Template and use Bulk Assign to populate this weekly or monthly crew grid."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {rosterEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-slate-200/80 bg-white/70 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/60"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {entry.employeeName ?? entry.employeeCode ?? entry.employeeId.slice(0, 8)}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {entry.rosterDate}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge variant={entry.isOffDay ? 'outline' : 'emerald'}>
                            {entry.isOffDay ? 'Off Day' : entry.shiftName}
                          </Badge>
                          {!entry.isOffDay && entry.startTime && entry.endTime && (
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {entry.startTime}–{entry.endTime}
                            </span>
                          )}
                          {entry.isOvernight && <Badge variant="teal">Overnight</Badge>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>

            {patterns.length > 0 && (
              <GlassPanel title="Rotational Shift Patterns" description="Repeating N-day cycles for automated bulk scheduling.">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {patterns.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{p.name}</span>
                        <Badge variant="teal">{p.cycleDays}-day cycle</Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        {p.code} · Anchor: {p.anchorDate}
                      </p>
                    </div>
                  ))}
                </div>
              </GlassPanel>
            )}

            {history.length > 0 && (
              <GlassPanel title="Immutable Roster Audit History" description="Append-only record of assignments, pattern runs, and approved swaps.">
                <div className="space-y-1.5 text-xs">
                  {history.slice(0, 10).map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/60 bg-white/50 px-3 py-1.5 dark:border-white/[0.06] dark:bg-slate-900/40"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{h.action}</Badge>
                        <span className="font-mono text-[11px]">{h.rosterDate}</span>
                        {h.notes && <span className="text-slate-500">{h.notes}</span>}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </GlassPanel>
            )}
          </div>
        </TabsContent>

        <TabsContent value="swaps">
          <GlassPanel
            title="Shift Swap Requests"
            description="Peer-to-peer shift trades requiring peer acceptance and manager approval."
          >
            <div className="mb-3 flex justify-end">
              <Button
                variant="primary"
                size="sm"
                disabled={rosterEntries.length < 2}
                onClick={() => {
                  const mine = rosterEntries.find((r) => !selfEmployeeId || r.employeeId === selfEmployeeId);
                  const peer = rosterEntries.find((r) => mine && r.employeeId !== mine.employeeId);
                  if (mine) setSwapRequesterRosterId(mine.id);
                  if (peer) setSwapTargetRosterId(peer.id);
                  setSwapModalOpen(true);
                }}
              >
                <Repeat className="h-4 w-4" aria-hidden="true" />
                Request Shift Swap
              </Button>
            </div>

            {swaps.length === 0 ? (
              <EmptyState
                icon={<Repeat className="h-5 w-5" />}
                title="No shift swap requests yet"
                description="Schedule shifts for at least two employees to initiate a peer shift swap."
              />
            ) : (
              <div className="space-y-2.5">
                {swaps.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant={swapStatusVariant(s.status)}>{s.status}</Badge>
                        <span className="font-semibold">
                          {s.requesterEmployeeName ?? s.requesterEmployeeId.slice(0, 8)} ({s.requesterDate}) ⇄{' '}
                          {s.targetEmployeeName ?? s.targetEmployeeId.slice(0, 8)} ({s.targetDate})
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{s.reason}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {s.status === 'pending_peer' &&
                        (!selfEmployeeId || selfEmployeeId === s.targetEmployeeId) && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => void handleReviewSwap(s.id, 'peer_accept')}
                            >
                              Peer Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleReviewSwap(s.id, 'peer_reject')}
                            >
                              Decline
                            </Button>
                          </>
                        )}
                      {s.status === 'pending_manager' && canManage && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => void handleReviewSwap(s.id, 'manager_approve')}
                          >
                            Approve Swap
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleReviewSwap(s.id, 'manager_reject')}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                      {(s.status === 'pending_peer' || s.status === 'pending_manager') &&
                        (!selfEmployeeId || selfEmployeeId === s.requesterEmployeeId) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleReviewSwap(s.id, 'cancel')}
                          >
                            Cancel
                          </Button>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassPanel>
        </TabsContent>

        <TabsContent value="templates">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <GlassPanel
              className="lg:col-span-7"
              title="Configured Shift & Attendance Rule Sets"
              description="Active organization, branch, and employee policies evaluated by the attendance calculation engine."
            >
              {loading ? (
                <LoadingState label="Loading rule policies..." />
              ) : ruleSets.length === 0 ? (
                <EmptyState
                  icon={<Layers className="h-5 w-5" />}
                  title="No custom rule sets created"
                  description="When no custom rule set is defined, the engine uses the deterministic 09:00–17:00 fallback policy."
                />
              ) : (
                <div className="space-y-3">
                  {ruleSets.map((rule) => (
                    <div
                      key={rule.id}
                      className="rounded-xl border border-slate-200/75 bg-white/60 p-3.5 dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {rule.name}
                            </span>
                            <Badge variant="emerald">{rule.shiftType}</Badge>
                            <Badge variant="outline">{rule.scopeType}</Badge>
                            {rule.isDefault && <Badge variant="teal">Default</Badge>}
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-slate-500">
                            {rule.code} · Grace IN {rule.lateGraceMinutes}m / OUT{' '}
                            {rule.earlyLeaveGraceMinutes}m · Rounding {rule.roundingMode} (
                            {rule.roundingIntervalMinutes}m)
                          </p>
                          {rule.scheduleBlocks.length > 0 && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                              Blocks:{' '}
                              {rule.scheduleBlocks
                                .map((b) => `${b.label} (${b.startTime}–${b.endTime})`)
                                .join(', ')}
                            </p>
                          )}
                        </div>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${rule.name}`}
                            onClick={() => void handleDeleteRuleSet(rule.id)}
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-5"
              title="Supported Rule Engine Shift Models"
              description="All six rule engine models active in @timeos/attendance-engine."
            >
              <ul className="space-y-2.5">
                {shiftCapabilities.map((item) => (
                  <li
                    key={item.name}
                    className="rounded-xl border border-slate-200/75 bg-white/60 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-slate-900/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      <Badge variant="emerald">Active</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
                  </li>
                ))}
              </ul>
            </GlassPanel>
          </div>
        </TabsContent>
      </Tabs>

      {/* Create Rule Set Modal */}
      <GlassModal
        open={modalOpen}
        onOpenChange={(open) => {
          if (!open) setModalOpen(false);
        }}
        size="lg"
        title="Create Attendance Rule Set"
        description="Defines shift timings, grace periods, rounding, and overtime rules for calculation runs."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rule-name">Rule Name</Label>
              <Input
                id="rule-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="HQ Standard Day"
              />
            </div>
            <div>
              <Label htmlFor="rule-code">Code</Label>
              <Input
                id="rule-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="HQ-DAY-01"
              />
            </div>
            <div>
              <Label htmlFor="rule-scope">Policy Scope</Label>
              <select
                id="rule-scope"
                value={scopeType}
                onChange={(e) => setScopeType(e.target.value as RuleScopeType)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="organization">Organization Default</option>
                <option value="branch">Branch Policy</option>
              </select>
            </div>
            {scopeType === 'branch' && (
              <div>
                <Label htmlFor="rule-branch">Target Branch</Label>
                <select
                  id="rule-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label htmlFor="rule-shift-type">Shift Model</Label>
              <select
                id="rule-shift-type"
                value={shiftType}
                onChange={(e) => {
                  const next = e.target.value as ShiftType;
                  setShiftType(next);
                  if (next === 'overnight') {
                    setStartTime('22:00');
                    setEndTime('06:00');
                    setIsOvernight(true);
                  } else {
                    setIsOvernight(false);
                  }
                }}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="fixed">Fixed</option>
                <option value="flexible">Flexible</option>
                <option value="overnight">Overnight</option>
                <option value="rotational">Rotational</option>
                <option value="split">Split</option>
                <option value="multiple">Multiple</option>
              </select>
            </div>
            <div>
              <Label htmlFor="rule-rounding">Rounding</Label>
              <select
                id="rule-rounding"
                value={roundingMode}
                onChange={(e) => setRoundingMode(e.target.value as RoundingMode)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="none">None (Exact Minutes)</option>
                <option value="nearest">Nearest 15m</option>
                <option value="floor">Floor 15m</option>
                <option value="ceil">Ceil 15m</option>
              </select>
            </div>
            <div>
              <Label htmlFor="rule-start">Start Time (HH:mm)</Label>
              <Input
                id="rule-start"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                placeholder="09:00"
              />
            </div>
            <div>
              <Label htmlFor="rule-end">End Time (HH:mm)</Label>
              <Input
                id="rule-end"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                placeholder="17:00"
              />
            </div>
            <div>
              <Label htmlFor="rule-late-grace">Late Grace (mins)</Label>
              <Input
                id="rule-late-grace"
                type="number"
                value={lateGrace}
                onChange={(e) => setLateGrace(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="rule-early-grace">Early Leave Grace (mins)</Label>
              <Input
                id="rule-early-grace"
                type="number"
                value={earlyGrace}
                onChange={(e) => setEarlyGrace(e.target.value)}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isOvernight}
              onChange={(e) => setIsOvernight(e.target.checked)}
            />
            Cross-midnight overnight shift
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || name.trim().length < 2 || code.trim().length < 2}
              onClick={() => void handleCreateRuleSet()}
            >
              {saving ? 'Saving…' : 'Create Rule Set'}
            </Button>
          </div>
        </div>
      </GlassModal>

      {/* Create Shift Template Modal */}
      <GlassModal
        open={tplModalOpen}
        onOpenChange={setTplModalOpen}
        size="md"
        title="Create Shift Template"
        description="Reusable shift block with minimum staffing count and rest-hour conflict rules."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="tpl-name">Template Name</Label>
              <Input
                id="tpl-name"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Morning Crew A"
              />
            </div>
            <div>
              <Label htmlFor="tpl-code">Code</Label>
              <Input
                id="tpl-code"
                value={tplCode}
                onChange={(e) => setTplCode(e.target.value)}
                placeholder="MORN-A"
              />
            </div>
            <div>
              <Label htmlFor="tpl-type">Shift Type</Label>
              <select
                id="tpl-type"
                value={tplType}
                onChange={(e) => setTplType(e.target.value as ShiftType)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="fixed">Fixed</option>
                <option value="flexible">Flexible</option>
                <option value="rotational">Rotational</option>
                <option value="overnight">Overnight</option>
                <option value="split">Split</option>
              </select>
            </div>
            <div>
              <Label htmlFor="tpl-color">Color Hex</Label>
              <Input
                id="tpl-color"
                value={tplColor}
                onChange={(e) => setTplColor(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tpl-start">Start (HH:mm)</Label>
              <Input id="tpl-start" value={tplStart} onChange={(e) => setTplStart(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="tpl-end">End (HH:mm)</Label>
              <Input id="tpl-end" value={tplEnd} onChange={(e) => setTplEnd(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="tpl-staff">Min Staff Alert</Label>
              <Input
                id="tpl-staff"
                type="number"
                value={tplMinStaff}
                onChange={(e) => setTplMinStaff(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tpl-rest">Min Rest Hours Before Shift</Label>
              <Input
                id="tpl-rest"
                type="number"
                value={tplMinRest}
                onChange={(e) => setTplMinRest(e.target.value)}
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={tplOvernight}
              onChange={(e) => setTplOvernight(e.target.checked)}
            />
            Overnight cross-midnight shift
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setTplModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || tplName.trim().length < 2 || tplCode.trim().length < 2}
              onClick={() => void handleCreateTemplate()}
            >
              Create Template
            </Button>
          </div>
        </div>
      </GlassModal>

      {/* Create Rotation Pattern Modal */}
      <GlassModal
        open={patternModalOpen}
        onOpenChange={setPatternModalOpen}
        size="md"
        title="Create Rotation Pattern"
        description="Repeating cycle such as 5 days ON / 2 days OFF anchored to a start date."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pat-name">Pattern Name</Label>
              <Input
                id="pat-name"
                value={patternName}
                onChange={(e) => setPatternName(e.target.value)}
                placeholder="5x2 Standard Crew"
              />
            </div>
            <div>
              <Label htmlFor="pat-code">Code</Label>
              <Input
                id="pat-code"
                value={patternCode}
                onChange={(e) => setPatternCode(e.target.value)}
                placeholder="ROT-5X2"
              />
            </div>
            <div>
              <Label htmlFor="pat-anchor">Anchor Date</Label>
              <Input
                id="pat-anchor"
                type="date"
                value={patternAnchor}
                onChange={(e) => setPatternAnchor(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pat-tpl">Workday Shift Template</Label>
              <select
                id="pat-tpl"
                value={patternTemplateId}
                onChange={(e) => setPatternTemplateId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="">Default Day (09:00–17:00)</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="pat-cycle">Cycle Days</Label>
              <Input
                id="pat-cycle"
                type="number"
                value={patternDays}
                onChange={(e) => setPatternDays(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pat-work">Work Days Before Rest</Label>
              <Input
                id="pat-work"
                type="number"
                value={patternWorkDays}
                onChange={(e) => setPatternWorkDays(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPatternModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || patternName.trim().length < 2 || patternCode.trim().length < 2}
              onClick={() => void handleCreatePattern()}
            >
              Create Pattern
            </Button>
          </div>
        </div>
      </GlassModal>

      {/* Bulk Assign Roster Modal */}
      <GlassModal
        open={bulkModalOpen}
        onOpenChange={setBulkModalOpen}
        size="lg"
        title="Bulk Assign Crew Roster"
        description="Assign a shift template, rotational pattern, or off-days across multiple employees."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bulk-start">Start Date</Label>
              <Input
                id="bulk-start"
                type="date"
                value={bulkStart}
                onChange={(e) => setBulkStart(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bulk-end">End Date</Label>
              <Input
                id="bulk-end"
                type="date"
                value={bulkEnd}
                onChange={(e) => setBulkEnd(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bulk-tpl">Shift Template</Label>
              <select
                id="bulk-tpl"
                disabled={bulkOffDay || Boolean(bulkPatternId)}
                value={bulkTemplateId}
                onChange={(e) => setBulkTemplateId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="">Select Template</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.startTime}–{t.endTime})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="bulk-pat">Or Rotation Pattern</Label>
              <select
                id="bulk-pat"
                disabled={bulkOffDay}
                value={bulkPatternId}
                onChange={(e) => setBulkPatternId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="">None (Use Shift Template)</option>
                {patterns.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.cycleDays}d)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={bulkOffDay}
              onChange={(e) => setBulkOffDay(e.target.checked)}
            />
            Mark selected dates as Off Day
          </label>

          <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200/80 p-2.5 dark:border-white/10">
            <p className="mb-1 text-xs font-semibold">Select Employees ({selectedEmpIds.length})</p>
            {employees.map((emp) => {
              const checked = selectedEmpIds.includes(emp.id);
              return (
                <label key={emp.id} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setSelectedEmpIds((prev) =>
                        e.target.checked ? [...prev, emp.id] : prev.filter((id) => id !== emp.id),
                      );
                    }}
                  />
                  <span>
                    {emp.firstName} {emp.lastName} ({emp.employeeCode})
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setBulkModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || selectedEmpIds.length === 0 || (!bulkOffDay && !bulkTemplateId && !bulkPatternId)}
              onClick={() => void handleBulkAssign()}
            >
              {saving ? 'Assigning...' : 'Assign Roster'}
            </Button>
          </div>
        </div>
      </GlassModal>

      {/* Request Shift Swap Modal */}
      <GlassModal
        open={swapModalOpen}
        onOpenChange={setSwapModalOpen}
        size="md"
        title="Initiate Shift Swap"
        description="Select your scheduled shift and a colleague's shift to propose a swap."
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="swap-mine">Your Roster Shift</Label>
            <select
              id="swap-mine"
              value={swapRequesterRosterId}
              onChange={(e) => setSwapRequesterRosterId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
            >
              {rosterEntries.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.employeeName ?? r.employeeCode} · {r.rosterDate} ({r.shiftName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="swap-target">Target Colleague Shift</Label>
            <select
              id="swap-target"
              value={swapTargetRosterId}
              onChange={(e) => setSwapTargetRosterId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
            >
              {rosterEntries
                .filter((r) => r.id !== swapRequesterRosterId)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.employeeName ?? r.employeeCode} · {r.rosterDate} ({r.shiftName})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <Label htmlFor="swap-reason">Reason</Label>
            <Input
              id="swap-reason"
              value={swapReason}
              onChange={(e) => setSwapReason(e.target.value)}
              placeholder="Covering family appointment"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setSwapModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || !swapRequesterRosterId || !swapTargetRosterId || swapReason.trim().length < 3}
              onClick={() => void handleCreateSwap()}
            >
              Submit Swap Request
            </Button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
