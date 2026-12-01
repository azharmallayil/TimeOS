import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { cn } from '../utils/cn';

export interface SidebarNavItem {
  id: string;
  label: string;
  href: string;
  icon: ReactNode;
  badge?: string;
}

export interface SidebarNavSection {
  title: string;
  items: SidebarNavItem[];
}

export interface GlassSidebarProps {
  brandName?: string;
  brandTagline?: string;
  brandLogoUrl?: string | null;
  sections: SidebarNavSection[];
  activePath: string;
  onNavigate: (href: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  footer?: ReactNode;
}

export function GlassSidebar({
  brandName = 'TimeOS',
  brandTagline = 'Workforce Cloud',
  brandLogoUrl,
  sections,
  activePath,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  footer,
}: GlassSidebarProps) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const showCustomLogo = Boolean(brandLogoUrl && brandLogoUrl !== failedLogoUrl);

  const sidebarBody = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;
    return (
      <div className="flex h-full flex-col justify-between">
        <div>
          <div
            className={cn(
              'flex h-16 items-center border-b border-slate-200/70 px-4 dark:border-white/[0.08]',
              isCompact ? 'justify-center' : 'justify-between',
            )}
          >
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="flex min-w-0 items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 rounded-lg"
            >
              {showCustomLogo ? (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white/95 p-1 shadow-sm dark:border-white/15 dark:bg-slate-900">
                  <img
                    src={brandLogoUrl!}
                    alt={`${brandName} logo`}
                    className="h-full w-full object-contain"
                    onError={() => setFailedLogoUrl(brandLogoUrl ?? null)}
                  />
                </span>
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-[0_3px_12px_rgba(16,185,129,0.28)]">
                  <Clock className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
              )}
              {!isCompact && (
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                    {brandName}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {brandTagline}
                  </span>
                </span>
              )}
            </button>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              !isCompact && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                  className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )
            )}
          </div>

          {isCompact && !isMobileDrawer && (
            <div className="hidden lg:flex justify-center pt-3">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expand sidebar"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <nav aria-label="Primary navigation" className="space-y-5 px-3 py-4">
            {sections.map((section) => (
              <div key={section.title}>
                {!isCompact && (
                  <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
                    {section.title}
                  </p>
                )}
                <ul className="space-y-1">
                  {section.items.map((item) => {
                    const isActive = activePath === item.href;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigate(item.href);
                            if (isMobileDrawer) onCloseMobile();
                          }}
                          title={isCompact ? item.label : undefined}
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                            isCompact && 'justify-center px-2',
                            isActive
                              ? 'bg-brand-500/12 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300 border border-brand-500/20'
                              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100 border border-transparent',
                          )}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          {!isCompact && (
                            <>
                              <span className="flex-1 truncate text-left">{item.label}</span>
                              {item.badge && (
                                <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {item.badge}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        {footer && !isCompact && (
          <div className="border-t border-slate-200/70 p-3 dark:border-white/[0.08]">{footer}</div>
        )}
      </div>
    );
  };

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-r backdrop-blur-xl transition-all duration-200',
          'bg-white/75 border-slate-200/80 dark:bg-slate-950/75 dark:border-white/[0.08]',
          collapsed ? 'w-[74px]' : 'w-64',
        )}
      >
        {sidebarBody(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 border-r bg-white/95 backdrop-blur-xl dark:bg-slate-950/95 dark:border-white/10">
            {sidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
}
