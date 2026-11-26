import { type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { GlassCard } from './GlassCard';

export interface GlassMetricCardProps {
  label: string;
  value: string | number | null;
  hint?: string;
  delta?: {
    value: string;
    tone: 'positive' | 'negative' | 'neutral';
  };
  icon?: ReactNode;
  accent?: 'emerald' | 'teal' | 'amber' | 'red' | 'slate';
  isLoading?: boolean;
  className?: string;
}

const accentIconBg = {
  emerald: 'bg-brand-500/12 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400',
  teal: 'bg-teal-500/12 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400',
  amber: 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  red: 'bg-red-500/12 text-red-600 dark:bg-red-500/15 dark:text-red-400',
  slate: 'bg-slate-500/10 text-slate-600 dark:bg-slate-400/10 dark:text-slate-300',
} as const;

const deltaToneMap = {
  positive: 'text-brand-600 dark:text-brand-400',
  negative: 'text-red-600 dark:text-red-400',
  neutral: 'text-slate-500 dark:text-slate-400',
} as const;

export function GlassMetricCard({
  label,
  value,
  hint,
  delta,
  icon,
  accent = 'emerald',
  isLoading = false,
  className,
}: GlassMetricCardProps) {
  return (
    <GlassCard padding="md" className={cn('flex flex-col justify-between gap-3', className)}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        {icon && (
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
              accentIconBg[accent],
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2 py-1" aria-busy="true" aria-label={`Loading ${label}`}>
          <div className="h-7 w-20 rounded-lg bg-slate-200/80 dark:bg-slate-700/60 animate-pulse" />
          <div className="h-3.5 w-28 rounded bg-slate-200/60 dark:bg-slate-800 animate-pulse" />
        </div>
      ) : (
        <div>
          <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">
            {value === null || value === '' ? '—' : value}
          </div>
          {(hint || delta) && (
            <div className="mt-1 flex items-center gap-2 text-xs">
              {delta && (
                <span className={cn('font-medium tabular-nums', deltaToneMap[delta.tone])}>
                  {delta.value}
                </span>
              )}
              {hint && <span className="text-slate-500 dark:text-slate-400 truncate">{hint}</span>}
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}
