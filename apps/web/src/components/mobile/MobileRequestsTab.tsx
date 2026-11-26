import { useState } from 'react';
import { CalendarPlus, Clock4, UserCheck } from 'lucide-react';
import type {
  LeaveBalanceRecord,
  LeaveRequestRecord,
  LeaveTypeRecord,
  OvertimeRequestRecord,
} from '@timeos/shared';
import { Badge, Button, EmptyState, GlassPanel, Input, Label } from '@timeos/ui';
import { timeosApi } from '@/lib/api';

export interface MobileRequestsTabProps {
  accessToken: string | null;
  organizationId: string | null;
  linkedEmployeeId: string | null;
  leaveTypes: LeaveTypeRecord[];
  leaveBalances: LeaveBalanceRecord[];
  leaveRequests: LeaveRequestRecord[];
  overtimeRequests: OvertimeRequestRecord[];
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}

function requestStatusVariant(status: string): 'emerald' | 'amber' | 'red' | 'outline' {
  if (status === 'approved') return 'emerald';
  if (status === 'rejected' || status === 'cancelled') return 'red';
  if (status === 'pending') return 'amber';
  return 'outline';
}

export function MobileRequestsTab({
  accessToken,
  organizationId,
  linkedEmployeeId,
  leaveTypes,
  leaveBalances,
  leaveRequests,
  overtimeRequests,
  onRefresh,
  onError,
  onNotice,
}: MobileRequestsTabProps) {
  const [leaveTypeId, setLeaveTypeId] = useState(leaveTypes[0]?.id ?? '');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const [otDate, setOtDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [otMinutes, setOtMinutes] = useState('60');
  const [otReason, setOtReason] = useState('');
  const [submittingOt, setSubmittingOt] = useState(false);

  const activeLeaveTypeId = leaveTypeId || leaveTypes[0]?.id || '';

  const handleSubmitLeave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !organizationId || !linkedEmployeeId || !activeLeaveTypeId) return;
    setSubmittingLeave(true);
    try {
      await timeosApi.createLeaveRequest(accessToken, organizationId, {
        employeeId: linkedEmployeeId,
        leaveTypeId: activeLeaveTypeId,
        startDate,
        endDate,
        isHalfDay: false,
        reason: leaveReason.trim(),
      });
      setLeaveReason('');
      onNotice('Leave request submitted for approval.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to submit leave request');
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleSubmitOvertime = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !organizationId || !linkedEmployeeId) return;
    setSubmittingOt(true);
    try {
      await timeosApi.createOvertimeRequest(accessToken, organizationId, {
        employeeId: linkedEmployeeId,
        workDate: otDate,
        requestedMinutes: Number(otMinutes) || 60,
        reason: otReason.trim(),
      });
      setOtReason('');
      onNotice('Overtime request submitted.');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to submit overtime request');
    } finally {
      setSubmittingOt(false);
    }
  };

  if (!linkedEmployeeId) {
    return (
      <GlassPanel
        title="Employee Profile Required"
        description="Link your user account to an employee record to submit leave or overtime requests."
      >
        <EmptyState
          icon={<UserCheck className="h-5 w-5" />}
          title="No linked employee record"
          description="Ask an HR manager to associate your membership with an employee ID."
        />
      </GlassPanel>
    );
  }

  return (
    <div className="space-y-4">
      {leaveBalances.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {leaveBalances.map((bal) => (
            <div
              key={bal.id}
              className="rounded-xl border border-slate-200/80 bg-white/75 p-3 text-xs dark:border-white/10 dark:bg-slate-900/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {bal.leaveTypeName ?? 'Leave'}
                </span>
                <Badge variant="emerald">{bal.availableDays}d left</Badge>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Used {bal.usedDays}d · Pending {bal.pendingDays}d
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GlassPanel
          title="Apply Leave"
          description="Submit an on-the-go leave request tied to your accrual balance."
        >
          <form onSubmit={handleSubmitLeave} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mob-leave-type">Leave Type</Label>
              <select
                id="mob-leave-type"
                value={activeLeaveTypeId}
                onChange={(e) => setLeaveTypeId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
              >
                {leaveTypes.length === 0 ? (
                  <option value="">No leave types configured</option>
                ) : (
                  leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="mob-leave-start">Start Date</Label>
                <Input
                  id="mob-leave-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mob-leave-end">End Date</Label>
                <Input
                  id="mob-leave-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mob-leave-reason">Reason</Label>
              <Input
                id="mob-leave-reason"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Medical appointment or annual leave"
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={submittingLeave || !activeLeaveTypeId || leaveReason.trim().length < 3}
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Submit Leave Request
            </Button>
          </form>
        </GlassPanel>

        <GlassPanel
          title="Request Overtime"
          description="Submit overtime pre-approval or post-shift claim from mobile."
        >
          <form onSubmit={handleSubmitOvertime} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="mob-ot-date">Work Date</Label>
                <Input
                  id="mob-ot-date"
                  type="date"
                  value={otDate}
                  onChange={(e) => setOtDate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mob-ot-min">Requested Minutes</Label>
                <Input
                  id="mob-ot-min"
                  type="number"
                  min={15}
                  max={720}
                  value={otMinutes}
                  onChange={(e) => setOtMinutes(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="mob-ot-reason">Reason</Label>
              <Input
                id="mob-ot-reason"
                value={otReason}
                onChange={(e) => setOtReason(e.target.value)}
                placeholder="Site commissioning overtime"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={submittingOt || otReason.trim().length < 3}
            >
              <Clock4 className="h-3.5 w-3.5" aria-hidden="true" />
              Submit Overtime Request
            </Button>
          </form>
        </GlassPanel>
      </div>

      <GlassPanel
        title="Recent Mobile & ESS Requests"
        description="Track approval status across your submitted leave and overtime requests."
      >
        {leaveRequests.length === 0 && overtimeRequests.length === 0 ? (
          <p className="text-xs text-slate-500">No leave or overtime requests recorded yet.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {leaveRequests.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
              >
                <span>
                  <strong>Leave:</strong> {req.leaveTypeName ?? 'Leave'} ({req.startDate} to{' '}
                  {req.endDate})
                </span>
                <Badge variant={requestStatusVariant(req.status)}>{req.status}</Badge>
              </div>
            ))}
            {overtimeRequests.map((ot) => (
              <div
                key={ot.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
              >
                <span>
                  <strong>Overtime:</strong> {ot.workDate} · {ot.requestedMinutes}m ({ot.reason})
                </span>
                <Badge variant={requestStatusVariant(ot.status)}>{ot.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
