import { useCallback, useEffect, useState } from 'react';
import {
  Calculator,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  PAYROLL_COMPLIANCE_DISCLAIMER,
  type PayrollPeriodRecord,
  type PayrollPolicyRecord,
  type PayrollSummaryRecord,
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
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function PayrollPage() {
  const { accessToken, authContext, branches, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canManagePayroll =
    hasPermission('organizations.manage') || hasPermission('employees.manage');

  const [policy, setPolicy] = useState<PayrollPolicyRecord | null>(null);
  const [periods, setPeriods] = useState<PayrollPeriodRecord[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<PayrollPeriodRecord | null>(null);
  const [summaries, setSummaries] = useState<PayrollSummaryRecord[]>([]);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [periodForm, setPeriodForm] = useState({
    periodCode: `PAY-${new Date().toISOString().slice(0, 7)}`,
    label: `Payroll Prep ${new Date().toISOString().slice(0, 7)}`,
    startDate: `${new Date().toISOString().slice(0, 7)}-01`,
    endDate: new Date().toISOString().slice(0, 10),
  });

  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyForm, setPolicyForm] = useState({
    standardWorkingDaysPerMonth: '22',
    standardDailyHours: '8',
    lateGraceMinutes: '10',
    lateDeductionMultiplier: '1',
    earlyLeaveGraceMinutes: '5',
    earlyLeaveDeductionMultiplier: '1',
    overtimeMultiplier: '1.5',
    deductUnpaidLeave: true,
    deductAbsences: true,
    countApprovedAdjustments: true,
  });

  const loadPeriodDetail = useCallback(
    async (periodId: string) => {
      if (!accessToken || !orgId) return;
      const detail = await timeosApi.getPayrollPeriodDetail(accessToken, orgId, periodId);
      setSelectedPeriod(detail.period);
      setSummaries(detail.summaries);
    },
    [accessToken, orgId],
  );

  const loadPayroll = useCallback(async () => {
    if (!accessToken || !orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const branchFilter = selectedBranchId !== 'all' ? selectedBranchId : undefined;
      const [pol, periodList] = await Promise.all([
        timeosApi.getPayrollPolicy(accessToken, orgId, branchFilter),
        timeosApi.listPayrollPeriods(accessToken, orgId),
      ]);
      setPolicy(pol);
      setPolicyForm({
        standardWorkingDaysPerMonth: String(pol.standardWorkingDaysPerMonth),
        standardDailyHours: String(pol.standardDailyHours),
        lateGraceMinutes: String(pol.lateGraceMinutes),
        lateDeductionMultiplier: String(pol.lateDeductionMultiplier),
        earlyLeaveGraceMinutes: String(pol.earlyLeaveGraceMinutes),
        earlyLeaveDeductionMultiplier: String(pol.earlyLeaveDeductionMultiplier),
        overtimeMultiplier: String(pol.overtimeMultiplier),
        deductUnpaidLeave: pol.deductUnpaidLeave,
        deductAbsences: pol.deductAbsences,
        countApprovedAdjustments: pol.countApprovedAdjustments,
      });
      setPeriods(periodList);
      if (periodList[0]) {
        await loadPeriodDetail(periodList[0].id);
      } else {
        setSelectedPeriod(null);
        setSummaries([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load payroll preparation workspace');
    } finally {
      setLoading(false);
    }
  }, [accessToken, loadPeriodDetail, orgId, selectedBranchId]);

  useEffect(() => {
    void loadPayroll();
  }, [loadPayroll]);

  const handleSavePolicy = async () => {
    if (!accessToken || !orgId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const updated = await timeosApi.upsertPayrollPolicy(accessToken, orgId, {
        branchId: selectedBranchId !== 'all' ? selectedBranchId : null,
        name: policy?.name ?? 'Default Payroll Prep Policy',
        standardWorkingDaysPerMonth: Number(policyForm.standardWorkingDaysPerMonth) || 22,
        standardDailyHours: Number(policyForm.standardDailyHours) || 8,
        lateGraceMinutes: Number(policyForm.lateGraceMinutes) || 0,
        lateDeductionMultiplier: Number(policyForm.lateDeductionMultiplier) || 1,
        earlyLeaveGraceMinutes: Number(policyForm.earlyLeaveGraceMinutes) || 0,
        earlyLeaveDeductionMultiplier: Number(policyForm.earlyLeaveDeductionMultiplier) || 1,
        overtimeMultiplier: Number(policyForm.overtimeMultiplier) || 1.5,
        weekendOvertimeMultiplier: 2,
        deductUnpaidLeave: policyForm.deductUnpaidLeave,
        deductAbsences: policyForm.deductAbsences,
        countApprovedAdjustments: policyForm.countApprovedAdjustments,
      });
      setPolicy(updated);
      setPolicyOpen(false);
      setNotice('Payroll preparation rule policy saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save payroll policy');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePeriod = async () => {
    if (!accessToken || !orgId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await timeosApi.createPayrollPeriod(accessToken, orgId, {
        branchId: selectedBranchId !== 'all' ? selectedBranchId : null,
        periodCode: periodForm.periodCode.trim(),
        label: periodForm.label.trim(),
        startDate: periodForm.startDate,
        endDate: periodForm.endDate,
      });
      setCreateOpen(false);
      setNotice(`Payroll period ${created.periodCode} created.`);
      await loadPayroll();
      await loadPeriodDetail(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create payroll period');
    } finally {
      setBusy(false);
    }
  };

  const handleCalculate = async () => {
    if (!accessToken || !orgId || !selectedPeriod) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await timeosApi.calculatePayrollPeriod(accessToken, orgId, selectedPeriod.id, {});
      setSelectedPeriod(res.period);
      setSummaries(res.summaries);
      setNotice(`Calculated ${res.summaries.length} employee payroll summaries.`);
      await loadPayroll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payroll calculation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLock = async () => {
    if (!accessToken || !orgId || !selectedPeriod) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const locked = await timeosApi.lockPayrollPeriod(accessToken, orgId, selectedPeriod.id, {
        lockNote: 'Finalized via TimeOS Payroll Preparation workspace',
      });
      setSelectedPeriod(locked);
      setNotice(`Payroll period ${locked.periodCode} locked against modifications.`);
      await loadPayroll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to lock payroll period');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    if (!accessToken || !orgId || !selectedPeriod) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const { blob, fileName } = await timeosApi.downloadReportExport(accessToken, orgId, {
        reportType: 'payroll_summary',
        format,
        payrollPeriodId: selectedPeriod.id,
      });
      triggerBlobDownload(blob, fileName);
      setNotice(`Downloaded ${fileName}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payroll Preparation"
        description="Aggregate payable days, working days, absences, paid/unpaid leave, overtime, deductions, approved adjustments, and period locks."
        phaseBadge="Phase 7 · Payroll Prep"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManagePayroll && (
              <>
                <Button variant="outline" size="sm" onClick={() => setPolicyOpen(true)}>
                  Configure Rules
                </Button>
                <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  New Pay Period
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Compliance Disclaimer Banner */}
      <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{policy?.complianceDisclaimer ?? PAYROLL_COMPLIANCE_DISCLAIMER}</span>
      </div>

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadPayroll()} />}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading payroll preparation periods..." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Periods list */}
          <GlassPanel
            className="lg:col-span-4"
            title={`Pay Periods (${periods.length})`}
            description={
              branches.length > 0 && selectedBranchId !== 'all'
                ? 'Scoped to active branch selection'
                : 'Organization-wide preparation periods'
            }
          >
            {periods.length === 0 ? (
              <EmptyState
                icon={<Calculator className="h-5 w-5" />}
                title="No payroll periods"
                description="Create a period to aggregate attendance, leave, and approved adjustments."
              />
            ) : (
              <div className="space-y-2 text-xs">
                {periods.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void loadPeriodDetail(p.id)}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                      selectedPeriod?.id === p.id
                        ? 'border-brand-500 bg-brand-500/10'
                        : 'border-slate-200/75 bg-white/60 hover:bg-white dark:border-white/10 dark:bg-slate-900/50'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{p.label}</p>
                      <p className="font-mono text-[10px] text-slate-500">
                        {p.periodCode} · {p.startDate} → {p.endDate}
                      </p>
                    </div>
                    <Badge
                      variant={
                        p.status === 'locked'
                          ? 'emerald'
                          : p.status === 'calculated'
                            ? 'teal'
                            : 'outline'
                      }
                    >
                      {p.status}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>

          {/* Active period breakdown */}
          <GlassPanel
            className="lg:col-span-8"
            title={selectedPeriod ? selectedPeriod.label : 'Select a Payroll Period'}
            description={
              selectedPeriod
                ? `${selectedPeriod.periodCode} (${selectedPeriod.startDate} to ${selectedPeriod.endDate}) · ${selectedPeriod.employeeCount} employees`
                : 'Choose a period on the left to inspect or calculate payroll preparation metrics.'
            }
            actions={
              selectedPeriod && (
                <div className="flex flex-wrap items-center gap-2">
                  {canManagePayroll && selectedPeriod.status !== 'locked' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleCalculate()}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                      Calculate
                    </Button>
                  )}
                  {canManagePayroll && selectedPeriod.status === 'calculated' && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleLock()}
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Lock Period
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleExport('xlsx')}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    Excel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleExport('pdf')}
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    PDF
                  </Button>
                </div>
              )
            }
          >
            {!selectedPeriod ? (
              <p className="text-xs text-slate-500">No period selected.</p>
            ) : summaries.length === 0 ? (
              <EmptyState
                icon={<Calculator className="h-5 w-5" />}
                title="Period not calculated yet"
                description="Click Calculate to aggregate daily attendance, approved leave, overtime, deductions, and HR adjustments."
              />
            ) : (
              <div className="space-y-3">
                {selectedPeriod.status === 'locked' && selectedPeriod.digestSha256 && (
                  <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                    Locked Digest (SHA-256): {selectedPeriod.digestSha256.slice(0, 24)}…
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[11px] text-slate-500 dark:border-white/10">
                        <th className="py-2 pr-3">Employee</th>
                        <th className="py-2 px-2 text-right">Work d</th>
                        <th className="py-2 px-2 text-right">Pres d</th>
                        <th className="py-2 px-2 text-right">Abs d</th>
                        <th className="py-2 px-2 text-right">Paid L</th>
                        <th className="py-2 px-2 text-right">Unpaid L</th>
                        <th className="py-2 px-2 text-right">Payable</th>
                        <th className="py-2 px-2 text-right">OT hrs</th>
                        <th className="py-2 px-2 text-right">Late Ded</th>
                        <th className="py-2 px-2 text-right">Early Ded</th>
                        <th className="py-2 pl-2 text-right">Adj</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaries.map((s) => (
                        <tr
                          key={s.id}
                          className="border-b border-slate-200/50 dark:border-white/[0.06]"
                        >
                          <td className="py-2 pr-3 font-medium">
                            {s.employeeCode ?? s.employeeId.slice(0, 6)} · {s.employeeName ?? 'Employee'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono">{s.workingDays}</td>
                          <td className="py-2 px-2 text-right font-mono">{s.presentDays}</td>
                          <td className="py-2 px-2 text-right font-mono">{s.absentDays}</td>
                          <td className="py-2 px-2 text-right font-mono">{s.paidLeaveDays}</td>
                          <td className="py-2 px-2 text-right font-mono">{s.unpaidLeaveDays}</td>
                          <td className="py-2 px-2 text-right font-mono font-bold text-brand-600 dark:text-brand-400">
                            {s.payableDays}
                          </td>
                          <td className="py-2 px-2 text-right font-mono">{s.overtimeHours}</td>
                          <td className="py-2 px-2 text-right font-mono">{s.lateDeductionMinutes}m</td>
                          <td className="py-2 px-2 text-right font-mono">{s.earlyDeductionMinutes}m</td>
                          <td className="py-2 pl-2 text-right font-mono">
                            {s.approvedAdjustmentCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </GlassPanel>
        </div>
      )}

      {/* Create Period Modal */}
      <GlassModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        size="md"
        title="Create Payroll Preparation Period"
      >
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label htmlFor="pay-code">Period Code</Label>
            <Input
              id="pay-code"
              value={periodForm.periodCode}
              onChange={(e) => setPeriodForm((s) => ({ ...s, periodCode: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pay-label">Label</Label>
            <Input
              id="pay-label"
              value={periodForm.label}
              onChange={(e) => setPeriodForm((s) => ({ ...s, label: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="pay-start">Start Date</Label>
              <Input
                id="pay-start"
                type="date"
                value={periodForm.startDate}
                onChange={(e) => setPeriodForm((s) => ({ ...s, startDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pay-end">End Date</Label>
              <Input
                id="pay-end"
                type="date"
                value={periodForm.endDate}
                onChange={(e) => setPeriodForm((s) => ({ ...s, endDate: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void handleCreatePeriod()}>
              Create Period
            </Button>
          </div>
        </div>
      </GlassModal>

      {/* Policy Modal */}
      <GlassModal
        open={policyOpen}
        onOpenChange={setPolicyOpen}
        size="md"
        title="Payroll Preparation Policy Rules"
        description="Configure grace periods, multipliers, leave/absence deductions, and approved adjustment inclusion."
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="pol-workdays">Standard Working Days/Month</Label>
              <Input
                id="pol-workdays"
                type="number"
                value={policyForm.standardWorkingDaysPerMonth}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, standardWorkingDaysPerMonth: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-otmult">Overtime Multiplier</Label>
              <Input
                id="pol-otmult"
                type="number"
                step="0.1"
                value={policyForm.overtimeMultiplier}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, overtimeMultiplier: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-late-grace">Late Grace (m)</Label>
              <Input
                id="pol-late-grace"
                type="number"
                value={policyForm.lateGraceMinutes}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, lateGraceMinutes: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pol-early-grace">Early Departure Grace (m)</Label>
              <Input
                id="pol-early-grace"
                type="number"
                value={policyForm.earlyLeaveGraceMinutes}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, earlyLeaveGraceMinutes: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={policyForm.deductUnpaidLeave}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, deductUnpaidLeave: e.target.checked }))
                }
              />
              Deduct unpaid leave from payable days
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={policyForm.deductAbsences}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, deductAbsences: e.target.checked }))
                }
              />
              Deduct unexcused absences from payable days
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={policyForm.countApprovedAdjustments}
                onChange={(e) =>
                  setPolicyForm((s) => ({ ...s, countApprovedAdjustments: e.target.checked }))
                }
              />
              Include approved attendance adjustments
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPolicyOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void handleSavePolicy()}>
              Save Rules
            </Button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
