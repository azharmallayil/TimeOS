import { type ReactNode } from 'react';
import { Cpu, MapPin, Radio } from 'lucide-react';
import { cn } from '../utils/cn';
import { Badge } from './Badge';
import { GlassCard } from './GlassCard';
import { StatusIndicator, type StatusTone } from './StatusIndicator';

export interface DeviceStatusCardProps {
  name: string;
  serialNumber: string;
  model: string;
  protocol: string;
  status: StatusTone;
  branchName?: string | null;
  locationName?: string | null;
  lastSeenLabel?: string | null;
  lastSyncLabel?: string | null;
  actions?: ReactNode;
  className?: string;
}

export function DeviceStatusCard({
  name,
  serialNumber,
  model,
  protocol,
  status,
  branchName,
  locationName,
  lastSeenLabel,
  lastSyncLabel,
  actions,
  className,
}: DeviceStatusCardProps) {
  return (
    <GlassCard padding="md" className={cn('flex flex-col gap-3.5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">{name}</h3>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
            SN: {serialNumber}
          </p>
        </div>
        <StatusIndicator status={status} size="sm" />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{model}</Badge>
        <Badge variant="teal">
          <Radio className="h-3 w-3" aria-hidden="true" />
          {protocol}
        </Badge>
      </div>

      {(branchName || locationName) && (
        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="truncate">
            {[branchName, locationName].filter(Boolean).join(' / ')}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-3 text-xs dark:border-white/[0.07]">
        <div>
          <span className="block text-[11px] text-slate-400 dark:text-slate-500">Last Heartbeat</span>
          <span className="font-mono text-slate-700 dark:text-slate-300">
            {lastSeenLabel ?? 'Never'}
          </span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-400 dark:text-slate-500">Last Sync</span>
          <span className="font-mono text-slate-700 dark:text-slate-300">
            {lastSyncLabel ?? 'Pending'}
          </span>
        </div>
      </div>

      {actions && (
        <div className="flex items-center justify-end gap-2 pt-1">{actions}</div>
      )}
    </GlassCard>
  );
}
