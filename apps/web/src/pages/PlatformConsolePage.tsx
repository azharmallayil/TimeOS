import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  Copy,
  Crown,
  Database,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  PLATFORM_CLIENT_DOCUMENT_LABELS,
  PLATFORM_PRIVACY_HEALTH_NOTICE,
  type OrganizationFeatures,
  type PlanBillingModel,
  type PlatformAuditLogRecord,
  type PlatformClientDocumentRecord,
  type PlatformClientDocumentType,
  type PlatformCustomerConfigViewDto,
  type PlatformSystemHealthDto,
  type PlatformTenantSummaryDto,
  type PlatformUserDirectoryItemDto,
  type SubscriptionPlanRecord,
  type SupportAccessGrantRecord,
  type TenantSubscriptionStatus,
} from '@timeos/shared';
import type { UploadClientDocumentInput, UploadOrganizationLogoInput } from '@timeos/validation';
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
import { CompanyLogo } from '@/components/common/CompanyLogo';
import { PdfPreviewModal } from '@/components/common/PdfPreviewModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { readLogoImageAsUploadPayload } from '@/lib/image';
import { formatPdfSizeKb, readPdfFileAsUploadPayload, triggerPdfBlobDownload } from '@/lib/pdf';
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

const DOC_TYPES: PlatformClientDocumentType[] = ['cr', 'vat', 'national_address'];

function slugifyClientName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function formatSubscriptionCountdown(tenant: PlatformTenantSummaryDto): string {
  const target = tenant.endsAt ?? tenant.trialEndsAt;
  if (!target) return 'No expiration limit set';
  const endMs = new Date(target).getTime();
  const diffDays = Math.ceil((endMs - Date.now()) / 86_400_000);
  const dateLabel = new Date(target).toLocaleDateString();
  if (diffDays <= 0) return `Expired (${dateLabel})`;
  return `Expires ${dateLabel} (${diffDays}d remaining)`;
}

export function PlatformConsolePage() {
  const { accessToken, authContext } = useAuth();
  const isPlatformAdmin = Boolean(authContext?.user?.isPlatformAdmin);

  const [tenants, setTenants] = useState<PlatformTenantSummaryDto[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanRecord[]>([]);
  const [users, setUsers] = useState<PlatformUserDirectoryItemDto[]>([]);
  const [health, setHealth] = useState<PlatformSystemHealthDto | null>(null);
  const [auditLogs, setAuditLogs] = useState<PlatformAuditLogRecord[]>([]);
  const [grants, setGrants] = useState<SupportAccessGrantRecord[]>([]);
  const [supportConfig, setSupportConfig] = useState<PlatformCustomerConfigViewDto | null>(null);

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin-only new client registration state
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientSlug, setClientSlug] = useState('');
  const [clientSlugEdited, setClientSlugEdited] = useState(false);
  const [clientTimezone, setClientTimezone] = useState('Asia/Riyadh');
  const [clientCountryCode, setClientCountryCode] = useState('SA');
  const [clientContactEmail, setClientContactEmail] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [clientPlanCode, setClientPlanCode] = useState('trial');
  const [clientSubStatus, setClientSubStatus] = useState<'trial' | 'active'>('active');
  const [clientDurationDays, setClientDurationDays] = useState('365');
  const [clientEndsAtDate, setClientEndsAtDate] = useState('');
  const [clientAutoSuspend, setClientAutoSuspend] = useState(true);
  const [clientPdfFiles, setClientPdfFiles] = useState<
    Partial<Record<PlatformClientDocumentType, File | null>>
  >({});
  const [clientLogoFile, setClientLogoFile] = useState<File | null>(null);
  const [clientLogoPreviewUrl, setClientLogoPreviewUrl] = useState<string | null>(null);

  // Per-tenant subscription period editor state
  const [editingSubTenant, setEditingSubTenant] = useState<PlatformTenantSummaryDto | null>(null);
  const [subEditPlanCode, setSubEditPlanCode] = useState('trial');
  const [subEditStatus, setSubEditStatus] = useState<TenantSubscriptionStatus>('active');
  const [subEditDurationDays, setSubEditDurationDays] = useState('30');
  const [subEditEndsDate, setSubEditEndsDate] = useState('');
  const [subEditAutoSuspend, setSubEditAutoSuspend] = useState(true);

  // In-app PDF preview modal state
  const [previewDoc, setPreviewDoc] = useState<{
    organizationId: string;
    organizationName: string;
    doc: PlatformClientDocumentRecord;
    objectUrl: string;
  } | null>(null);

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

  const closePdfPreview = useCallback(() => {
    setPreviewDoc((prev) => {
      if (prev?.objectUrl) {
        URL.revokeObjectURL(prev.objectUrl);
      }
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewDoc?.objectUrl) {
        URL.revokeObjectURL(previewDoc.objectUrl);
      }
    };
  }, [previewDoc]);

  useEffect(() => {
    return () => {
      if (clientLogoPreviewUrl) {
        URL.revokeObjectURL(clientLogoPreviewUrl);
      }
    };
  }, [clientLogoPreviewUrl]);

  const loadConsole = useCallback(async () => {
    if (!accessToken || !isPlatformAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [tenantList, planList, healthStats, logsRes, grantList, userList] = await Promise.all([
        timeosApi.listPlatformOrganizations(accessToken),
        timeosApi.listPlatformPlans(accessToken),
        timeosApi.getPlatformHealth(accessToken),
        timeosApi.listPlatformAuditLogs(accessToken, { page: 1, limit: 30 }),
        timeosApi.listPlatformSupportGrants(accessToken),
        timeosApi.listPlatformUsers(accessToken).catch(() => [] as PlatformUserDirectoryItemDto[]),
      ]);
      setTenants(Array.isArray(tenantList) ? tenantList : []);
      setPlans(Array.isArray(planList) ? planList : []);
      setHealth(healthStats);
      setAuditLogs(Array.isArray(logsRes?.items) ? logsRes.items : []);
      setGrants(Array.isArray(grantList) ? grantList : []);
      setUsers(Array.isArray(userList) ? userList : []);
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
          description="Multi-tenant subscription management, client registration, compliance documents, and aggregate health telemetry."
          phaseBadge="Phase 11 · Platform"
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

  const handleRegisterClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setBusyId('register-client');
    setErrorMsg(null);
    setNotice(null);
    try {
      const endsIso = clientEndsAtDate
        ? new Date(`${clientEndsAtDate}T23:59:59.000Z`).toISOString()
        : undefined;
      const durationNum =
        !endsIso && Number(clientDurationDays) > 0 ? Number(clientDurationDays) : undefined;

      // Read any attached compliance PDFs & company logo locally before creating client so invalid files fail fast
      const pendingUploads: UploadClientDocumentInput[] = [];
      for (const docType of DOC_TYPES) {
        const file = clientPdfFiles[docType];
        if (file) {
          pendingUploads.push({
            ...(await readPdfFileAsUploadPayload(file)),
            documentType: docType,
          });
        }
      }
      const pendingLogo: UploadOrganizationLogoInput | null = clientLogoFile
        ? await readLogoImageAsUploadPayload(clientLogoFile)
        : null;

      const created = await timeosApi.registerPlatformClient(accessToken, {
        name: clientName.trim(),
        slug: clientSlug.trim().toLowerCase(),
        timezone: clientTimezone.trim() || 'UTC',
        countryCode: clientCountryCode.trim().toUpperCase() || undefined,
        contactEmail: clientContactEmail.trim() || undefined,
        adminEmail: adminEmail.trim().toLowerCase(),
        adminFullName: adminFullName.trim() || undefined,
        adminInitialPassword: adminPassword.trim() || undefined,
        planCode: clientPlanCode,
        subscriptionStatus: clientSubStatus,
        durationDays: durationNum,
        endsAt: endsIso ?? null,
        autoSuspendOnExpiry: clientAutoSuspend,
      });

      if (pendingLogo) {
        await timeosApi.uploadPlatformClientLogo(accessToken, created.organizationId, pendingLogo);
      }

      for (const uploadPayload of pendingUploads) {
        await timeosApi.uploadPlatformClientDocument(
          accessToken,
          created.organizationId,
          uploadPayload,
        );
      }

      setClientName('');
      setClientSlug('');
      setClientSlugEdited(false);
      setClientContactEmail('');
      setAdminFullName('');
      setAdminEmail('');
      setAdminPassword('');
      setClientPdfFiles({});
      setClientLogoFile(null);
      setClientLogoPreviewUrl(null);
      setClientEndsAtDate('');
      setShowRegisterForm(false);
      setNotice(
        `Registered client '${created.name}' (${created.slug}) with admin ${created.adminEmail}${pendingLogo ? ', company logo,' : ''}${pendingUploads.length > 0 ? ` and ${pendingUploads.length} compliance PDF(s)` : ''}.`,
      );
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register client');
    } finally {
      setBusyId(null);
    }
  };

  const openSubscriptionEditor = (tenant: PlatformTenantSummaryDto) => {
    setEditingSubTenant(tenant);
    setSubEditPlanCode(tenant.planCode);
    setSubEditStatus(tenant.subscriptionStatus);
    setSubEditDurationDays(String(tenant.durationDays ?? 30));
    const endSrc = tenant.endsAt ?? tenant.trialEndsAt;
    setSubEditEndsDate(endSrc ? new Date(endSrc).toISOString().slice(0, 10) : '');
    setSubEditAutoSuspend(tenant.autoSuspendOnExpiry ?? true);
  };

  const handleSaveSubscriptionPeriod = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !editingSubTenant) return;
    setBusyId(`sub-${editingSubTenant.id}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const endsIso = subEditEndsDate
        ? new Date(`${subEditEndsDate}T23:59:59.000Z`).toISOString()
        : undefined;
      const durationNum =
        !endsIso && Number(subEditDurationDays) > 0 ? Number(subEditDurationDays) : undefined;

      await timeosApi.updatePlatformTenantSubscription(accessToken, editingSubTenant.id, {
        planCode: subEditPlanCode,
        status: subEditStatus,
        durationDays: durationNum,
        endsAt: endsIso ?? null,
        autoSuspendOnExpiry: subEditAutoSuspend,
      });
      setNotice(`Updated subscription period and lifecycle for '${editingSubTenant.name}'.`);
      setEditingSubTenant(null);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update subscription period');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickUploadDocument = async (
    orgId: string,
    docType: PlatformClientDocumentType,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setBusyId(`doc-${orgId}-${docType}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload = {
        ...(await readPdfFileAsUploadPayload(file)),
        documentType: docType,
      };
      const saved = await timeosApi.uploadPlatformClientDocument(accessToken, orgId, payload);
      setNotice(`Uploaded ${PLATFORM_CLIENT_DOCUMENT_LABELS[docType]}: ${saved.fileName}`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleViewDocument = async (
    tenant: PlatformTenantSummaryDto,
    doc: PlatformClientDocumentRecord,
  ) => {
    if (!accessToken) return;
    setBusyId(`view-${doc.id}`);
    setErrorMsg(null);
    try {
      const { blob } = await timeosApi.fetchPlatformClientDocumentBlob(
        accessToken,
        tenant.id,
        doc.id,
        false,
      );
      closePdfPreview();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({
        organizationId: tenant.id,
        organizationName: tenant.name,
        doc,
        objectUrl,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to preview PDF');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadDocument = async (
    organizationId: string,
    doc: PlatformClientDocumentRecord,
  ) => {
    if (!accessToken) return;
    setBusyId(`dl-${doc.id}`);
    setErrorMsg(null);
    try {
      const { blob } = await timeosApi.fetchPlatformClientDocumentBlob(
        accessToken,
        organizationId,
        doc.id,
        true,
      );
      triggerPdfBlobDownload(blob, doc.fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to download PDF');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickUploadLogo = async (
    orgId: string,
    orgName: string,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setBusyId(`logo-${orgId}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload = await readLogoImageAsUploadPayload(file);
      await timeosApi.uploadPlatformClientLogo(accessToken, orgId, payload);
      setNotice(`Updated company logo for '${orgName}'.`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Company logo upload failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteClientLogo = async (orgId: string, orgName: string) => {
    if (!accessToken) return;
    setBusyId(`logo-del-${orgId}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.deletePlatformClientLogo(accessToken, orgId);
      setNotice(`Removed company logo for '${orgName}'.`);
      await loadConsole();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove company logo');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyClientLoginUrl = async (slug: string, name: string) => {
    const url = `${window.location.origin}/login?org=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`Copied branded login link for '${name}': ${url}`);
    } catch {
      setNotice(`Branded login link for '${name}': ${url}`);
    }
  };

  const handleTriggerUserPasswordReset = async (user: PlatformUserDirectoryItemDto) => {
    if (!accessToken) return;
    setBusyId(`reset-${user.id}`);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await timeosApi.triggerPlatformUserPasswordReset(accessToken, user.id);
      setNotice(`Dispatched password recovery email to ${res.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to dispatch password reset');
    } finally {
      setBusyId(null);
    }
  };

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
        description="Register clients, manage subscription time periods and automatic expiry suspension, inspect CR/VAT/National Address compliance PDFs, and govern platform health."
        phaseBadge="Phase 11 · SaaS Governance"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => setShowRegisterForm((prev) => !prev)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showRegisterForm ? 'Hide Registration' : 'Register New Client'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void loadConsole()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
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

      {showRegisterForm && (
        <GlassPanel
          title="Register New Client Organization & Compliance Vault"
          description="Only platform administrators can onboard clients. Configure initial subscription time period, primary administrator credentials, and upload CR, VAT, and National Address PDFs."
        >
          <form onSubmit={handleRegisterClient} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="reg-client-name">Client Organization Name</Label>
                <Input
                  id="reg-client-name"
                  value={clientName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClientName(val);
                    if (!clientSlugEdited) {
                      setClientSlug(slugifyClientName(val));
                    }
                  }}
                  placeholder="Acme Logistics LLC"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-client-slug">Workspace Slug</Label>
                <Input
                  id="reg-client-slug"
                  value={clientSlug}
                  onChange={(e) => {
                    setClientSlugEdited(true);
                    setClientSlug(e.target.value);
                  }}
                  placeholder="acme-logistics"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-client-tz">Timezone</Label>
                <Input
                  id="reg-client-tz"
                  value={clientTimezone}
                  onChange={(e) => setClientTimezone(e.target.value)}
                  placeholder="Asia/Riyadh"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-client-country">Country Code</Label>
                <Input
                  id="reg-client-country"
                  value={clientCountryCode}
                  onChange={(e) => setClientCountryCode(e.target.value)}
                  placeholder="SA"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="reg-admin-name">Primary Admin Full Name</Label>
                <Input
                  id="reg-admin-name"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="Amina Al-Harbi"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-admin-email">Primary Admin Email</Label>
                <Input
                  id="reg-admin-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="owner@client.example"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-admin-pass">Initial Password (Optional)</Label>
                <Input
                  id="reg-admin-pass"
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Leave blank to email setup link"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-contact-email">Billing / Compliance Email</Label>
                <Input
                  id="reg-contact-email"
                  type="email"
                  value={clientContactEmail}
                  onChange={(e) => setClientContactEmail(e.target.value)}
                  placeholder="compliance@client.example"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="reg-plan">Subscription Plan</Label>
                <select
                  id="reg-plan"
                  value={clientPlanCode}
                  onChange={(e) => setClientPlanCode(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                >
                  {(plans.length > 0
                    ? plans
                    : [{ id: 'default-trial', code: 'trial', name: 'Trial' }]
                  ).map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-sub-status">Initial Subscription State</Label>
                <select
                  id="reg-sub-status"
                  value={clientSubStatus}
                  onChange={(e) => setClientSubStatus(e.target.value as 'trial' | 'active')}
                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                >
                  <option value="active">Active Subscription</option>
                  <option value="trial">Trial Evaluation</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-duration-days">Subscription Time Period (Days)</Label>
                <Input
                  id="reg-duration-days"
                  type="number"
                  min={1}
                  max={3650}
                  value={clientDurationDays}
                  onChange={(e) => {
                    setClientDurationDays(e.target.value);
                    setClientEndsAtDate('');
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reg-ends-date">Or Explicit End Date</Label>
                <Input
                  id="reg-ends-date"
                  type="date"
                  value={clientEndsAtDate}
                  onChange={(e) => setClientEndsAtDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500">Quick period:</span>
              {[
                { label: '14 Days', days: '14' },
                { label: '30 Days', days: '30' },
                { label: '90 Days', days: '90' },
                { label: '1 Year (365d)', days: '365' },
              ].map((preset) => (
                <Button
                  key={preset.days}
                  type="button"
                  size="sm"
                  variant={clientDurationDays === preset.days && !clientEndsAtDate ? 'secondary' : 'outline'}
                  onClick={() => {
                    setClientDurationDays(preset.days);
                    setClientEndsAtDate('');
                  }}
                >
                  {preset.label}
                </Button>
              ))}
              <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={clientAutoSuspend}
                  onChange={(e) => setClientAutoSuspend(e.target.checked)}
                />
                Automatically suspend client when time period expires
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-900/40">
              <CompanyLogo
                src={clientLogoPreviewUrl}
                name={clientName || 'Client Logo'}
                size="md"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="reg-client-logo">Company Logo (PNG, JPG, WebP · Optional)</Label>
                <input
                  id="reg-client-logo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setClientLogoFile(file);
                    setClientLogoPreviewUrl(file ? URL.createObjectURL(file) : null);
                  }}
                  className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-600 file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-white dark:text-slate-300"
                />
                {clientLogoFile && (
                  <p className="truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                    Selected logo: {clientLogoFile.name} (
                    {Math.max(1, Math.round(clientLogoFile.size / 1024))} KB)
                  </p>
                )}
              </div>
              {clientLogoFile && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setClientLogoFile(null);
                    setClientLogoPreviewUrl(null);
                  }}
                >
                  Clear Logo
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-white/55 p-3 dark:border-white/10 dark:bg-slate-900/40 md:grid-cols-3">
              {DOC_TYPES.map((docType) => {
                const picked = clientPdfFiles[docType];
                return (
                  <div key={docType} className="space-y-1.5">
                    <Label htmlFor={`reg-pdf-${docType}`}>
                      {PLATFORM_CLIENT_DOCUMENT_LABELS[docType]} (PDF)
                    </Label>
                    <input
                      id={`reg-pdf-${docType}`}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setClientPdfFiles((prev) => ({ ...prev, [docType]: file }));
                      }}
                      className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-brand-600 file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-white dark:text-slate-300"
                    />
                    {picked && (
                      <p className="truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                        Attached: {picked.name} ({Math.max(1, Math.round(picked.size / 1024))} KB)
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowRegisterForm(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busyId !== null}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {busyId === 'register-client'
                  ? 'Registering Client...'
                  : 'Create Client & Upload Documents'}
              </Button>
            </div>
          </form>
        </GlassPanel>
      )}

      {loading && tenants.length === 0 ? (
        <LoadingState label="Loading platform governance console..." />
      ) : (
        <Tabs defaultValue="tenants" className="space-y-4">
          <TabsList>
            <TabsTrigger value="tenants">Clients &amp; Subscriptions ({tenants.length})</TabsTrigger>
            <TabsTrigger value="users">Registered Users ({users.length})</TabsTrigger>
            <TabsTrigger value="plans">Subscription Plans ({plans.length})</TabsTrigger>
            <TabsTrigger value="health">System Health</TabsTrigger>
            <TabsTrigger value="support">Support &amp; Platform Audit</TabsTrigger>
          </TabsList>

          {/* TAB 1: CLIENTS, SUBSCRIPTION PERIODS & COMPLIANCE DOCUMENTS */}
          <TabsContent value="tenants" className="space-y-4">
            <GlassPanel
              title="Client Organizations, Time Periods & Compliance Vault"
              description="Clients whose subscription time period expires are automatically suspended across API & device endpoints until renewed."
            >
              {tenants.length === 0 ? (
                <EmptyState
                  icon={<Crown className="h-5 w-5" />}
                  title="No customer organizations yet"
                  description="Use 'Register New Client' above to onboard your first client organization and compliance documents."
                />
              ) : (
                <div className="space-y-3 text-xs">
                  {tenants.map((t) => {
                    const docsByType = new Map(
                      (t.documents ?? []).map((d) => [d.documentType, d] as const),
                    );
                    const isExpired =
                      t.subscriptionStatus === 'expired' ||
                      Boolean(
                        (t.endsAt ?? t.trialEndsAt) &&
                          new Date(t.endsAt ?? t.trialEndsAt ?? '').getTime() <= Date.now(),
                      );

                    return (
                      <div
                        key={t.id}
                        className="space-y-3 rounded-xl border border-slate-200/80 bg-white/65 p-3.5 dark:border-white/10 dark:bg-slate-900/50"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            <CompanyLogo src={t.logoUrl} name={t.name} size="md" />
                            <div className="min-w-0 space-y-1">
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
                              <Badge variant={isExpired ? 'red' : 'teal'}>
                                {t.planName} ({t.subscriptionStatus})
                              </Badge>
                              {t.hasActiveSupportGrant && (
                                <Badge variant="amber">Support Authorized</Badge>
                              )}
                            </div>

                            <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                              <CalendarClock className="h-3.5 w-3.5 text-brand-500" />
                              <span>
                                {t.startsAt
                                  ? `Started ${new Date(t.startsAt).toLocaleDateString()} · `
                                  : ''}
                                {formatSubscriptionCountdown(t)}
                              </span>
                              <span className="text-slate-400">
                                · Auto-suspend: {t.autoSuspendOnExpiry === false ? 'Off' : 'On'}
                              </span>
                            </p>

                            <p className="text-[11px] text-slate-500">
                              Usage: Employees {t.usage.activeEmployees}/{t.maxEmployees} · Devices{' '}
                              {t.usage.activeDevices}/{t.maxDevices} · Branches{' '}
                              {t.usage.activeBranches}/{t.maxBranches} · Active Members{' '}
                              {t.usage.activeMemberships}
                              {t.contactEmail ? ` · Contact: ${t.contactEmail}` : ''}
                            </p>

                            {t.suspensionReason && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                Suspension reason: {t.suspensionReason}
                              </p>
                            )}
                            </div>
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
                              variant="outline"
                              disabled={busyId !== null}
                              onClick={() => openSubscriptionEditor(t)}
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                              Manage Period
                            </Button>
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

                        {/* Company Logo & Branded Login Portal Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/50 px-3 py-2 dark:border-white/10 dark:bg-slate-950/30">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-brand-500" />
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              Company Logo &amp; Branded Login
                            </span>
                            <span className="truncate font-mono text-[10px] text-slate-500">
                              {t.logoUrl ? 'Logo active' : 'Default TimeOS branding'} · /login?org={t.slug}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleCopyClientLoginUrl(t.slug, t.name)}
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Copy Login Link
                            </Button>
                            <label
                              htmlFor={`logo-upload-${t.id}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Upload className="h-3 w-3" />
                              {t.logoUrl ? 'Edit Logo' : 'Upload Logo'}
                            </label>
                            <input
                              id={`logo-upload-${t.id}`}
                              type="file"
                              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                              className="sr-only"
                              onChange={(e) => void handleQuickUploadLogo(t.id, t.name, e)}
                            />
                            {t.logoUrl && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busyId !== null}
                                onClick={() => void handleDeleteClientLogo(t.id, t.name)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                                Remove
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Compliance PDFs bar for CR, VAT, and National Address */}
                        <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/70 bg-white/50 p-2.5 dark:border-white/10 dark:bg-slate-950/30 md:grid-cols-3">
                          {DOC_TYPES.map((docType) => {
                            const doc = docsByType.get(docType);
                            const inputId = `upload-${t.id}-${docType}`;
                            return (
                              <div
                                key={docType}
                                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white/75 px-2.5 py-2 dark:border-white/10 dark:bg-slate-900/60"
                              >
                                <div className="min-w-0">
                                  <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                                    <FileText className="h-3.5 w-3.5 shrink-0 text-brand-500" />
                                    <span className="truncate">
                                      {PLATFORM_CLIENT_DOCUMENT_LABELS[docType]}
                                    </span>
                                  </p>
                                  <p className="truncate text-[10px] text-slate-500">
                                    {doc
                                      ? `${doc.fileName} (${formatPdfSizeKb(doc.fileSizeBytes) ?? 'PDF'})`
                                      : 'Not uploaded'}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  {doc && (
                                    <>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        aria-label={`View ${PLATFORM_CLIENT_DOCUMENT_LABELS[docType]} for ${t.name}`}
                                        disabled={busyId !== null}
                                        onClick={() => void handleViewDocument(t, doc)}
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                        View
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Download ${PLATFORM_CLIENT_DOCUMENT_LABELS[docType]} for ${t.name}`}
                                        disabled={busyId !== null}
                                        onClick={() => void handleDownloadDocument(t.id, doc)}
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </Button>
                                    </>
                                  )}
                                  <label
                                    htmlFor={inputId}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <Upload className="h-3 w-3" />
                                    {doc ? 'Replace' : 'Upload'}
                                  </label>
                                  <input
                                    id={inputId}
                                    type="file"
                                    accept="application/pdf,.pdf"
                                    className="sr-only"
                                    onChange={(e) => void handleQuickUploadDocument(t.id, docType, e)}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {editingSubTenant?.id === t.id && (
                          <form
                            onSubmit={handleSaveSubscriptionPeriod}
                            className="space-y-3 rounded-xl border border-brand-500/30 bg-brand-500/5 p-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                Edit Subscription Time Period · {t.name}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingSubTenant(null)}
                              >
                                Close
                              </Button>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                              <div className="space-y-1">
                                <Label htmlFor={`edit-plan-${t.id}`}>Plan</Label>
                                <select
                                  id={`edit-plan-${t.id}`}
                                  value={subEditPlanCode}
                                  onChange={(e) => setSubEditPlanCode(e.target.value)}
                                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                                >
                                  {plans.map((p) => (
                                    <option key={p.id} value={p.code}>
                                      {p.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`edit-status-${t.id}`}>Status</Label>
                                <select
                                  id={`edit-status-${t.id}`}
                                  value={subEditStatus}
                                  onChange={(e) =>
                                    setSubEditStatus(e.target.value as TenantSubscriptionStatus)
                                  }
                                  className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                                >
                                  <option value="active">Active</option>
                                  <option value="trial">Trial</option>
                                  <option value="suspended">Suspended</option>
                                  <option value="expired">Expired</option>
                                  <option value="cancelled">Cancelled</option>
                                </select>
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`edit-days-${t.id}`}>Duration (Days from Now)</Label>
                                <Input
                                  id={`edit-days-${t.id}`}
                                  type="number"
                                  min={1}
                                  max={3650}
                                  value={subEditDurationDays}
                                  onChange={(e) => {
                                    setSubEditDurationDays(e.target.value);
                                    setSubEditEndsDate('');
                                  }}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`edit-end-${t.id}`}>Or Explicit End Date</Label>
                                <Input
                                  id={`edit-end-${t.id}`}
                                  type="date"
                                  value={subEditEndsDate}
                                  onChange={(e) => setSubEditEndsDate(e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center gap-1.5 text-[11px]">
                                <input
                                  type="checkbox"
                                  checked={subEditAutoSuspend}
                                  onChange={(e) => setSubEditAutoSuspend(e.target.checked)}
                                />
                                Automatically suspend client when subscription ends
                              </label>
                              <Button type="submit" size="sm" disabled={busyId !== null}>
                                Save Period &amp; Status
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 2: REGISTERED USERS DIRECTORY (NON-SECRET METADATA + PASSWORD RESET) */}
          <TabsContent value="users" className="space-y-4">
            <GlassPanel
              title={`Registered Platform & Client Users (${users.length})`}
              description="User accounts, organization roles, and secure password reset dispatch. For security, plaintext passwords are never stored or displayed."
            >
              {users.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No registered users returned"
                  description="Provisioned users and client administrators appear here once accounts exist."
                />
              ) : (
                <div className="space-y-2.5 text-xs">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white/65 p-3 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {u.fullName ?? u.email}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">{u.email}</span>
                          {u.isPlatformAdmin && <Badge variant="amber">Platform Admin</Badge>}
                          <Badge variant={u.isActive ? 'emerald' : 'red'}>
                            {u.isActive ? 'active' : 'disabled'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {u.memberships.length > 0
                            ? u.memberships
                                .map(
                                  (m) =>
                                    `${m.organizationName} (@${m.organizationSlug}: ${m.roleCode})`,
                                )
                                .join(' · ')
                            : 'No client organization memberships'}
                          {u.lastSignInAt
                            ? ` · Last sign-in ${new Date(u.lastSignInAt).toLocaleString()}`
                            : ' · Never signed in'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId !== null}
                        onClick={() => void handleTriggerUserPasswordReset(u)}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Send Password Reset
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* TAB 3: CONFIGURABLE SUBSCRIPTION PLANS (NO HARD-CODED PRICES) */}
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

          {/* TAB 4: PRIVACY-SAFE AGGREGATE SYSTEM HEALTH */}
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
                label="Active Employees"
                value={health?.totalActiveEmployeesCount ?? 0}
                hint="Aggregate count (PII hidden)"
                icon={<Database className="h-4 w-4 text-emerald-500" />}
              />
              <GlassMetricCard
                label="Expiring / Active Support"
                value={`${health?.expiringTrialsWithin7Days ?? 0} / ${health?.activeSupportGrantsCount ?? 0}`}
                hint="7d expiring trials · active grants"
                icon={<ShieldAlert className="h-4 w-4 text-amber-500" />}
              />
            </div>
          </TabsContent>

          {/* TAB 5: EXPLICIT SUPPORT GRANTS & PLATFORM AUDIT LOGS */}
          <TabsContent value="support" className="space-y-4">
            <GlassPanel
              title={`Customer-Authorized Support Access Grants (${grants.length})`}
              description="Customer admins grant explicit time-bounded access before platform engineers can inspect or modify non-PII tenant configuration."
            >
              {grants.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No support access grants issued by customer organizations.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {grants.map((g) => (
                    <div
                      key={g.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {g.organizationName ?? g.organizationId}
                        </p>
                        <p className="text-slate-500">{g.reason}</p>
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
              description="Cross-tenant log of client registrations, compliance PDF access, plan changes, auto-suspensions, and support actions."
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

      {/* IN-APP COMPLIANCE PDF VIEWER MODAL */}
      <PdfPreviewModal
        open={Boolean(previewDoc)}
        title={
          previewDoc
            ? `${previewDoc.organizationName} · ${PLATFORM_CLIENT_DOCUMENT_LABELS[previewDoc.doc.documentType]}`
            : ''
        }
        fileName={previewDoc?.doc.fileName ?? ''}
        objectUrl={previewDoc?.objectUrl ?? null}
        onDownload={
          previewDoc
            ? () => void handleDownloadDocument(previewDoc.organizationId, previewDoc.doc)
            : undefined
        }
        onClose={closePdfPreview}
      />
    </div>
  );
}
