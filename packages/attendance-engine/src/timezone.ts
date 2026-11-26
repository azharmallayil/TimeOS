export interface ZonedWallClock {
  isoDate: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  localTimestamp: string; // YYYY-MM-DD HH:mm:ss
  offsetMinutes: number;
  offsetString: string; // +HH:MM or -HH:MM
}

export interface LocalToUtcResult {
  utcDate: Date;
  adjustedForSpringForward: boolean;
  resolvedLocalTimestamp: string;
  offsetString: string;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidIanaTimeZone(timeZone: string | null | undefined): timeZone is string {
  if (!timeZone || !timeZone.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function resolveEmployeeTimezone(
  employeeTimezone: string | null | undefined,
  branchTimezone: string | null | undefined,
  organizationTimezone: string | null | undefined,
): string {
  if (isValidIanaTimeZone(employeeTimezone)) return employeeTimezone.trim();
  if (isValidIanaTimeZone(branchTimezone)) return branchTimezone.trim();
  if (isValidIanaTimeZone(organizationTimezone)) return organizationTimezone.trim();
  return 'UTC';
}

export function formatOffsetString(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMinutes));
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `${sign}${pad2(hours)}:${pad2(mins)}`;
}

export function getTimeZoneOffsetMs(utcEpochMs: number, timeZone: string): number {
  const formatter = getFormatter(timeZone);
  const parts = formatter.formatToParts(new Date(utcEpochMs));
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }
  const hour = values.hour === 24 ? 0 : (values.hour ?? 0);
  const asUtc = Date.UTC(
    values.year ?? 1970,
    (values.month ?? 1) - 1,
    values.day ?? 1,
    hour,
    values.minute ?? 0,
    values.second ?? 0,
  );
  return asUtc - utcEpochMs;
}

export function toZonedWallClock(utcDate: Date, timeZone: string): ZonedWallClock {
  const tz = isValidIanaTimeZone(timeZone) ? timeZone.trim() : 'UTC';
  const epochMs = Math.floor(utcDate.getTime() / 1000) * 1000;
  const offsetMs = tz.toUpperCase() === 'UTC' ? 0 : getTimeZoneOffsetMs(epochMs, tz);
  const shifted = new Date(epochMs + offsetMs);

  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dayOfWeek = shifted.getUTCDay();
  const offsetMinutes = Math.round(offsetMs / 60_000);
  const isoDate = `${year}-${pad2(month)}-${pad2(day)}`;

  return {
    isoDate,
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek,
    localTimestamp: `${isoDate} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    offsetMinutes,
    offsetString: formatOffsetString(offsetMinutes),
  };
}

/**
 * Converts a YYYY-MM-DD + HH:mm(:ss) local schedule time in an IANA timezone to a UTC Date.
 * Safely handles DST transitions:
 * - Spring-forward gap: resolves forward to the valid post-transition wall-clock instant.
 * - Fall-back overlap: resolves deterministically to the first occurrence (daylight offset).
 */
export function localDateTimeToUtc(
  isoDate: string,
  timeHHmm: string,
  timeZone: string,
): LocalToUtcResult {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const timeParts = timeHHmm.split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(timeParts[0] ?? 0);
  const minute = Number(timeParts[1] ?? 0);
  const second = Number(timeParts[2] ?? 0);

  const tz = isValidIanaTimeZone(timeZone) ? timeZone.trim() : 'UTC';
  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);

  if (tz.toUpperCase() === 'UTC') {
    const utcDate = new Date(wallUtcMs);
    const zoned = toZonedWallClock(utcDate, 'UTC');
    return {
      utcDate,
      adjustedForSpringForward: false,
      resolvedLocalTimestamp: zoned.localTimestamp,
      offsetString: '+00:00',
    };
  }

  // Evaluate both candidate offsets around a potential DST transition:
  // earlier = offset before wall time, later = offset after wall time.
  const earlierProbeOffset = getTimeZoneOffsetMs(wallUtcMs - 4 * 3600_000, tz);
  const laterProbeOffset = getTimeZoneOffsetMs(wallUtcMs + 4 * 3600_000, tz);

  const firstCandidate = new Date(wallUtcMs - earlierProbeOffset);
  const firstCheck = toZonedWallClock(firstCandidate, tz);
  const targetLocal = `${isoDate} ${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;

  if (firstCheck.localTimestamp === targetLocal) {
    return {
      utcDate: firstCandidate,
      adjustedForSpringForward: false,
      resolvedLocalTimestamp: firstCheck.localTimestamp,
      offsetString: firstCheck.offsetString,
    };
  }

  const secondCandidate = new Date(wallUtcMs - laterProbeOffset);
  const secondCheck = toZonedWallClock(secondCandidate, tz);
  if (secondCheck.localTimestamp === targetLocal) {
    return {
      utcDate: secondCandidate,
      adjustedForSpringForward: false,
      resolvedLocalTimestamp: secondCheck.localTimestamp,
      offsetString: secondCheck.offsetString,
    };
  }

  // Neither matches => spring-forward non-existent local time gap.
  // Use the post-transition offset applied to wall time so schedule shifts predictably forward.
  const resolved = new Date(wallUtcMs - laterProbeOffset);
  const resolvedZoned = toZonedWallClock(resolved, tz);
  return {
    utcDate: resolved,
    adjustedForSpringForward: true,
    resolvedLocalTimestamp: resolvedZoned.localTimestamp,
    offsetString: resolvedZoned.offsetString,
  };
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function diffIsoDays(fromIsoDate: string, toIsoDate: string): number {
  const [fy, fm, fd] = fromIsoDate.split('-').map(Number);
  const [ty, tm, td] = toIsoDate.split('-').map(Number);
  const fromMs = Date.UTC(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1);
  const toMs = Date.UTC(ty ?? 1970, (tm ?? 1) - 1, td ?? 1);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function getDayOfWeekFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

export function enumerateIsoDates(startIsoDate: string, endIsoDate: string): string[] {
  const totalDays = diffIsoDays(startIsoDate, endIsoDate);
  if (totalDays < 0) return [];
  const dates: string[] = [];
  for (let i = 0; i <= totalDays; i += 1) {
    dates.push(addDaysToIsoDate(startIsoDate, i));
  }
  return dates;
}

export function diffMinutesUtc(earlier: Date, later: Date): number {
  return Math.max(0, Math.round((later.getTime() - earlier.getTime()) / 60_000));
}
