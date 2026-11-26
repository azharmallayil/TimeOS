import { Clock, Fingerprint } from 'lucide-react';
import { cn } from '../utils/cn';
import { Badge } from './Badge';
import { EmptyState } from './EmptyState';

export interface TimelineEventItem {
  id: string;
  employeeName: string;
  employeeCode: string;
  direction: 'in' | 'out' | 'break_start' | 'break_end' | 'overtime_start' | 'overtime_end';
  timestampLabel: string;
  sourceLabel: string;
  verifyMode?: string;
  deviceName?: string;
  status?: 'processed' | 'raw' | 'anomaly';
}

export interface AttendanceTimelineProps {
  events: TimelineEventItem[];
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

const directionLabelMap: Record<TimelineEventItem['direction'], string> = {
  in: 'Clock In',
  out: 'Clock Out',
  break_start: 'Break Start',
  break_end: 'Break End',
  overtime_start: 'OT Start',
  overtime_end: 'OT End',
};

const directionBadgeVariant: Record<
  TimelineEventItem['direction'],
  'emerald' | 'teal' | 'amber' | 'default'
> = {
  in: 'emerald',
  out: 'teal',
  break_start: 'amber',
  break_end: 'default',
  overtime_start: 'emerald',
  overtime_end: 'teal',
};

export function AttendanceTimeline({
  events,
  emptyTitle = 'No attendance events recorded',
  emptyDescription = 'Live punches from AWS ADMS Gateway and mobile check-ins will appear here in chronological order.',
  className,
}: AttendanceTimelineProps) {
  if (events.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-5 w-5" />}
        title={emptyTitle}
        description={emptyDescription}
        className={className}
      />
    );
  }

  return (
    <ol className={cn('relative space-y-4 pl-6', className)}>
      <span
        className="absolute bottom-2 left-2.5 top-2 w-px bg-slate-200 dark:bg-white/10"
        aria-hidden="true"
      />
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            className={cn(
              'absolute -left-6 top-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white dark:border-slate-900',
              event.status === 'anomaly' ? 'bg-amber-500' : 'bg-brand-500',
            )}
            aria-hidden="true"
          >
            <Fingerprint className="h-2.5 w-2.5 text-white" />
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/65 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-slate-900/55">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm text-slate-900 dark:text-white">
                  {event.employeeName}
                </span>
                <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                  {event.employeeCode}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {[event.sourceLabel, event.deviceName, event.verifyMode].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Badge variant={directionBadgeVariant[event.direction]}>
                {directionLabelMap[event.direction]}
              </Badge>
              <time className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                {event.timestampLabel}
              </time>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
