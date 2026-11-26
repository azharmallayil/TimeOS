import { type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { cn } from '../utils/cn';

export interface GlassHeaderProps {
  onOpenMobileMenu: () => void;
  leftControls?: ReactNode;
  searchSlot?: ReactNode;
  rightControls?: ReactNode;
  className?: string;
}

export function GlassHeader({
  onOpenMobileMenu,
  leftControls,
  searchSlot,
  rightControls,
  className,
}: GlassHeaderProps) {
  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 sm:px-6 backdrop-blur-xl',
        'bg-white/75 border-slate-200/80 dark:bg-slate-950/75 dark:border-white/[0.08]',
        className,
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:bg-white lg:hidden dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300"
        >
          <Menu className="h-4 w-4" />
        </button>
        {leftControls}
      </div>

      {searchSlot && <div className="hidden md:block flex-1 max-w-md">{searchSlot}</div>}

      {rightControls && <div className="flex items-center gap-2 shrink-0">{rightControls}</div>}
    </header>
  );
}
