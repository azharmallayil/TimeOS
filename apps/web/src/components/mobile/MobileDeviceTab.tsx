import { useState } from 'react';
import { ShieldOff, Smartphone } from 'lucide-react';
import type { MobileDeviceRecord, MobileSessionRecord } from '@timeos/shared';
import { Badge, Button, EmptyState, GlassPanel, Input, Label } from '@timeos/ui';

export interface MobileDeviceTabProps {
  devices: MobileDeviceRecord[];
  sessions: MobileSessionRecord[];
  currentFingerprint: string;
  activeDeviceId: string | null;
  activeSessionId: string | null;
  onRegisterDevice: (deviceLabel: string) => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
}

export function MobileDeviceTab({
  devices,
  sessions,
  currentFingerprint,
  activeDeviceId,
  activeSessionId,
  onRegisterDevice,
  onRevokeDevice,
}: MobileDeviceTabProps) {
  const [label, setLabel] = useState('Work Phone PWA');
  const [busy, setBusy] = useState(false);

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    if (label.trim().length < 2) return;
    setBusy(true);
    try {
      await onRegisterDevice(label.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <GlassPanel
        className="lg:col-span-5"
        title="Register Current PWA Device"
        description="Bind this device fingerprint and issue an offline-capable mobile session."
      >
        <form onSubmit={handleRegister} className="space-y-3 text-xs">
          <div className="rounded-xl border border-slate-200/75 bg-white/60 p-3 dark:border-white/10 dark:bg-slate-900/50">
            <p className="text-[11px] text-slate-500">Local Fingerprint</p>
            <p className="mt-0.5 break-all font-mono text-[11px] font-semibold">
              {currentFingerprint}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant={activeDeviceId ? 'emerald' : 'outline'}>
                {activeDeviceId ? `Device ID ${activeDeviceId.slice(0, 8)}` : 'Not Registered Yet'}
              </Badge>
              {activeSessionId && (
                <Badge variant="teal">Session {activeSessionId.slice(0, 8)} Active</Badge>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mob-device-label">Device Label</Label>
            <Input
              id="mob-device-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Field Engineer Phone"
            />
          </div>

          <Button type="submit" variant="primary" size="sm" disabled={busy || label.trim().length < 2}>
            <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            Register &amp; Refresh Session
          </Button>
        </form>
      </GlassPanel>

      <GlassPanel
        className="lg:col-span-7"
        title={`Registered Devices & Sessions (${devices.length})`}
        description="Revoked devices cannot submit mobile attendance punches."
      >
        {devices.length === 0 ? (
          <EmptyState
            icon={<Smartphone className="h-5 w-5" />}
            title="No mobile devices registered"
            description="Register your current PWA browser to issue a session token."
          />
        ) : (
          <div className="space-y-2 text-xs">
            {devices.map((dev) => {
              const latestSession = sessions.find((s) => s.mobileDeviceId === dev.id);
              return (
                <div
                  key={dev.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-white/60 px-3 py-2.5 dark:border-white/10 dark:bg-slate-900/50"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {dev.deviceLabel}
                      </span>
                      <Badge variant="outline">{dev.platform}</Badge>
                      <Badge variant={dev.isRevoked ? 'red' : 'emerald'}>
                        {dev.isRevoked ? 'Revoked' : 'Trusted'}
                      </Badge>
                      {latestSession && (
                        <Badge variant={latestSession.sessionStatus === 'active' ? 'teal' : 'outline'}>
                          Session: {latestSession.sessionStatus}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-slate-500">
                      {dev.deviceFingerprint} · Last seen {new Date(dev.lastSeenAt).toLocaleString()}
                    </p>
                  </div>
                  {!dev.isRevoked && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void onRevokeDevice(dev.id)}
                    >
                      <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
