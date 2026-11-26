import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cpu, KeyRound, Plus, RefreshCw, Send, Server, ShieldAlert, Users } from 'lucide-react';
import {
  DeviceProtocol,
  DeviceStatus,
  DeviceType,
  type Branch,
  type Device,
  type DeviceCommand,
  type DeviceCredentialSummary,
  type DeviceHeartbeat,
  type DeviceModel,
  type DeviceSyncLog,
  type Employee,
  type Location,
} from '@timeos/shared';
import { registerDeviceSchema } from '@timeos/validation';
import {
  Badge,
  Button,
  DeviceStatusCard,
  EmptyState,
  ErrorState,
  FilterBar,
  GlassModal,
  GlassPanel,
  Input,
  Label,
  LoadingState,
  StatusIndicator,
  type StatusTone,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

function mapDeviceStatusTone(status: DeviceStatus): StatusTone {
  switch (status) {
    case DeviceStatus.ONLINE:
      return 'online';
    case DeviceStatus.OFFLINE:
      return 'offline';
    case DeviceStatus.SYNCING:
      return 'syncing';
    case DeviceStatus.ERROR:
      return 'error';
    case DeviceStatus.DISABLED:
      return 'inactive';
    default:
      return 'pending';
  }
}

export function DevicesPage() {
  const { accessToken, authContext, branches, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canReadDevices = hasPermission('devices.read');
  const canManageDevices = hasPermission('devices.manage');
  const canReadEmployees = hasPermission('employees.read');

  const [models, setModels] = useState<DeviceModel[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [protocolFilter, setProtocolFilter] = useState<'all' | DeviceProtocol>('all');

  const [registerOpen, setRegisterOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuedSecretNotice, setIssuedSecretNotice] = useState<{
    serialNumber: string;
    secret: string;
  } | null>(null);

  const [formState, setFormState] = useState({
    serialNumber: '',
    name: '',
    model: 'SpeedFace-V5L',
    type: DeviceType.MULTI_BIOMETRIC as DeviceType,
    protocol: DeviceProtocol.ADMS_PUSH as DeviceProtocol,
    branchId: '',
    locationId: '',
    timezone: 'UTC',
  });

  const [inspectDevice, setInspectDevice] = useState<
    (Device & { credentials: DeviceCredentialSummary[] }) | null
  >(null);
  const [heartbeats, setHeartbeats] = useState<DeviceHeartbeat[]>([]);
  const [syncLogs, setSyncLogs] = useState<DeviceSyncLog[]>([]);
  const [commands, setCommands] = useState<DeviceCommand[]>([]);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspectMessage, setInspectMessage] = useState<string | null>(null);

  const branchNameMap = useMemo(() => {
    const map = new Map<string, Branch>();
    for (const b of branches) map.set(b.id, b);
    return map;
  }, [branches]);

  const locationNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of locations) map.set(l.id, l.name);
    return map;
  }, [locations]);

  const loadDevicesData = useCallback(async () => {
    if (!accessToken || !orgId) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      const [modelList, locList] = await Promise.all([
        timeosApi.listDeviceModels(accessToken, orgId),
        timeosApi.listLocations(accessToken, orgId),
      ]);
      setModels(modelList);
      setLocations(locList);

      if (canReadDevices) {
        const devRes = await timeosApi.listDevices(accessToken, orgId, {
          q: search.trim() || undefined,
          protocol: protocolFilter !== 'all' ? protocolFilter : undefined,
          branchId: selectedBranchId !== 'all' ? selectedBranchId : undefined,
          limit: 50,
        });
        setDevices(devRes.items);
      } else {
        setDevices([]);
      }

      if (canManageDevices && canReadEmployees) {
        const empRes = await timeosApi.listEmployees(accessToken, orgId, {
          status: 'active',
          limit: 100,
        });
        setEmployees(empRes.items);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load biometric devices');
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    canManageDevices,
    canReadDevices,
    canReadEmployees,
    orgId,
    protocolFilter,
    search,
    selectedBranchId,
  ]);

  useEffect(() => {
    void loadDevicesData();
  }, [loadDevicesData]);

  const handleOpenRegister = () => {
    setFormError(null);
    const defaultModel = models[0];
    setFormState({
      serialNumber: '',
      name: '',
      model: defaultModel?.modelCode ?? 'SpeedFace-V5L',
      type: defaultModel?.deviceType ?? DeviceType.MULTI_BIOMETRIC,
      protocol: defaultModel?.supportedProtocols[0] ?? DeviceProtocol.ADMS_PUSH,
      branchId: selectedBranchId !== 'all' ? selectedBranchId : (branches[0]?.id ?? ''),
      locationId: '',
      timezone:
        authContext?.profile.preferredTimezone ||
        branches[0]?.timezone ||
        'UTC',
    });
    setRegisterOpen(true);
  };

  const handleModelSelection = (modelCode: string) => {
    const spec = models.find((m) => m.modelCode === modelCode);
    setFormState((s) => ({
      ...s,
      model: modelCode,
      type: spec?.deviceType ?? s.type,
      protocol: spec?.supportedProtocols[0] ?? s.protocol,
    }));
  };

  const handleRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!accessToken || !orgId) return;

    setFormError(null);
    const parsed = registerDeviceSchema.safeParse({
      serialNumber: formState.serialNumber,
      name: formState.name,
      model: formState.model,
      type: formState.type,
      protocol: formState.protocol,
      branchId: formState.branchId || null,
      locationId: formState.locationId || null,
      timezone: formState.timezone || 'UTC',
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid device fields');
      return;
    }

    setSubmitting(true);
    try {
      const created = await timeosApi.registerDevice(accessToken, orgId, parsed.data);
      setIssuedSecretNotice({
        serialNumber: created.device.serialNumber,
        secret: created.issuedSecret,
      });
      setRegisterOpen(false);
      await loadDevicesData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register device');
    } finally {
      setSubmitting(false);
    }
  };

  const openInspector = async (device: Device) => {
    if (!accessToken || !orgId) return;
    setInspectBusy(true);
    setInspectMessage(null);
    try {
      const [detail, hbList, logList, cmdList] = await Promise.all([
        timeosApi.getDevice(accessToken, orgId, device.id),
        timeosApi.listDeviceHeartbeats(accessToken, orgId, device.id),
        timeosApi.listDeviceSyncLogs(accessToken, orgId, device.id),
        timeosApi.listDeviceCommands(accessToken, orgId, device.id),
      ]);
      setInspectDevice(detail);
      setHeartbeats(hbList);
      setSyncLogs(logList);
      setCommands(cmdList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to inspect device');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleRotateCredential = async () => {
    if (!accessToken || !orgId || !inspectDevice) return;
    setInspectBusy(true);
    setInspectMessage(null);
    try {
      const rotated = await timeosApi.rotateDeviceCredential(
        accessToken,
        orgId,
        inspectDevice.id,
        {},
      );
      setIssuedSecretNotice({
        serialNumber: inspectDevice.serialNumber,
        secret: rotated.issuedSecret,
      });
      setInspectMessage(`Rotated credential to v${rotated.credential.credentialVersion}.`);
      await openInspector(inspectDevice);
    } catch (err) {
      setInspectMessage(err instanceof Error ? err.message : 'Failed to rotate credential');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleQueueCommand = async (commandType: 'CHECK' | 'INFO' | 'REBOOT') => {
    if (!accessToken || !orgId || !inspectDevice) return;
    setInspectBusy(true);
    setInspectMessage(null);
    try {
      const queued = await timeosApi.queueDeviceCommand(accessToken, orgId, inspectDevice.id, {
        commandType,
        commandPayload: '',
      });
      setInspectMessage(`Queued C:${queued.commandSeq}:${queued.commandType}`);
      await openInspector(inspectDevice);
    } catch (err) {
      setInspectMessage(err instanceof Error ? err.message : 'Failed to queue command');
    } finally {
      setInspectBusy(false);
    }
  };

  const handleSyncEmployees = async () => {
    if (!accessToken || !orgId || !inspectDevice || employees.length === 0) return;
    setInspectBusy(true);
    setInspectMessage(null);
    try {
      const ids = employees.slice(0, 50).map((e) => e.id);
      const res = await timeosApi.syncEmployeesToDevice(
        accessToken,
        orgId,
        inspectDevice.id,
        ids,
      );
      setInspectMessage(`Queued USERINFO metadata sync for ${res.queuedCommandsCount} employee(s).`);
      await openInspector(inspectDevice);
    } catch (err) {
      setInspectMessage(err instanceof Error ? err.message : 'Failed to queue employee sync');
    } finally {
      setInspectBusy(false);
    }
  };

  const onlineCount = devices.filter((d) => d.connectionStatus === DeviceStatus.ONLINE).length;

  return (
    <div>
      <PageHeader
        title="Biometric Devices & ADMS Gateway"
        description="Manage ZKTeco ADMS PUSH terminals, AWS EC2 gateway heartbeats, credentials, and outbound commands."
        phaseBadge="ADMS Gateway Wired"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void loadDevicesData()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            {canManageDevices && (
              <Button variant="primary" size="sm" onClick={handleOpenRegister}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Register Device
              </Button>
            )}
          </div>
        }
      />

      {issuedSecretNotice && (
        <div
          role="status"
          className="mb-5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs text-emerald-950 dark:text-emerald-200"
        >
          <p className="font-semibold">
            One-Time Device Credential Issued for {issuedSecretNotice.serialNumber}
          </p>
          <p className="mt-1">
            Configure this credential on your terminal/connector immediately — it will not be shown
            again:
          </p>
          <p className="mt-2 select-all break-all rounded-lg bg-white/75 px-3 py-2 font-mono text-xs font-semibold text-slate-900 dark:bg-slate-950/75 dark:text-emerald-300">
            {issuedSecretNotice.secret}
          </p>
        </div>
      )}

      <GlassPanel
        className="mb-5"
        title="AWS EC2 ADMS Gateway"
        description="Persistent HTTPS receiver (`apps/adms-gateway`) behind Nginx TLS enforcing per-device credentials & idempotency."
        actions={
          <StatusIndicator
            status={onlineCount > 0 ? 'online' : 'pending'}
            label={`${onlineCount}/${devices.length} Online`}
            size="sm"
          />
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
            <span>
              Endpoints: <code className="font-mono">/iclock/cdata</code>,{' '}
              <code className="font-mono">/iclock/getrequest</code>,{' '}
              <code className="font-mono">/iclock/devicecmd</code>,{' '}
              <code className="font-mono">/connector/v1/ingest</code> (TCP 4370 stays closed
              publicly)
            </span>
          </div>
          <Badge variant="teal">ADMS PUSH · Outbound Connector</Badge>
        </div>
      </GlassPanel>

      {canReadDevices ? (
        <>
          <FilterBar
            className="mb-5"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search serial number, terminal name, or model..."
            hasActiveFilters={search.trim() !== '' || protocolFilter !== 'all'}
            onResetFilters={() => {
              setSearch('');
              setProtocolFilter('all');
            }}
            filters={
              <select
                aria-label="Filter device protocol"
                value={protocolFilter}
                onChange={(e) => setProtocolFilter(e.target.value as 'all' | DeviceProtocol)}
                className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
              >
                <option value="all">All Protocols</option>
                <option value={DeviceProtocol.ADMS_PUSH}>ZKTeco ADMS PUSH</option>
                <option value={DeviceProtocol.TCP_CONNECTOR}>Site TCP Connector</option>
                <option value={DeviceProtocol.MOBILE_SDK}>Mobile PWA</option>
              </select>
            }
          />

          {errorMsg ? (
            <ErrorState
              title="Failed to load biometric devices"
              message={errorMsg}
              onRetry={() => void loadDevicesData()}
            />
          ) : loading ? (
            <LoadingState label="Loading registered biometric devices..." />
          ) : devices.length === 0 ? (
            <EmptyState
              icon={<Cpu className="h-5 w-5" />}
              title="No biometric terminals registered"
              description="Register an authorized ZKTeco ADMS terminal or outbound TCP site connector before sending punches to the AWS ADMS Gateway."
              action={
                canManageDevices ? (
                  <Button variant="primary" size="sm" onClick={handleOpenRegister}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Register First Terminal
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {devices.map((device) => (
                <DeviceStatusCard
                  key={device.id}
                  name={device.name}
                  serialNumber={device.serialNumber}
                  model={device.model}
                  protocol={device.protocol}
                  status={mapDeviceStatusTone(device.connectionStatus)}
                  branchName={device.branchId ? branchNameMap.get(device.branchId)?.name : null}
                  locationName={
                    device.locationId ? locationNameMap.get(device.locationId) : null
                  }
                  lastSeenLabel={
                    device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : 'Never'
                  }
                  lastSyncLabel={
                    device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString() : 'Never'
                  }
                  actions={
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void openInspector(device)}
                    >
                      Inspect &amp; Commands
                    </Button>
                  }
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <GlassPanel title="Device Access Restricted">
          <p className="text-xs text-slate-500">
            Your active role lacks <code className="font-mono">devices.read</code> permission.
          </p>
        </GlassPanel>
      )}

      <GlassPanel
        className="mt-6"
        title={`Supported Device Compatibility Matrix (${models.length})`}
        description="Documented ADMS PUSH and TCP site-connector models. Biometric template transfer remains disabled in Phase 3."
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {models.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-slate-200/75 bg-white/60 p-3.5 text-xs dark:border-white/10 dark:bg-slate-900/50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {m.displayName}
                </span>
                <Badge variant="outline">{m.pushVersion ? `PUSH ${m.pushVersion}` : 'SDK'}</Badge>
              </div>
              <p className="mt-1 font-mono text-[11px] text-teal-700 dark:text-teal-300">
                {m.supportedProtocols.join(', ')}
              </p>
              {m.limitations && (
                <p className="mt-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {m.limitations}
                </p>
              )}
            </div>
          ))}
        </div>
      </GlassPanel>

      <GlassModal
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        title="Register Biometric Terminal"
        description="Binds a hardware serial number to this organization and generates an encrypted per-device secret."
      >
        <form onSubmit={handleRegisterSubmit} className="space-y-3.5" noValidate>
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="devSerial">Hardware Serial Number (SN)</Label>
              <Input
                id="devSerial"
                value={formState.serialNumber}
                onChange={(e) => setFormState((s) => ({ ...s, serialNumber: e.target.value }))}
                placeholder="CUB9231200045"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="devName">Terminal Label</Label>
              <Input
                id="devName"
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                placeholder="HQ Main Lobby"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="devModel">Model (Compatibility Matrix)</Label>
              <select
                id="devModel"
                value={formState.model}
                onChange={(e) => handleModelSelection(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.modelCode}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="devProtocol">Protocol Adapter</Label>
              <select
                id="devProtocol"
                value={formState.protocol}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, protocol: e.target.value as DeviceProtocol }))
                }
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
              >
                <option value={DeviceProtocol.ADMS_PUSH}>ZKTeco ADMS PUSH (HTTPS)</option>
                <option value={DeviceProtocol.TCP_CONNECTOR}>Site TCP Connector (HTTPS Bridge)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="devBranch">Branch</Label>
              <select
                id="devBranch"
                value={formState.branchId}
                onChange={(e) => setFormState((s) => ({ ...s, branchId: e.target.value }))}
                className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
              >
                {authContext?.activeMembership?.branchScopeMode !== 'assigned' && (
                  <option value="">Organization-wide</option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="devTimezone">Device IANA Timezone</Label>
              <Input
                id="devTimezone"
                value={formState.timezone}
                onChange={(e) => setFormState((s) => ({ ...s, timezone: e.target.value }))}
                placeholder="Asia/Dubai"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? 'Provisioning...' : 'Register & Issue Secret'}
            </Button>
          </div>
        </form>
      </GlassModal>

      <GlassModal
        open={Boolean(inspectDevice)}
        onOpenChange={(open) => {
          if (!open) setInspectDevice(null);
        }}
        title={inspectDevice ? `${inspectDevice.name} (${inspectDevice.serialNumber})` : 'Terminal'}
        description="Per-device credential rotation, queued ADMS commands, heartbeats, and gateway diagnostics."
      >
        {inspectDevice && (
          <div className="space-y-4 text-xs">
            {inspectMessage && (
              <div className="rounded-xl border border-brand-500/30 bg-brand-500/10 p-2.5 text-brand-900 dark:text-brand-200">
                {inspectMessage}
              </div>
            )}

            {canManageDevices && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={inspectBusy}
                  onClick={() => void handleQueueCommand('CHECK')}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Queue CHECK
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={inspectBusy}
                  onClick={() => void handleQueueCommand('INFO')}
                >
                  Queue INFO
                </Button>
                {employees.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={inspectBusy}
                    onClick={() => void handleSyncEmployees()}
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Sync Employee Names ({employees.length})
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={inspectBusy}
                  onClick={() => void handleRotateCredential()}
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotate Credential
                </Button>
              </div>
            )}

            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Biometric template transfer commands are enforced as blocked in Phase 3.
            </div>

            {inspectDevice.credentials.length > 0 && (
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                  Credential History
                </h4>
                <div className="space-y-1">
                  {inspectDevice.credentials.slice(0, 3).map((cred) => (
                    <div key={cred.id} className="flex items-center justify-between font-mono text-[11px]">
                      <span>
                        v{cred.credentialVersion} · {cred.credentialPrefix}… ({cred.authScheme})
                      </span>
                      <Badge variant={cred.status === 'active' ? 'emerald' : 'outline'}>
                        {cred.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                  Queued Commands ({commands.length})
                </h4>
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {commands.length === 0 ? (
                    <p className="text-slate-500">No commands queued.</p>
                  ) : (
                    commands.slice(0, 8).map((cmd) => (
                      <div key={cmd.id} className="flex items-center justify-between">
                        <span className="font-mono">
                          C:{cmd.commandSeq}:{cmd.commandType}
                        </span>
                        <Badge variant="outline">{cmd.status}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                  Recent Heartbeats ({heartbeats.length})
                </h4>
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {heartbeats.length === 0 ? (
                    <p className="text-slate-500">Awaiting first heartbeat.</p>
                  ) : (
                    heartbeats.slice(0, 5).map((hb, idx) => (
                      <div key={hb.id ?? idx} className="flex items-center justify-between">
                        <span>{new Date(hb.timestamp).toLocaleTimeString()}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          U:{hb.employeeCount ?? '—'} · TX:{hb.transactionCount ?? '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 dark:text-white mb-1.5">
                Communication &amp; Security Logs ({syncLogs.length})
              </h4>
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {syncLogs.length === 0 ? (
                  <p className="text-slate-500">No gateway events logged yet.</p>
                ) : (
                  syncLogs.slice(0, 10).map((log) => (
                    <div key={log.id} className="flex items-start justify-between gap-2">
                      <span className="truncate">{log.message}</span>
                      <Badge variant={log.level === 'error' ? 'outline' : 'teal'}>
                        {log.level}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
