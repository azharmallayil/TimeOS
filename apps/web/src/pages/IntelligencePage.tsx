import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  FileWarning,
  GitCompare,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  AI_NON_ALTERATION_NOTICE,
  type AiAssistantMessageRecord,
  type AiProviderKind,
  type WorkforceIntelligenceOverview,
} from '@timeos/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  GlassCard,
  GlassMetricCard,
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

const SAMPLE_QUESTIONS = [
  'Which branch had the highest absenteeism this month?',
  'Who has more than 20 hours of approved overtime?',
  'Show employees with repeated missed punches.',
  'Compare attendance across branches.',
  'Which employees have expiring documents?',
];

export function IntelligencePage() {
  const { accessToken, authContext, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canManageOrg = hasPermission('organizations.manage');
  const canManageHr = hasPermission('employees.manage') || hasPermission('attendance.approve');

  const [overview, setOverview] = useState<WorkforceIntelligenceOverview | null>(null);
  const [history, setHistory] = useState<AiAssistantMessageRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [startDate, setStartDate] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [question, setQuestion] = useState('');

  // Replaceable AI provider settings
  const [providerKind, setProviderKind] = useState<AiProviderKind>('deterministic_fallback');
  const [displayName, setDisplayName] = useState('TimeOS Deterministic Non-AI Fallback');
  const [modelName, setModelName] = useState('llama3.2:3b');
  const [endpointUrl, setEndpointUrl] = useState('http://127.0.0.1:11434');
  const [apiKey, setApiKey] = useState('');
  const [useFallback, setUseFallback] = useState(true);
  const [providerEnabled, setProviderEnabled] = useState(true);
  const [hasSecretConfigured, setHasSecretConfigured] = useState(false);

  const branchParam = selectedBranchId !== 'all' ? selectedBranchId : undefined;

  const loadIntelligence = useCallback(async () => {
    if (!accessToken || !orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, hist, prov] = await Promise.all([
        timeosApi.getIntelligenceOverview(accessToken, orgId, {
          branchId: branchParam,
          startDate,
          endDate,
        }),
        timeosApi.listAssistantHistory(accessToken, orgId),
        timeosApi.getAiProviderConfig(accessToken, orgId),
      ]);
      setOverview(ov);
      setHistory(Array.isArray(hist) ? hist : []);
      if (prov) {
        setProviderKind(prov.providerKind);
        setDisplayName(prov.displayName);
        setModelName(prov.modelName);
        setEndpointUrl(prov.endpointUrl ?? 'http://127.0.0.1:11434');
        setUseFallback(prov.useDeterministicFallback);
        setProviderEnabled(prov.isEnabled);
        setHasSecretConfigured(prov.hasSecretConfigured);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workforce intelligence');
    } finally {
      setLoading(false);
    }
  }, [accessToken, branchParam, endDate, orgId, startDate]);

  useEffect(() => {
    void loadIntelligence();
  }, [loadIntelligence]);

  const handleRunScan = async () => {
    if (!accessToken || !orgId) return;
    setBusyAction('scan');
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await timeosApi.runIntelligenceScan(accessToken, orgId, {
        ...(branchParam ? { branchId: branchParam } : {}),
        startDate,
        endDate,
        documentHorizonDays: 60,
        overtimeSpikeMinutesThreshold: 240,
        missedPunchThreshold: 2,
      });
      setNotice(
        `Intelligence scan complete: evaluated rules and synced ${res.detectedCount} scoped alert(s).`,
      );
      await loadIntelligence();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run anomaly scan');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInsightDecision = async (
    insightId: string,
    status: 'acknowledged' | 'resolved' | 'dismissed',
  ) => {
    if (!accessToken || !orgId) return;
    setBusyAction(insightId);
    setErrorMsg(null);
    try {
      await timeosApi.updateInsightStatus(accessToken, orgId, insightId, { status });
      setNotice(`Insight marked as ${status}.`);
      await loadIntelligence();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update insight status');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendDocReminders = async () => {
    if (!accessToken || !orgId) return;
    setBusyAction('doc-reminders');
    setErrorMsg(null);
    try {
      const res = await timeosApi.sendDocumentReminders(accessToken, orgId, {
        horizonDays: 30,
        channels: ['in_app'],
      });
      setNotice(
        `Evaluated ${res.remindersEvaluated} expiring document(s) and dispatched ${res.notificationsDispatched} reminder notification(s).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to dispatch document reminders');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAsk = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!accessToken || !orgId || trimmed.length < 2) return;
    setBusyAction('ask');
    setErrorMsg(null);
    try {
      const msg = await timeosApi.askAiAssistant(accessToken, orgId, {
        question: trimmed,
        ...(branchParam ? { branchId: branchParam } : {}),
        startDate,
        endDate,
      });
      setHistory((prev) => [msg, ...prev]);
      setQuestion('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Assistant query failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAskSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleAsk(question);
  };

  const handleSaveProvider = async (event: FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;
    setBusyAction('provider');
    setErrorMsg(null);
    setNotice(null);
    try {
      const saved = await timeosApi.updateAiProviderConfig(accessToken, orgId, {
        providerKind,
        displayName: displayName.trim() || 'TimeOS AI Provider',
        modelName: modelName.trim() || 'llama3.2:3b',
        endpointUrl:
          providerKind === 'deterministic_fallback' ? null : endpointUrl.trim() || null,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        isEnabled: providerEnabled,
        useDeterministicFallback: useFallback,
        timeoutMs: 8000,
        temperature: 0.1,
      });
      setApiKey('');
      setHasSecretConfigured(saved.hasSecretConfigured);
      setNotice(`Saved replaceable AI provider profile: ${saved.providerKind} (${saved.modelName}).`);
      await loadIntelligence();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update AI provider config');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workforce Intelligence & AI Assistant"
        description="Permission-filtered anomaly detection, branch benchmarking, shift predictions, document expiry monitoring, and replaceable AI insights."
        phaseBadge="Phase 8 · AI & Analytics"
        actions={
          canManageHr ? (
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void handleRunScan()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busyAction === 'scan' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Run Anomaly Scan
            </Button>
          ) : undefined
        }
      />

      {/* Governance & Non-Alteration Banner */}
      <div
        role="note"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200"
      >
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{overview?.notice ?? AI_NON_ALTERATION_NOTICE}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="teal">
            Period: {overview?.periodStart ?? startDate} → {overview?.periodEnd ?? endDate}
          </Badge>
          <Badge variant="emerald">
            Scope: {overview?.dataScopeLabel ?? 'Server-Enforced RBAC'}
          </Badge>
          <Badge variant="outline">
            Provider: {overview?.providerUsed ?? 'deterministic_fallback'}
          </Badge>
        </div>
      </div>

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadIntelligence()} />}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {/* Period Window Filter */}
      <GlassPanel
        title="Analysis Period & Scope"
        description="All analytics, anomalies, and assistant answers inherit active branch selection and role permissions."
      >
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="intel-start">Period Start</Label>
            <Input
              id="intel-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="intel-end">Period End</Label>
            <Input
              id="intel-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
      </GlassPanel>

      {loading && !overview ? (
        <LoadingState label="Computing scoped workforce intelligence..." />
      ) : (
        <Tabs defaultValue="analytics" className="space-y-4">
          <TabsList>
            <TabsTrigger value="analytics">Analytics & Branches</TabsTrigger>
            <TabsTrigger value="anomalies">
              Anomalies & Alerts ({overview?.insights.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="documents">
              Document Expiry ({overview?.documentReminders.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="assistant">AI Assistant</TabsTrigger>
            <TabsTrigger value="provider">AI Provider</TabsTrigger>
          </TabsList>

          {/* TAB 1: ANALYTICS, BRANCH COMPARISON, TRENDS & SHIFT RECOMMENDATIONS */}
          <TabsContent value="analytics" className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <GlassMetricCard
                label="Staffing Coverage"
                value={`${overview?.staffing.staffingCoveragePct ?? 0}%`}
                hint={`${overview?.staffing.coveredEmployeeDays ?? 0} covered / ${overview?.staffing.scheduledEmployeeDays ?? 0} scheduled days`}
                icon={<TrendingUp className="h-4 w-4 text-brand-500" />}
              />
              <GlassMetricCard
                label="Active Scoped Staff"
                value={overview?.staffing.totalActiveEmployees ?? 0}
                hint={overview?.dataScopeLabel ?? 'Authorized employees'}
                icon={<GitCompare className="h-4 w-4 text-teal-500" />}
              />
              <GlassMetricCard
                label="Approved Overtime"
                value={`${overview?.staffing.totalApprovedOvertimeHours ?? 0}h`}
                hint={`Total calculated OT: ${overview?.staffing.totalOvertimeHours ?? 0}h`}
                icon={<CalendarClock className="h-4 w-4 text-amber-500" />}
              />
              <GlassMetricCard
                label="Expiring Documents"
                value={overview?.staffing.expiringDocumentsCount ?? 0}
                hint={`${overview?.staffing.openExceptionsCount ?? 0} open attendance exceptions`}
                icon={<FileWarning className="h-4 w-4 text-rose-500" />}
              />
            </div>

            <GlassPanel
              title="Branch Attendance Comparison"
              description={`Ranked by absenteeism across ${overview?.branchComparisons.length ?? 0} authorized branch(es) (${overview?.periodStart ?? startDate} to ${overview?.periodEnd ?? endDate}).`}
            >
              {!overview || overview.branchComparisons.length === 0 ? (
                <EmptyState
                  icon={<GitCompare className="h-5 w-5" />}
                  title="No branch attendance summaries"
                  description="Run attendance calculation for this period to populate branch comparison analytics."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-[11px] text-slate-500 dark:border-white/10">
                        <th className="py-2 pr-3">Branch</th>
                        <th className="py-2 pr-3 text-right">Headcount</th>
                        <th className="py-2 pr-3 text-right">Present</th>
                        <th className="py-2 pr-3 text-right">Absent</th>
                        <th className="py-2 pr-3 text-right">Late</th>
                        <th className="py-2 pr-3 text-right">Missed Punch</th>
                        <th className="py-2 pr-3 text-right">OT (h)</th>
                        <th className="py-2 pr-3 text-right">Attendance %</th>
                        <th className="py-2 text-right">Absenteeism %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.branchComparisons.map((b) => (
                        <tr
                          key={b.branchId}
                          className="border-b border-slate-200/50 dark:border-white/[0.06]"
                        >
                          <td className="py-2 pr-3 font-medium">
                            {b.branchName} ({b.branchCode})
                          </td>
                          <td className="py-2 pr-3 text-right font-mono">{b.activeEmployees}</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.presentDays}</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.absentDays}</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.lateCount}</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.missedPunchCount}</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.overtimeHours}h</td>
                          <td className="py-2 pr-3 text-right font-mono">{b.attendanceRatePct}%</td>
                          <td className="py-2 text-right font-mono">
                            <Badge variant={b.absenteeismRatePct >= 15 ? 'amber' : 'emerald'}>
                              {b.absenteeismRatePct}%
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </GlassPanel>

            <GlassPanel
              title="Shift Allocation Recommendations"
              description="Explicitly labeled advisory predictions generated from branch absenteeism, tardiness, and overtime demand."
            >
              {!overview || overview.shiftRecommendations.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No shift reallocation gaps detected for this window.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {overview.shiftRecommendations.map((rec, idx) => (
                    <GlassCard key={`${rec.branchName}-${idx}`} padding="md" className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {rec.branchName} — {rec.recommendedAction}
                        </span>
                        <Badge variant="amber">{rec.label}</Badge>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{rec.rationale}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>Target Shift: {rec.targetShiftName}</span>
                        <span>· Est. Coverage Gap: {rec.estimatedGapCount}</span>
                        <span>
                          · {rec.periodStart}..{rec.periodEnd} ({rec.dataScopeLabel})
                        </span>
                      </div>
                    </GlassCard>
                  ))}
                </div>
              )}
            </GlassPanel>

            <GlassPanel
              title="Attendance Trend Analysis"
              description={`Daily attendance compliance percentages (${overview?.trends.length ?? 0} evaluated dates).`}
            >
              {!overview || overview.trends.length === 0 ? (
                <p className="text-xs text-slate-500">No trend points recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {overview.trends.slice(-14).map((pt) => (
                    <div
                      key={pt.date}
                      className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-200/60 bg-white/50 px-3 py-1.5 dark:border-white/10 dark:bg-slate-900/40"
                    >
                      <span className="col-span-3 font-mono text-[11px]">{pt.date}</span>
                      <div className="col-span-5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-brand-500"
                          style={{ width: `${Math.min(100, pt.attendanceRatePct)}%` }}
                        />
                      </div>
                      <span className="col-span-4 text-right font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {pt.attendanceRatePct}% present · {pt.absentCount} abs · {pt.overtimeHours}h OT
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 2: ANOMALIES & ALERTS */}
          <TabsContent value="anomalies" className="space-y-4">
            <GlassPanel
              title="Detected Anomalies, Duplicates & Location Patterns"
              description="Includes attendance anomalies, unusual overtime, repeated missed punches, duplicate profile hints, and suspicious mobile GPS patterns."
            >
              {!overview || overview.insights.length === 0 ? (
                <EmptyState
                  icon={<AlertTriangle className="h-5 w-5" />}
                  title="No intelligence alerts in current scope"
                  description="Use Run Anomaly Scan to analyze attendance, overtime, missed punches, locations, duplicate profiles, and document expiries."
                />
              ) : (
                <div className="space-y-3 text-xs">
                  {overview.insights.map((ins) => (
                    <div
                      key={ins.id}
                      className="rounded-xl border border-slate-200/80 bg-white/65 p-3.5 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {ins.title}
                            </span>
                            <Badge variant={ins.severity === 'critical' || ins.severity === 'high' ? 'red' : 'amber'}>
                              {ins.severity}
                            </Badge>
                            <Badge variant="outline">{ins.category}</Badge>
                            <Badge variant="teal">{ins.status}</Badge>
                            {ins.isPrediction && <Badge variant="amber">Advisory Prediction</Badge>}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{ins.summary}</p>
                          <p className="text-[11px] text-slate-500">
                            Recommendation: {ins.recommendation} · Scope: {ins.dataScopeLabel} ({ins.periodStart}..{ins.periodEnd})
                          </p>
                        </div>
                        {canManageHr && ins.status === 'open' && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyAction === ins.id}
                              onClick={() => void handleInsightDecision(ins.id, 'acknowledged')}
                            >
                              Acknowledge
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyAction === ins.id}
                              onClick={() => void handleInsightDecision(ins.id, 'resolved')}
                            >
                              Resolve
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 3: DOCUMENT EXPIRY REMINDERS */}
          <TabsContent value="documents" className="space-y-4">
            <GlassPanel
              title="Employee Document Expiry Reminders"
              description="Tracks upcoming (60-day horizon) and expired identity, visa, or contract documents."
              actions={
                canManageHr ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyAction !== null}
                    onClick={() => void handleSendDocReminders()}
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send Expiry Reminders
                  </Button>
                ) : undefined
              }
            >
              {!overview || overview.documentReminders.length === 0 ? (
                <EmptyState
                  icon={<FileWarning className="h-5 w-5" />}
                  title="No expiring documents found"
                  description="All authorized employee documents are valid beyond the 60-day alert window."
                />
              ) : (
                <div className="space-y-2 text-xs">
                  {overview.documentReminders.map((doc) => (
                    <div
                      key={doc.documentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <span className="font-semibold">
                          {doc.employeeCode} · {doc.employeeName}
                        </span>
                        <span className="ml-2 text-slate-500">
                          {doc.documentType} — {doc.title} ({doc.branchName})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px]">{doc.expiresOn}</span>
                        <Badge
                          variant={
                            doc.urgency === 'expired' || doc.urgency === 'critical_7d'
                              ? 'red'
                              : 'amber'
                          }
                        >
                          {doc.daysRemaining < 0
                            ? `Expired ${Math.abs(doc.daysRemaining)}d ago`
                            : `${doc.daysRemaining}d left`}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 4: PERMISSION-FILTERED AI ASSISTANT */}
          <TabsContent value="assistant" className="space-y-4">
            <GlassPanel
              title="Ask Workforce Intelligence Assistant"
              description="Uses permission-filtered server-side data access (never unrestricted SQL) and automatic deterministic non-AI fallback."
            >
              <div className="mb-3 flex flex-wrap gap-2">
                {SAMPLE_QUESTIONS.map((sample) => (
                  <Button
                    key={sample}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleAsk(sample)}
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {sample}
                  </Button>
                ))}
              </div>

              <form onSubmit={handleAskSubmit} className="flex flex-col gap-2 sm:flex-row">
                <Input
                  aria-label="Ask workforce question"
                  placeholder="Ask about absenteeism, approved overtime, missed punches, branch comparison, or expiring documents..."
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
                <Button type="submit" disabled={busyAction !== null || question.trim().length < 2}>
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  Ask Assistant
                </Button>
              </form>

              <div className="mt-4 space-y-3">
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Ask a question above to inspect permission-filtered workforce insights.
                  </p>
                ) : (
                  history.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-slate-200/80 bg-white/65 p-3.5 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Q: {msg.question}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="teal">
                            {msg.periodStart}..{msg.periodEnd}
                          </Badge>
                          <Badge variant="emerald">{msg.dataScopeLabel}</Badge>
                          <Badge variant={msg.usedFallback ? 'outline' : 'teal'}>
                            {msg.usedFallback ? 'Non-AI Fallback' : msg.providerUsed}
                          </Badge>
                          {msg.isPrediction && <Badge variant="amber">Advisory Prediction</Badge>}
                        </div>
                      </div>
                      <p className="mt-2 leading-relaxed text-slate-700 dark:text-slate-200">
                        {msg.answer}
                      </p>
                      {msg.citations.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
                          {msg.citations.map((c, idx) => (
                            <span
                              key={idx}
                              className="rounded-lg bg-slate-100/80 px-2 py-1 text-[11px] dark:bg-slate-800/70"
                            >
                              <strong>{c.label}:</strong> {c.value}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </GlassPanel>
          </TabsContent>

          {/* TAB 5: REPLACEABLE AI PROVIDER SETTINGS */}
          <TabsContent value="provider" className="space-y-4">
            <GlassPanel
              title="Replaceable AI Model Provider"
              description="Keep AI free/local with deterministic fallback or local Ollama, or connect an HTTPS OpenAI-compatible provider."
            >
              <form onSubmit={handleSaveProvider} className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="ai-kind">Provider Adapter</Label>
                  <select
                    id="ai-kind"
                    value={providerKind}
                    onChange={(e) => setProviderKind(e.target.value as AiProviderKind)}
                    disabled={!canManageOrg}
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                  >
                    <option value="deterministic_fallback">
                      Deterministic Non-AI Fallback (Zero Cost / Always Available)
                    </option>
                    <option value="ollama_local">
                      Local Ollama (Free On-Premise Model e.g. llama3.2:3b)
                    </option>
                    <option value="openai_compatible">External OpenAI-Compatible HTTPS Endpoint</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ai-model">Model Identifier</Label>
                  <Input
                    id="ai-model"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    disabled={!canManageOrg}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ai-display">Display Name</Label>
                  <Input
                    id="ai-display"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={!canManageOrg}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ai-endpoint">Endpoint URL</Label>
                  <Input
                    id="ai-endpoint"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    disabled={!canManageOrg || providerKind === 'deterministic_fallback'}
                    placeholder="http://127.0.0.1:11434"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ai-secret">
                    Optional Provider API Key ({hasSecretConfigured ? 'Configured & Encrypted' : 'Not set'})
                  </Label>
                  <Input
                    id="ai-secret"
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    disabled={!canManageOrg}
                    placeholder="Optional for external HTTPS providers"
                  />
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={useFallback}
                      onChange={(e) => setUseFallback(e.target.checked)}
                      disabled={!canManageOrg}
                    />
                    Automatic non-AI deterministic fallback if provider offline
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={providerEnabled}
                      onChange={(e) => setProviderEnabled(e.target.checked)}
                      disabled={!canManageOrg}
                    />
                    Provider active
                  </label>
                </div>

                {canManageOrg && (
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={busyAction !== null}>
                      <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                      Save AI Provider Config
                    </Button>
                  </div>
                )}
              </form>
            </GlassPanel>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
