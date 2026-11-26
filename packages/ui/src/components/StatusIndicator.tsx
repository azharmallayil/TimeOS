import { cn } from '../utils/cn';

export type StatusTone =
  | 'online'
  | 'offline'
  | 'syncing'
  | 'error'
  | 'warning'
  | 'pending'
  | 'inactive';

export interface StatusIndicatorProps {
  status: StatusTone;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

const statusConfig: Record<
  StatusTone,
  { dot: string; pill: string; defaultLabel: string; pulse?: boolean }
> = {
  online: {
    dot: 'bg-brand-500',
    pill: 'border-brand-500/25 bg-brand-500/10 text-brand-700 dark:text-brand-300',
    defaultLabel: 'Online',
  },
  syncing: {
    dot: 'bg-teal-500',
    pill: 'border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300',
    defaultLabel: 'Syncing',
    pulse: true,
  },
  warning: {
    dot: 'bg-amber-500',
    pill: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    defaultLabel: 'Attention',
  },
  error: {
    dot: 'bg-red-500',
    pill: 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300',
    defaultLabel: 'Error',
  },
  pending: {
    dot: 'bg-amber-400',
    pill: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    defaultLabel: 'Pending',
  },
  offline: {
    dot: 'bg-slate-400 dark:bg-slate-500',
    pill: 'border-slate-300/80 bg-slate-100/80 text-slate-600 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-400',
    defaultLabel: 'Offline',
  },
  inactive: {
    dot: 'bg-slate-300 dark:bg-slate-600',
    pill: 'border-slate-200/80 bg-slate-100/60 text-slate-500 dark:border-white/10 dark:bg-slate-800/50 dark:text-slate-400',
    defaultLabel: 'Inactive',
  },
};

export function StatusIndicator({
  status,
  label,
  size = 'md',
  className,
}: StatusIndicatorProps) {
  const cfg = statusConfig[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        cfg.pill,
        className,
      )}
    >
      <span
        className={cn('h-1.5 w-1.5 rounded-full shrink-0', cfg.dot, cfg.pulse && 'animate-pulse')}
        aria-hidden="true"
      />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
