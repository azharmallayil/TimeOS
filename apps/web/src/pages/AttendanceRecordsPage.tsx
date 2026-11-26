import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileEdit,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AttendanceAdjustmentRecord,
  AttendanceAdjustmentType,
  AttendanceCalculationRunRecord,
  AttendanceDailySummaryRecord,
  AttendanceExceptionRecord,
  AttendanceSegmentRecord,
  NormalizedAttendanceEvent,
} from '@timeos/shared';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  FilterBar,
  GlassModal,
  GlassPanel,
  Input,
  Label,
  LoadingState,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type DataTableColumn,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function statusBadgeVariant(status: string): 'emerald' | 'amber' | 'red' | 'outline' | 'teal' {
  switch (status) {
    case 'present':
      return 'emerald';
    case 'late':
    case 'early_leave':
    case 'half_day':
      return 'amber';
    case 'absent':
    case 'incomplete':
      return 'red';
    case 'holiday':
    case 'weekend':
    case 'on_leave':
      return 'teal';
    default:
      return 'outline';
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function sevenDaysAgoIso(): string {
  const d = new Date(Date.now() - 6 * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function AttendanceRecordsPage() {
  const { accessToken, authContext, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canRead = hasPermission('attendance.read');
  const canApprove = hasPermission('attendance.approve');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState(sevenDaysAgoIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [onlyExceptions, setOnlyExceptions] = useState(false);

  const [summaries, setSummaries] = useState<AttendanceDailySummaryRecord[]>([]);
  const [exceptions, setExceptions] = useState<AttendanceExceptionRecord[]>([]);
  const [adjustments, setAdjustments] = useState<AttendanceAdjustmentRecord[]>([]);
  const [runs, setRuns] = useState<AttendanceCalculationRunRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const [recalcOpen, setRecalcOpen] = useState(false);
  const [recalcStart, setRecalcStart] = useState(sevenDaysAgoIso);
  const [recalcEnd, setRecalcEnd] = useState(todayIso);
  const [recalculating, setRecalculating] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<{
    summary: AttendanceDailySummaryRecord;
    segments: AttendanceSegmentRecord[];
    exceptions: AttendanceExceptionRecord[];
    events: NormalizedAttendanceEvent[];
    adjustments: AttendanceAdjustmentRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Adjustment creation state inside detail modal
  const [adjType, setAdjType] = useState<AttendanceAdjustmentType>('add_punch');
  const [adjReason, setAdjReason] = useState('');
  const [adjPunchTime, setAdjPunchTime] = useState('');
  const [adjDirection, setAdjDirection] = useState<'in' | 'out'>('out');
  const [adjTargetEventId, setAdjTargetEventId] = useState('');
  const [adjAutoApprove, setAdjAutoApprove] = useState(true);
  const [adjSubmitting, setAdjSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!accessToken || !orgId || !canRead) {
      setSummaries([]);
      setExceptions([]);
      setAdjustments([]);
      setRuns([]);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const branchId = selectedBranchId !== 'all' ? selectedBranchId : undefined;

    try {
      const [sumRes, excRes, adjRes, runRes] = await Promise.all([
        timeosApi.listDailyAttendance(accessToken, orgId, {
          branchId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          status: statusFilter,
          onlyWithExceptions: onlyExceptions,
          q: search.trim() || undefined,
          limit: 50,
        }),
        timeosApi.listAttendanceExceptions(accessToken, orgId, {
          branchId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          limit: 50,
        }),
        timeosApi.listAttendanceAdjustments(accessToken, orgId, {
          branchId,
          limit: 50,
        }),
        timeosApi.listCalculationRuns(accessToken, orgId, { limit: 25 }),
      ]);

      setSummaries(sumRes.items);
      setExceptions(excRes.items);
      setAdjustments(adjRes.items);
      setRuns(runRes.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load attendance calculations');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    canRead,
    endDate,
    onlyExceptions,
    orgId,
    search,
    selectedBranchId,
    startDate,
    statusFilter,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openInspector = async (row: AttendanceDailySummaryRecord) => {
    if (!accessToken || !orgId) return;
    setDetailLoading(true);
    setBannerMsg(null);
    try {
      const detail = await timeosApi.getDailyAttendanceDetail(accessToken, orgId, row.id);
      setSelectedDetail(detail);
      setAdjPunchTime(`${row.workDate}T17:00:00Z`);
      setAdjTargetEventId(detail.events[0]?.id ?? '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect summary detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRecalculate = async () => {
    if (!accessToken || !orgId || !canApprove) return;
    setRecalculating(true);
    setErrorMsg(null);
    setBannerMsg(null);
    try {
      const res = await timeosApi.recalculateAttendance(accessToken, orgId, {
        startDate: recalcStart,
        endDate: recalcEnd,
        branchId: selectedBranchId !== 'all' ? selectedBranchId : undefined,
      });
      setBannerMsg(
        `Calculated ${res.summariesWritten} daily summary(ies), ${res.exceptionsRaised} exception(s) · Digest ${res.outputDigest.slice(0, 12)}…`,
      );
      setRecalcOpen(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recalculation failed');
    } finally {
      setRecalculating(false);
    }
  };

  const handleCreateAdjustment = async () => {
    if (!accessToken || !orgId || !selectedDetail || adjReason.trim().length < 3) return;
    setAdjSubmitting(true);
    setErrorMsg(null);

    const payload: Record<string, unknown> = {};
    if (adjType === 'add_punch') {
      payload.punchTimeUtc = adjPunchTime;
      payload.direction = adjDirection;
    } else if (adjType === 'reclassify_punch') {
      payload.newDirection = adjDirection;
    }

    try {
      await timeosApi.createAttendanceAdjustment(accessToken, orgId, {
        employeeId: selectedDetail.summary.employeeId,
        workDate: selectedDetail.summary.workDate,
        dailySummaryId: selectedDetail.summary.id,
        targetEventId:
          (adjType === 'reclassify_punch' || adjType === 'ignore_punch') && adjTargetEventId
            ? adjTargetEventId
            : null,
        adjustmentType: adjType,
        reason: adjReason.trim(),
        adjustmentPayload: payload,
        autoApprove: canApprove && adjAutoApprove,
      });
      setAdjReason('');
      setBannerMsg('Auditable attendance adjustment recorded without modifying raw punch events.');
      const refreshed = await timeosApi.getDailyAttendanceDetail(
        accessToken,
        orgId,
        selectedDetail.summary.id,
      );
      setSelectedDetail(refreshed);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save adjustment');
    } finally {
      setAdjSubmitting(false);
    }
  };

  const handleReviewAdjustment = async (
    adjustmentId: string,
    action: 'approve' | 'reject' | 'revert',
  ) => {
    if (!accessToken || !orgId || !canApprove) return;
    setErrorMsg(null);
    try {
      await timeosApi.reviewAttendanceAdjustment(accessToken, orgId, adjustmentId, { action });
      setBannerMsg(`Adjustment ${action}ed and affected summary recalculated.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Unable to ${action} adjustment`);
    }
  };

  const handleQuickWaive = async (ex: AttendanceExceptionRecord) => {
    if (!accessToken || !orgId || !canApprove || !ex.employeeId) return;
    setErrorMsg(null);
    try {
      await timeosApi.createAttendanceAdjustment(accessToken, orgId, {
        employeeId: ex.employeeId,
        workDate: ex.workDate,
        dailySummaryId: ex.dailySummaryId,
        targetExceptionId: ex.id,
        adjustmentType: 'waive_exception',
        reason: `Exception waived by HR review (${ex.exceptionType})`,
        adjustmentPayload: { exceptionType: ex.exceptionType },
        autoApprove: true,
      });
      setBannerMsg(`Waived ${ex.exceptionType} exception on ${ex.workDate}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to waive exception');
    }
  };

  const hasActiveFilters =
    search.trim() !== '' || statusFilter !== 'all' || onlyExceptions;

  const summaryColumns: DataTableColumn<AttendanceDailySummaryRecord>[] = [
    {
      key: 'workDate',
      header: 'Date',
      sortable: true,
      render: (row) => <span className="font-mono text-xs">{row.workDate}</span>,
    },
    {
      key: 'employeeName',
      header: 'Employee',
      sortable: true,
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-slate-900 dark:text-white">
            {row.employeeName ?? row.employeeId}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            {row.employeeCode ?? row.employeeTimezone}
          </p>
        </div>
      ),
    },
    {
      key: 'shiftLabel',
      header: 'Shift / Policy',
      render: (row) => (
        <div>
          <p className="text-xs">{row.shiftLabel ?? 'Default'}</p>
          <p className="text-[11px] capitalize text-slate-500">{row.shiftType ?? 'fixed'}</p>
        </div>
      ),
    },
    {
      key: 'firstIn',
      header: 'First In',
      render: (row) => (
        <span className="font-mono text-xs">
          {row.firstInLocal ? `${row.firstInLocal.slice(11)} ${row.firstInOffset ?? ''}` : '—'}
        </span>
      ),
    },
    {
      key: 'lastOut',
      header: 'Last Out',
      render: (row) => (
        <span className="font-mono text-xs">
          {row.lastOutLocal ? `${row.lastOutLocal.slice(11)} ${row.lastOutOffset ?? ''}` : '—'}
        </span>
      ),
    },
    {
      key: 'netWorkMinutes',
      header: 'Net Worked',
      render: (row) => (
        <span className="font-mono text-xs font-medium">{formatMinutes(row.netWorkMinutes)}</span>
      ),
    },
    {
      key: 'overtimeMinutes',
      header: 'OT',
      render: (row) => (
        <span className="font-mono text-xs">{formatMinutes(row.overtimeMinutes)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant={statusBadgeVariant(row.status)}>{row.status}</Badge>
          {row.hasOpenException && <Badge variant="red">Exception</Badge>}
          {row.hasAdjustments && <Badge variant="teal">Adjusted</Badge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => void openInspector(row)}>
          Inspect
        </Button>
      ),
    },
  ];

  const exceptionColumns: DataTableColumn<AttendanceExceptionRecord>[] = [
    {
      key: 'workDate',
      header: 'Date',
      render: (row) => <span className="font-mono text-xs">{row.workDate}</span>,
    },
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <span className="text-xs font-medium">
          {row.employeeName ?? row.employeeCode ?? 'Unmapped Device PIN'}
        </span>
      ),
    },
    {
      key: 'exceptionType',
      header: 'Type',
      render: (row) => (
        <Badge variant={row.severity === 'critical' ? 'red' : 'amber'}>
          {row.exceptionType}
        </Badge>
      ),
    },
    {
      key: 'description',
      header: 'Detail',
      render: (row) => <span className="text-xs text-slate-600 dark:text-slate-300">{row.description}</span>,
    },
    {
      key: 'status',
      header: 'State',
      render: (row) => <Badge variant={row.status === 'open' ? 'red' : 'emerald'}>{row.status}</Badge>,
    },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        canApprove && row.status === 'open' && row.employeeId ? (
          <Button variant="secondary" size="sm" onClick={() => void handleQuickWaive(row)}>
            Waive
          </Button>
        ) : null,
    },
  ];

  const adjustmentColumns: DataTableColumn<AttendanceAdjustmentRecord>[] = [
    {
      key: 'workDate',
      header: 'Date',
      render: (row) => <span className="font-mono text-xs">{row.workDate}</span>,
    },
    {
      key: 'adjustmentType',
      header: 'Correction Type',
      render: (row) => <Badge variant="outline">{row.adjustmentType}</Badge>,
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (row) => <span className="text-xs">{row.reason}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'approved'
              ? 'emerald'
              : row.status === 'pending'
                ? 'amber'
                : 'outline'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        canApprove ? (
          <div className="flex items-center gap-1.5">
            {row.status === 'pending' && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleReviewAdjustment(row.id, 'approve')}
                >
                  Approve
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleReviewAdjustment(row.id, 'reject')}
                >
                  Reject
                </Button>
              </>
            )}
            {row.status === 'approved' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleReviewAdjustment(row.id, 'revert')}
              >
                Revert
              </Button>
            )}
          </div>
        ) : null,
    },
  ];

  const runColumns: DataTableColumn<AttendanceCalculationRunRecord>[] = [
    {
      key: 'period',
      header: 'Period',
      render: (row) => (
        <span className="font-mono text-xs">
          {row.periodStart} → {row.periodEnd}
        </span>
      ),
    },
    {
      key: 'triggerType',
      header: 'Trigger',
      render: (row) => <Badge variant="outline">{row.triggerType}</Badge>,
    },
    {
      key: 'counts',
      header: 'Processed',
      render: (row) => (
        <span className="text-xs">
          {row.eventsProcessed} events · {row.summariesWritten} days · {row.exceptionsRaised} exceptions
        </span>
      ),
    },
    {
      key: 'outputDigest',
      header: 'Output Digest',
      render: (row) => (
        <span className="font-mono text-[11px] text-slate-500">
          {row.outputDigest.slice(0, 16)}…
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'completed' ? 'emerald' : row.status === 'failed' ? 'red' : 'amber'}>
          {row.status}
        </Badge>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Attendance Records"
        description="Calculated daily summaries, first-in/last-out pairing, exceptions, and auditable HR adjustments."
        phaseBadge="Phase 4 Engine Live"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            {canApprove && (
              <Button variant="primary" size="sm" onClick={() => setRecalcOpen(true)}>
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Recalculate Period
              </Button>
            )}
          </div>
        }
      />

      {bannerMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadData()} />}

      <FilterBar
        className="mb-5"
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search employee name or code..."
        hasActiveFilters={hasActiveFilters}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('all');
          setOnlyExceptions(false);
        }}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              <input
                type="date"
                aria-label="Start date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-2.5 text-xs text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
              />
            </label>
            <input
              type="date"
              aria-label="End date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-2.5 text-xs text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
            />
            <select
              aria-label="Filter attendance status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="late">Late</option>
              <option value="early_leave">Early Leave</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="holiday">Holiday</option>
              <option value="weekend">Weekly Off</option>
              <option value="incomplete">Incomplete</option>
            </select>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3 py-2 text-xs text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={onlyExceptions}
                onChange={(e) => setOnlyExceptions(e.target.checked)}
              />
              Exceptions only
            </label>
          </div>
        }
      />

      {!canRead ? (
        <GlassPanel>
          <p className="text-xs text-slate-500">
            Requires <code className="font-mono">attendance.read</code> permission.
          </p>
        </GlassPanel>
      ) : loading && summaries.length === 0 ? (
        <LoadingState label="Loading calculated attendance records..." />
      ) : (
        <Tabs defaultValue="daily">
          <TabsList>
            <TabsTrigger value="daily">Daily Summaries ({summaries.length})</TabsTrigger>
            <TabsTrigger value="exceptions">
              Exceptions ({exceptions.filter((e) => e.status === 'open').length} Open)
            </TabsTrigger>
            <TabsTrigger value="adjustments">Corrections ({adjustments.length})</TabsTrigger>
            <TabsTrigger value="runs">Calculation Runs ({runs.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="daily">
            <GlassPanel noPadding className="p-4">
              <DataTable
                columns={summaryColumns}
                data={summaries}
                getRowKey={(row) => row.id}
                emptyTitle="No daily attendance summaries calculated"
                emptyDescription="Ingest punches via the ADMS Gateway/simulator or click Recalculate Period to generate reproducible attendance records."
              />
            </GlassPanel>
          </TabsContent>

          <TabsContent value="exceptions">
            <GlassPanel noPadding className="p-4">
              <DataTable
                columns={exceptionColumns}
                data={exceptions}
                getRowKey={(row) => row.id}
                emptyTitle="No attendance exceptions found"
                emptyDescription="Missed punches, late arrivals, early departures, duplicate taps, and delayed syncs appear here automatically."
              />
            </GlassPanel>
          </TabsContent>

          <TabsContent value="adjustments">
            <GlassPanel noPadding className="p-4">
              <DataTable
                columns={adjustmentColumns}
                data={adjustments}
                getRowKey={(row) => row.id}
                emptyTitle="No attendance adjustments recorded"
                emptyDescription="Corrections are stored separately from immutable raw punches. Inspect any daily summary row to request or approve an adjustment."
              />
            </GlassPanel>
          </TabsContent>

          <TabsContent value="runs">
            <GlassPanel noPadding className="p-4">
              <DataTable
                columns={runColumns}
                data={runs}
                getRowKey={(row) => row.id}
                emptyTitle="No calculation runs logged yet"
                emptyDescription="Every batch worker sweep and manual recalculation records its engine version and deterministic SHA-256 digest here."
              />
            </GlassPanel>
          </TabsContent>
        </Tabs>
      )}

      <GlassModal
        open={recalcOpen}
        onOpenChange={(open) => {
          if (!open) setRecalcOpen(false);
        }}
        title="Recalculate Attendance Period"
        description="Runs the deterministic engine over immutable events and approved corrections for the selected range."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="recalc-start">Start Date</Label>
              <Input
                id="recalc-start"
                type="date"
                value={recalcStart}
                onChange={(e) => setRecalcStart(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="recalc-end">End Date</Label>
              <Input
                id="recalc-end"
                type="date"
                value={recalcEnd}
                onChange={(e) => setRecalcEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRecalcOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={recalculating || recalcStart > recalcEnd}
              onClick={() => void handleRecalculate()}
            >
              {recalculating ? 'Calculating…' : 'Run Engine'}
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={Boolean(selectedDetail) || detailLoading}
        onOpenChange={(open) => {
          if (!open) setSelectedDetail(null);
        }}
        size="lg"
        title={
          selectedDetail
            ? `${selectedDetail.summary.employeeName ?? selectedDetail.summary.employeeCode} · ${selectedDetail.summary.workDate}`
            : 'Loading Summary Detail'
        }
        description="Inspect calculated segments, immutable source punches, and auditable correction workflows."
      >
        {detailLoading || !selectedDetail ? (
          <LoadingState label="Loading segments and raw events..." />
        ) : (
          <div className="max-h-[75vh] space-y-5 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 p-3 dark:border-white/10">
                <p className="text-[11px] text-slate-500">Net Worked</p>
                <p className="font-mono text-sm font-semibold">
                  {formatMinutes(selectedDetail.summary.netWorkMinutes)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 p-3 dark:border-white/10">
                <p className="text-[11px] text-slate-500">Overtime</p>
                <p className="font-mono text-sm font-semibold">
                  {formatMinutes(selectedDetail.summary.overtimeMinutes)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 p-3 dark:border-white/10">
                <p className="text-[11px] text-slate-500">Late / Early</p>
                <p className="font-mono text-sm font-semibold">
                  {selectedDetail.summary.lateMinutes}m / {selectedDetail.summary.earlyLeaveMinutes}m
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 p-3 dark:border-white/10">
                <p className="text-[11px] text-slate-500">Timezone</p>
                <p className="font-mono text-xs font-semibold">
                  {selectedDetail.summary.employeeTimezone}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5" />
                Calculated Segments ({selectedDetail.segments.length})
              </h4>
              {selectedDetail.segments.length === 0 ? (
                <p className="text-xs text-slate-500">No paired work or break segments.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDetail.segments.map((seg) => (
                    <div
                      key={seg.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200/75 px-3 py-2 text-xs dark:border-white/10"
                    >
                      <div>
                        <span className="font-semibold capitalize">{seg.segmentType}</span>
                        {seg.shiftBlockLabel ? ` · ${seg.shiftBlockLabel}` : ''}
                        <span className="ml-2 font-mono text-[11px] text-slate-500">
                          {seg.startLocalTimestamp ?? 'MISSING IN'} →{' '}
                          {seg.endLocalTimestamp ?? 'MISSING OUT'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {seg.isAutoDeducted && <Badge variant="outline">Auto-deduct</Badge>}
                        {seg.isIncomplete && <Badge variant="red">Incomplete</Badge>}
                        <span className="font-mono">{formatMinutes(seg.durationMinutes)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <AlertTriangle className="h-3.5 w-3.5" />
                Immutable Source Events ({selectedDetail.events.length})
              </h4>
              {selectedDetail.events.length === 0 ? (
                <p className="text-xs text-slate-500">No source events recorded on this date.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDetail.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200/75 px-3 py-2 text-xs dark:border-white/10"
                    >
                      <div>
                        <span className="font-mono">
                          {ev.deviceLocalTimestamp ?? ev.occurredAtUtc.toISOString()}
                        </span>{' '}
                        <span className="text-slate-500">
                          ({ev.deviceTimezone} {ev.deviceTimezoneOffset ?? ''})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline">{ev.deviceDirection}</Badge>
                        {ev.isDuplicate && <Badge variant="amber">Duplicate</Badge>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <FileEdit className="h-3.5 w-3.5" />
                New Auditable Correction
              </h4>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="adj-type">Correction Type</Label>
                  <select
                    id="adj-type"
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as AttendanceAdjustmentType)}
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
                  >
                    <option value="add_punch">Add Missed Punch</option>
                    <option value="reclassify_punch">Reclassify Punch Direction</option>
                    <option value="ignore_punch">Ignore Erroneous Tap</option>
                    <option value="excuse_absence">Excuse Absence</option>
                  </select>
                </div>
                {(adjType === 'add_punch' || adjType === 'reclassify_punch') && (
                  <div>
                    <Label htmlFor="adj-dir">Direction</Label>
                    <select
                      id="adj-dir"
                      value={adjDirection}
                      onChange={(e) => setAdjDirection(e.target.value as 'in' | 'out')}
                      className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
                    >
                      <option value="in">Check IN</option>
                      <option value="out">Check OUT</option>
                    </select>
                  </div>
                )}
                {adjType === 'add_punch' && (
                  <div className="sm:col-span-2">
                    <Label htmlFor="adj-time">UTC Timestamp (ISO)</Label>
                    <Input
                      id="adj-time"
                      value={adjPunchTime}
                      onChange={(e) => setAdjPunchTime(e.target.value)}
                      placeholder="2026-11-24T17:00:00Z"
                    />
                  </div>
                )}
                {(adjType === 'reclassify_punch' || adjType === 'ignore_punch') && (
                  <div className="sm:col-span-2">
                    <Label htmlFor="adj-event">Target Immutable Event</Label>
                    <select
                      id="adj-event"
                      value={adjTargetEventId}
                      onChange={(e) => setAdjTargetEventId(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs dark:border-white/10 dark:bg-slate-900/70"
                    >
                      {selectedDetail.events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.deviceLocalTimestamp ?? ev.occurredAtUtc.toISOString()} ({ev.deviceDirection})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Label htmlFor="adj-reason">Audit Reason</Label>
                  <Input
                    id="adj-reason"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Document reason for HR audit log..."
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {canApprove ? (
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={adjAutoApprove}
                      onChange={(e) => setAdjAutoApprove(e.target.checked)}
                    />
                    Approve &amp; recalculate immediately
                  </label>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Submits as pending HR approval
                  </span>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  disabled={adjSubmitting || adjReason.trim().length < 3}
                  onClick={() => void handleCreateAdjustment()}
                >
                  {adjSubmitting ? 'Saving…' : 'Submit Correction'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
