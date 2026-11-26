import { type ReactNode, type HTMLAttributes } from 'react';
import { cn } from '../utils/cn';

export interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  elevated?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-7',
} as const;

export function GlassCard({
  children,
  elevated = false,
  padding = 'md',
  className,
  ...props
}: GlassCardProps) {
  return (
    <div
      className={cn(
        'rounded-2xl border backdrop-blur-[16px] transition-shadow duration-200',
        'bg-white/[0.76] border-slate-900/[0.08] shadow-[0_4px_24px_-2px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.75)]',
        'dark:bg-slate-900/[0.72] dark:border-white/[0.08] dark:shadow-[0_8px_32px_-4px_rgba(2,6,23,0.48),inset_0_1px_0_rgba(255,255,255,0.06)]',
        elevated &&
          'shadow-[0_12px_36px_-4px_rgba(15,23,42,0.09),inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-[0_12px_40px_-4px_rgba(2,6,23,0.6),inset_0_1px_0_rgba(255,255,255,0.08)]',
        paddingMap[padding],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
