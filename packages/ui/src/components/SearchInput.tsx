import { forwardRef, type InputHTMLAttributes } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../utils/cn';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  shortcutHint?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, placeholder = 'Search...', shortcutHint, className, ...props }, ref) => {
    return (
      <div className={cn('relative flex items-center', className)}>
        <Search
          className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
        <input
          ref={ref}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'h-9 w-full rounded-xl border pl-9 pr-9 text-sm transition-colors',
            'bg-white/75 dark:bg-slate-900/65 backdrop-blur-sm',
            'text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500',
            'border-slate-200/90 dark:border-white/10',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 focus-visible:border-brand-500/60',
            '[&::-webkit-search-cancel-button]:appearance-none',
          )}
          {...props}
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Clear search"
            className="absolute right-2.5 rounded-md p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : shortcutHint ? (
          <kbd className="pointer-events-none absolute right-2.5 hidden sm:inline-flex items-center rounded border border-slate-200/80 bg-slate-100/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-400">
            {shortcutHint}
          </kbd>
        ) : null}
      </div>
    );
  },
);

SearchInput.displayName = 'SearchInput';
