import { useCallback, useEffect, useState } from 'react';
import { Eye, FileBarChart2, FileSpreadsheet, FileText, Sparkles } from 'lucide-react';
import type {
  AiReportSummaryRecord,
  PayrollPeriodRecord,
  ReportCatalogItem,
  ReportDataset,
  ReportExportJobRecord,
  ReportType,
} from '@timeos/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  GlassCard,
  GlassPanel,
  Input,
  Label,
  LoadingState,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

// Ensure browser bundle keeps the 13-report catalog statically available even before fetch resolves
const DEFAULT_CATALOG: ReportCatalogItem[] = [
  {
    reportType: 'daily_attendance',
    title: 'Daily Attendance Report',
    description: 'Daily employee attendance records, shift status, worked hours, and exceptions.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'monthly_attendance',
    title: 'Monthly Attendance Report',
    description: 'Aggregated monthly present, late, half-day, absent, net work, and overtime metrics.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'employee_timesheet',
    title: 'Employee Timesheet',
    description: 'Detailed chronological daily in/out timestamps, breaks, net hours, and adjustments.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'branch_attendance',
    title: 'Branch Attendance Report',
    description: 'Site-by-site attendance compliance, headcount coverage, tardiness, and overtime.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'department_attendance',
    title: 'Department Attendance Report',
    description: 'Department-level attendance breakdown across present days, absences, and overtime.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'absence',
    title: 'Absence Report',
    description: 'Unexcused absences and missing-attendance dates scoped by branch and period.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'late_arrival',
    title: 'Late Arrival Report',
    description: 'Employees with recorded late arrival minutes exceeding scheduled grace thresholds.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'early_departure',
    title: 'Early Departure Report',
    description: 'Early check-out incidents and deducted departure minutes for the period.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'overtime',
    title: 'Overtime Report',
    description: 'Calculated overtime hours alongside overtime request approvals and variance.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'shift_allocation',
    title: 'Shift Allocation Report',
    description: 'Published roster assignments, shift schedules, and off-day distributions.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'leave_balance',
    title: 'Leave Balance Report',
    description: 'Entitled, accrued, carried-over, used, pending, and available days by leave type.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'device_health',
    title: 'Device Health Report',
    description: 'Biometric terminal connectivity, last heartbeat/sync latency, firmware, and status.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
  },
  {
    reportType: 'payroll_summary',
    title: 'Payroll Preparation Summary',
    description: 'Working, present, absent, paid/unpaid leave, payable days, deductions & lock digest.',
    supportedFormats: ['xlsx', 'pdf', 'csv', 'json'],
    requiresPayrollPeriod: true,
  },
];

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { accessToken, authContext, selectedBranchId } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;

  const [catalog, setCatalog] = useState<ReportCatalogItem[]>(DEFAULT_CATALOG);
  const [jobs, setJobs] = useState<ReportExportJobRecord[]>([]);
  const [periods, setPeriods] = useState<PayrollPeriodRecord[]>([]);
  const [preview, setPreview] = useState<ReportDataset | null>(null);
  const [aiSummary, setAiSummary] = useState<AiReportSummaryRecord | null>(null);

  const [startDate, setStartDate] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payrollPeriodId, setPayrollPeriodId] = useState('');

  const [loading, setLoading] = useState(false);
  const [busyType, setBusyType] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadReportsData = useCallback(async () => {
    if (!accessToken || !orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cat, jobList, periodList] = await Promise.all([
        timeosApi.getReportCatalog(accessToken, orgId),
        timeosApi.listReportExportJobs(accessToken, orgId),
        timeosApi.listPayrollPeriods(accessToken, orgId),
      ]);
      if (Array.isArray(cat) && cat.length > 0) setCatalog(cat);
      setJobs(Array.isArray(jobList) ? jobList : []);
      setPeriods(Array.isArray(periodList) ? periodList : []);
      if (periodList[0] && !payrollPeriodId) setPayrollPeriodId(periodList[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load reports catalog');
    } finally {
      setLoading(false);
    }
  }, [accessToken, orgId, payrollPeriodId]);

  useEffect(() => {
    void loadReportsData();
  }, [loadReportsData]);

  const buildFilterPayload = (reportType: ReportType) => ({
    reportType,
    startDate,
    endDate,
    ...(selectedBranchId !== 'all' ? { branchId: selectedBranchId } : {}),
    ...(reportType === 'payroll_summary' && payrollPeriodId ? { payrollPeriodId } : {}),
  });

  const handlePreview = async (reportType: ReportType) => {
    if (!accessToken || !orgId) return;
    setBusyType(reportType);
    setErrorMsg(null);
    try {
      const data = await timeosApi.previewReport(accessToken, orgId, {
        ...buildFilterPayload(reportType),
        format: 'json',
      });
      setPreview(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to preview report');
    } finally {
      setBusyType(null);
    }
  };

  const handleExport = async (reportType: ReportType, format: 'xlsx' | 'pdf' | 'csv') => {
    if (!accessToken || !orgId) return;
    setBusyType(`${reportType}:${format}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const { blob, fileName } = await timeosApi.downloadReportExport(accessToken, orgId, {
        ...buildFilterPayload(reportType),
        format,
      });
      downloadBlob(blob, fileName);
      setNotice(`Generated and downloaded ${fileName}`);
      await loadReportsData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Report export failed');
    } finally {
      setBusyType(null);
    }
  };

  const handleSummarize = async (reportType: ReportType) => {
    if (!accessToken || !orgId) return;
    setBusyType(`${reportType}:ai`);
    setErrorMsg(null);
    try {
      const summary = await timeosApi.summarizeReport(accessToken, orgId, {
        ...buildFilterPayload(reportType),
        format: 'json',
      });
      setAiSummary(summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to summarize report');
    } finally {
      setBusyType(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        description="Operational attendance reports, device health audits, payroll summaries, and native Excel (.xlsx) & PDF exports."
        phaseBadge="Phase 7 · 13 Reports"
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadReportsData()} />}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {/* Filter Bar */}
      <GlassPanel title="Report Filter Window" description="Scoped automatically by active branch and RBAC access.">
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="rep-start">Start Date</Label>
            <Input
              id="rep-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rep-end">End Date</Label>
            <Input
              id="rep-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rep-payroll">Payroll Period (Payroll Summary)</Label>
            <select
              id="rep-payroll"
              value={payrollPeriodId}
              onChange={(e) => setPayrollPeriodId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
            >
              <option value="">Latest calculated payroll period</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.periodCode} · {p.label} ({p.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </GlassPanel>

      {loading ? (
        <LoadingState label="Loading report catalog and history..." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {catalog.map((report) => (
              <GlassCard
                key={report.reportType}
                padding="md"
                className="flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileBarChart2
                        className="h-4 w-4 text-brand-600 dark:text-brand-400"
                        aria-hidden="true"
                      />
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {report.title}
                      </h2>
                    </div>
                    <Badge variant="emerald">Live</Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {report.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/[0.07]">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyType !== null}
                    onClick={() => void handlePreview(report.reportType)}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Preview
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyType !== null}
                    onClick={() => void handleSummarize(report.reportType)}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    AI Summary
                  </Button>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyType !== null}
                      onClick={() => void handleExport(report.reportType, 'xlsx')}
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                      Excel
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busyType !== null}
                      onClick={() => void handleExport(report.reportType, 'pdf')}
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      PDF
                    </Button>
                  </div>
                </div>
              </GlassCard>
            ))}
          </div>

          {aiSummary && (
            <GlassPanel
              title={`AI Report Summary: ${aiSummary.title}`}
              description={`Period ${aiSummary.periodStart} to ${aiSummary.periodEnd} · Scope: ${aiSummary.dataScopeLabel} · ${aiSummary.usedFallback ? 'Non-AI Fallback' : aiSummary.providerUsed}`}
            >
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="amber">{aiSummary.predictionLabel}</Badge>
                  <Badge variant="emerald">{aiSummary.dataScopeLabel}</Badge>
                </div>
                <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                  {aiSummary.summaryText}
                </p>
                {aiSummary.highlights.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                    {aiSummary.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            </GlassPanel>
          )}

          {preview && (
            <GlassPanel
              title={`Preview: ${preview.title}`}
              description={`${preview.subtitle} · ${preview.rows.length} rows`}
            >
              {preview.disclaimer && (
                <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                  {preview.disclaimer}
                </p>
              )}
              {preview.rows.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No records match the selected period/branch filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[11px] text-slate-500 dark:border-white/10">
                        {preview.columns.map((c) => (
                          <th key={c.key} className="py-2 pr-3">
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.slice(0, 50).map((row, idx) => (
                        <tr
                          key={idx}
                          className="border-b border-slate-200/50 dark:border-white/[0.06]"
                        >
                          {preview.columns.map((c) => (
                            <td key={c.key} className="py-2 pr-3 font-mono text-[11px]">
                              {String(row[c.key] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </GlassPanel>
          )}

          <GlassPanel
            title={`Generated Export History (${jobs.length})`}
            description="Cryptographic SHA-256 checksums for generated Excel, PDF, and CSV downloads."
          >
            {jobs.length === 0 ? (
              <EmptyState
                icon={<FileBarChart2 className="h-5 w-5" />}
                title="No reports exported yet"
                description="Choose Excel or PDF on any report card above to download and record an export job."
              />
            ) : (
              <div className="space-y-2 text-xs">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {job.fileName}
                      </span>
                      <span className="ml-2 text-slate-500">({job.rowCount} rows)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="teal">{job.format.toUpperCase()}</Badge>
                      <span className="font-mono text-[10px] text-slate-400">
                        {job.fileSha256.slice(0, 14)}…
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassPanel>
        </>
      )}
    </div>
  );
}
