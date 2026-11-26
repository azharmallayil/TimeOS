import type { LocationVerificationStatus, MobilePlatform, MobilePunchType } from '@timeos/shared';
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { generateClientEventId } from '@/lib/offline-queue';

const DEVICE_FINGERPRINT_STORAGE_KEY = 'timeos_mobile_device_fingerprint';

export function getOrCreateDeviceFingerprint(): string {
  try {
    const existing = localStorage.getItem(DEVICE_FINGERPRINT_STORAGE_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const created = `pwa-${generateClientEventId()}`;
    localStorage.setItem(DEVICE_FINGERPRINT_STORAGE_KEY, created);
    return created;
  } catch {
    return `pwa-${generateClientEventId()}`;
  }
}

export function detectMobilePlatform(): MobilePlatform {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent.toLowerCase();
  const isStandalone =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  if (/iphone|ipad|ipod/.test(ua)) {
    return isStandalone ? 'ios_pwa' : 'mobile_web';
  }
  if (/android/.test(ua)) {
    return isStandalone ? 'android_pwa' : 'mobile_web';
  }
  return isStandalone ? 'desktop_pwa' : 'mobile_web';
}

export interface CapturedGpsFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAtIso: string;
}

/**
 * Requests GPS location permission strictly on demand (never in background or watchPosition).
 */
export function requestOnDemandPosition(timeoutMs = 8000): Promise<CapturedGpsFix | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          capturedAtIso: new Date().toISOString(),
        });
      },
      () => {
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 },
    );
  });
}

export async function readPhotoAsDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Unable to read image file'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read image file'));
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl.startsWith('data:image/')) {
    throw new Error('Selected file must be a valid image');
  }

  if (rawDataUrl.length <= 450_000) {
    return rawDataUrl;
  }

  // Downscale oversized photos smoothly so payloads stay within upload limits
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Image exceeds maximum upload size (450 KB)'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.72);
      if (compressed.length > 480_000) {
        reject(new Error('Compressed verification photo still exceeds maximum 480 KB size'));
        return;
      }
      resolve(compressed);
    };
    img.onerror = () => reject(new Error('Invalid image file selected'));
    img.src = rawDataUrl;
  });
}

export const VERIFICATION_BADGE_MAP: Record<
  LocationVerificationStatus,
  {
    label: string;
    variant: 'emerald' | 'amber' | 'red' | 'outline';
    icon: typeof CheckCircle2;
    textClass: string;
  }
> = {
  verified: {
    label: 'verified',
    variant: 'emerald',
    icon: CheckCircle2,
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  'outside-geofence': {
    label: 'outside-geofence',
    variant: 'amber',
    icon: XCircle,
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  'inaccurate-location': {
    label: 'inaccurate-location',
    variant: 'red',
    icon: AlertTriangle,
    textClass: 'text-orange-600 dark:text-orange-400',
  },
  unverified: {
    label: 'unverified',
    variant: 'outline',
    icon: HelpCircle,
    textClass: 'text-slate-500 dark:text-slate-400',
  },
};

export function formatPunchTypeLabel(punchType: MobilePunchType): string {
  switch (punchType) {
    case 'clock_in':
      return 'Clock IN';
    case 'clock_out':
      return 'Clock OUT';
    case 'break_start':
      return 'Break Start';
    case 'break_end':
      return 'Break End';
  }
}
