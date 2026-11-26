import { type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '../utils/cn';
import { Button } from './Button';
import { SearchInput } from './SearchInput';

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  filters?: ReactNode;
  actions?: ReactNode;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  filters,
  actions,
  hasActiveFilters = false,
  onResetFilters,
  className,
}: FilterBarProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-3.5 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between',
        'bg-white/70 border-slate-200/80 dark:bg-slate-900/65 dark:border-white/[0.08]',
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2.5">
        {onSearchChange !== undefined && (
          <SearchInput
            value={searchValue ?? ''}
            onChange={onSearchChange}
            placeholder={searchPlaceholder}
            className="w-full sm:w-64"
          />
        )}
        {filters}
        {hasActiveFilters && onResetFilters && (
          <Button variant="ghost" size="sm" onClick={onResetFilters}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
