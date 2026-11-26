import { type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '../utils/cn';
import { EmptyState } from './EmptyState';
import { LoadingState } from './LoadingState';

export interface DataTableColumn<TData> {
  key: string;
  header: string;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  className?: string;
  render: (row: TData) => ReactNode;
}

export interface DataTableProps<TData> {
  columns: DataTableColumn<TData>[];
  data: TData[];
  getRowKey: (row: TData) => string;
  isLoading?: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSortChange?: (columnKey: string) => void;
  onRowClick?: (row: TData) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  className?: string;
}

const alignClass = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
} as const;

export function DataTable<TData>({
  columns,
  data,
  getRowKey,
  isLoading = false,
  sortBy,
  sortOrder = 'asc',
  onSortChange,
  onRowClick,
  emptyTitle = 'No records available',
  emptyDescription = 'Records will populate automatically once connected data is available.',
  emptyAction,
  className,
}: DataTableProps<TData>) {
  if (isLoading) {
    return <LoadingState variant="table" className={className} />;
  }

  if (data.length === 0) {
    return (
      <div className={className}>
        <div className="mb-3 overflow-x-auto rounded-xl border border-slate-200/70 bg-slate-50/70 dark:border-white/[0.08] dark:bg-slate-900/50">
          <table className="w-full text-xs">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={cn(
                      'px-4 py-2.5 font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap',
                      alignClass[col.align ?? 'left'],
                    )}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
          </table>
        </div>
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border backdrop-blur-md',
        'bg-white/75 border-slate-200/80 dark:bg-slate-900/70 dark:border-white/[0.08]',
        className,
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/70 dark:border-white/[0.08] dark:bg-slate-950/35">
              {columns.map((col) => {
                const isSorted = sortBy === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={cn(
                      'px-4 py-3 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap',
                      alignClass[col.align ?? 'left'],
                      col.className,
                    )}
                  >
                    {col.sortable && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => onSortChange(col.key)}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 rounded"
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortOrder === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-brand-500" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-brand-500" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-45" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
            {data.map((row) => (
              <tr
                key={getRowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'transition-colors',
                  onRowClick
                    ? 'cursor-pointer hover:bg-brand-500/[0.04] dark:hover:bg-brand-500/[0.06]'
                    : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/35',
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-4 py-3 text-slate-700 dark:text-slate-200 whitespace-nowrap',
                      alignClass[col.align ?? 'left'],
                      col.className,
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
