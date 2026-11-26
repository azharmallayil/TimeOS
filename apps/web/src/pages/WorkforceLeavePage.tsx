import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  FileText,
  Layers,
  ListChecks,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AnnouncementRecord,
  HolidayRecord,
  HolidayScope,
  LeaveBalanceRecord,
  LeaveCategory,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OvertimeComparisonRecord,
  OvertimeRequestRecord,
  OvertimeRuleRecord,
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

function requestBadgeVariant(status: string): 'amber' | 'emerald' | 'red' | 'outline' {
  switch (status) {
    case 'approved':
      return 'emerald';
    case 'rejected':
      return 'red';
    case 'pending':
      return 'amber';
    default:
      return 'outline';
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function WorkforceLeavePage() {
  const { accessToken, authContext, branches, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canRead = hasPermission('attendance.read');
  const canApprove = hasPermission('attendance.approve');
  const isHrAdmin =
    hasPermission('employees.manage') ||
    hasPermission('workflows.manage') ||
    hasPermission('organizations.manage');

  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeRecord[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [otRules, setOtRules] = useState<OvertimeRuleRecord[]>([]);
  const [otRequests, setOtRequests] = useState<OvertimeRequestRecord[]>([]);
  const [otComparison, setOtComparison] = useState<OvertimeComparisonRecord[]>([]);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [compStart, setCompStart] = useState(() => `${todayIso().slice(0, 7)}-01`);
  const [compEnd, setCompEnd] = useState(() => todayIso());

  // Modals
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [ltName, setLtName] = useState('');
  const [ltCode, setLtCode] = useState('');
  const [ltCategory, setLtCategory] = useState<LeaveCategory>('custom');
  const [ltDays, setLtDays] = useState('15');
  const [ltMonthly, setLtMonthly] = useState('1.25');

  const [accrualModalOpen, setAccrualModalOpen] = useState(false);
  const [accrualYear, setAccrualYear] = useState(() => String(new Date().getUTCFullYear()));
  const [accrualMonth, setAccrualMonth] = useState(() => String(new Date().getUTCMonth() + 1));
  const [accrualType, setAccrualType] = useState<
    'monthly_accrual' | 'annual_grant' | 'carryover' | 'manual_adjustment'
  >('monthly_accrual');
  const [accrualLeaveTypeId, setAccrualLeaveTypeId] = useState('');
  const [accrualNotes, setAccrualNotes] = useState('');

  const [applyLeaveOpen, setApplyLeaveOpen] = useState(false);
  const [applyTypeId, setApplyTypeId] = useState('');
  const [applyStart, setApplyStart] = useState(() => todayIso());
  const [applyEnd, setApplyEnd] = useState(() => todayIso());
  const [applyHalfDay, setApplyHalfDay] = useState(false);
  const [applyReason, setApplyReason] = useState('');

  const [otRuleModalOpen, setOtRuleModalOpen] = useState(false);
  const [otRuleName, setOtRuleName] = useState('');
  const [otRuleCode, setOtRuleCode] = useState('');
  const [otWeekdayMult, setOtWeekdayMult] = useState('1.5');
  const [otWeekendMult, setOtWeekendMult] = useState('2.0');
  const [otHolidayMult, setOtHolidayMult] = useState('2.5');

  const [otReqModalOpen, setOtReqModalOpen] = useState(false);
  const [otDate, setOtDate] = useState(() => todayIso());
  const [otMinutes, setOtMinutes] = useState('120');
  const [otReason, setOtReason] = useState('');

  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holName, setHolName] = useState('');
  const [holDate, setHolDate] = useState(() => todayIso());
  const [holScope, setHolScope] = useState<HolidayScope>('company');
  const [holBranchId, setHolBranchId] = useState('');
  const [holMult, setHolMult] = useState('2.0');

  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important' | 'urgent'>('normal');

  const loadData = useCallback(async () => {
    if (!accessToken || !orgId || !canRead) return;
    setLoading(true);
    setErrorMsg(null);
    const branchFilter = selectedBranchId !== 'all' ? selectedBranchId : undefined;
    try {
      const [types, bals, reqs, rules, otReqs, hols, anns, comp] = await Promise.all([
        timeosApi.listLeaveTypes(accessToken, orgId),
        timeosApi.listLeaveBalances(accessToken, orgId, {
          branchId: branchFilter,
          year: new Date().getUTCFullYear(),
        }),
        timeosApi.listLeaveRequests(accessToken, orgId, { branchId: branchFilter }),
        timeosApi.listOvertimeRules(accessToken, orgId),
        timeosApi.listOvertimeRequests(accessToken, orgId, { branchId: branchFilter }),
        timeosApi.listHolidays(accessToken, orgId, new Date().getUTCFullYear()),
        timeosApi.listAnnouncements(accessToken, orgId),
        canApprove || isHrAdmin
          ? timeosApi.getOvertimeComparison(accessToken, orgId, {
              startDate: compStart,
              endDate: compEnd,
              branchId: branchFilter,
            })
          : Promise.resolve([]),
      ]);
      setLeaveTypes(types);
      setBalances(bals);
      setLeaveRequests(reqs);
      setOtRules(rules);
      setOtRequests(otReqs);
      setHolidays(hols);
      setAnnouncements(anns);
      setOtComparison(comp);
      if (types[0] && !applyTypeId) setApplyTypeId(types[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load leave and overtime data');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    applyTypeId,
    canApprove,
    canRead,
    compEnd,
    compStart,
    isHrAdmin,
    orgId,
    selectedBranchId,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSeedLeaveTypes = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.seedStandardLeaveTypes(accessToken, orgId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize standard leave types');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLeaveType = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.createLeaveType(accessToken, orgId, {
        name: ltName.trim(),
        code: ltCode.trim().toUpperCase(),
        category: ltCategory,
        isPaid: ltCategory !== 'unpaid',
        defaultAnnualDays: Number(ltDays) || 0,
        monthlyAccrualDays: Number(ltMonthly) || 0,
        maxCarryoverDays: 5,
        requiresApproval: true,
        requiresDocument: false,
        allowNegativeBalance: false,
        minNoticeDays: 0,
        colorHex: '#0d9488',
      });
      setTypeModalOpen(false);
      setLtName('');
      setLtCode('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create leave type');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAccrual = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.accrueLeaveBalances(accessToken, orgId, {
        year: Number(accrualYear) || new Date().getUTCFullYear(),
        month: accrualType === 'monthly_accrual' ? Number(accrualMonth) || 1 : null,
        accrualType,
        leaveTypeId: accrualLeaveTypeId || undefined,
        notes: accrualNotes.trim() || undefined,
      });
      setAccrualModalOpen(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Accrual execution failed');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyLeave = async () => {
    if (!accessToken || !orgId || !applyTypeId) return;
    setSaving(true);
    try {
      await timeosApi.createLeaveRequest(accessToken, orgId, {
        leaveTypeId: applyTypeId,
        startDate: applyStart,
        endDate: applyHalfDay ? applyStart : applyEnd,
        isHalfDay: applyHalfDay,
        reason: applyReason.trim(),
      });
      setApplyLeaveOpen(false);
      setApplyReason('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit leave request');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewLeave = async (id: string, action: 'approve' | 'reject' | 'cancel') => {
    if (!accessToken || !orgId) return;
    try {
      await timeosApi.reviewLeaveRequest(accessToken, orgId, id, { action });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to review leave request');
    }
  };

  const handleCreateOtRule = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.createOvertimeRule(accessToken, orgId, {
        name: otRuleName.trim(),
        code: otRuleCode.trim().toUpperCase(),
        weekdayMultiplier: Number(otWeekdayMult) || 1.5,
        weekendMultiplier: Number(otWeekendMult) || 2.0,
        holidayMultiplier: Number(otHolidayMult) || 2.5,
        minBlockMinutes: 30,
        maxDailyMinutes: 240,
        maxMonthlyMinutes: 3600,
        requiresPreApproval: true,
        isDefault: otRules.length === 0,
      });
      setOtRuleModalOpen(false);
      setOtRuleName('');
      setOtRuleCode('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create overtime rule');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitOtRequest = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.createOvertimeRequest(accessToken, orgId, {
        workDate: otDate,
        requestedMinutes: Number(otMinutes) || 60,
        reason: otReason.trim(),
      });
      setOtReqModalOpen(false);
      setOtReason('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit overtime request');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewOt = async (id: string, action: 'approve' | 'reject' | 'cancel') => {
    if (!accessToken || !orgId) return;
    try {
      await timeosApi.reviewOvertimeRequest(accessToken, orgId, id, { action });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to review overtime request');
    }
  };

  const handleCreateHoliday = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.createHoliday(accessToken, orgId, {
        scope: holScope,
        branchId: holScope === 'branch' ? holBranchId || branches[0]?.id || null : null,
        holidayDate: holDate,
        name: holName.trim(),
        isPaid: true,
        overtimeMultiplier: Number(holMult) || 2.0,
        isRecurring: false,
      });
      setHolidayModalOpen(false);
      setHolName('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create holiday');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    if (!accessToken || !orgId) return;
    try {
      await timeosApi.deleteHoliday(accessToken, orgId, id);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete holiday');
    }
  };

  const handleCreateAnnouncement = async () => {
    if (!accessToken || !orgId) return;
    setSaving(true);
    try {
      await timeosApi.createAnnouncement(accessToken, orgId, {
        title: annTitle.trim(),
        body: annBody.trim(),
        priority: annPriority,
      });
      setAnnModalOpen(false);
      setAnnTitle('');
      setAnnBody('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish announcement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Leave, Overtime & Holidays"
        description="Manage leave balances, accruals, multi-step approvals, overtime variance reports, holidays, and workforce announcements."
        phaseBadge="Phase 5 · Workforce Operations"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {leaveTypes.length > 0 && (
              <Button variant="primary" size="sm" onClick={() => setApplyLeaveOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Apply Leave
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setOtReqModalOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Request Overtime
            </Button>
          </div>
        }
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadData()} />}

      <Tabs defaultValue="leave">
        <TabsList>
          <TabsTrigger value="leave">Leave &amp; Accruals ({leaveRequests.length})</TabsTrigger>
          <TabsTrigger value="overtime">Overtime &amp; Variance ({otRequests.length})</TabsTrigger>
          <TabsTrigger value="holidays">
            Holidays &amp; Notices ({holidays.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="leave">
          <div className="space-y-4">
            <GlassPanel
              title="Leave Types & Balance Policies"
              description="Standard Annual, Sick, Emergency, and Unpaid allowances alongside custom policies."
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {leaveTypes.map((lt) => (
                    <Badge key={lt.id} variant="teal">
                      {lt.name} ({lt.defaultAnnualDays}d/yr)
                    </Badge>
                  ))}
                </div>
                {isHrAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => void handleSeedLeaveTypes()}
                    >
                      Seed Standard Types
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setTypeModalOpen(true)}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Custom Type
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => setAccrualModalOpen(true)}>
                      Run Accrual
                    </Button>
                  </div>
                )}
              </div>

              {loading ? (
                <LoadingState label="Loading leave balances..." />
              ) : balances.length === 0 ? (
                <EmptyState
                  icon={<ListChecks className="h-5 w-5" />}
                  title="No leave balances provisioned yet"
                  description="Seed standard leave types and run Annual Grant or Monthly Accrual to credit employee balances."
                />
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {balances.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-slate-200/80 bg-white/70 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/60"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {b.employeeName ?? b.employeeCode ?? b.employeeId.slice(0, 8)}
                        </span>
                        <Badge variant="emerald">{b.availableDays}d avail</Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {b.leaveTypeName} ({b.balanceYear}) · Entitled {b.entitledDays} + Accrued{' '}
                        {b.accruedDays} − Used {b.usedDays}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>

            <GlassPanel
              title="Leave Calendar & Approval Queue"
              description="Requests track progress against multi-level approval workflows configured for the employee's branch/department."
            >
              {leaveRequests.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="h-5 w-5" />}
                  title="No leave requests submitted"
                  description="Submitted employee and manager leave requests appear here for multi-step review."
                />
              ) : (
                <div className="space-y-2.5">
                  {leaveRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={requestBadgeVariant(req.status)}>{req.status}</Badge>
                          <span className="font-semibold">
                            {req.employeeName ?? req.employeeCode ?? req.employeeId.slice(0, 8)}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {req.startDate} → {req.endDate} ({req.totalDays}d)
                          </span>
                          <Badge variant="outline">
                            Step {req.currentStep}/{req.totalSteps}
                          </Badge>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">
                          {req.leaveTypeName ?? 'Leave'} · {req.reason}
                        </p>
                      </div>
                      {req.status === 'pending' && canApprove && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => void handleReviewLeave(req.id, 'approve')}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleReviewLeave(req.id, 'reject')}
                          >
                            Reject
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </div>
        </TabsContent>

        <TabsContent value="overtime">
          <div className="space-y-4">
            <GlassPanel
              title="Overtime Rules & Requests"
              description="Configure weekday/weekend/holiday multipliers, daily caps, and pre-approval workflows."
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {otRules.map((r) => (
                    <Badge key={r.id} variant="teal">
                      {r.name} ({r.weekdayMultiplier}x / {r.weekendMultiplier}x / {r.holidayMultiplier}x)
                    </Badge>
                  ))}
                </div>
                {isHrAdmin && (
                  <Button variant="secondary" size="sm" onClick={() => setOtRuleModalOpen(true)}>
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Create OT Rule
                  </Button>
                )}
              </div>

              {otRequests.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="h-5 w-5" />}
                  title="No overtime requests logged"
                  description="Pre-approval overtime submissions appear here."
                />
              ) : (
                <div className="space-y-2">
                  {otRequests.map((ot) => (
                    <div
                      key={ot.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={requestBadgeVariant(ot.status)}>{ot.status}</Badge>
                          <span className="font-semibold">
                            {ot.employeeName ?? ot.employeeCode ?? ot.employeeId.slice(0, 8)}
                          </span>
                          <span className="font-mono text-[11px]">
                            {ot.workDate} · {ot.requestedMinutes}m requested
                            {ot.approvedMinutes > 0 ? ` (${ot.approvedMinutes}m approved)` : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{ot.reason}</p>
                      </div>
                      {ot.status === 'pending' && canApprove && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => void handleReviewOt(ot.id, 'approve')}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleReviewOt(ot.id, 'reject')}
                          >
                            Reject
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>

            {(canApprove || isHrAdmin) && (
              <GlassPanel
                title="Approved vs. Calculated Overtime Comparison"
                description="Reconciles Phase 4 engine calculated overtime against HR-approved overtime minutes."
              >
                <div className="mb-3 flex flex-wrap items-end gap-2">
                  <div>
                    <Label htmlFor="comp-start">From</Label>
                    <Input
                      id="comp-start"
                      type="date"
                      value={compStart}
                      onChange={(e) => setCompStart(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="comp-end">To</Label>
                    <Input
                      id="comp-end"
                      type="date"
                      value={compEnd}
                      onChange={(e) => setCompEnd(e.target.value)}
                    />
                  </div>
                </div>
                {otComparison.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No overtime variance rows found for the selected date range.
                  </p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {otComparison.map((row) => (
                      <div
                        key={`${row.employeeId}-${row.workDate}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <span>
                          <strong>{row.employeeName ?? row.employeeCode}</strong> ·{' '}
                          <span className="font-mono text-[11px]">{row.workDate}</span>
                        </span>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span>Calc: {row.calculatedOvertimeMinutes}m</span>
                          <span>Approved: {row.approvedOvertimeMinutes}m</span>
                          <Badge variant={row.varianceMinutes >= 0 ? 'emerald' : 'amber'}>
                            Var: {row.varianceMinutes >= 0 ? `+${row.varianceMinutes}` : row.varianceMinutes}m
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            )}
          </div>
        </TabsContent>

        <TabsContent value="holidays">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GlassPanel
              title="National, Company, Branch & Employee Holidays"
              description="Multi-scope public holidays and overtime holiday multipliers."
            >
              {isHrAdmin && (
                <div className="mb-3 flex justify-end">
                  <Button variant="primary" size="sm" onClick={() => setHolidayModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Holiday
                  </Button>
                </div>
              )}
              {holidays.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock className="h-5 w-5" />}
                  title="No holidays configured"
                  description="Add national, company, branch, or employee-specific holidays."
                />
              ) : (
                <div className="space-y-2">
                  {holidays.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{h.name}</span>
                          <Badge variant="teal">{h.scope}</Badge>
                          <Badge variant="outline">{h.overtimeMultiplier}x OT</Badge>
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {h.holidayDate} · {h.isPaid ? 'Paid' : 'Unpaid'}
                        </p>
                      </div>
                      {isHrAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${h.name}`}
                          onClick={() => void handleDeleteHoliday(h.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>

            <GlassPanel
              title="Workforce Announcements"
              description="Company and branch notices surfaced on the Employee Self-Service portal."
            >
              {isHrAdmin && (
                <div className="mb-3 flex justify-end">
                  <Button variant="primary" size="sm" onClick={() => setAnnModalOpen(true)}>
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    Publish Notice
                  </Button>
                </div>
              )}
              {announcements.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-5 w-5" />}
                  title="No active announcements"
                  description="HR announcements published here appear immediately in Employee Self-Service."
                />
              ) : (
                <div className="space-y-2">
                  {announcements.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {a.title}
                        </span>
                        <Badge
                          variant={
                            a.priority === 'urgent'
                              ? 'red'
                              : a.priority === 'important'
                                ? 'amber'
                                : 'outline'
                          }
                        >
                          {a.priority}
                        </Badge>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{a.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </div>
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <GlassModal
        open={typeModalOpen}
        onOpenChange={setTypeModalOpen}
        size="md"
        title="Create Custom Leave Type"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="lt-name">Leave Name</Label>
              <Input id="lt-name" value={ltName} onChange={(e) => setLtName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="lt-code">Code</Label>
              <Input id="lt-code" value={ltCode} onChange={(e) => setLtCode(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="lt-cat">Category</Label>
              <select
                id="lt-cat"
                value={ltCategory}
                onChange={(e) => setLtCategory(e.target.value as LeaveCategory)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="annual">Annual</option>
                <option value="sick">Sick</option>
                <option value="emergency">Emergency</option>
                <option value="unpaid">Unpaid</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <Label htmlFor="lt-days">Annual Allowance (days)</Label>
              <Input
                id="lt-days"
                type="number"
                value={ltDays}
                onChange={(e) => setLtDays(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="lt-monthly">Monthly Accrual Rate (days)</Label>
            <Input
              id="lt-monthly"
              type="number"
              step="0.25"
              value={ltMonthly}
              onChange={(e) => setLtMonthly(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setTypeModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || ltName.trim().length < 2 || ltCode.trim().length < 2}
              onClick={() => void handleCreateLeaveType()}
            >
              Create Leave Type
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={accrualModalOpen}
        onOpenChange={setAccrualModalOpen}
        size="md"
        title="Execute Leave Accrual"
        description="Grants annual allowance or posts monthly accrued days across active employees."
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="acc-type">Accrual Type</Label>
              <select
                id="acc-type"
                value={accrualType}
                onChange={(e) =>
                  setAccrualType(
                    e.target.value as
                      | 'monthly_accrual'
                      | 'annual_grant'
                      | 'carryover'
                      | 'manual_adjustment',
                  )
                }
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="monthly_accrual">Monthly Accrual</option>
                <option value="annual_grant">Annual Grant</option>
                <option value="carryover">Year-End Carryover</option>
                <option value="manual_adjustment">Manual Adjustment</option>
              </select>
            </div>
            <div>
              <Label htmlFor="acc-lt">Leave Type</Label>
              <select
                id="acc-lt"
                value={accrualLeaveTypeId}
                onChange={(e) => setAccrualLeaveTypeId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="">All Active Leave Types</option>
                {leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="acc-year">Year</Label>
              <Input
                id="acc-year"
                type="number"
                value={accrualYear}
                onChange={(e) => setAccrualYear(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="acc-month">Month (1–12)</Label>
              <Input
                id="acc-month"
                type="number"
                value={accrualMonth}
                onChange={(e) => setAccrualMonth(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="acc-notes">Audit Notes</Label>
            <Input
              id="acc-notes"
              value={accrualNotes}
              onChange={(e) => setAccrualNotes(e.target.value)}
              placeholder="Monthly scheduled leave accrual run"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAccrualModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={saving} onClick={() => void handleRunAccrual()}>
              Post Accrual
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={applyLeaveOpen}
        onOpenChange={setApplyLeaveOpen}
        size="md"
        title="Apply for Leave"
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="al-type">Leave Type</Label>
            <select
              id="al-type"
              value={applyTypeId}
              onChange={(e) => setApplyTypeId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
            >
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="al-start">Start Date</Label>
              <Input
                id="al-start"
                type="date"
                value={applyStart}
                onChange={(e) => setApplyStart(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="al-end">End Date</Label>
              <Input
                id="al-end"
                type="date"
                disabled={applyHalfDay}
                value={applyHalfDay ? applyStart : applyEnd}
                onChange={(e) => setApplyEnd(e.target.value)}
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={applyHalfDay}
              onChange={(e) => setApplyHalfDay(e.target.checked)}
            />
            Half-day request (0.5d)
          </label>
          <div>
            <Label htmlFor="al-reason">Reason</Label>
            <Input
              id="al-reason"
              value={applyReason}
              onChange={(e) => setApplyReason(e.target.value)}
              placeholder="Annual family holiday"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setApplyLeaveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || applyReason.trim().length < 3}
              onClick={() => void handleApplyLeave()}
            >
              Submit Leave Request
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={otRuleModalOpen}
        onOpenChange={setOtRuleModalOpen}
        size="md"
        title="Create Overtime Rule"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="otr-name">Rule Name</Label>
              <Input
                id="otr-name"
                value={otRuleName}
                onChange={(e) => setOtRuleName(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="otr-code">Code</Label>
              <Input
                id="otr-code"
                value={otRuleCode}
                onChange={(e) => setOtRuleCode(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="otr-wd">Weekday x</Label>
              <Input
                id="otr-wd"
                type="number"
                step="0.1"
                value={otWeekdayMult}
                onChange={(e) => setOtWeekdayMult(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="otr-we">Weekend x</Label>
              <Input
                id="otr-we"
                type="number"
                step="0.1"
                value={otWeekendMult}
                onChange={(e) => setOtWeekendMult(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="otr-hol">Holiday x</Label>
              <Input
                id="otr-hol"
                type="number"
                step="0.1"
                value={otHolidayMult}
                onChange={(e) => setOtHolidayMult(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOtRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || otRuleName.trim().length < 2 || otRuleCode.trim().length < 2}
              onClick={() => void handleCreateOtRule()}
            >
              Save OT Rule
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={otReqModalOpen}
        onOpenChange={setOtReqModalOpen}
        size="md"
        title="Submit Overtime Request"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="otreq-date">Work Date</Label>
              <Input
                id="otreq-date"
                type="date"
                value={otDate}
                onChange={(e) => setOtDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="otreq-mins">Requested Minutes</Label>
              <Input
                id="otreq-mins"
                type="number"
                value={otMinutes}
                onChange={(e) => setOtMinutes(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="otreq-reason">Reason</Label>
            <Input
              id="otreq-reason"
              value={otReason}
              onChange={(e) => setOtReason(e.target.value)}
              placeholder="Release deployment window support"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOtReqModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || otReason.trim().length < 3}
              onClick={() => void handleSubmitOtRequest()}
            >
              Submit Overtime
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={holidayModalOpen}
        onOpenChange={setHolidayModalOpen}
        size="md"
        title="Add Public / Company Holiday"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="hol-name">Holiday Name</Label>
              <Input
                id="hol-name"
                value={holName}
                onChange={(e) => setHolName(e.target.value)}
                placeholder="Founding Day"
              />
            </div>
            <div>
              <Label htmlFor="hol-date">Date</Label>
              <Input
                id="hol-date"
                type="date"
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="hol-scope">Scope</Label>
              <select
                id="hol-scope"
                value={holScope}
                onChange={(e) => setHolScope(e.target.value as HolidayScope)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
              >
                <option value="national">National</option>
                <option value="company">Company-wide</option>
                <option value="branch">Branch-specific</option>
              </select>
            </div>
            <div>
              <Label htmlFor="hol-mult">Holiday OT Multiplier</Label>
              <Input
                id="hol-mult"
                type="number"
                step="0.1"
                value={holMult}
                onChange={(e) => setHolMult(e.target.value)}
              />
            </div>
          </div>
          {holScope === 'branch' && (
            <div>
              <Label htmlFor="hol-branch">Target Branch</Label>
              <select
                id="hol-branch"
                value={holBranchId}
                onChange={(e) => setHolBranchId(e.target.value)}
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
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setHolidayModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || holName.trim().length < 2}
              onClick={() => void handleCreateHoliday()}
            >
              Add Holiday
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={annModalOpen}
        onOpenChange={setAnnModalOpen}
        size="md"
        title="Publish Workforce Announcement"
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="ann-title">Title</Label>
            <Input
              id="ann-title"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Ramadan Schedule Update"
            />
          </div>
          <div>
            <Label htmlFor="ann-prio">Priority</Label>
            <select
              id="ann-prio"
              value={annPriority}
              onChange={(e) =>
                setAnnPriority(e.target.value as 'normal' | 'important' | 'urgent')
              }
              className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
            >
              <option value="normal">Normal</option>
              <option value="important">Important</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div>
            <Label htmlFor="ann-body">Message</Label>
            <textarea
              id="ann-body"
              rows={4}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className="w-full rounded-xl border border-slate-200/90 bg-white/80 p-2.5 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAnnModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || annTitle.trim().length < 2 || annBody.trim().length < 2}
              onClick={() => void handleCreateAnnouncement()}
            >
              Publish Announcement
            </Button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
