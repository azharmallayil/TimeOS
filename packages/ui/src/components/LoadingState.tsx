import { cn } from '../utils/cn';

export interface LoadingStateProps {
  variant?: 'cards' | 'table' | 'page';
  rows?: number;
  label?: string;
  className?: string;
}

export function LoadingState({
  variant = 'page',
  rows = 5,
  label = 'Loading content...',
  className,
}: LoadingStateProps) {
  if (variant === 'cards') {
    return (
      <div
        className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}
        role="status"
        aria-label={label}
      >
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-2xl border border-slate-200/70 bg-white/60 p-5 dark:border-white/10 dark:bg-slate-900/50 animate-pulse"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-700/70" />
            <div className="mt-4 h-7 w-16 rounded-lg bg-slate-200 dark:bg-slate-700/70" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div
        className={cn(
          'rounded-2xl border border-slate-200/70 bg-white/60 p-4 dark:border-white/10 dark:bg-slate-900/50 space-y-3',
          className,
        )}
        role="status"
        aria-label={label}
      >
        <div className="h-9 w-full rounded-xl bg-slate-200/70 dark:bg-slate-800/80 animate-pulse" />
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-11 w-full rounded-xl bg-slate-100/90 dark:bg-slate-800/50 animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)} role="status" aria-label={label}>
      <div className="h-8 w-52 rounded-xl bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
      <div className="h-44 w-full rounded-2xl bg-slate-200/60 dark:bg-slate-800/50 animate-pulse" />
    </div>
  );
}
