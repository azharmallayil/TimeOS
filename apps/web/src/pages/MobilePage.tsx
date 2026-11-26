import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Clock,
  Coffee,
  History,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  GPS_IDENTITY_DISCLAIMER,
  evaluateCircularGeofence,
  type AnnouncementRecord,
  type Employee,
  type EmployeeAuthorizedLocationRecord,
  type LeaveBalanceRecord,
  type LeaveRequestRecord,
  type LeaveTypeRecord,
  type LocationVerificationStatus,
  type MobileAttendanceEventRecord,
  type MobileDeviceRecord,
  type MobileNotificationRecord,
  type MobilePrivacyPolicyRecord,
  type MobilePunchType,
  type MobileSessionRecord,
  type OvertimeRequestRecord,
  type WorkLocationRecord,
} from '@timeos/shared';
import {
  Badge,
  Button,
  EmptyState,
  GlassPanel,
  LoadingState,
  StatusIndicator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { MobileAdminTab } from '@/components/mobile/MobileAdminTab';
import { MobileAlertsTab } from '@/components/mobile/MobileAlertsTab';
import { MobileDeviceTab } from '@/components/mobile/MobileDeviceTab';
import { MobileRequestsTab } from '@/components/mobile/MobileRequestsTab';
import {
  VERIFICATION_BADGE_MAP,
  detectMobilePlatform,
  formatPunchTypeLabel,
  getOrCreateDeviceFingerprint,
  readPhotoAsDataUrl,
  requestOnDemandPosition,
  type CapturedGpsFix,
} from '@/components/mobile/mobile-helpers';
import { timeosApi } from '@/lib/api';
import {
  enqueueOfflinePunch,
  flushOfflineQueue,
  generateClientEventId,
  listOfflineQueue,
  retryFailedPunch,
  type OfflinePunchEvent,
} from '@/lib/offline-queue';
import { useAuth } from '@/providers/auth-context';

export function MobilePage() {
  const { accessToken, authContext, branches, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const linkedEmployeeId = authContext?.activeMembership?.employeeId ?? null;
  const isAdmin =
    hasPermission('organizations.manage') ||
    hasPermission('employees.manage') ||
    hasPermission('branches.manage');
  const canManageEmployees = hasPermission('employees.manage');

  const [nowClock, setNowClock] = useState(() => new Date());
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [loading, setLoading] = useState(false);
  const [punchBusy, setPunchBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Location & Geofence context
  const [locations, setLocations] = useState<WorkLocationRecord[]>([]);
  const [authorizedLocations, setAuthorizedLocations] = useState<EmployeeAuthorizedLocationRecord[]>(
    [],
  );
  const [selectedLocationId, setSelectedLocationId] = useState<string>('');
  const [privacyPolicy, setPrivacyPolicy] = useState<MobilePrivacyPolicyRecord | null>(null);

  // On-demand GPS & Optional photo
  const [gpsFix, setGpsFix] = useState<CapturedGpsFix | null>(null);
  const [gpsAcquiring, setGpsAcquiring] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Offline Queue & Server History
  const [offlineQueue, setOfflineQueue] = useState<OfflinePunchEvent[]>([]);
  const [history, setHistory] = useState<MobileAttendanceEventRecord[]>([]);
  const [coordinatesMasked, setCoordinatesMasked] = useState(true);
  const [lastPunchFeedback, setLastPunchFeedback] = useState<{
    punchType: MobilePunchType;
    occurredAtIso: string;
    status: LocationVerificationStatus;
    reason: string;
    queuedOffline: boolean;
  } | null>(null);

  // Device, Session, Notifications, Announcements & Requests
  const [fingerprint] = useState(() => getOrCreateDeviceFingerprint());
  const [devices, setDevices] = useState<MobileDeviceRecord[]>([]);
  const [sessions, setSessions] = useState<MobileSessionRecord[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<MobileNotificationRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeRecord[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<LeaveBalanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeRequestRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);

  useEffect(() => {
    const timer = setInterval(() => setNowClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshQueue = useCallback(async () => {
    try {
      const items = await listOfflineQueue();
      setOfflineQueue(items);
    } catch {
      setOfflineQueue([]);
    }
  }, []);

  const loadMobileWorkspace = useCallback(async () => {
    if (!accessToken || !orgId) return;
    setLoading(true);
    try {
      const [ctx, punchesRes, devRes, notifList, annList, lTypes] = await Promise.all([
        timeosApi.getMobileContext(accessToken, orgId),
        timeosApi.listMobilePunches(accessToken, orgId, { page: 1, limit: 30 }),
        timeosApi.listMobileDevices(accessToken, orgId),
        timeosApi.listMobileNotifications(accessToken, orgId),
        timeosApi.listAnnouncements(accessToken, orgId),
        timeosApi.listLeaveTypes(accessToken, orgId),
      ]);

      setLocations(ctx.locations);
      setAuthorizedLocations(ctx.authorizedLocations);
      setPrivacyPolicy(ctx.privacyPolicy);
      setHistory(punchesRes.items);
      setCoordinatesMasked(punchesRes.coordinatesMaskedForRole);
      setDevices(devRes.devices);
      setSessions(devRes.sessions);
      setNotifications(notifList);
      setAnnouncements(annList);
      setLeaveTypes(lTypes);

      const matchedDevice = devRes.devices.find(
        (d) => d.deviceFingerprint === fingerprint && !d.isRevoked,
      );
      if (matchedDevice) {
        setActiveDeviceId(matchedDevice.id);
        const activeSess = devRes.sessions.find(
          (s) => s.mobileDeviceId === matchedDevice.id && s.sessionStatus === 'active',
        );
        setActiveSessionId(activeSess?.id ?? null);
      }

      if (linkedEmployeeId) {
        const [bals, lReqs, otReqs] = await Promise.all([
          timeosApi.listLeaveBalances(accessToken, orgId, {
            employeeId: linkedEmployeeId,
            year: new Date().getUTCFullYear(),
          }),
          timeosApi.listLeaveRequests(accessToken, orgId, { employeeId: linkedEmployeeId }),
          timeosApi.listOvertimeRequests(accessToken, orgId, { employeeId: linkedEmployeeId }),
        ]);
        setLeaveBalances(bals);
        setLeaveRequests(lReqs);
        setOvertimeRequests(otReqs);
      }

      if (canManageEmployees) {
        const empRes = await timeosApi.listEmployees(accessToken, orgId, { limit: 100 });
        setEmployees(empRes.items);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load mobile workspace');
    } finally {
      setLoading(false);
    }
  }, [accessToken, canManageEmployees, fingerprint, linkedEmployeeId, orgId]);

  useEffect(() => {
    void refreshQueue();
    void loadMobileWorkspace();
  }, [loadMobileWorkspace, refreshQueue]);

  const handleSyncOfflineQueue = useCallback(async () => {
    if (!accessToken || !orgId || !isOnline) return;
    setSyncBusy(true);
    try {
      const summary = await flushOfflineQueue((events) =>
        timeosApi.syncMobilePunchesBatch(accessToken, orgId, { events }),
      );
      await refreshQueue();
      if (summary.synced > 0 || summary.duplicatesIgnored > 0 || summary.rejected > 0) {
        setNotice(
          `Offline sync finished: ${summary.synced} accepted, ${summary.duplicatesIgnored} duplicate(s) ignored, ${summary.rejected} rejected.`,
        );
        await loadMobileWorkspace();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Offline synchronization paused');
    } finally {
      setSyncBusy(false);
    }
  }, [accessToken, isOnline, loadMobileWorkspace, orgId, refreshQueue]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    const onSwMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === 'TIMEOS_SYNC_OFFLINE_PUNCHES') {
        void handleSyncOfflineQueue();
      }
    };
    sw?.addEventListener('message', onSwMessage);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      sw?.removeEventListener('message', onSwMessage);
    };
  }, [handleSyncOfflineQueue]);

  const selectableLocations = useMemo(() => {
    const authIds = new Set(
      authorizedLocations
        .filter((a) => !linkedEmployeeId || a.employeeId === linkedEmployeeId)
        .map((a) => a.locationId),
    );
    const assigned = locations.filter((l) => authIds.has(l.id));
    if (assigned.length > 0 && !(privacyPolicy?.allowManualSiteSelection ?? true)) {
      return assigned;
    }
    return assigned.length > 0 ? assigned : locations;
  }, [authorizedLocations, linkedEmployeeId, locations, privacyPolicy?.allowManualSiteSelection]);

  const previewEvaluation = useMemo(() => {
    if (!gpsFix || selectableLocations.length === 0) return null;
    return evaluateCircularGeofence({
      latitude: gpsFix.latitude,
      longitude: gpsFix.longitude,
      gpsAccuracyMeters: gpsFix.accuracyMeters,
      preferredLocationId: selectedLocationId || null,
      fallbackMaxAccuracyMeters: privacyPolicy?.maxAcceptableGpsAccuracyMeters ?? 100,
      candidates: selectableLocations.map((l) => ({
        id: l.id,
        name: l.name,
        latitude: l.latitude,
        longitude: l.longitude,
        geofenceRadiusMeters: l.geofenceRadiusMeters,
        maxAccuracyMeters: l.maxAccuracyMeters,
      })),
    });
  }, [gpsFix, privacyPolicy?.maxAcceptableGpsAccuracyMeters, selectableLocations, selectedLocationId]);

  const handleCaptureGpsOnDemand = async () => {
    setGpsAcquiring(true);
    setErrorMsg(null);
    const fix = await requestOnDemandPosition();
    setGpsAcquiring(false);
    if (!fix) {
      setErrorMsg('Location unavailable or permission declined; punches will be marked unverified.');
      return null;
    }
    setGpsFix(fix);
    return fix;
  };

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const encoded = await readPhotoAsDataUrl(file);
      setPhotoDataUrl(encoded);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach verification photo');
    }
  };

  const handlePunch = async (punchType: MobilePunchType) => {
    setPunchBusy(true);
    setErrorMsg(null);
    setNotice(null);

    try {
      // Request GPS on demand only if not captured within last 30s
      let fixToUse = gpsFix;
      const isFresh =
        fixToUse && Date.now() - new Date(fixToUse.capturedAtIso).getTime() < 30_000;
      if (!isFresh) {
        fixToUse = await requestOnDemandPosition(5000);
        if (fixToUse) setGpsFix(fixToUse);
      }

      const occurredAtIso = new Date().toISOString();

      if (isOnline && accessToken && orgId) {
        try {
          const result = await timeosApi.submitMobilePunch(accessToken, orgId, {
            clientEventId: generateClientEventId(),
            locationId: selectedLocationId || null,
            mobileDeviceId: activeDeviceId,
            mobileSessionId: activeSessionId,
            punchType,
            occurredAtUtc: occurredAtIso,
            isOfflineQueued: false,
            latitude: fixToUse?.latitude ?? null,
            longitude: fixToUse?.longitude ?? null,
            gpsAccuracyMeters: fixToUse?.accuracyMeters ?? null,
            photoDataUrl,
          });
          setLastPunchFeedback({
            punchType,
            occurredAtIso,
            status: result.event?.locationVerificationStatus ?? 'unverified',
            reason: result.message,
            queuedOffline: false,
          });
          setPhotoDataUrl(null);
          if (photoInputRef.current) photoInputRef.current.value = '';
          await loadMobileWorkspace();
          return;
        } catch (err) {
          // Only fall back to offline queue on network failures (TypeError from fetch), not server 4xx rejections
          if (!(err instanceof TypeError)) {
            throw err;
          }
        }
      }

      const queued = await enqueueOfflinePunch({
        punchType,
        occurredAtUtc: occurredAtIso,
        latitude: fixToUse?.latitude ?? null,
        longitude: fixToUse?.longitude ?? null,
        gpsAccuracyMeters: fixToUse?.accuracyMeters ?? null,
        locationId: selectedLocationId || null,
        mobileDeviceId: activeDeviceId,
        mobileSessionId: activeSessionId,
        photoDataUrl,
      });

      setLastPunchFeedback({
        punchType,
        occurredAtIso: queued.occurredAtUtc,
        status: previewEvaluation?.status ?? 'unverified',
        reason: 'Connectivity offline — queued in IndexedDB with immutable client timestamp.',
        queuedOffline: true,
      });
      setPhotoDataUrl(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
      await refreshQueue();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record mobile clock event');
    } finally {
      setPunchBusy(false);
    }
  };

  const handleRegisterDevice = async (deviceLabel: string) => {
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    const res = await timeosApi.registerMobileDevice(accessToken, orgId, {
      deviceFingerprint: fingerprint,
      deviceLabel,
      platform: detectMobilePlatform(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 490) : null,
      appVersion: '0.7.0',
    });
    setActiveDeviceId(res.device.id);
    setActiveSessionId(res.session.id);
    setNotice('Mobile device and offline-capable session registered.');
    await loadMobileWorkspace();
  };

  const handleRevokeDevice = async (deviceId: string) => {
    if (!accessToken || !orgId) return;
    setErrorMsg(null);
    await timeosApi.revokeMobileDevice(accessToken, orgId, deviceId);
    if (deviceId === activeDeviceId) {
      setActiveDeviceId(null);
      setActiveSessionId(null);
    }
    setNotice('Mobile device revoked and active sessions terminated.');
    await loadMobileWorkspace();
  };

  const displayName =
    authContext?.profile.displayName ||
    [authContext?.profile.firstName, authContext?.profile.lastName].filter(Boolean).join(' ') ||
    authContext?.user.email ||
    'Employee';

  const unreadNotifs = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5 pb-12">
      <PageHeader
        title="Mobile Attendance & Geofencing PWA"
        description={`Welcome, ${displayName}. On-demand GPS clock IN/OUT, circular geofencing, and IndexedDB offline sync.`}
        phaseBadge="Phase 6 · Mobile PWA"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusIndicator
              status={isOnline ? 'online' : 'offline'}
              label={isOnline ? 'Online · Sync Ready' : 'Offline · Queue Active'}
            />
            {offlineQueue.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={syncBusy || !isOnline}
                onClick={() => void handleSyncOfflineQueue()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                Sync Queue ({offlineQueue.length})
              </Button>
            )}
          </div>
        }
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300"
        >
          {notice}
        </div>
      )}

      {/* Privacy & Identity Disclaimer Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-500/30 bg-teal-500/10 px-4 py-2.5 text-xs text-teal-900 dark:text-teal-200">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{GPS_IDENTITY_DISCLAIMER}</span>
        </div>
        <Badge variant="teal">On-Demand Location Only · No Background Tracking</Badge>
      </div>

      {loading ? (
        <LoadingState label="Loading mobile attendance & geofencing workspace..." />
      ) : (
        <Tabs defaultValue="clock" className="space-y-4">
          <TabsList className="flex flex-wrap">
            <TabsTrigger value="clock">Clock IN / OUT</TabsTrigger>
            <TabsTrigger value="history">Attendance History ({history.length})</TabsTrigger>
            <TabsTrigger value="requests">Leave &amp; Overtime</TabsTrigger>
            <TabsTrigger value="alerts">
              Alerts &amp; Notices {unreadNotifs > 0 ? `(${unreadNotifs})` : ''}
            </TabsTrigger>
            <TabsTrigger value="device">Device &amp; Session</TabsTrigger>
            {isAdmin && <TabsTrigger value="admin">Sites &amp; Privacy</TabsTrigger>}
          </TabsList>

          {/* ─── Tab 1: Clock IN / OUT + GPS + Photo + Offline IndexedDB Queue ─── */}
          <TabsContent value="clock">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <GlassPanel
                className="lg:col-span-7"
                title="Mobile Clock Action"
                description={nowClock.toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
                actions={
                  <span className="font-mono text-lg font-bold tabular-nums text-brand-600 dark:text-brand-400">
                    {nowClock.toLocaleTimeString()}
                  </span>
                }
              >
                <div className="space-y-4 text-xs">
                  {/* Site Selector */}
                  <div className="space-y-1">
                    <label
                      htmlFor="mobile-work-site"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
                    >
                      Authorized Work Site / Project Site
                    </label>
                    <select
                      id="mobile-work-site"
                      value={selectedLocationId}
                      onChange={(e) => setSelectedLocationId(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs dark:border-white/10 dark:bg-slate-900/80"
                    >
                      <option value="">Auto-match closest authorized circular geofence</option>
                      {selectableLocations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({loc.code})
                          {loc.isProjectSite ? ` [Project: ${loc.projectCode ?? 'Site'}]` : ''}
                          {loc.geofenceRadiusMeters ? ` · ${loc.geofenceRadiusMeters}m` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* On-demand GPS & Photo Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                      {gpsFix ? (
                        <span>
                          GPS captured (±{Math.round(gpsFix.accuracyMeters)}m)
                          {previewEvaluation && (
                            <span className="ml-2 font-semibold">
                              · {previewEvaluation.status}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          GPS requested on demand when clocking
                        </span>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={gpsAcquiring}
                      onClick={() => void handleCaptureGpsOnDemand()}
                    >
                      {gpsAcquiring ? 'Locating...' : 'Capture GPS'}
                    </Button>
                  </div>

                  {/* Optional / Required Photo Verification */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50">
                    <div className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                      <span>
                        Photo Verification:{' '}
                        <strong>
                          {privacyPolicy?.requirePhotoVerification ? 'Required' : 'Optional'}
                        </strong>
                      </span>
                      {photoDataUrl && <Badge variant="emerald">Photo Attached</Badge>}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        capture="user"
                        aria-label="Optional verification photo"
                        onChange={(e) => void handlePhotoSelected(e)}
                        className="max-w-[180px] text-[11px]"
                      />
                      {photoDataUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setPhotoDataUrl(null);
                            if (photoInputRef.current) photoInputRef.current.value = '';
                          }}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Big Mobile Clock IN / OUT Action Buttons */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      className="h-20 flex-col gap-1.5 rounded-2xl text-sm font-semibold"
                      disabled={punchBusy}
                      onClick={() => void handlePunch('clock_in')}
                    >
                      <Clock className="h-6 w-6" aria-hidden="true" />
                      Clock IN
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      className="h-20 flex-col gap-1.5 rounded-2xl text-sm font-semibold"
                      disabled={punchBusy}
                      onClick={() => void handlePunch('clock_out')}
                    >
                      <Clock className="h-6 w-6" aria-hidden="true" />
                      Clock OUT
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={punchBusy}
                      onClick={() => void handlePunch('break_start')}
                    >
                      <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
                      Break Start
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={punchBusy}
                      onClick={() => void handlePunch('break_end')}
                    >
                      <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
                      Break End
                    </Button>
                  </div>

                  {/* Feedback Card */}
                  {lastPunchFeedback && (
                    <div className="rounded-xl border border-slate-200/80 bg-white/75 p-3 dark:border-white/10 dark:bg-slate-900/60">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatPunchTypeLabel(lastPunchFeedback.punchType)} Recorded
                        </span>
                        <div className="flex items-center gap-1.5">
                          {lastPunchFeedback.queuedOffline && (
                            <Badge variant="amber">Queued Offline</Badge>
                          )}
                          <Badge variant={VERIFICATION_BADGE_MAP[lastPunchFeedback.status].variant}>
                            {lastPunchFeedback.status}
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {lastPunchFeedback.reason}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        Event Time: {new Date(lastPunchFeedback.occurredAtIso).toLocaleString()}
                      </p>
                    </div>
                  )}
                </div>
              </GlassPanel>

              {/* IndexedDB Offline Queue Panel */}
              <GlassPanel
                className="lg:col-span-5"
                title={`Offline IndexedDB Queue (${offlineQueue.length})`}
                description="Client-generated UUIDs preserve original event timestamps separately from sync time."
                actions={
                  isOnline ? (
                    <Wifi className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  )
                }
              >
                {offlineQueue.length === 0 ? (
                  <EmptyState
                    icon={<Lock className="h-5 w-5" />}
                    title="Offline queue clear"
                    description="When offline, clock events persist here with immutable client timestamps and auto-sync when connectivity returns."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {offlineQueue.map((item) => (
                      <div
                        key={item.clientEventId}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {formatPunchTypeLabel(item.punchType)}
                          </span>
                          <Badge variant={item._status === 'failed' ? 'red' : 'amber'}>
                            {item._status}
                          </Badge>
                        </div>
                        <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Immutable Event Time: {new Date(item.occurredAtUtc).toLocaleString()}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                          UUID: {item.clientEventId}
                        </p>
                        {item._failReason && (
                          <div className="mt-1.5 flex items-center justify-between gap-2 text-red-600 dark:text-red-400">
                            <span>{item._failReason}</span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void retryFailedPunch(item.clientEventId).then(() => refreshQueue())
                              }
                            >
                              Retry
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </GlassPanel>
            </div>
          </TabsContent>

          {/* ─── Tab 2: Attendance History & Location Verification Audit ─── */}
          <TabsContent value="history">
            <GlassPanel
              title="Mobile Attendance & Geofence Audit History"
              description={
                coordinatesMasked
                  ? 'Raw GPS coordinates & verification photos are restricted to managers/HR.'
                  : 'Authorized manager view: full GPS verification details visible.'
              }
            >
              {history.length === 0 ? (
                <EmptyState
                  icon={<History className="h-5 w-5" />}
                  title="No mobile punches recorded yet"
                  description="Clock IN/OUT actions submitted online or synced from offline storage appear here."
                />
              ) : (
                <div className="space-y-2 text-xs">
                  {history.map((evt) => {
                    const cfg = VERIFICATION_BADGE_MAP[evt.locationVerificationStatus];
                    return (
                      <div
                        key={evt.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {formatPunchTypeLabel(evt.punchType)}
                            </span>
                            {evt.employeeName && (
                              <span className="text-slate-600 dark:text-slate-300">
                                {evt.employeeName}
                              </span>
                            )}
                            <Badge variant={cfg.variant}>{evt.locationVerificationStatus}</Badge>
                            {evt.isOfflineQueued && <Badge variant="amber">Offline Synced</Badge>}
                            {evt.photoCaptured && <Badge variant="teal">Photo</Badge>}
                            {evt.coordinatesMasked && (
                              <Badge variant="outline">Coordinates Masked</Badge>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {evt.locationName ? `${evt.locationName} · ` : ''}
                            {evt.verificationReason ?? evt.identityDisclaimer}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                            Event: {new Date(evt.occurredAtUtc).toLocaleString()}
                            {evt.syncedAtUtc
                              ? ` · Synced: ${new Date(evt.syncedAtUtc).toLocaleString()}`
                              : ''}
                            {evt.distanceMeters != null
                              ? ` · Distance: ${Math.round(evt.distanceMeters)}m`
                              : ''}
                            {evt.latitude != null && evt.longitude != null
                              ? ` · (${evt.latitude.toFixed(4)}, ${evt.longitude.toFixed(4)})`
                              : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </GlassPanel>
          </TabsContent>

          {/* ─── Tab 3: Leave & Overtime Requests ─── */}
          <TabsContent value="requests">
            <MobileRequestsTab
              accessToken={accessToken}
              organizationId={orgId}
              linkedEmployeeId={linkedEmployeeId}
              leaveTypes={leaveTypes}
              leaveBalances={leaveBalances}
              leaveRequests={leaveRequests}
              overtimeRequests={overtimeRequests}
              onRefresh={loadMobileWorkspace}
              onError={setErrorMsg}
              onNotice={setNotice}
            />
          </TabsContent>

          {/* ─── Tab 4: Notifications & Announcements ─── */}
          <TabsContent value="alerts">
            <MobileAlertsTab
              notifications={notifications}
              announcements={announcements}
              onMarkRead={async (id) => {
                if (!accessToken || !orgId) return;
                await timeosApi.markMobileNotificationRead(accessToken, orgId, id);
                await loadMobileWorkspace();
              }}
            />
          </TabsContent>

          {/* ─── Tab 5: Device & Session Registration ─── */}
          <TabsContent value="device">
            <MobileDeviceTab
              devices={devices}
              sessions={sessions}
              currentFingerprint={fingerprint}
              activeDeviceId={activeDeviceId}
              activeSessionId={activeSessionId}
              onRegisterDevice={handleRegisterDevice}
              onRevokeDevice={handleRevokeDevice}
            />
          </TabsContent>

          {/* ─── Tab 6: HR / Admin Geofencing, Authorized Sites & Privacy ─── */}
          {isAdmin && accessToken && orgId && privacyPolicy && (
            <TabsContent value="admin">
              <MobileAdminTab
                accessToken={accessToken}
                organizationId={orgId}
                branches={branches}
                employees={employees}
                locations={locations}
                authorizedLocations={authorizedLocations}
                privacyPolicy={privacyPolicy}
                canManageEmployees={canManageEmployees}
                onRefresh={loadMobileWorkspace}
                onError={setErrorMsg}
                onNotice={setNotice}
              />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}
