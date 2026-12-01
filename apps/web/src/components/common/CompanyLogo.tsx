import { useState } from 'react';
import { Building2, Clock } from 'lucide-react';
import { resolveAssetUrl } from '@/lib/api';

export interface CompanyLogoProps {
  src?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  fallbackVariant?: 'building' | 'clock';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CompanyLogoProps['size']>, string> = {
  xs: 'h-5 w-5 rounded-md p-0.5',
  sm: 'h-8 w-8 rounded-lg p-1',
  md: 'h-10 w-10 rounded-xl p-1',
  lg: 'h-12 w-12 rounded-2xl p-1.5',
};

const ICON_SIZE_CLASSES: Record<NonNullable<CompanyLogoProps['size']>, string> = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
};

/**
 * Renders a client company logo inside a calibrated frame, falling back seamlessly to an
 * icon badge if no logo URL is set or if an asset fails to load.
 */
export function CompanyLogo({
  src,
  name,
  size = 'md',
  fallbackVariant = 'building',
  className = '',
}: CompanyLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolved = resolveAssetUrl(src);
  const showImage = Boolean(resolved && resolved !== failedSrc);
  const iconCls = ICON_SIZE_CLASSES[size];

  if (showImage && resolved) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-slate-200/80 bg-white/95 shadow-sm dark:border-white/15 dark:bg-slate-900 ${SIZE_CLASSES[size]} ${className}`}
      >
        <img
          src={resolved}
          alt={name ? `${name} logo` : 'Company logo'}
          className="h-full w-full object-contain"
          onError={() => setFailedSrc(resolved)}
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-brand-500 to-teal-600 text-white shadow-[0_3px_12px_rgba(16,185,129,0.24)] ${SIZE_CLASSES[size]} ${className}`}
    >
      {fallbackVariant === 'clock' ? (
        <Clock className={iconCls} aria-hidden="true" />
      ) : (
        <Building2 className={iconCls} aria-hidden="true" />
      )}
    </span>
  );
}
