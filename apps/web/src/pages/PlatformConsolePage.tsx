import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  Crown,
  Database,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  PLATFORM_PRIVACY_HEALTH_NOTICE,
  type OrganizationFeatures,
  type PlanBillingModel,
  type PlatformAuditLogRecord,
  type PlatformCustomerConfigViewDto,
  type PlatformSystemHealthDto,
  type PlatformTenantSummaryDto,
  type SubscriptionPlanRecord,
  type SupportAccessGrantRecord,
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

const MODULE_LABELS: Array<{ key: keyof Required<OrganizationFeatures>; label: string }> = [
  { key: 'biometricAttendance', label: 'Biometric Attendance' },
  { key: 'mobileAttendance', label: 'Mobile PWA Attendance' },
  { key: 'geofencing', label: 'Geofencing' },
  { key: 'leaveManagement', label: 'Leave Management' },
  { key: 'shiftManagement', label: 'Shift Rosters' },
  { key: 'overtimeRules', label: 'Overtime Rules' },
  { key: 'reporting', label: 'Reports & Exports' },
  { key: 'payrollPrep', label: 'Payroll Prep' },
  { key: 'apiAccess', label: 'External REST & Webhooks' },
  { key: 'workforceIntelligence', label: 'Workforce Intelligence & AI' },
];

export function PlatformConsolePage() {
  const { accessToken, authContext } = useAuth();
  const isPlatformAdmin = Boolean(authContext?.user?.isPlatformAdmin);

  const [tenants, setTenants] = useState<PlatformTenantSummaryDto[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [health, setHealth] = useState<PlatformSystemHealthDto | null>(null);
  const [auditLogs, setAuditLogs] = useState<PlatformAuditLogRecord[]>([]);
  const [grants, setGrants] = useState<SupportAccessGrantRecord[]>([]);
  const [supportConfig, setSupportConfig] = useState<PlatformCustomerConfigViewDto | null>(null);

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Plan builder state (configurable quotas & modules — zero hard-coded commercial pricing)
  const [planCode, setPlanCode] = useState('');
  const [planName, setPlanName] = useState('');
  const [maxEmployees, setMaxEmployees] = useState('250');
  const [maxDevices, setMaxDevices] = useState('25');
  const [maxBranches, setMaxBranches] = useState('10');
  const [trialDays, setTrialDays] = useState('14');
  const [billingModel, setBillingModel] = useState<PlanBillingModel>('custom_quote');
  const [selectedModules, setSelectedModules] = useState<Required<OrganizationFeatures>>({
    biometricAttendance: true,
    mobileAttendance: true,
    geofencing: true,
    leaveManagement: true,
    shiftManagement: true,
    overtimeRules: true,
    reporting: true,
    payrollPrep: true,
    apiAccess: true,
    workforceIntelligence: true,
  });

  // Customer config edit state (requires active config_write support grant)
  const [cfgTimezone, setCfgTimezone] = useState('');
  const [cfgRetention, setCfgRetention] = useState('365');

  const loadConsole = useCallback(async () => {
    if (!accessToken || !isPlatformAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [tenantList, planList, healthStats, logsRes, grantList] = await Promise.all([
        timeosApi.listPlatformOrganizations(accessToken),
        timeosApi.listPlatformPlans(accessToken),
        timeosApi.getPlatformHealth(accessToken),
        timeosApi.listPlatformAuditLogs(accessToken, { page: 1, limit: 30 }),
        timeosApi.listPlatformSupportGrants(accessToken),
      ]);
      setTenants(Array.isArray(tenantList) ? tenantList : []);
      setPlans(Array.isArray(planList) ? planList : []);
      setHealth(healthStats);
      setAuditLogs(Array.isArray(logsRes?.items) ? logsRes.items : []);
      setGrants(Array.isArray(grantList) ? grantList : []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load platform console');
    } finally {
      setLoading(false);
    }
  }, [accessToken, isPlatformAdmin]);

  useEffect(() => {
    void loadConsole();
  }, [loadConsole]);

  if (!isPlatformAdmin) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Platform Owner SaaS Console"
          description="Multi-tenant subscription management, approvals, usage limits, and aggregate health telemetry."
          phaseBadge="Phase 9 · Platform"
        />
        <GlassPanel
          title="Restricted Platform Access"
          description="Only server-verified platform owners or SaaS administrators can access cross-tenant administration."
        >
          <div className="flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your account operates inside tenant workspace permissions and cannot access the
              Platform Owner Console. Customer employee and biometric records remain strictly
              isolated.
            </span>
          </div>
        </GlassPanel>
      </div>
    );
  }

  const handleApprove = async (orgId: string, defaultPlanCode: string) => {
    if (!accessToken) return;
    setBusyId(orgId);
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.approvePlatformOrganization(accessToken, orgId, { planCode: defaultPlanCode });
      setNotice('Organization approved and subscription activated.');
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspend = async (orgId: string) => {
    if (!accessToken) return;
    setBusyId(orgId);
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.suspendPlatformOrganization(accessToken, orgId, {
        reason: 'Suspended by platform owner console',
      });
      setNotice('Organization suspended across all API and external endpoints.');
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Suspension failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReactivate = async (orgId: string) => {
    if (!accessToken) return;
    setBusyId(orgId);
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.reactivatePlatformOrganization(accessToken, orgId);
      setNotice('Organization reactivated.');
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reactivation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleSnapshot = async (orgId: string) => {
    if (!accessToken) return;
    setBusyId(`snap-${orgId}`);
    setErrorMsg(null);
    try {
      const snap = await timeosApi.recordPlatformUsageSnapshot(accessToken, orgId);
      setNotice(
        `Usage snapshot captured: ${snap.activeEmployees} employees, ${snap.activeDevices} devices, ${snap.activeBranches} branches.`,
      );
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Snapshot failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignPlan = async (orgId: string, nextPlanCode: string) => {
    if (!accessToken) return;
    setBusyId(`plan-${orgId}`);
    setErrorMsg(null);
    try {
      await timeosApi.updatePlatformTenantSubscription(accessToken, orgId, {
        planCode: nextPlanCode,
        status: 'active',
      });
      setNotice(`Assigned plan '${nextPlanCode}' to organization.`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update tenant plan');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setBusyId('create-plan');
    setErrorMsg(null);
    setNotice(null);
    try {
      const created = await timeosApi.createPlatformPlan(accessToken, {
        code: planCode.trim().toLowerCase(),
        name: planName.trim(),
        maxEmployees: Number(maxEmployees),
        maxDevices: Number(maxDevices),
        maxBranches: Number(maxBranches),
        trialDays: Number(trialDays),
        billingModel,
        enabledModules: selectedModules,
        sortOrder: 50,
        isActive: true,
      });
      setPlanCode('');
      setPlanName('');
      setNotice(`Created configurable plan '${created.code}' (${created.name}).`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create plan');
    } finally {
      setBusyId(null);
    }
  };

  const handleInspectSupportConfig = async (orgId: string) => {
    if (!accessToken) return;
    setBusyId(`support-${orgId}`);
    setErrorMsg(null);
    try {
      const cfg = await timeosApi.getPlatformSupportView(accessToken, orgId);
      setSupportConfig(cfg);
      setCfgTimezone(cfg.timezone);
      setCfgRetention(String(cfg.retentionDays));
      setNotice(`Opened customer configuration view under grant ${cfg.grantId}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Support inspection denied');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCustomerConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !supportConfig) return;
    setBusyId('save-support-cfg');
    setErrorMsg(null);
    try {
      const updated = await timeosApi.updatePlatformCustomerConfig(
        accessToken,
        supportConfig.organizationId,
        {
          timezone: cfgTimezone.trim() || undefined,
          retentionDays: Number(cfgRetention),
        },
      );
      setSupportConfig(updated);
      setNotice(`Saved authorized customer configuration for ${updated.organizationName}.`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save customer config');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Platform Owner SaaS Console"
        description="Approve tenant registrations, configure subscription limits and modules, monitor aggregate usage & health, and audit authorized support."
        phaseBadge="Phase 9 · SaaS Governance"
        actions={
          <Button size="sm" variant="outline" onClick={() => void loadConsole()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200"
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>{health?.privacyNotice ?? PLATFORM_PRIVACY_HEALTH_NOTICE}</span>
      </div>

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadConsole()} />}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {loading && tenants.length === 0 ? (
        <LoadingState label="Loading platform governance console..." />
      ) : (
        <Tabs defaultValue="tenants" className="space-y-4">
          <TabsList>
            <TabsTrigger value="tenants">Tenants &amp; Approvals ({tenants.length})</TabsTrigger>
            <TabsTrigger value="plans">Subscription Plans ({plans.length})</TabsTrigger>
            <TabsTrigger value="health">System Health</TabsTrigger>
            <TabsTrigger value="support">Support &amp; Platform Audit</TabsTrigger>
          </TabsList>

          {/* TAB 1: TENANTS, APPROVALS, LIMITS & SUSPENSION */}
          <TabsContent value="tenants" className="space-y-4">
            <GlassPanel
              title="Tenant Organizations & Quota Enforcement"
              description="Backend guards strictly block API & x-api-key calls on suspended, expired, or pending organizations and enforce employee/device/branch quotas."
            >
              {tenants.length === 0 ? (
                <EmptyState
                  icon={<Crown className="h-5 w-5" />}
                  title="No customer organizations yet"
                  description="Organizations registered on the platform appear here for approval and lifecycle governance."
                />
              ) : (
                <div className="space-y-3 text-xs">
                  {tenants.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-slate-200/80 bg-white/65 p-3.5 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                              {t.name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              @{t.slug}
                            </span>
                            <Badge
                              variant={
                                t.status === 'active'
                                  ? 'emerald'
                                  : t.status === 'pending_approval'
                                    ? 'amber'
                                    : 'red'
                              }
                            >
                              {t.status}
                            </Badge>
                            <Badge variant="teal">
                              {t.planName} ({t.subscriptionStatus})
                            </Badge>
                            {t.hasActiveSupportGrant && (
                              <Badge variant="amber">Support Authorized</Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Usage: Employees {t.usage.activeEmployees}/{t.maxEmployees} · Devices{' '}
                            {t.usage.activeDevices}/{t.maxDevices} · Branches{' '}
                            {t.usage.activeBranches}/{t.maxBranches} · Active Members{' '}
                            {t.usage.activeMemberships}
                          </p>
                          {t.suspensionReason && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">
                              Suspension reason: {t.suspensionReason}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {t.status === 'pending_approval' && (
                            <Button
                              size="sm"
                              disabled={busyId !== null}
                              onClick={() => void handleApprove(t.id, t.planCode)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                          )}
                          {t.status === 'active' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId !== null}
                              onClick={() => void handleSuspend(t.id)}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Suspend
                            </Button>
                          )}
                          {t.status === 'suspended' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId !== null}
                              onClick={() => void handleReactivate(t.id)}
                            >
                              <Play className="h-3.5 w-3.5" />
                              Reactivate
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId !== null}
                            onClick={() => void handleSnapshot(t.id)}
                          >
                            Snapshot Usage
                          </Button>
                          {plans.length > 0 && (
                            <select
                              aria-label={`Plan for ${t.name}`}
                              value={t.planCode}
                              onChange={(e) => void handleAssignPlan(t.id, e.target.value)}
                              className="h-8 rounded-lg border border-slate-200 bg-white/80 px-2 text-[11px] dark:border-white/10 dark:bg-slate-900"
                            >
                              {plans.map((p) => (
                                <option key={p.id} value={p.code}>
                                  Plan: {p.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 2: CONFIGURABLE SUBSCRIPTION PLANS (NO HARD-CODED PRICES) */}
          <TabsContent value="plans" className="space-y-4">
            <GlassPanel
              title="Create Configurable Subscription Plan"
              description="Define employee/device/branch quotas, trial periods, and module-level feature flags without hard-coded commercial pricing."
            >
              <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="plan-code">Plan Code</Label>
                    <Input
                      id="plan-code"
                      value={planCode}
                      onChange={(e) => setPlanCode(e.target.value)}
                      placeholder="growth_plus"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="plan-name">Plan Name</Label>
                    <Input
                      id="plan-name"
                      value={planName}
                      onChange={(e) => setPlanName(e.target.value)}
                      placeholder="Growth Plus"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="plan-billing">Commercial Billing Model</Label>
                    <select
                      id="plan-billing"
                      value={billingModel}
                      onChange={(e) => setBillingModel(e.target.value as PlanBillingModel)}
                      className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                    >
                      <option value="custom_quote">Custom Quote (Contract)</option>
                      <option value="per_employee">Per Active Employee</option>
                      <option value="tiered">Tiered Entitlement</option>
                      <option value="free_trial">Evaluation Trial</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="plan-emp">Max Employees</Label>
                    <Input
                      id="plan-emp"
                      type="number"
                      value={maxEmployees}
                      onChange={(e) => setMaxEmployees(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="plan-dev">Max Devices</Label>
                    <Input
                      id="plan-dev"
                      type="number"
                      value={maxDevices}
                      onChange={(e) => setMaxDevices(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="plan-br">Max Branches</Label>
                    <Input
                      id="plan-br"
                      type="number"
                      value={maxBranches}
                      onChange={(e) => setMaxBranches(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="plan-trial">Trial Days</Label>
                    <Input
                      id="plan-trial"
                      type="number"
                      value={trialDays}
                      onChange={(e) => setTrialDays(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200/70 bg-white/50 p-3 dark:border-white/10 dark:bg-slate-900/40">
                  {MODULE_LABELS.map((m) => (
                    <label key={m.key} className="flex items-center gap-1.5 text-[11px]">
                      <input
                        type="checkbox"
                        checked={selectedModules[m.key]}
                        onChange={(e) =>
                          setSelectedModules((prev) => ({ ...prev, [m.key]: e.target.checked }))
                        }
                      />
                      {m.label}
                    </label>
                  ))}
                </div>

                <Button type="submit" size="sm" disabled={busyId !== null}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Configurable Plan
                </Button>
              </form>
            </GlassPanel>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {plans.map((p) => (
                <GlassCard key={p.id} padding="md" className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">
                      {p.name} <span className="font-mono text-slate-400">({p.code})</span>
                    </span>
                    <Badge variant="teal">{p.billingModel}</Badge>
                  </div>
                  <p className="text-slate-500">
                    Limits: {p.maxEmployees} employees · {p.maxDevices} devices · {p.maxBranches}{' '}
                    branches · {p.trialDays}d trial
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {MODULE_LABELS.filter((m) => p.enabledModules[m.key]).map((m) => (
                      <Badge key={m.key} variant="emerald">
                        {m.label}
                      </Badge>
                    ))}
                  </div>
                </GlassCard>
              ))}
            </div>
          </TabsContent>

          {/* TAB 3: PRIVACY-SAFE AGGREGATE SYSTEM HEALTH */}
          <TabsContent value="health" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <GlassMetricCard
                label="Organizations"
                value={health?.totalOrganizations ?? 0}
                hint={`${health?.activeOrganizations ?? 0} active · ${health?.pendingApprovalOrganizations ?? 0} pending · ${health?.suspendedOrganizations ?? 0} suspended`}
                icon={<Layers className="h-4 w-4 text-brand-500" />}
              />
              <GlassMetricCard
                label="Online Devices"
                value={`${health?.onlineDevicesCount ?? 0} / ${health?.totalRegisteredDevicesCount ?? 0}`}
                hint="Aggregate gateway telemetry"
                icon={<Activity className="h-4 w-4 text-teal-500" />}
              />
              <GlassMetricCard
                label="Expiring Trials (7d)"
                value={health?.expiringTrialsWithin7Days ?? 0}
                hint={`${health?.expiredOrPastDueSubscriptions ?? 0} expired or past-due`}
                icon={<Database className="h-4 w-4 text-amber-500" />}
              />
              <GlassMetricCard
                label="Active Support Grants"
                value={health?.activeSupportGrantsCount ?? 0}
                hint={`${health?.totalActiveEmployeesCount ?? 0} total licensed seats used`}
                icon={<ShieldCheck className="h-4 w-4 text-emerald-500" />}
              />
            </div>
          </TabsContent>

          {/* TAB 4: EXPLICIT SUPPORT ACCESS & PLATFORM AUDIT LOGS */}
          <TabsContent value="support" className="space-y-4">
            <GlassPanel
              title="Explicitly Authorized Customer Support Grants"
              description="Customer inspection & settings changes succeed ONLY when the tenant admin creates an active, time-bounded support grant."
            >
              {grants.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No support authorization grants issued by customer tenants.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {grants.map((g) => (
                    <div
                      key={g.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <span className="font-semibold">
                          {g.organizationName ?? g.organizationId}
                        </span>
                        <span className="ml-2 text-slate-500">{g.reason}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="teal">{g.scope}</Badge>
                        <Badge variant={g.status === 'active' ? 'emerald' : 'outline'}>
                          {g.status}
                        </Badge>
                        {g.status === 'active' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId !== null}
                            onClick={() => void handleInspectSupportConfig(g.organizationId)}
                          >
                            <Sliders className="h-3.5 w-3.5" />
                            Inspect Config
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {supportConfig && (
                <form
                  onSubmit={handleSaveCustomerConfig}
                  className="mt-4 space-y-3 rounded-xl border border-teal-500/30 bg-teal-500/5 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      Authorized Customer Config: {supportConfig.organizationName} (Grant{' '}
                      {supportConfig.grantScope})
                    </span>
                    <Badge variant="teal">
                      Expires {new Date(supportConfig.grantExpiresAt).toLocaleString()}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="sup-tz">Timezone</Label>
                      <Input
                        id="sup-tz"
                        value={cfgTimezone}
                        onChange={(e) => setCfgTimezone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="sup-ret">Retention Days</Label>
                      <Input
                        id="sup-ret"
                        type="number"
                        value={cfgRetention}
                        onChange={(e) => setCfgRetention(e.target.value)}
                      />
                    </div>
                  </div>
                  {supportConfig.grantScope === 'config_write' && (
                    <Button type="submit" size="sm" disabled={busyId !== null}>
                      Update Authorized Config
                    </Button>
                  )}
                </form>
              )}
            </GlassPanel>

            <GlassPanel
              title={`Immutable Platform Audit Logs (${auditLogs.length})`}
              description="Cross-tenant log of plan changes, approvals, suspensions, usage snapshots, and explicit support actions."
            >
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No platform actions recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <span className="font-mono font-semibold text-brand-700 dark:text-brand-300">
                          {log.action}
                        </span>
                        <span className="ml-2 text-slate-700 dark:text-slate-200">
                          {log.summary}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {log.actorEmail ?? 'platform'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
