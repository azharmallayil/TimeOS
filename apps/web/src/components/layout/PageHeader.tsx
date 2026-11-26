import { type ReactNode } from 'react';
import { Badge } from '@timeos/ui';

export interface PageHeaderProps {
  title: string;
  description: string;
  phaseBadge?: string;
  actions?: ReactNode;
}

export function PageHeader({ title, description, phaseBadge, actions }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            {title}
          </h1>
          {phaseBadge && <Badge variant="outline">{phaseBadge}</Badge>}
        </div>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
