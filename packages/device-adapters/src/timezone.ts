import { MalformedPayloadError } from './types';

const EXPLICIT_OFFSET_RE = /(Z|[+-]\d{2}:?\d{2})$/i;
const LOCAL_TS_RE = /^(\d{4})[-/](\d{2})[-/](\d{2})[T\s](\d{2}):(\d{2}):(\d{2})$/;

function getTimeZoneOffsetMs(utcEpochMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const parts = formatter.formatToParts(new Date(utcEpochMs));
  const lookup: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = Number(part.value);
    }
  }

  const normalizedHour = lookup.hour === 24 ? 0 : (lookup.hour ?? 0);
  const asUtc = Date.UTC(
    lookup.year ?? 1970,
    (lookup.month ?? 1) - 1,
    lookup.day ?? 1,
    normalizedHour,
    lookup.minute ?? 0,
    lookup.second ?? 0,
  );
  return asUtc - utcEpochMs;
}

/**
 * Converts a raw device timestamp into an exact UTC Date using the terminal's configured IANA timezone.
 */
export function convertDeviceTimestampToUtc(rawTimestamp: string, timeZone: string): Date {
  const trimmed = rawTimestamp.trim();
  if (!trimmed) {
    throw new MalformedPayloadError('Empty device timestamp');
  }

  if (EXPLICIT_OFFSET_RE.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new MalformedPayloadError(`Invalid ISO device timestamp: '${trimmed}'`);
    }
    return parsed;
  }

  const match = LOCAL_TS_RE.exec(trimmed);
  if (!match) {
    throw new MalformedPayloadError(`Unsupported device timestamp format: '${trimmed}'`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw new MalformedPayloadError(`Out-of-range timestamp components in '${trimmed}'`);
  }

  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallUtcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new MalformedPayloadError(`Invalid calendar date in timestamp '${trimmed}'`);
  }

  const tz = timeZone && timeZone.trim().length > 0 ? timeZone.trim() : 'UTC';
  if (tz.toUpperCase() === 'UTC') {
    return new Date(wallUtcMs);
  }

  try {
    const initialOffset = getTimeZoneOffsetMs(wallUtcMs, tz);
    const firstPass = wallUtcMs - initialOffset;
    const refinedOffset = getTimeZoneOffsetMs(firstPass, tz);
    return new Date(wallUtcMs - refinedOffset);
  } catch {
    throw new MalformedPayloadError(`Invalid device timezone configured: '${tz}'`);
  }
}
