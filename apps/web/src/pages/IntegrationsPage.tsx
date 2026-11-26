import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  KeyRound,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import {
  WHATSAPP_PROVIDER_COST_NOTICE,
  type IntegrationApiKeyRecord,
  type IntegrationApiKeyScope,
  type IntegrationLogRecord,
  type NotificationChannel,
  type NotificationDeliveryRecord,
  type NotificationPreferenceCategory,
  type NotificationPreferenceRecord,
  type NotificationProviderConfigRecord,
  type NotificationTemplateRecord,
  type WebhookEventType,
  type WebhookSubscriptionRecord,
} from '@timeos/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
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

const ALL_SCOPES: IntegrationApiKeyScope[] = [
  'employees:read',
  'employees:write',
  'attendance:read',
  'payroll:export',
  'webhooks:manage',
];

const ALL_WEBHOOK_EVENTS: WebhookEventType[] = [
  'attendance.calculated',
  'payroll.locked',
  'employee.imported',
  'leave.approved',
  'device.offline',
];

const PREF_CATEGORIES: NotificationPreferenceCategory[] = [
  'attendance_exception',
  'leave_status',
  'overtime_status',
  'shift_swap',
  'payroll_locked',
  'announcement',
  'device_offline',
  'system',
];

export function IntegrationsPage() {
  const { accessToken, authContext, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const isOrgAdmin = hasPermission('organizations.manage');
  const isHrAdmin = isOrgAdmin || hasPermission('employees.manage');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [apiKeys, setApiKeys] = useState<IntegrationApiKeyRecord[]>([]);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [keyName, setKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<IntegrationApiKeyScope[]>([
    'attendance:read',
    'payroll:export',
  ]);

  const [webhooks, setWebhooks] = useState<WebhookSubscriptionRecord[]>([]);
  const [revealedHookSecret, setRevealedHookSecret] = useState<string | null>(null);
  const [logs, setLogs] = useState<IntegrationLogRecord[]>([]);
  const [hookForm, setHookForm] = useState({
    name: '',
    targetUrl: '',
    maxRetries: '3',
    event: 'payroll.locked' as WebhookEventType,
  });

  const [providers, setProviders] = useState<NotificationProviderConfigRecord[]>([]);
  const [waEndpoint, setWaEndpoint] = useState('');
  const [waProviderName, setWaProviderName] = useState('meta_cloud_api');
  const [waAckPaid, setWaAckPaid] = useState(false);

  const [templates, setTemplates] = useState<NotificationTemplateRecord[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferenceRecord[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDeliveryRecord[]>([]);

  const [tplForm, setTplForm] = useState({
    code: 'payroll_locked_notice',
    name: 'Payroll Period Locked',
    channel: 'in_app' as NotificationChannel,
    category: 'payroll_locked' as NotificationPreferenceCategory,
    subjectTemplate: 'Payroll Period {{periodCode}} Locked',
    bodyTemplate: 'Period {{label}} has been locked and is ready for accounting export.',
  });

  const [sendForm, setSendForm] = useState({
    channel: 'in_app' as NotificationChannel,
    category: 'system' as NotificationPreferenceCategory,
    subject: 'TimeOS Operations Test',
    body: 'Multi-channel provider test dispatch verified.',
  });

  const loadWorkspace = useCallback(async () => {
    if (!accessToken || !orgId) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [tplList, prefList, delList] = await Promise.all([
        timeosApi.listNotificationTemplates(accessToken, orgId),
        timeosApi.listNotificationPreferences(accessToken, orgId),
        timeosApi.listNotificationDeliveries(accessToken, orgId),
      ]);
      setTemplates(tplList);
      setPreferences(prefList);
      setDeliveries(delList);

      if (isOrgAdmin) {
        const [keys, hooks, logRows, provs] = await Promise.all([
          timeosApi.listApiKeys(accessToken, orgId),
          timeosApi.listWebhooks(accessToken, orgId),
          timeosApi.listIntegrationLogs(accessToken, orgId, 30),
          timeosApi.listNotificationProviders(accessToken, orgId),
        ]);
        setApiKeys(keys);
        setWebhooks(hooks);
        setLogs(logRows);
        setProviders(provs);
        const wa = provs.find((p) => p.channel === 'whatsapp');
        if (wa) {
          setWaProviderName(wa.providerName);
          setWaEndpoint(wa.endpointUrl ?? '');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load integrations workspace');
    } finally {
      setLoading(false);
    }
  }, [accessToken, isOrgAdmin, orgId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !orgId || !isOrgAdmin) return;
    setBusy(true);
    setErrorMsg(null);
    setRevealedKey(null);
    try {
      const res = await timeosApi.createApiKey(accessToken, orgId, {
        name: keyName.trim(),
        scopes: selectedScopes.length > 0 ? selectedScopes : ['attendance:read'],
      });
      setRevealedKey(res.plaintextKey);
      setKeyName('');
      setNotice('Scoped integration API key generated.');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create API key');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !orgId || !isOrgAdmin) return;
    setBusy(true);
    setErrorMsg(null);
    setRevealedHookSecret(null);
    try {
      const res = await timeosApi.createWebhook(accessToken, orgId, {
        name: hookForm.name.trim(),
        targetUrl: hookForm.targetUrl.trim(),
        events: [hookForm.event],
        maxRetries: Number(hookForm.maxRetries) || 3,
        isActive: true,
      });
      setRevealedHookSecret(res.signingSecret);
      setHookForm((s) => ({ ...s, name: '', targetUrl: '' }));
      setNotice('Webhook subscription created with HMAC-SHA256 signing secret.');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create webhook');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWhatsAppProvider = async (enable: boolean) => {
    if (!accessToken || !orgId || !isOrgAdmin) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await timeosApi.updateNotificationProvider(accessToken, orgId, 'whatsapp', {
        providerName: waProviderName,
        isEnabled: enable,
        endpointUrl: waEndpoint.trim() || null,
        acknowledgePaidExternalProvider: waAckPaid,
      });
      setNotice(
        enable
          ? 'WhatsApp Business external paid provider saved and enabled.'
          : 'WhatsApp Business channel disabled.',
      );
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update WhatsApp provider');
    } finally {
      setBusy(false);
    }
  };

  const handleUpsertTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !orgId || !isHrAdmin) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await timeosApi.upsertNotificationTemplate(accessToken, orgId, {
        code: tplForm.code.trim(),
        name: tplForm.name.trim(),
        channel: tplForm.channel,
        category: tplForm.category,
        subjectTemplate: tplForm.subjectTemplate.trim() || null,
        bodyTemplate: tplForm.bodyTemplate.trim(),
        variables: ['periodCode', 'label'],
        isActive: true,
      });
      setNotice('Notification template saved.');
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePreference = async (
    category: NotificationPreferenceCategory,
    field: 'inAppEnabled' | 'emailEnabled' | 'pushEnabled' | 'whatsappEnabled',
    currentVal: boolean,
    curRow?: NotificationPreferenceRecord,
  ) => {
    if (!accessToken || !orgId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await timeosApi.updateNotificationPreference(accessToken, orgId, {
        category,
        inAppEnabled: curRow?.inAppEnabled ?? true,
        emailEnabled: curRow?.emailEnabled ?? true,
        pushEnabled: curRow?.pushEnabled ?? false,
        whatsappEnabled: curRow?.whatsappEnabled ?? false,
        [field]: !currentVal,
        scope: 'self',
      });
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update preference');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !orgId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await timeosApi.sendNotification(accessToken, orgId, {
        category: sendForm.category,
        channels: [sendForm.channel],
        subject: sendForm.subject.trim(),
        body: sendForm.body.trim(),
        variables: {},
      });
      setNotice(`Notification dispatched over ${sendForm.channel}.`);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to dispatch notification');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Integrations, Webhooks & Notifications"
        description="Scoped REST API keys, signed webhook subscriptions with retries, and provider-configurable notification channels."
        phaseBadge="Phase 7 · Platform Hub"
      />

      {errorMsg && <ErrorState message={errorMsg} onRetry={() => void loadWorkspace()} />}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading integrations and notification channels..." />
      ) : (
        <Tabs defaultValue={isOrgAdmin ? 'apikeys' : 'preferences'} className="space-y-4">
          <TabsList className="flex flex-wrap">
            {isOrgAdmin && <TabsTrigger value="apikeys">REST API Keys</TabsTrigger>}
            {isOrgAdmin && <TabsTrigger value="webhooks">Webhooks &amp; Logs</TabsTrigger>}
            {isOrgAdmin && <TabsTrigger value="providers">Providers &amp; WhatsApp</TabsTrigger>}
            <TabsTrigger value="preferences">Templates &amp; Preferences</TabsTrigger>
          </TabsList>

          {isOrgAdmin && (
            <TabsContent value="apikeys">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <GlassPanel
                  className="lg:col-span-5"
                  title="Issue Scoped API Key"
                  description="Authenticate external payroll/ERP REST requests using x-api-key header."
                >
                  <form onSubmit={handleCreateApiKey} className="space-y-3 text-xs">
                    <div className="space-y-1">
                      <Label htmlFor="int-key-name">Key Label</Label>
                      <Input
                        id="int-key-name"
                        value={keyName}
                        onChange={(e) => setKeyName(e.target.value)}
                        placeholder="ERP Payroll Sync"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Granted Scopes
                      </span>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {ALL_SCOPES.map((sc) => (
                          <label key={sc} className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={selectedScopes.includes(sc)}
                              onChange={(e) =>
                                setSelectedScopes((prev) =>
                                  e.target.checked
                                    ? [...prev, sc]
                                    : prev.filter((item) => item !== sc),
                                )
                              }
                            />
                            <span className="font-mono text-[11px]">{sc}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={busy || keyName.trim().length < 2}
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Generate API Key
                    </Button>
                  </form>

                  {revealedKey && (
                    <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                      <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                        One-Time API Secret (Copy Now)
                      </p>
                      <p className="mt-1 break-all font-mono text-[11px]">{revealedKey}</p>
                    </div>
                  )}

                  <div className="mt-4 space-y-1 border-t border-slate-200/70 pt-3 text-[11px] text-slate-500 dark:border-white/10">
                    <p className="font-semibold text-slate-700 dark:text-slate-200">
                      External REST Endpoints
                    </p>
                    <p className="font-mono">GET /api/v1/integrations/external/employees</p>
                    <p className="font-mono">POST /api/v1/integrations/external/employees/import</p>
                    <p className="font-mono">GET /api/v1/integrations/external/attendance</p>
                    <p className="font-mono">GET /api/v1/integrations/external/payroll/export</p>
                  </div>
                </GlassPanel>

                <GlassPanel
                  className="lg:col-span-7"
                  title={`Active & Revoked API Keys (${apiKeys.length})`}
                  description="Only key prefixes and scopes are retained in UI responses."
                >
                  {apiKeys.length === 0 ? (
                    <EmptyState
                      icon={<KeyRound className="h-5 w-5" />}
                      title="No API keys created"
                      description="Issue a scoped key for HRIS employee sync or payroll export."
                    />
                  ) : (
                    <div className="space-y-2 text-xs">
                      {apiKeys.map((k) => (
                        <div
                          key={k.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {k.name}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {k.keyPrefix}…
                              </span>
                              <Badge variant={k.isActive ? 'emerald' : 'red'}>
                                {k.isActive ? 'Active' : 'Revoked'}
                              </Badge>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {k.scopes.map((sc) => (
                                <Badge key={sc} variant="outline">
                                  {sc}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          {k.isActive && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void timeosApi
                                  .revokeApiKey(accessToken!, orgId!, k.id)
                                  .then(() => loadWorkspace())
                              }
                            >
                              Revoke
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </GlassPanel>
              </div>
            </TabsContent>
          )}

          {isOrgAdmin && (
            <TabsContent value="webhooks">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <GlassPanel
                  className="lg:col-span-5"
                  title="Register Webhook Subscription"
                  description="Dispatches HTTPS POST payloads signed with X-TimeOS-Signature HMAC-SHA256."
                >
                  <form onSubmit={handleCreateWebhook} className="space-y-3 text-xs">
                    <div className="space-y-1">
                      <Label htmlFor="wh-name">Subscription Name</Label>
                      <Input
                        id="wh-name"
                        value={hookForm.name}
                        onChange={(e) => setHookForm((s) => ({ ...s, name: e.target.value }))}
                        placeholder="SAP Payroll Listener"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="wh-url">HTTPS Target URL</Label>
                      <Input
                        id="wh-url"
                        value={hookForm.targetUrl}
                        onChange={(e) => setHookForm((s) => ({ ...s, targetUrl: e.target.value }))}
                        placeholder="https://erp.company.com/hooks/timeos"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="wh-event">Event Topic</Label>
                        <select
                          id="wh-event"
                          value={hookForm.event}
                          onChange={(e) =>
                            setHookForm((s) => ({
                              ...s,
                              event: e.target.value as WebhookEventType,
                            }))
                          }
                          className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-2 text-xs dark:border-white/10 dark:bg-slate-900/80"
                        >
                          {ALL_WEBHOOK_EVENTS.map((ev) => (
                            <option key={ev} value={ev}>
                              {ev}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="wh-retries">Max Retries</Label>
                        <Input
                          id="wh-retries"
                          type="number"
                          min={0}
                          max={10}
                          value={hookForm.maxRetries}
                          onChange={(e) =>
                            setHookForm((s) => ({ ...s, maxRetries: e.target.value }))
                          }
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={busy || hookForm.name.trim().length < 2}
                    >
                      <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
                      Create Webhook
                    </Button>
                  </form>

                  {revealedHookSecret && (
                    <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                      <p className="font-semibold">HMAC Signing Secret (Shown Once)</p>
                      <p className="mt-1 break-all font-mono text-[11px]">{revealedHookSecret}</p>
                    </div>
                  )}
                </GlassPanel>

                <GlassPanel
                  className="lg:col-span-7"
                  title={`Webhooks (${webhooks.length}) & Delivery Logs (${logs.length})`}
                  description="Monitor inbound REST calls, payroll exports, outbound deliveries, and retry backoff queue."
                >
                  <div className="space-y-3 text-xs">
                    {webhooks.map((wh) => (
                      <div
                        key={wh.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                      >
                        <div>
                          <p className="font-semibold">{wh.name}</p>
                          <p className="font-mono text-[10px] text-slate-500">{wh.targetUrl}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={wh.isActive ? 'emerald' : 'outline'}>
                            {wh.events.join(', ')}
                          </Badge>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void timeosApi
                                .testWebhook(accessToken!, orgId!, wh.id)
                                .then(() => loadWorkspace())
                            }
                          >
                            Test Ping
                          </Button>
                        </div>
                      </div>
                    ))}

                    {logs.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-200/70 pt-3 dark:border-white/10">
                        <p className="font-semibold text-slate-700 dark:text-slate-200">
                          Recent Integration Logs
                        </p>
                        {logs.slice(0, 10).map((log) => (
                          <div
                            key={log.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/50 px-3 py-2 dark:border-white/[0.07] dark:bg-slate-900/40"
                          >
                            <div>
                              <span className="font-mono font-semibold">{log.eventType}</span>
                              <span className="ml-2 text-slate-500">
                                {log.direction} · {log.channel} · attempt {log.attemptCount}/
                                {log.maxAttempts}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                variant={
                                  log.status === 'delivered' || log.status === 'completed'
                                    ? 'emerald'
                                    : log.status === 'retrying'
                                      ? 'amber'
                                      : 'red'
                                }
                              >
                                {log.status}
                              </Badge>
                              {log.channel === 'webhook' &&
                                (log.status === 'retrying' || log.status === 'dead_letter') && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() =>
                                      void timeosApi
                                        .retryIntegrationLog(accessToken!, orgId!, log.id)
                                        .then(() => loadWorkspace())
                                    }
                                  >
                                    <RefreshCw className="h-3 w-3" />
                                    Retry
                                  </Button>
                                )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </GlassPanel>
              </div>
            </TabsContent>
          )}

          {isOrgAdmin && (
            <TabsContent value="providers">
              <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <MessageSquareWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{WHATSAPP_PROVIDER_COST_NOTICE}</span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <GlassPanel
                    title="Channel Provider Registry"
                    description="In-App, Email, Push, and WhatsApp Business external adapters."
                  >
                    <div className="space-y-2 text-xs">
                      {providers.map((p) => (
                        <div
                          key={p.channel}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold uppercase">{p.channel}</span>
                              <span className="text-slate-500">({p.providerName})</span>
                              {p.isPaidExternalProvider && (
                                <Badge variant="amber">Paid External Provider</Badge>
                              )}
                            </div>
                            {p.costNotice && (
                              <p className="mt-1 text-[11px] text-slate-500">{p.costNotice}</p>
                            )}
                          </div>
                          <Badge variant={p.isEnabled ? 'emerald' : 'outline'}>
                            {p.isEnabled ? 'Enabled' : 'Disabled'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </GlassPanel>

                  <GlassPanel
                    title="Configure Paid WhatsApp Business Provider"
                    description="Provider-configurable BSP integration; never provisioned as free by default."
                  >
                    <div className="space-y-3 text-xs">
                      <div className="space-y-1">
                        <Label htmlFor="wa-prov">Provider Adapter</Label>
                        <select
                          id="wa-prov"
                          value={waProviderName}
                          onChange={(e) => setWaProviderName(e.target.value)}
                          className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                        >
                          <option value="meta_cloud_api">Meta Cloud API (Paid BSP)</option>
                          <option value="twilio_whatsapp">Twilio WhatsApp Business</option>
                          <option value="custom_bsp">Custom Paid WhatsApp BSP</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="wa-endpoint">Provider HTTPS Endpoint</Label>
                        <Input
                          id="wa-endpoint"
                          value={waEndpoint}
                          onChange={(e) => setWaEndpoint(e.target.value)}
                          placeholder="https://graph.facebook.com/v20.0/.../messages"
                        />
                      </div>
                      <label className="inline-flex items-center gap-2 text-amber-800 dark:text-amber-200">
                        <input
                          type="checkbox"
                          checked={waAckPaid}
                          onChange={(e) => setWaAckPaid(e.target.checked)}
                        />
                        I acknowledge WhatsApp Business uses a separate paid third-party BSP account.
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleSaveWhatsAppProvider(true)}
                        >
                          Save &amp; Enable WhatsApp
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleSaveWhatsAppProvider(false)}
                        >
                          Disable WhatsApp
                        </Button>
                      </div>
                    </div>
                  </GlassPanel>
                </div>
              </div>
            </TabsContent>
          )}

          <TabsContent value="preferences">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <GlassPanel
                className="lg:col-span-6"
                title="Channel Notification Preferences"
                description="Choose which event categories trigger In-App, Email, Push, or opted-in WhatsApp alerts."
              >
                <div className="space-y-2 text-xs">
                  {PREF_CATEGORIES.map((cat) => {
                    const row = preferences.find((p) => p.category === cat);
                    const inApp = row?.inAppEnabled ?? true;
                    const email = row?.emailEnabled ?? true;
                    const push = row?.pushEnabled ?? false;
                    const whatsapp = row?.whatsappEnabled ?? false;
                    return (
                      <div
                        key={cat}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-slate-900/50"
                      >
                        <span className="font-mono font-semibold">{cat}</span>
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={inApp}
                              onChange={() =>
                                void handleTogglePreference(cat, 'inAppEnabled', inApp, row)
                              }
                            />
                            In-App
                          </label>
                          <label className="inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={email}
                              onChange={() =>
                                void handleTogglePreference(cat, 'emailEnabled', email, row)
                              }
                            />
                            Email
                          </label>
                          <label className="inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={push}
                              onChange={() =>
                                void handleTogglePreference(cat, 'pushEnabled', push, row)
                              }
                            />
                            Push
                          </label>
                          <label className="inline-flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={whatsapp}
                              onChange={() =>
                                void handleTogglePreference(cat, 'whatsappEnabled', whatsapp, row)
                              }
                            />
                            WhatsApp
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </GlassPanel>

              <GlassPanel
                className="lg:col-span-6"
                title={`Templates (${templates.length}) & Test Dispatch`}
                description="Manage multi-channel templates with variable interpolation ({{variable}})."
              >
                {isHrAdmin && (
                  <form onSubmit={handleUpsertTemplate} className="space-y-2.5 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        aria-label="Template code"
                        value={tplForm.code}
                        onChange={(e) => setTplForm((s) => ({ ...s, code: e.target.value }))}
                        placeholder="template_code"
                      />
                      <select
                        aria-label="Template channel"
                        value={tplForm.channel}
                        onChange={(e) =>
                          setTplForm((s) => ({
                            ...s,
                            channel: e.target.value as NotificationChannel,
                          }))
                        }
                        className="h-9 rounded-xl border border-slate-200/90 bg-white/80 px-2 dark:border-white/10 dark:bg-slate-900/80"
                      >
                        <option value="in_app">In-App</option>
                        <option value="email">Email</option>
                        <option value="push">Push</option>
                        <option value="whatsapp">WhatsApp (Paid)</option>
                      </select>
                    </div>
                    <Input
                      aria-label="Template subject"
                      value={tplForm.subjectTemplate}
                      onChange={(e) =>
                        setTplForm((s) => ({ ...s, subjectTemplate: e.target.value }))
                      }
                      placeholder="Subject"
                    />
                    <Input
                      aria-label="Template body"
                      value={tplForm.bodyTemplate}
                      onChange={(e) => setTplForm((s) => ({ ...s, bodyTemplate: e.target.value }))}
                      placeholder="Body text with {{variables}}"
                    />
                    <Button type="submit" variant="secondary" size="sm" disabled={busy}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Template
                    </Button>
                  </form>
                )}

                {isHrAdmin && (
                  <form
                    onSubmit={handleSendTest}
                    className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 text-xs dark:border-white/10"
                  >
                    <select
                      aria-label="Dispatch channel"
                      value={sendForm.channel}
                      onChange={(e) =>
                        setSendForm((s) => ({
                          ...s,
                          channel: e.target.value as NotificationChannel,
                        }))
                      }
                      className="h-9 rounded-xl border border-slate-200/90 bg-white/80 px-2 dark:border-white/10 dark:bg-slate-900/80"
                    >
                      <option value="in_app">In-App</option>
                      <option value="email">Email</option>
                      <option value="push">Push</option>
                      <option value="whatsapp">WhatsApp</option>
                    </select>
                    <Button type="submit" variant="primary" size="sm" disabled={busy}>
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Send Test Notification
                    </Button>
                  </form>
                )}

                {deliveries.length > 0 && (
                  <div className="mt-4 space-y-1.5 border-t border-slate-200/70 pt-3 text-xs dark:border-white/10">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                      Recent Deliveries ({deliveries.length})
                    </p>
                    {deliveries.slice(0, 6).map((del) => (
                      <div
                        key={del.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/60 bg-white/50 px-3 py-1.5 dark:border-white/[0.07] dark:bg-slate-900/40"
                      >
                        <span className="truncate">
                          [{del.channel}] {del.subject ?? del.renderedBody}
                        </span>
                        <Badge
                          variant={
                            del.status === 'sent'
                              ? 'emerald'
                              : del.status === 'skipped'
                                ? 'outline'
                                : 'red'
                          }
                        >
                          {del.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}

                {!isHrAdmin && (
                  <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Template creation and provider configuration are restricted to HR/Org Admins.
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
