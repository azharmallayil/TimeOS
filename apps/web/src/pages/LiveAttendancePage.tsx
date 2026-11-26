import { useCallback, useEffect, useMemo, useState } from 'react';
import { Radio, RefreshCw } from 'lucide-react';
import type { DeviceRawTransaction } from '@timeos/shared';
import {
  AttendanceTimeline,
  Button,
  ErrorState,
  FilterBar,
  GlassPanel,
  LoadingState,
  StatusIndicator,
  type TimelineEventItem,
} from '@timeos/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { timeosApi } from '@/lib/api';
import { useAuth } from '@/providers/auth-context';

function mapDirection(
  punchType: DeviceRawTransaction['punchType'],
): TimelineEventItem['direction'] {
  switch (punchType) {
    case 'check_out':
      return 'out';
    case 'break_out':
      return 'break_start';
    case 'break_in':
      return 'break_end';
    case 'overtime_in':
      return 'overtime_start';
    case 'overtime_out':
      return 'overtime_end';
    default:
      return 'in';
  }
}

export function LiveAttendancePage() {
  const { accessToken, authContext, selectedBranchId, hasPermission } = useAuth();
  const orgId = authContext?.activeOrganizationId ?? null;
  const canReadAttendance = hasPermission('attendance.read');

  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'device' | 'mobile'>('all');
  const [rows, setRows] = useState<DeviceRawTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    if (!accessToken || !orgId || !canReadAttendance) {
      setRows([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await timeosApi.listRawTransactions(accessToken, orgId, {
        branchId: selectedBranchId !== 'all' ? selectedBranchId : undefined,
        q: search.trim() || undefined,
        limit: 50,
      });
      setRows(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load raw attendance feed');
    } finally {
      setLoading(false);
    }
  }, [accessToken, canReadAttendance, orgId, search, selectedBranchId]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const timelineEvents: TimelineEventItem[] = useMemo(() => {
    const filtered =
      sourceFilter === 'mobile'
        ? rows.filter((r) => r.verificationMode === 'mobile')
        : sourceFilter === 'device'
          ? rows.filter((r) => r.verificationMode !== 'mobile')
          : rows;

    return filtered.map((row) => ({
      id: row.id,
      employeeName: `Terminal PIN ${row.employeeDeviceIdentifier}`,
      employeeCode: row.employeeDeviceIdentifier,
      direction: mapDirection(row.punchType),
      timestampLabel: `${row.deviceTimestampRaw} (${row.deviceTimezone})`,
      sourceLabel: `SN ${row.deviceSerialNumber}`,
      verifyMode: row.verificationMode,
      status: row.processingStatus === 'processed' ? 'processed' : 'raw',
    }));
  }, [rows, sourceFilter]);

  return (
    <div>
      <PageHeader
        title="Live Attendance Stream"
        description="Immutable raw biometric terminal punches ingested through the AWS EC2 ADMS Gateway."
        phaseBadge="Raw Ingestion Live"
        actions={
          <div className="flex items-center gap-2">
            <StatusIndicator
              status={canReadAttendance ? 'online' : 'pending'}
              label={canReadAttendance ? `${rows.length} Raw Events` : 'Restricted'}
            />
            <Button variant="secondary" size="sm" onClick={() => void loadFeed()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      <FilterBar
        className="mb-5"
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter by employee PIN or device SN..."
        hasActiveFilters={search.trim() !== '' || sourceFilter !== 'all'}
        onResetFilters={() => {
          setSearch('');
          setSourceFilter('all');
        }}
        filters={
          <select
            aria-label="Filter punch source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | 'device' | 'mobile')}
            className="h-9 rounded-xl border border-slate-200/90 bg-white/75 px-3 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
          >
            <option value="all">All Sources</option>
            <option value="device">Biometric Terminals</option>
            <option value="mobile">Mobile PWA</option>
          </select>
        }
      />

      <GlassPanel
        title="Real-Time Event Feed"
        description="Retains original device-local timestamps, UTC normalization, and verification mode verbatim."
        actions={
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Radio className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />
            Append-only raw log
          </span>
        }
      >
        {!canReadAttendance ? (
          <p className="text-xs text-slate-500">
            Requires <code className="font-mono">attendance.read</code> permission.
          </p>
        ) : errorMsg ? (
          <ErrorState
            title="Unable to load raw punches"
            message={errorMsg}
            onRetry={() => void loadFeed()}
          />
        ) : loading ? (
          <LoadingState label="Loading raw attendance transactions..." />
        ) : (
          <AttendanceTimeline events={timelineEvents} />
        )}
      </GlassPanel>
    </div>
  );
}
