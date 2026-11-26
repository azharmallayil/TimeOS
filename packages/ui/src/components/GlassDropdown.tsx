import { type ReactNode } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { cn } from '../utils/cn';

export interface GlassDropdownItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  onSelect?: () => void;
}

export interface GlassDropdownProps {
  trigger: ReactNode;
  label?: string;
  items: GlassDropdownItem[];
  footer?: ReactNode;
  align?: 'start' | 'center' | 'end';
  widthClassName?: string;
}

export function GlassDropdown({
  trigger,
  label,
  items,
  footer,
  align = 'end',
  widthClassName = 'w-60',
}: GlassDropdownProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={6}
          className={cn(
            'z-50 rounded-2xl border p-1.5 backdrop-blur-xl shadow-xl',
            'bg-white/92 border-slate-200/90 text-slate-900',
            'dark:bg-slate-900/94 dark:border-white/10 dark:text-slate-100',
            'data-[state=open]:animate-scale-in',
            widthClassName,
          )}
        >
          {label && (
            <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              {label}
            </DropdownMenu.Label>
          )}
          {items.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              No options available
            </div>
          ) : (
            items.map((item) => (
              <DropdownMenu.Item
                key={item.id}
                disabled={item.disabled}
                onSelect={item.onSelect}
                className={cn(
                  'flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-sm outline-none cursor-pointer transition-colors',
                  'data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
                  item.destructive
                    ? 'text-red-600 dark:text-red-400 focus:bg-red-500/10'
                    : 'text-slate-700 dark:text-slate-200 focus:bg-slate-100/90 dark:focus:bg-slate-800/80',
                )}
              >
                {item.icon && <span className="mt-0.5 shrink-0">{item.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-xs sm:text-sm">{item.label}</span>
                  {item.description && (
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {item.description}
                    </span>
                  )}
                </span>
              </DropdownMenu.Item>
            ))
          )}
          {footer && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-slate-200/80 dark:bg-white/10" />
              <div className="px-2 py-1">{footer}</div>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
