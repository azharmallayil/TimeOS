import { useEffect, useState } from 'react';
import { Activity, AlertCircle, Cpu, Radio, Users } from 'lucide-react';
import { DeviceStatus, type DeviceRawTransaction } from '@timeos/shared';
import {
  AttendanceTimeline,
  Badge,
  Button,
  EmptyState,
  GlassMetricCard,
  GlassPanel,
  StatusIndicator,
  type TimelineEventItem,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

export interface DashboardPageProps {
  onNavigate: (path: string) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { accessToken, authContext, branches, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canReadEmployees = hasPermission('employees.read');
  const canReadDevices = hasPermission('devices.read');
  const canReadAttendance = hasPermission('attendance.read');

  const [employeeCount, setEmployeeCount] = useState<number | null>(null);
  const [deviceMetrics, setDeviceMetrics] = useState<{ online: number; total: number } | null>(null);
  const [recentTransactions, setRecentTransactions] = useState<DeviceRawTransaction[]>([]);
  const [openExceptionCount, setOpenExceptionCount] = useState<number | null>(null);

  useEffect(() => {
    if (!accessToken || !orgId) {
      setEmployeeCount(null);
      setDeviceMetrics(null);
      setRecentTransactions([]);
      setOpenExceptionCount(null);
      return;
    }

    let cancelled = false;
    const branchFilter = selectedBranchId !== 'all' ? selectedBranchId : undefined;

    if (canReadEmployees) {
      void timeosApi
        .listEmployees(accessToken, orgId, { branchId: branchFilter, page: 1, limit: 1 })
        .then((res) => {
          if (!cancelled) setEmployeeCount(res.total);
        })
        .catch(() => {
          if (!cancelled) setEmployeeCount(null);
        });
    }

    if (canReadDevices) {
      void timeosApi
        .listDevices(accessToken, orgId, { branchId: branchFilter, page: 1, limit: 50 })
        .then((res) => {
          if (!cancelled) {
            const online = res.items.filter(
              (d) => d.connectionStatus === DeviceStatus.ONLINE,
            ).length;
            setDeviceMetrics({ online, total: res.total });
          }
        })
        .catch(() => {
          if (!cancelled) setDeviceMetrics(null);
        });
    }

    if (canReadAttendance) {
      void timeosApi
        .listRawTransactions(accessToken, orgId, { branchId: branchFilter, page: 1, limit: 5 })
        .then((res) => {
          if (!cancelled) setRecentTransactions(res.items);
        })
        .catch(() => {
          if (!cancelled) setRecentTransactions([]);
        });

      void timeosApi
        .listAttendanceExceptions(accessToken, orgId, {
          branchId: branchFilter,
          status: 'open',
          page: 1,
          limit: 1,
        })
        .then((res) => {
          if (!cancelled) setOpenExceptionCount(res.total);
        })
        .catch(() => {
          if (!cancelled) setOpenExceptionCount(null);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    canReadAttendance,
    canReadDevices,
    canReadEmployees,
    orgId,
    selectedBranchId,
  ]);

  const timelineEvents: TimelineEventItem[] = recentTransactions.map((tx) => ({
    id: tx.id,
    employeeName: `Terminal PIN ${tx.employeeDeviceIdentifier}`,
    employeeCode: tx.employeeDeviceIdentifier,
    direction: tx.punchType === 'check_out' ? 'out' : 'in',
    timestampLabel: `${tx.deviceTimestampRaw} (${tx.deviceTimezone})`,
    sourceLabel: `SN ${tx.deviceSerialNumber}`,
    verifyMode: tx.verificationMode,
    status: tx.processingStatus === 'processed' ? 'processed' : 'raw',
  }));

  return (
    <div>
      <PageHeader
        title="Operations Dashboard"
        description="Live workforce attendance telemetry, AWS ADMS gateway status, and exception monitoring."
        phaseBadge={
          authContext?.activeMembership
            ? `${authContext.activeMembership.organizationName} · ${authContext.activeMembership.roleName}`
            : 'Workspace'
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('/devices')}>
              Manage Terminals
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('/live-attendance')}>
              Live Stream
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GlassMetricCard
          label="Active Employees"
          value={employeeCount}
          hint={
            canReadEmployees
              ? `${branches.length} accessible branch${branches.length === 1 ? '' : 'es'}`
              : 'Restricted by role'
          }
          accent="emerald"
          icon={<Users className="h-4 w-4" />}
        />
        <GlassMetricCard
          label="Terminals Online"
          value={deviceMetrics ? deviceMetrics.online : null}
          hint={deviceMetrics ? `of ${deviceMetrics.total} registered` : 'AWS ADMS Gateway'}
          accent="teal"
          icon={<Cpu className="h-4 w-4" />}
        />
        <GlassMetricCard
          label="Recent Punches"
          value={recentTransactions.length > 0 ? recentTransactions.length : null}
          hint="Latest raw ADMS feed"
          accent="emerald"
          icon={<Activity className="h-4 w-4" />}
        />
        <GlassMetricCard
          label="Open Exceptions"
          value={openExceptionCount}
          hint={
            canReadAttendance
              ? openExceptionCount === 0
                ? 'All clear'
                : 'Needs HR review'
              : 'Restricted by role'
          }
          accent="amber"
          icon={<AlertCircle className="h-4 w-4" />}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <GlassPanel
          className="lg:col-span-7"
          title="Recent Attendance Events"
          description="Chronological device and mobile punch stream."
          actions={
            <StatusIndicator
              status={recentTransactions.length > 0 ? 'online' : 'pending'}
              label={recentTransactions.length > 0 ? 'Stream Active' : 'Awaiting Punches'}
              size="sm"
            />
          }
        >
          <AttendanceTimeline
            events={timelineEvents}
            emptyTitle="No attendance events ingested"
            emptyDescription="Biometric terminal pushes routed through the AWS EC2 ADMS Gateway and simulator will appear here automatically."
          />
        </GlassPanel>

        <GlassPanel
          className="lg:col-span-5"
          title="Infrastructure & Gateway Health"
          description="Hybrid deployment readiness across Hostinger, AWS EC2, and Supabase."
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-white">
                  Main Web &amp; NestJS API
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Hostinger Business</p>
              </div>
              <Badge variant="emerald">Auth &amp; Devices Wired</Badge>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-white">
                  ADMS Gateway &amp; Simulator
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  AWS EC2 + Nginx TLS + Private Redis
                </p>
              </div>
              <StatusIndicator status="online" label="ADMS Protocol Ready" size="sm" />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-white/60 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-white">
                  Supabase PostgreSQL &amp; Auth
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Multi-tenant RLS &amp; 39 Tables
                </p>
              </div>
              <StatusIndicator status="online" label="Engine & RLS Active" size="sm" />
            </div>
          </div>

          <div className="mt-4">
            <EmptyState
              icon={<Radio className="h-5 w-5" />}
              title={
                deviceMetrics && deviceMetrics.total > 0
                  ? `${deviceMetrics.total} biometric terminal(s) registered`
                  : 'No active terminals paired'
              }
              description="Manage ZKTeco ADMS credentials, heartbeats, and queued commands in the Devices console."
              action={
                <Button variant="secondary" size="sm" onClick={() => onNavigate('/devices')}>
                  Open Devices Console
                </Button>
              }
            />
          </div>
        </GlassPanel>
      </div>
    </div>
  );
}
