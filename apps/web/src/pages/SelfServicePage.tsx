import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Download, Eye, FileText, ListChecks, Plus, UserCircle2 } from 'lucide-react';
import type {
  AnnouncementRecord,
  AttendanceAdjustmentRecord,
  AttendanceDailySummaryRecord,
  EmployeeDocumentRecord,
  HolidayRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OvertimeRequestRecord,
  RosterEntryRecord,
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
import { PdfPreviewModal } from '@/components/common/PdfPreviewModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { formatPdfSizeKb, triggerPdfBlobDownload } from '@/lib/pdf';
import { useAuth } from '@/providers/auth-context';

function currentMonthIso(): string {
  return new Date().toISOString().slice(0, 7);
}

function monthRange(month: string): { startDate: string; endDate: string } {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr) || new Date().getUTCFullYear();
  const m = Number(mStr) || 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function statusBadge(status: string): 'emerald' | 'amber' | 'red' | 'teal' | 'outline' {
  switch (status) {
    case 'approved':
    case 'present':
      return 'emerald';
    case 'rejected':
    case 'absent':
      return 'red';
    case 'pending':
    case 'late':
      return 'amber';
    case 'on_leave':
    case 'holiday':
      return 'teal';
    default:
      return 'outline';
  }
}

export function SelfServicePage() {
  const { accessToken, authContext, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canRead = hasPermission('attendance.read');

  const [month, setMonth] = useState(() => currentMonthIso());
  const [linkedEmployeeId, setLinkedEmployeeId] = useState<string | null>(null);
  const [timesheetSummary, setTimesheetSummary] = useState({
    totalDays: 0,
    presentDays: 0,
    lateDays: 0,
    absentDays: 0,
    totalNetMinutes: 0,
    totalOvertimeMinutes: 0,
  });
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [dailyLogs, setDailyLogs] = useState<AttendanceDailySummaryRecord[]>([]);
  const [schedule, setSchedule] = useState<RosterEntryRecord[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRecord[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [otRequests, setOtRequests] = useState<OvertimeRequestRecord[]>([]);
  const [disputes, setDisputes] = useState<AttendanceAdjustmentRecord[]>([]);
  const [documents, setDocuments] = useState<EmployeeDocumentRecord[]>([]);
  const [previewDoc, setPreviewDoc] = useState<{
    doc: EmployeeDocumentRecord;
    objectUrl: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Quick request modals
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  const [otOpen, setOtOpen] = useState(false);
  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [otMinutes, setOtMinutes] = useState('90');
  const [otReason, setOtReason] = useState('');

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeDate, setDisputeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [disputeReason, setDisputeReason] = useState('');

  const loadEss = useCallback(async () => {
    if (!accessToken || !orgId || !canRead) return;
    setLoading(true);
    setErrorMsg(null);
    const { startDate, endDate } = monthRange(month);
    try {
      const [overview, types] = await Promise.all([
        timeosApi.getSelfServiceOverview(accessToken, orgId, month),
        timeosApi.listLeaveTypes(accessToken, orgId),
      ]);
      setLinkedEmployeeId(overview.linkedEmployeeId);
      setTimesheetSummary(overview.timesheetSummary);
      setAnnouncements(overview.announcements);
      setHolidays(overview.holidays);
      setLeaveTypes(types);
      if (types[0] && !leaveTypeId) setLeaveTypeId(types[0].id);

      if (overview.linkedEmployeeId) {
        const empId = overview.linkedEmployeeId;
        const [dailyRes, rosterRes, bals, lReqs, otReqs, adjRes, empDocs] = await Promise.all([
          timeosApi.listDailyAttendance(accessToken, orgId, {
            employeeId: empId,
            startDate,
            endDate,
            limit: 40,
          }),
          timeosApi.getRosterGrid(accessToken, orgId, {
            employeeId: empId,
            startDate,
            endDate,
          }),
          timeosApi.listLeaveBalances(accessToken, orgId, {
            employeeId: empId,
            year: Number(month.slice(0, 4)),
          }),
          timeosApi.listLeaveRequests(accessToken, orgId, { employeeId: empId }),
          timeosApi.listOvertimeRequests(accessToken, orgId, { employeeId: empId }),
          timeosApi.listAttendanceAdjustments(accessToken, orgId, { employeeId: empId }),
          timeosApi
            .listEmployeeDocuments(accessToken, orgId, empId)
            .catch(() => [] as EmployeeDocumentRecord[]),
        ]);
        setDailyLogs(dailyRes.items);
        setSchedule(rosterRes?.entries ?? []);
        setBalances(bals);
        setLeaveRequests(lReqs);
        setOtRequests(otReqs);
        setDisputes(adjRes.items);
        setDocuments(empDocs);
      } else {
        setDailyLogs([]);
        setSchedule([]);
        setBalances([]);
        setLeaveRequests([]);
        setOtRequests([]);
        setDisputes([]);
        setDocuments([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Employee Self-Service data');
    } finally {
      setLoading(false);
    }
  }, [accessToken, canRead, leaveTypeId, month, orgId]);

  const closePdfPreview = useCallback(() => {
    setPreviewDoc((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) URL.revokeObjectURL(previewDoc.objectUrl);
    };
  }, [previewDoc]);

  const handleViewMyDocument = async (doc: EmployeeDocumentRecord) => {
    if (!accessToken || !orgId || !linkedEmployeeId) return;
    try {
      const { blob } = await timeosApi.fetchEmployeeDocumentBlob(
        accessToken,
        orgId,
        linkedEmployeeId,
        doc.id,
        false,
      );
      closePdfPreview();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({ doc, objectUrl });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to preview document PDF');
    }
  };

  const handleDownloadMyDocument = async (doc: EmployeeDocumentRecord) => {
    if (!accessToken || !orgId || !linkedEmployeeId) return;
    try {
      const { blob } = await timeosApi.fetchEmployeeDocumentBlob(
        accessToken,
        orgId,
        linkedEmployeeId,
        doc.id,
        true,
      );
      triggerPdfBlobDownload(blob, doc.fileName || `${doc.title}.pdf`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to download document PDF');
    }
  };

  useEffect(() => {
    void loadEss();
  }, [loadEss]);

  const handleSubmitLeave = async () => {
    if (!accessToken || !orgId || !linkedEmployeeId || !leaveTypeId) return;
    setSaving(true);
    try {
      await timeosApi.createLeaveRequest(accessToken, orgId, {
        employeeId: linkedEmployeeId,
        leaveTypeId,
        startDate: leaveStart,
        endDate: leaveEnd,
        isHalfDay: false,
        reason: leaveReason.trim(),
      });
      setLeaveOpen(false);
      setLeaveReason('');
      await loadEss();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Leave application failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitOvertime = async () => {
    if (!accessToken || !orgId || !linkedEmployeeId) return;
    setSaving(true);
    try {
      await timeosApi.createOvertimeRequest(accessToken, orgId, {
        employeeId: linkedEmployeeId,
        workDate: otDate,
        requestedMinutes: Number(otMinutes) || 60,
        reason: otReason.trim(),
      });
      setOtOpen(false);
      setOtReason('');
      await loadEss();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Overtime request failed');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitDispute = async () => {
    if (!accessToken || !orgId || !linkedEmployeeId) return;
    setSaving(true);
    try {
      await timeosApi.createAttendanceAdjustment(accessToken, orgId, {
        employeeId: linkedEmployeeId,
        workDate: disputeDate,
        adjustmentType: 'add_punch',
        reason: disputeReason.trim(),
        adjustmentPayload: { source: 'employee_self_service_dispute' },
      });
      setDisputeOpen(false);
      setDisputeReason('');
      await loadEss();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Attendance dispute submission failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Employee Self-Service Portal"
        description="Inspect monthly timesheets, upcoming shifts, leave balances, company notices, and track requests."
        phaseBadge="Phase 5 · ESS Portal"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Timesheet month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-40"
            />
            {linkedEmployeeId && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={leaveTypes.length === 0}
                  onClick={() => setLeaveOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Apply Leave
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setOtOpen(true)}>
                  Request OT
                </Button>
                <Button variant="outline" size="sm" onClick={() => setDisputeOpen(true)}>
                  Raise Dispute
                </Button>
              </>
            )}
          </div>
        }
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadEss()} />}

      {!loading && !linkedEmployeeId && (
        <GlassPanel
          className="mb-4"
          title="No Employee Profile Linked"
          description="Your organization membership does not yet reference an employee record."
        >
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Company announcements and upcoming holidays remain visible below. Ask your HR admin to
            link your user membership to an employee profile to unlock personal timesheets, leave
            applications, and attendance disputes.
          </p>
        </GlassPanel>
      )}

      {/* Monthly Timesheet KPI Cards */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <GlassPanel>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Net Hours ({month})
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {formatHours(timesheetSummary.totalNetMinutes)}
          </p>
        </GlassPanel>
        <GlassPanel>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Present / Late
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {timesheetSummary.presentDays}d / {timesheetSummary.lateDays} late
          </p>
        </GlassPanel>
        <GlassPanel>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Overtime Logged
          </p>
          <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatHours(timesheetSummary.totalOvertimeMinutes)}
          </p>
        </GlassPanel>
        <GlassPanel>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Open / Tracked Requests
          </p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {leaveRequests.length + otRequests.length + disputes.length}
          </p>
        </GlassPanel>
      </div>

      {loading ? (
        <LoadingState label="Loading Employee Self-Service dashboard..." />
      ) : (
        <Tabs defaultValue="timesheet">
          <TabsList>
            <TabsTrigger value="timesheet">Timesheet &amp; Shifts</TabsTrigger>
            <TabsTrigger value="leave">Leave &amp; Requests</TabsTrigger>
            <TabsTrigger value="documents">My IDs &amp; Docs ({documents.length})</TabsTrigger>
            <TabsTrigger value="notices">Notices &amp; Holidays</TabsTrigger>
          </TabsList>

          <TabsContent value="timesheet">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <GlassPanel title="Monthly Timesheet" description={`Calculated attendance for ${month}`}>
                {dailyLogs.length === 0 ? (
                  <EmptyState
                    icon={<ListChecks className="h-5 w-5" />}
                    title="No attendance logs in this month"
                    description="Calculated biometric and punch daily logs appear here."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {dailyLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold">
                            {log.workDate}
                          </span>
                          <Badge variant={statusBadge(log.status)}>{log.status}</Badge>
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatHours(log.netWorkMinutes)}
                          {log.overtimeMinutes > 0 ? ` (+${log.overtimeMinutes}m OT)` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>

              <GlassPanel title="Assigned Shift Schedule" description={`Scheduled roster entries for ${month}`}>
                {schedule.length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock className="h-5 w-5" />}
                    title="No shifts published for this month"
                    description="Assigned shifts and rotational schedules appear here."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {schedule.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold">
                            {entry.rosterDate}
                          </span>
                          <Badge variant={entry.isOffDay ? 'outline' : 'emerald'}>
                            {entry.isOffDay ? 'Off Day' : entry.shiftName}
                          </Badge>
                        </div>
                        {!entry.isOffDay && entry.startTime && entry.endTime && (
                          <span className="font-mono text-[11px] text-slate-500">
                            {entry.startTime}–{entry.endTime}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>

          <TabsContent value="leave">
            <div className="space-y-4">
              <GlassPanel title="Personal Leave Balances" description="Current annual entitlement and available days">
                {balances.length === 0 ? (
                  <EmptyState
                    icon={<UserCircle2 className="h-5 w-5" />}
                    title="No leave balances yet"
                    description="Leave allowances appear once HR runs annual or monthly accruals."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {balances.map((b) => (
                      <div
                        key={b.id}
                        className="rounded-xl border border-slate-200/75 bg-white/60 p-3 text-xs dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{b.leaveTypeName}</span>
                          <Badge variant="emerald">{b.availableDays}d left</Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Used: {b.usedDays}d · Pending: {b.pendingDays}d
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>

              <GlassPanel
                title="Request Approval Tracker"
                description="Live approval status for your leave, overtime, and attendance dispute submissions."
              >
                {leaveRequests.length === 0 && otRequests.length === 0 && disputes.length === 0 ? (
                  <EmptyState
                    icon={<CheckCircle2 className="h-5 w-5" />}
                    title="No requests submitted"
                    description="Use Apply Leave, Request OT, or Raise Dispute above."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {leaveRequests.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <span>
                          <strong>Leave:</strong> {r.leaveTypeName ?? 'Leave'} ({r.startDate} →{' '}
                          {r.endDate}) · Step {r.currentStep}/{r.totalSteps}
                        </span>
                        <Badge variant={statusBadge(r.status)}>{r.status}</Badge>
                      </div>
                    ))}
                    {otRequests.map((ot) => (
                      <div
                        key={ot.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <span>
                          <strong>Overtime:</strong> {ot.workDate} ({ot.requestedMinutes}m)
                        </span>
                        <Badge variant={statusBadge(ot.status)}>{ot.status}</Badge>
                      </div>
                    ))}
                    {disputes.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <span>
                          <strong>Attendance Dispute:</strong> {d.workDate} · {d.reason}
                        </span>
                        <Badge variant={statusBadge(d.status)}>{d.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>

          <TabsContent value="documents">
            <GlassPanel
              title="My Stored IDs & Compliance Documents"
              description="National ID, Passport, Iqama, and Work Permit records stored securely by HR."
            >
              {documents.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-5 w-5" />}
                  title="No personal documents stored"
                  description="HR-uploaded ID PDFs and compliance certificates appear here for viewing."
                />
              ) : (
                <div className="space-y-2 text-xs">
                  {documents.map((doc) => {
                    const sizeLabel = formatPdfSizeKb(doc.fileSizeBytes);
                    return (
                      <div
                        key={doc.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {doc.title}
                            </span>
                            <Badge variant="outline">{doc.documentType}</Badge>
                            <Badge variant={doc.status === 'valid' ? 'emerald' : 'amber'}>
                              {doc.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {doc.documentNumber ? `#${doc.documentNumber} · ` : ''}
                            Expires: {doc.expiresOn ?? 'No expiry'}
                            {doc.storagePath
                              ? ` · PDF: ${doc.fileName ?? 'Stored PDF'}${sizeLabel ? ` (${sizeLabel})` : ''}`
                              : ''}
                          </p>
                        </div>
                        {doc.storagePath && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => void handleViewMyDocument(doc)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View PDF
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleDownloadMyDocument(doc)}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          <TabsContent value="notices">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <GlassPanel title="Company & Branch Announcements">
                {announcements.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="h-5 w-5" />}
                    title="No active notices"
                    description="Company announcements appear here."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {announcements.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{a.title}</span>
                          <Badge variant={a.priority === 'urgent' ? 'red' : 'outline'}>
                            {a.priority}
                          </Badge>
                        </div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{a.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>

              <GlassPanel title="Upcoming Holidays">
                {holidays.length === 0 ? (
                  <EmptyState
                    icon={<CalendarClock className="h-5 w-5" />}
                    title="No upcoming holidays"
                    description="Configured national, company, and branch holidays appear here."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {holidays.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/[0.08] dark:bg-slate-900/50"
                      >
                        <span className="font-semibold">{h.name}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="teal">{h.scope}</Badge>
                          <span className="font-mono text-[11px]">{h.holidayDate}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>
        </Tabs>
      )}

      {/* Quick Request Modals */}
      <GlassModal open={leaveOpen} onOpenChange={setLeaveOpen} size="md" title="Apply for Leave">
        <div className="space-y-3">
          <div>
            <Label htmlFor="ess-lt">Leave Type</Label>
            <select
              id="ess-lt"
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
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
              <Label htmlFor="ess-ls">Start Date</Label>
              <Input
                id="ess-ls"
                type="date"
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ess-le">End Date</Label>
              <Input
                id="ess-le"
                type="date"
                value={leaveEnd}
                onChange={(e) => setLeaveEnd(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="ess-lr">Reason</Label>
            <Input
              id="ess-lr"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Personal travel"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || leaveReason.trim().length < 3}
              onClick={() => void handleSubmitLeave()}
            >
              Submit Leave
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal open={otOpen} onOpenChange={setOtOpen} size="md" title="Request Overtime">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="ess-otd">Work Date</Label>
              <Input
                id="ess-otd"
                type="date"
                value={otDate}
                onChange={(e) => setOtDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ess-otm">Minutes</Label>
              <Input
                id="ess-otm"
                type="number"
                value={otMinutes}
                onChange={(e) => setOtMinutes(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="ess-otr">Reason</Label>
            <Input
              id="ess-otr"
              value={otReason}
              onChange={(e) => setOtReason(e.target.value)}
              placeholder="Late night maintenance"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOtOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || otReason.trim().length < 3}
              onClick={() => void handleSubmitOvertime()}
            >
              Submit Overtime
            </Button>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={disputeOpen}
        onOpenChange={setDisputeOpen}
        size="md"
        title="Raise Attendance Dispute"
        description="Submits an adjustment dispute for manager/HR review."
      >
        <div className="space-y-3">
          <div>
            <Label htmlFor="ess-dd">Affected Work Date</Label>
            <Input
              id="ess-dd"
              type="date"
              value={disputeDate}
              onChange={(e) => setDisputeDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ess-dr">Dispute Explanation</Label>
            <Input
              id="ess-dr"
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Forgot to punch out at 17:00 gate"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setDisputeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={saving || disputeReason.trim().length < 3}
              onClick={() => void handleSubmitDispute()}
            >
              Submit Dispute
            </Button>
          </div>
        </div>
      </GlassModal>

      <PdfPreviewModal
        open={Boolean(previewDoc)}
        title={previewDoc ? previewDoc.doc.title : ''}
        fileName={previewDoc?.doc.fileName ?? `${previewDoc?.doc.title ?? 'document'}.pdf`}
        objectUrl={previewDoc?.objectUrl ?? null}
        onDownload={previewDoc ? () => void handleDownloadMyDocument(previewDoc.doc) : undefined}
        onClose={closePdfPreview}
      />
    </div>
  );
}
