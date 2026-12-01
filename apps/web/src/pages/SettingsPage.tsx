import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Copy, Monitor, Moon, Server, Shield, Sun, Trash2, Upload } from 'lucide-react';
import type {
  AuditLogEntry,
  Branch,
  CostCenter,
  Department,
  Location,
  OrganizationInvitation,
  SupportAccessGrantRecord,
  SupportAccessScope,
  TenantSubscriptionOverviewDto,
} from '@timeos/shared';
import {
  Badge,
  Button,
  ConfirmationDialog,
  GlassPanel,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@timeos/ui';
import { CompanyLogo } from '@/components/common/CompanyLogo';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  type OrganizationMember,
  type OrganizationSummary,
  type RoleSummary,
  timeosApi,
} from '@/lib/api';
import { readLogoImageAsUploadPayload } from '@/lib/image';
import { useAuth } from '@/providers/auth-context';
import { useTheme, type Theme } from '@/providers/theme-context';

export function SettingsPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { accessToken, authContext, refreshAuthContext, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;

  const canManageOrg = hasPermission('organizations.manage');
  const canManageBranches = hasPermission('branches.manage');
  const canManageDepartments = hasPermission('departments.manage');
  const canReadMemberships = hasPermission('memberships.read');
  const canManageMemberships = hasPermission('memberships.manage');
  const canReadAudit = hasPermission('audit_logs.read');

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [profileForm, setProfileForm] = useState({
    firstName: '',
    lastName: '',
    displayName: '',
    phone: '',
    preferredTimezone: '',
  });

  const [orgSummary, setOrgSummary] = useState<OrganizationSummary | null>(null);
  const [orgForm, setOrgForm] = useState({
    name: '',
    timezone: 'UTC',
    timeFormat: '24h' as '12h' | '24h',
    retentionDays: '365',
  });

  const [branches, setBranches] = useState<Branch[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [branchForm, setBranchForm] = useState({ name: '', code: '', timezone: 'UTC' });
  const [locationForm, setLocationForm] = useState({ branchId: '', name: '', code: '' });
  const [deptForm, setDeptForm] = useState({ name: '', code: '' });
  const [ccForm, setCcForm] = useState({ name: '', code: '', description: '' });
  const [inviteForm, setInviteForm] = useState({
    email: '',
    roleCode: 'employee' as
      | 'company_admin'
      | 'branch_admin'
      | 'hr_manager'
      | 'department_manager'
      | 'employee'
      | 'approver'
      | 'auditor',
  });
  const [latestInviteToken, setLatestInviteToken] = useState<string | null>(null);
  const [subscriptionOverview, setSubscriptionOverview] =
    useState<TenantSubscriptionOverviewDto | null>(null);
  const [supportGrants, setSupportGrants] = useState<SupportAccessGrantRecord[]>([]);
  const [supportReason, setSupportReason] = useState('');
  const [supportScope, setSupportScope] = useState<SupportAccessScope>('config_read');
  const [supportHours, setSupportHours] = useState('24');
  const [logoBusy, setLogoBusy] = useState(false);

  useEffect(() => {
    if (authContext?.profile) {
      setProfileForm({
        firstName: authContext.profile.firstName,
        lastName: authContext.profile.lastName,
        displayName: authContext.profile.displayName ?? '',
        phone: authContext.profile.phone ?? '',
        preferredTimezone: authContext.profile.preferredTimezone ?? '',
      });
    }
  }, [authContext]);

  const loadOrganizationData = useCallback(async () => {
    if (!accessToken || !orgId) return;

    try {
      const [summary, branchList, locList, deptList, ccList, roleList] = await Promise.all([
        timeosApi.getCurrentOrganization(accessToken, orgId),
        timeosApi.listBranches(accessToken, orgId),
        timeosApi.listLocations(accessToken, orgId),
        timeosApi.listDepartments(accessToken, orgId),
        timeosApi.listCostCenters(accessToken, orgId),
        timeosApi.listRoles(accessToken, orgId),
      ]);
      setOrgSummary(summary);
      setOrgForm({
        name: summary.name,
        timezone: summary.settings.timezone,
        timeFormat: summary.settings.timeFormat,
        retentionDays: String(summary.settings.retentionDays),
      });
      setBranches(branchList);
      setLocationForm((prev) => ({
        ...prev,
        branchId: prev.branchId || branchList[0]?.id || '',
      }));
      setLocations(locList);
      setDepartments(deptList);
      setCostCenters(ccList);
      setRoles(roleList);

      if (canReadMemberships) {
        const [memberList, inviteList] = await Promise.all([
          timeosApi.listMemberships(accessToken, orgId),
          timeosApi.listInvitations(accessToken, orgId),
        ]);
        setMembers(memberList);
        setInvitations(inviteList);
      }

      if (canReadAudit) {
        const auditRes = await timeosApi.listAuditLogs(accessToken, orgId, 1, 25);
        setAuditLogs(Array.isArray(auditRes?.items) ? auditRes.items : []);
      }

      if (hasPermission('organizations.read')) {
        const subInfo = await timeosApi
          .getCurrentSubscription(accessToken, orgId)
          .catch(() => null);
        setSubscriptionOverview(subInfo);
      }

      if (canManageOrg) {
        const grantList = await timeosApi
          .listOrganizationSupportGrants(accessToken, orgId)
          .catch(() => []);
        setSupportGrants(Array.isArray(grantList) ? grantList : []);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workspace settings');
    }
  }, [accessToken, canManageOrg, canReadAudit, canReadMemberships, hasPermission, orgId]);

  useEffect(() => {
    void loadOrganizationData();
  }, [loadOrganizationData]);

  const themeOptions: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: `System (${resolvedTheme})`, icon: Monitor },
  ];

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.updateProfile(accessToken, {
        firstName: profileForm.firstName.trim() || undefined,
        lastName: profileForm.lastName.trim() || undefined,
        displayName: profileForm.displayName.trim() || null,
        phone: profileForm.phone.trim() || null,
        preferredTimezone: profileForm.preferredTimezone.trim() || null,
      });
      await refreshAuthContext(orgId);
      setNotice('Profile saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile');
    }
  };

  const handleSaveOrgSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId || !canManageOrg) return;
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.updateOrganizationSettings(accessToken, orgId, {
        name: orgForm.name.trim(),
        timezone: orgForm.timezone.trim(),
        timeFormat: orgForm.timeFormat,
        retentionDays: Number(orgForm.retentionDays),
      });
      await refreshAuthContext(orgId);
      await loadOrganizationData();
      setNotice('Organization settings updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update organization settings');
    }
  };

  const handleUploadOrgLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !accessToken || !orgId || !canManageOrg) return;
    setLogoBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const payload = await readLogoImageAsUploadPayload(file);
      await timeosApi.uploadCurrentOrganizationLogo(accessToken, orgId, payload);
      await Promise.all([refreshAuthContext(orgId), loadOrganizationData()]);
      setNotice('Company logo updated and applied to workspace & login branding.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload company logo');
    } finally {
      setLogoBusy(false);
    }
  };

  const handleDeleteOrgLogo = async () => {
    if (!accessToken || !orgId || !canManageOrg) return;
    setLogoBusy(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await timeosApi.deleteCurrentOrganizationLogo(accessToken, orgId);
      await Promise.all([refreshAuthContext(orgId), loadOrganizationData()]);
      setNotice('Company logo removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove company logo');
    } finally {
      setLogoBusy(false);
    }
  };

  const handleCopyOrgLoginUrl = async () => {
    if (!orgSummary?.slug) return;
    const url = `${window.location.origin}/login?org=${encodeURIComponent(orgSummary.slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`Copied branded company login link: ${url}`);
    } catch {
      setNotice(`Branded company login link: ${url}`);
    }
  };

  const handleCreateBranch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    try {
      await timeosApi.createBranch(accessToken, orgId, branchForm);
      setBranchForm({ name: '', code: '', timezone: orgForm.timezone || 'UTC' });
      await refreshAuthContext(orgId);
      await loadOrganizationData();
      setNotice('Branch created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create branch');
    }
  };

  const handleCreateLocation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId || !locationForm.branchId) return;
    setErrorMsg(null);
    try {
      await timeosApi.createLocation(accessToken, orgId, locationForm);
      setLocationForm((prev) => ({ ...prev, name: '', code: '' }));
      await loadOrganizationData();
      setNotice('Location created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create location');
    }
  };

  const handleCreateDepartment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    try {
      await timeosApi.createDepartment(accessToken, orgId, deptForm);
      setDeptForm({ name: '', code: '' });
      await loadOrganizationData();
      setNotice('Department created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create department');
    }
  };

  const handleCreateCostCenter = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    try {
      await timeosApi.createCostCenter(accessToken, orgId, {
        name: ccForm.name,
        code: ccForm.code,
        description: ccForm.description.trim() || null,
      });
      setCcForm({ name: '', code: '', description: '' });
      await loadOrganizationData();
      setNotice('Cost center created.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create cost center');
    }
  };

  const handleCreateInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    setLatestInviteToken(null);
    try {
      const created = await timeosApi.createInvitation(accessToken, orgId, {
        email: inviteForm.email,
        roleCode: inviteForm.roleCode,
        branchIds: [],
      });
      setLatestInviteToken(created.inviteToken);
      setInviteForm((prev) => ({ ...prev, email: '' }));
      await loadOrganizationData();
      setNotice('Single-use invitation generated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send invitation');
    }
  };

  const handleMemberRoleChange = async (membershipId: string, roleCode: string) => {
    if (!accessToken || !orgId || !canManageMemberships) return;
    setErrorMsg(null);
    try {
      await timeosApi.updateMembership(accessToken, orgId, membershipId, {
        roleCode: roleCode as typeof inviteForm.roleCode,
      });
      await loadOrganizationData();
      setNotice('Member role updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update member role');
    }
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Profile preferences, multi-tenant organization defaults, branch structure, RBAC, and audit logs."
        phaseBadge={orgSummary ? `${orgSummary.plan.toUpperCase()} Plan` : 'Workspace Settings'}
      />

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      <Tabs defaultValue="profile" className="space-y-5">
        <TabsList>
          <TabsTrigger value="profile">Profile &amp; Appearance</TabsTrigger>
          <TabsTrigger value="organization">Organization &amp; Structure</TabsTrigger>
          {canReadMemberships && <TabsTrigger value="access">Team &amp; Invitations</TabsTrigger>}
          {canReadAudit && <TabsTrigger value="audit">Audit Logs</TabsTrigger>}
          <TabsTrigger value="subscription">Subscription &amp; Support</TabsTrigger>
          <TabsTrigger value="topology">Cloud Topology</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <GlassPanel
              className="lg:col-span-5"
              title="Appearance"
              description="Switch between clean light glassmorphism and dark console modes."
            >
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Theme mode">
                {themeOptions.map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    variant={theme === value ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setTheme(value)}
                    aria-pressed={theme === value}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </Button>
                ))}
              </div>

              <div className="mt-5 border-t border-slate-200/70 pt-4 dark:border-white/[0.08]">
                <Button variant="outline" size="sm" onClick={() => setConfirmResetOpen(true)}>
                  Reset Appearance Preference
                </Button>
              </div>
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-7"
              title="Personal Profile"
              description="Stored in Supabase user_profiles and scoped strictly to your identity."
            >
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="profileFirstName">First Name</Label>
                    <Input
                      id="profileFirstName"
                      value={profileForm.firstName}
                      onChange={(e) =>
                        setProfileForm((s) => ({ ...s, firstName: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="profileLastName">Last Name</Label>
                    <Input
                      id="profileLastName"
                      value={profileForm.lastName}
                      onChange={(e) =>
                        setProfileForm((s) => ({ ...s, lastName: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="profileDisplayName">Display Name</Label>
                    <Input
                      id="profileDisplayName"
                      value={profileForm.displayName}
                      onChange={(e) =>
                        setProfileForm((s) => ({ ...s, displayName: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="profilePhone">Phone</Label>
                    <Input
                      id="profilePhone"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm((s) => ({ ...s, phone: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="profileTz">Preferred Timezone</Label>
                    <Input
                      id="profileTz"
                      value={profileForm.preferredTimezone}
                      placeholder="UTC"
                      onChange={(e) =>
                        setProfileForm((s) => ({ ...s, preferredTimezone: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <Button type="submit" variant="primary" size="sm">
                  Save Profile
                </Button>
              </form>
            </GlassPanel>
          </div>
        </TabsContent>

        <TabsContent value="organization">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <GlassPanel
              className="lg:col-span-12"
              title="Company Logo & Login Branding"
              description="Upload or replace your company logo (PNG, JPG, WebP up to 2 MiB). Shown inside your workspace header and on your branded sign-in page."
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <CompanyLogo
                    src={orgSummary?.logoUrl}
                    name={orgSummary?.name ?? 'Organization'}
                    size="lg"
                  />
                  <div className="space-y-1 text-xs">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {orgSummary?.name ?? 'Active Organization'}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {orgSummary?.slug ? `Login URL: /login?org=${orgSummary.slug}` : 'Loading workspace...'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {orgSummary?.logoUrl
                        ? 'Custom company logo active across workspace and client login.'
                        : 'Using default TimeOS mark until a company logo is uploaded.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {orgSummary?.slug && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleCopyOrgLoginUrl()}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Login Link
                    </Button>
                  )}
                  {canManageOrg && (
                    <>
                      <label
                        htmlFor="org-logo-file-input"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-500"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {logoBusy
                          ? 'Uploading...'
                          : orgSummary?.logoUrl
                            ? 'Edit / Replace Logo'
                            : 'Upload Logo'}
                      </label>
                      <input
                        id="org-logo-file-input"
                        type="file"
                        disabled={logoBusy}
                        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                        className="sr-only"
                        onChange={(e) => void handleUploadOrgLogo(e)}
                      />
                      {orgSummary?.logoUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={logoBusy}
                          onClick={() => void handleDeleteOrgLogo()}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          Remove Logo
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-12"
              title="Organization Settings"
              description="Tenant-wide defaults and configurable attendance log retention policy."
            >
              <form onSubmit={handleSaveOrgSettings} className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="orgNameSetting">Organization Name</Label>
                  <Input
                    id="orgNameSetting"
                    value={orgForm.name}
                    disabled={!canManageOrg}
                    onChange={(e) => setOrgForm((s) => ({ ...s, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="orgTimezoneSetting">Timezone</Label>
                  <Input
                    id="orgTimezoneSetting"
                    value={orgForm.timezone}
                    disabled={!canManageOrg}
                    onChange={(e) => setOrgForm((s) => ({ ...s, timezone: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="orgTimeFormat">Time Format</Label>
                  <select
                    id="orgTimeFormat"
                    value={orgForm.timeFormat}
                    disabled={!canManageOrg}
                    onChange={(e) =>
                      setOrgForm((s) => ({ ...s, timeFormat: e.target.value as '12h' | '24h' }))
                    }
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs text-slate-800 dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100"
                  >
                    <option value="24h">24-hour</option>
                    <option value="12h">12-hour</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="orgRetentionDays">Retention Days</Label>
                  <Input
                    id="orgRetentionDays"
                    type="number"
                    min={30}
                    max={3650}
                    value={orgForm.retentionDays}
                    disabled={!canManageOrg}
                    onChange={(e) => setOrgForm((s) => ({ ...s, retentionDays: e.target.value }))}
                  />
                </div>
                {canManageOrg && (
                  <div className="md:col-span-4">
                    <Button type="submit" variant="primary" size="sm">
                      Save Organization Defaults
                    </Button>
                  </div>
                )}
              </form>
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-6"
              title={`Branches (${branches.length})`}
              description="Physical sites and timezones within the active organization."
            >
              <div className="space-y-2">
                {branches.map((branch) => (
                  <div
                    key={branch.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900/50"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {branch.name}
                      </span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">
                        {branch.code}
                      </span>
                    </div>
                    <Badge variant="outline">{branch.timezone}</Badge>
                  </div>
                ))}
              </div>
              {canManageBranches && (
                <form onSubmit={handleCreateBranch} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    placeholder="Branch name"
                    value={branchForm.name}
                    onChange={(e) => setBranchForm((s) => ({ ...s, name: e.target.value }))}
                  />
                  <Input
                    placeholder="Code (e.g. DXB)"
                    value={branchForm.code}
                    onChange={(e) => setBranchForm((s) => ({ ...s, code: e.target.value }))}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    Add Branch
                  </Button>
                </form>
              )}
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-6"
              title={`Locations (${locations.length})`}
              description="Checkpoints and geofence zones under accessible branches."
            >
              <div className="space-y-2">
                {locations.length === 0 ? (
                  <p className="text-xs text-slate-500">No locations created yet.</p>
                ) : (
                  locations.map((loc) => (
                    <div
                      key={loc.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {loc.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{loc.code}</span>
                    </div>
                  ))
                )}
              </div>
              {canManageBranches && branches.length > 0 && (
                <form onSubmit={handleCreateLocation} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    aria-label="Location branch"
                    value={locationForm.branchId}
                    onChange={(e) => setLocationForm((s) => ({ ...s, branchId: e.target.value }))}
                    className="h-9 rounded-xl border border-slate-200/90 bg-white/80 px-2.5 text-xs dark:border-white/10 dark:bg-slate-900/80"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder="Location name"
                    value={locationForm.name}
                    onChange={(e) => setLocationForm((s) => ({ ...s, name: e.target.value }))}
                  />
                  <div className="flex gap-2">
                    <Input
                      placeholder="Code"
                      value={locationForm.code}
                      onChange={(e) => setLocationForm((s) => ({ ...s, code: e.target.value }))}
                    />
                    <Button type="submit" variant="secondary" size="sm">
                      Add
                    </Button>
                  </div>
                </form>
              )}
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-6"
              title={`Departments (${departments.length})`}
              description="Functional organizational departments."
            >
              <div className="space-y-2">
                {departments.length === 0 ? (
                  <p className="text-xs text-slate-500">No departments created yet.</p>
                ) : (
                  departments.map((dept) => (
                    <div
                      key={dept.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {dept.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{dept.code}</span>
                    </div>
                  ))
                )}
              </div>
              {canManageDepartments && (
                <form onSubmit={handleCreateDepartment} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    placeholder="Department name"
                    value={deptForm.name}
                    onChange={(e) => setDeptForm((s) => ({ ...s, name: e.target.value }))}
                  />
                  <Input
                    placeholder="Code (e.g. OPS)"
                    value={deptForm.code}
                    onChange={(e) => setDeptForm((s) => ({ ...s, code: e.target.value }))}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    Add Department
                  </Button>
                </form>
              )}
            </GlassPanel>

            <GlassPanel
              className="lg:col-span-6"
              title={`Cost Centers (${costCenters.length})`}
              description="Accounting cost centers for workforce allocation."
            >
              <div className="space-y-2">
                {costCenters.length === 0 ? (
                  <p className="text-xs text-slate-500">No cost centers created yet.</p>
                ) : (
                  costCenters.map((cc) => (
                    <div
                      key={cc.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <span className="font-semibold text-slate-900 dark:text-white">{cc.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">{cc.code}</span>
                    </div>
                  ))
                )}
              </div>
              {canManageDepartments && (
                <form onSubmit={handleCreateCostCenter} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Input
                    placeholder="Cost center name"
                    value={ccForm.name}
                    onChange={(e) => setCcForm((s) => ({ ...s, name: e.target.value }))}
                  />
                  <Input
                    placeholder="Code (e.g. CC-01)"
                    value={ccForm.code}
                    onChange={(e) => setCcForm((s) => ({ ...s, code: e.target.value }))}
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    Add Cost Center
                  </Button>
                </form>
              )}
            </GlassPanel>
          </div>
        </TabsContent>

        {canReadMemberships && (
          <TabsContent value="access">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <GlassPanel
                className="lg:col-span-7"
                title={`Organization Members (${members.length})`}
                description="Role-based access control managed strictly in server-side membership tables."
              >
                <div className="space-y-2.5">
                  {members.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/75 bg-white/60 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {[member.firstName, member.lastName].filter(Boolean).join(' ') ||
                            member.email}
                        </p>
                        <p className="text-[11px] text-slate-500">{member.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{member.branchScopeMode}</Badge>
                        {canManageMemberships && member.userId !== authContext?.user.id ? (
                          <select
                            aria-label={`Role for ${member.email}`}
                            value={member.roleCode}
                            onChange={(e) => void handleMemberRoleChange(member.id, e.target.value)}
                            className="h-8 rounded-lg border border-slate-200/90 bg-white/80 px-2 text-xs dark:border-white/10 dark:bg-slate-900/80"
                          >
                            {roles.map((r) => (
                              <option key={r.id} value={r.code}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant="emerald">{member.roleName}</Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassPanel>

              <GlassPanel
                className="lg:col-span-5"
                title="Invite Team Member"
                description="Generate a single-use SHA-256 verified onboarding token."
              >
                {canManageMemberships ? (
                  <form onSubmit={handleCreateInvite} className="space-y-3">
                    <div className="space-y-1">
                      <Label htmlFor="inviteEmail">Recipient Email</Label>
                      <Input
                        id="inviteEmail"
                        type="email"
                        value={inviteForm.email}
                        onChange={(e) => setInviteForm((s) => ({ ...s, email: e.target.value }))}
                        placeholder="hr@company.com"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="inviteRole">Assigned Role</Label>
                      <select
                        id="inviteRole"
                        value={inviteForm.roleCode}
                        onChange={(e) =>
                          setInviteForm((s) => ({
                            ...s,
                            roleCode: e.target.value as typeof inviteForm.roleCode,
                          }))
                        }
                        className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.code}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button type="submit" variant="primary" size="sm">
                      Generate Invitation Token
                    </Button>
                  </form>
                ) : (
                  <p className="text-xs text-slate-500">
                    Read-only view. Creating invitations requires memberships.manage permission.
                  </p>
                )}

                {latestInviteToken && (
                  <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                    <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                      Shareable Onboarding Token (shown once)
                    </p>
                    <p className="mt-1 break-all font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                      {`${window.location.origin}/accept-invite?token=${latestInviteToken}`}
                    </p>
                  </div>
                )}

                {invitations.length > 0 && (
                  <div className="mt-4 space-y-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
                    {invitations.slice(0, 5).map((inv) => (
                      <div key={inv.id} className="flex items-center justify-between text-xs">
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {inv.email} ({inv.roleCode})
                        </span>
                        <Badge variant={inv.status === 'pending' ? 'teal' : 'outline'}>
                          {inv.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>
        )}

        {canReadAudit && (
          <TabsContent value="audit">
            <GlassPanel
              title="Immutable Organization Audit Trail"
              description="Recent administrative actions logged for this organization."
            >
              <div className="space-y-2">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">No audit events recorded yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 text-xs dark:border-white/10 dark:bg-slate-900/50"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {log.action}
                        </span>
                        <span className="ml-2 text-slate-500">
                          {log.entityType}
                          {log.entityId ? ` (${log.entityId.slice(0, 8)})` : ''}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </GlassPanel>
          </TabsContent>
        )}

        <TabsContent value="subscription" className="space-y-4">
          <GlassPanel
            title="Active Subscription Plan &amp; Resource Quotas"
            description="Limits and module entitlements are enforced directly on backend API endpoints."
          >
            {subscriptionOverview ? (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="emerald">
                    Plan: {subscriptionOverview.planName} ({subscriptionOverview.planCode})
                  </Badge>
                  <Badge
                    variant={subscriptionOverview.isOperational ? 'teal' : 'red'}
                  >
                    Status: {subscriptionOverview.subscriptionStatus}
                  </Badge>
                  <Badge variant="outline">
                    Org Lifecycle: {subscriptionOverview.organizationStatus}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50">
                    <span className="text-slate-500">Employees Used</span>
                    <p className="mt-1 font-mono text-sm font-semibold">
                      {subscriptionOverview.quotas.employees.used} /{' '}
                      {subscriptionOverview.quotas.employees.limit}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50">
                    <span className="text-slate-500">Devices Used</span>
                    <p className="mt-1 font-mono text-sm font-semibold">
                      {subscriptionOverview.quotas.devices.used} /{' '}
                      {subscriptionOverview.quotas.devices.limit}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50">
                    <span className="text-slate-500">Branches Used</span>
                    <p className="mt-1 font-mono text-sm font-semibold">
                      {subscriptionOverview.quotas.branches.used} /{' '}
                      {subscriptionOverview.quotas.branches.limit}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Active workspace entitlement summary loads with organization subscription metadata.
              </p>
            )}
          </GlassPanel>

          {canManageOrg && (
            <GlassPanel
              title="Explicit Platform Support Access Authorization"
              description="Platform owners cannot view or modify organization settings without your explicit time-bounded authorization grant."
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!accessToken || !orgId || supportReason.trim().length < 5) return;
                  setErrorMsg(null);
                  try {
                    await timeosApi.createOrganizationSupportGrant(accessToken, orgId, {
                      reason: supportReason.trim(),
                      scope: supportScope,
                      durationHours: Number(supportHours) || 24,
                    });
                    setSupportReason('');
                    setNotice('Explicit platform support authorization grant issued.');
                    await loadOrganizationData();
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Unable to grant support access');
                  }
                }}
                className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4"
              >
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="sup-grant-reason">Authorization Reason</Label>
                  <Input
                    id="sup-grant-reason"
                    value={supportReason}
                    onChange={(e) => setSupportReason(e.target.value)}
                    placeholder="Troubleshoot ADMS timezone synchronization"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sup-grant-scope">Scope</Label>
                  <select
                    id="sup-grant-scope"
                    value={supportScope}
                    onChange={(e) => setSupportScope(e.target.value as SupportAccessScope)}
                    className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                  >
                    <option value="config_read">Config Read Only</option>
                    <option value="config_write">Config Read &amp; Write</option>
                    <option value="diagnostics_readonly">Diagnostics Read Only</option>
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  <Input
                    aria-label="Duration hours"
                    type="number"
                    min={1}
                    max={72}
                    value={supportHours}
                    onChange={(e) => setSupportHours(e.target.value)}
                    className="w-20"
                  />
                  <Button type="submit" size="sm">
                    Authorize Support
                  </Button>
                </div>
              </form>

              <div className="mt-4 space-y-2 text-xs">
                {supportGrants.map((g) => (
                  <div
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                  >
                    <div>
                      <span className="font-semibold">{g.reason}</span>
                      <span className="ml-2 text-slate-500">
                        ({g.scope} · expires {new Date(g.expiresAt).toLocaleString()})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={g.status === 'active' ? 'emerald' : 'outline'}>
                        {g.status}
                      </Badge>
                      {g.status === 'active' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            if (!accessToken || !orgId) return;
                            await timeosApi.revokeOrganizationSupportGrant(accessToken, orgId, g.id);
                            setNotice('Support access grant revoked immediately.');
                            await loadOrganizationData();
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>
          )}
        </TabsContent>

        <TabsContent value="topology">
          <GlassPanel
            title="Hybrid Cloud Topology Configuration"
            description="Read-only architecture overview for Hostinger Business, AWS EC2 ADMS Gateway, and Supabase."
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200/75 bg-white/60 p-4 dark:border-white/[0.08] dark:bg-slate-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Hostinger Business
                  </span>
                  <Badge variant="emerald">Web + Main API</Badge>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Hosts `apps/web` React PWA and `apps/api` NestJS user-facing REST services.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/75 bg-white/60 p-4 dark:border-white/[0.08] dark:bg-slate-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Server className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    AWS EC2 Gateway
                  </span>
                  <Badge variant="teal">ADMS + Worker</Badge>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  Nginx HTTPS TLS reverse proxy forwarding to `apps/adms-gateway` and private Redis
                  workers.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/75 bg-white/60 p-4 dark:border-white/[0.08] dark:bg-slate-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Shield className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                    Supabase Cloud
                  </span>
                  <Badge variant="emerald">PostgreSQL + RLS Live</Badge>
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  System of record for organizations, employees, immutable punches, and auth.
                </p>
              </div>
            </div>
          </GlassPanel>
        </TabsContent>
      </Tabs>

      <ConfirmationDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset theme preference?"
        description="This reverts the interface theme back to System preference."
        confirmLabel="Reset to System"
        onConfirm={() => {
          setTheme('system');
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
}
