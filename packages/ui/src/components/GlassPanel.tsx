import { type ReactNode, type HTMLAttributes } from 'react';
import { cn } from '../utils/cn';

export interface GlassPanelProps extends HTMLAttributes<HTMLElement> {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  noPadding?: boolean;
}

export function GlassPanel({
  title,
  description,
  actions,
  children,
  noPadding = false,
  className,
  ...props
}: GlassPanelProps) {
  return (
    <section
      className={cn(
        'rounded-2xl border backdrop-blur-[16px] overflow-hidden',
        'bg-white/[0.78] border-slate-900/[0.08] shadow-[0_4px_24px_-2px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.75)]',
        'dark:bg-slate-900/[0.74] dark:border-white/[0.08] dark:shadow-[0_8px_32px_-4px_rgba(2,6,23,0.48),inset_0_1px_0_rgba(255,255,255,0.06)]',
        className,
      )}
      {...props}
    >
      {(title || description || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-slate-200/70 dark:border-white/[0.07]">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                {title}
              </h2>
            )}
            {description && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>
      )}
      <div className={cn(!noPadding && 'p-5')}>{children}</div>
    </section>
  );
}
