export const APP_NAME = 'TimeOS';
export const APP_VERSION = '0.1.0';

export const API_VERSION = 'v1';
export const API_PREFIX = `/api/${API_VERSION}`;

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 25,
  MAX_LIMIT: 100,
} as const;

export const DEVICE_HEARTBEAT_INTERVAL_MS = 60_000; // 1 minute
export const DEVICE_OFFLINE_THRESHOLD_MS = 5 * 60_000; // 5 minutes

export const ATTENDANCE_DEDUP_WINDOW_SECONDS = 60; // ignore duplicate punches within 60s

export const TOKEN_EXPIRY = {
  ACCESS: '15m',
  REFRESH: '7d',
  DEVICE: '30d',
} as const;

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
