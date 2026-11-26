import { forwardRef, type InputHTMLAttributes, type LabelHTMLAttributes } from 'react';
import { cn } from '../utils/cn';

export const Label = forwardRef<HTMLLabelElement, LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('block text-xs font-medium text-slate-700 dark:text-slate-300', className)}
      {...props}
    />
  ),
);
Label.displayName = 'Label';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, hasError = false, type = 'text', ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        'flex h-10 w-full rounded-xl border px-3.5 py-2 text-sm transition-colors',
        'bg-white/75 dark:bg-slate-900/65 backdrop-blur-sm',
        'text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500',
        'border-slate-200/90 dark:border-white/10',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 focus-visible:border-brand-500/60',
        'disabled:cursor-not-allowed disabled:opacity-50',
        hasError && 'border-red-500/70 focus-visible:ring-red-500/30',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
