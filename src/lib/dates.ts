import type { ItineraryItem, TimeFormat } from '../types';

export function parseLocalDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate: string, delta: number): string {
  const d = parseLocalDate(isoDate);
  d.setDate(d.getDate() + delta);
  return toIsoDate(d);
}

export function getDaySpan(startDate: string, endDate?: string): number {
  if (!startDate || !endDate || endDate <= startDate) return 0;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(
    0,
    Math.round(
      (parseLocalDate(endDate).getTime() - parseLocalDate(startDate).getTime()) /
        msPerDay
    )
  );
}

export function getTripDates(
  startDate: string,
  endDate: string,
  items: ItineraryItem[]
): string[] {
  const dateSet = new Set<string>();

  if (startDate && endDate && startDate <= endDate) {
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard < 120) {
      dateSet.add(cursor);
      cursor = addDays(cursor, 1);
      guard++;
    }
  } else if (startDate) {
    dateSet.add(startDate);
  }

  for (const item of items) {
    if (item.date) dateSet.add(item.date);
    if (item.endDate) dateSet.add(item.endDate);
  }

  return Array.from(dateSet).sort();
}

const dayHeadingCache = new Map<
  string,
  {
    weekdayShort: string;
    weekdayLong: string;
    monthShort: string;
    dayNum: string;
    full: string;
    compact: string;
  }
>();

const fmtWeekdayShort = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const fmtWeekdayLong = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
const fmtMonthShort = new Intl.DateTimeFormat('en-US', { month: 'short' });
const fmtFullDate = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

export function formatDayHeading(isoDate: string): {
  weekdayShort: string;
  weekdayLong: string;
  monthShort: string;
  dayNum: string;
  full: string;
  compact: string;
} {
  const cached = dayHeadingCache.get(isoDate);
  if (cached) return cached;

  const date = parseLocalDate(isoDate);
  const weekdayShort = fmtWeekdayShort.format(date);
  const weekdayLong = fmtWeekdayLong.format(date);
  const monthShort = fmtMonthShort.format(date);
  const dayNum = String(date.getDate());
  const full = fmtFullDate.format(date);
  const result = {
    weekdayShort,
    weekdayLong,
    monthShort,
    dayNum,
    full,
    compact: `${monthShort} ${dayNum}`,
  };
  if (dayHeadingCache.size > 400) dayHeadingCache.clear();
  dayHeadingCache.set(isoDate, result);
  return result;
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (!startDate) return '';
  const start = parseLocalDate(startDate);
  if (!endDate || startDate === endDate) {
    return start.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const end = parseLocalDate(endDate);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();

  if (sameMonth) {
    const month = start.toLocaleDateString('en-US', { month: 'short' });
    return `${month} ${start.getDate()}–${end.getDate()}, ${start.getFullYear()}`;
  }
  if (sameYear) {
    const s = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const e = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${s} – ${e}, ${start.getFullYear()}`;
  }
  const s = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const e = end.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${s} – ${e}`;
}

export interface TripStatusInfo {
  label: string;
  progress?: number; // 0..1 when trip is currently in progress
}

export function getTripStatus(
  startDate: string,
  endDate: string,
  totalDays: number,
  todayIso: string
): TripStatusInfo {
  const daysLabel = `${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;
  if (!startDate || !todayIso) return { label: daysLabel };

  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate || startDate);
  const today = parseLocalDate(todayIso);
  const msPerDay = 24 * 60 * 60 * 1000;

  if (today >= start && today <= end) {
    const dayNum = Math.min(
      totalDays,
      Math.max(1, Math.round((today.getTime() - start.getTime()) / msPerDay) + 1)
    );
    return {
      label: `Today is Day ${dayNum} of ${totalDays}`,
      progress: totalDays > 0 ? dayNum / totalDays : 1,
    };
  }

  if (today < start) {
    const daysUntil = Math.round((start.getTime() - today.getTime()) / msPerDay);
    if (daysUntil === 1) return { label: `Starts tomorrow · ${daysLabel}` };
    if (daysUntil <= 90) return { label: `In ${daysUntil} days · ${daysLabel}` };
    const months = Math.round(daysUntil / 30.4);
    if (months < 12) return { label: `In ${months} months · ${daysLabel}` };
    return { label: `In ${daysUntil} days · ${daysLabel}` };
  }

  return { label: daysLabel };
}

export function hasStartTime(hhmm?: string): boolean {
  return Boolean(hhmm && /^\d{1,2}:\d{2}/.test(hhmm.trim()));
}

export function timeToMinutes(hhmm: string): number {
  if (!hasStartTime(hhmm)) return 24 * 60 + 60;
  const [hStr, mStr] = hhmm.split(':');
  const h = Math.max(0, Math.min(23, parseInt(hStr || '0', 10) || 0));
  const m = Math.max(0, Math.min(59, parseInt(mStr || '0', 10) || 0));
  return h * 60 + m;
}

export function formatTime(hhmm: string | undefined, format: TimeFormat): string {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = parseInt(hStr || '0', 10);
  const m = String(parseInt(mStr || '0', 10)).padStart(2, '0');
  if (Number.isNaN(h)) return hhmm;

  if (format === '24h') {
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${suffix}`;
}

export function formatDuration(startTime?: string, endTime?: string): string | null {
  if (!startTime || !endTime) return null;
  let diff = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (diff <= 0) diff += 24 * 60;
  if (diff <= 0 || diff > 24 * 60) return null;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function getTzOffsetMinutes(tz: string, isoDate: string, hhmm: string): number | null {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const [h, min] = hhmm.split(':').map(Number);
    const naiveUtcMs = Date.UTC(y, (m || 1) - 1, d || 1, h || 0, min || 0);
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(new Date(naiveUtcMs));
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = parseInt(p.value, 10);
    }
    const hourVal = map.hour === 24 ? 0 : map.hour;
    const localAsUtcMs = Date.UTC(
      map.year,
      (map.month || 1) - 1,
      map.day || 1,
      hourVal || 0,
      map.minute || 0
    );
    return Math.round((localAsUtcMs - naiveUtcMs) / 60000);
  } catch {
    return null;
  }
}

function getTzShortAbbr(tz: string, isoDate: string): string {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'short',
    }).formatToParts(new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0)));
    return parts.find((p) => p.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
}

export function formatDayDelta(dayDelta: number): string {
  if (!dayDelta) return '';
  return dayDelta > 0 ? `+${dayDelta}` : `${dayDelta}`;
}

export interface TimezoneTimingResult {
  duration: string | null;
  tzNote?: string;
  dayDelta: number;
  nextDay?: boolean;
  resolvedEndDate: string;
}

export function formatTimezoneAwareDuration(
  isoDate: string,
  startTime?: string,
  endTime?: string,
  depTz?: string,
  arrTz?: string,
  explicitEndDate?: string,
  allowOvernightInfer = false
): TimezoneTimingResult {
  if (!startTime || !endTime) {
    return {
      duration: null,
      dayDelta: 0,
      resolvedEndDate: explicitEndDate || isoDate,
    };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const hasExplicit = Boolean(explicitEndDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitEndDate));
  let dayDelta = hasExplicit
    ? Math.round(
        (parseLocalDate(explicitEndDate!).getTime() - parseLocalDate(isoDate).getTime()) /
          msPerDay
      )
    : 0;

  // Same timezone or no timezone data
  if (!depTz || !arrTz || depTz === arrTz) {
    let diff = timeToMinutes(endTime) - timeToMinutes(startTime) + dayDelta * 1440;
    if (!hasExplicit && diff <= 0) {
      if (allowOvernightInfer) {
        dayDelta = 1;
        diff += 1440;
      } else {
        diff += 1440;
      }
    }
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    const duration =
      diff > 0 && diff <= 48 * 60
        ? hrs === 0
          ? `${mins}m`
          : mins === 0
            ? `${hrs}h`
            : `${hrs}h ${mins}m`
        : null;
    const resolvedEndDate = dayDelta !== 0 ? addDays(isoDate, dayDelta) : isoDate;
    return {
      duration,
      dayDelta,
      nextDay: dayDelta > 0,
      resolvedEndDate,
    };
  }

  const depOff = getTzOffsetMinutes(depTz, isoDate, startTime);
  const arrDateProbe = hasExplicit ? explicitEndDate! : isoDate;
  let arrOff = getTzOffsetMinutes(arrTz, arrDateProbe, endTime);
  if (depOff === null || arrOff === null) {
    return {
      duration: formatDuration(startTime, endTime),
      dayDelta,
      nextDay: dayDelta > 0,
      resolvedEndDate: dayDelta !== 0 ? addDays(isoDate, dayDelta) : isoDate,
    };
  }

  const depUtcMin = timeToMinutes(startTime) - depOff;
  let arrUtcMin = timeToMinutes(endTime) - arrOff;
  let diff = arrUtcMin - depUtcMin + dayDelta * 1440;

  if (!hasExplicit && diff <= 0) {
    dayDelta = 1;
    const nextDate = addDays(isoDate, 1);
    arrOff = getTzOffsetMinutes(arrTz, nextDate, endTime) ?? arrOff;
    arrUtcMin = timeToMinutes(endTime) - arrOff;
    diff = arrUtcMin - depUtcMin + 1440;
  }

  const resolvedEndDate = dayDelta !== 0 ? addDays(isoDate, dayDelta) : isoDate;

  if (diff <= 0 || diff > 48 * 60) {
    return {
      duration: formatDuration(startTime, endTime),
      dayDelta,
      nextDay: dayDelta > 0,
      resolvedEndDate,
    };
  }

  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  const duration =
    hrs === 0 ? `${mins}m` : mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;

  const deltaHours = (arrOff - depOff) / 60;
  const depAbbr = getTzShortAbbr(depTz, isoDate);
  const arrAbbr = getTzShortAbbr(arrTz, resolvedEndDate);
  const sign = deltaHours > 0 ? '+' : '';
  const deltaLabel =
    deltaHours === 0
      ? ''
      : Number.isInteger(deltaHours)
        ? `${sign}${deltaHours}h`
        : `${sign}${deltaHours.toFixed(1)}h`;

  const tzNote =
    deltaHours !== 0
      ? depAbbr && arrAbbr && depAbbr !== arrAbbr
        ? `${depAbbr} → ${arrAbbr} (${deltaLabel})`
        : `${deltaLabel} timezone`
      : undefined;

  return {
    duration,
    tzNote,
    dayDelta,
    nextDay: dayDelta > 0,
    resolvedEndDate,
  };
}

export interface DestinationLocalTimeInfo {
  placeLabel: string;
  timeText: string;
  diffLabel: string;
}

/**
 * Formats the current local time in a destination timezone and returns null if
 * the destination is currently in the exact same UTC offset as the user's device.
 */
export function formatDestinationLocalTime(
  tz: string,
  placeLabel: string,
  timeFormat: TimeFormat,
  now: Date = new Date()
): DestinationLocalTimeInfo | null {
  try {
    const localOffsetMin = -now.getTimezoneOffset();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = parseInt(p.value, 10);
    }
    const hourVal = map.hour === 24 ? 0 : map.hour;
    const destAsUtcMs = Date.UTC(
      map.year,
      (map.month || 1) - 1,
      map.day || 1,
      hourVal || 0,
      map.minute || 0
    );
    const nowUtcMin = Math.floor(now.getTime() / 60000);
    const destOffsetMin = Math.round(destAsUtcMs / 60000 - nowUtcMin);
    const diffMin = destOffsetMin - localOffsetMin;

    // Same timezone offset as user — keep header quiet
    if (Math.abs(diffMin) < 15) return null;

    const diffHours = Math.round((diffMin / 60) * 2) / 2;
    const sign = diffHours > 0 ? '+' : '';
    const diffLabel = Number.isInteger(diffHours)
      ? `${sign}${diffHours}h`
      : `${sign}${diffHours.toFixed(1)}h`;

    const timeText = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: timeFormat === '24h' ? '2-digit' : 'numeric',
      minute: '2-digit',
      hour12: timeFormat !== '24h',
    }).format(now);

    return {
      placeLabel,
      timeText,
      diffLabel,
    };
  } catch {
    return null;
  }
}

export function sortDayItems(dayItems: ItineraryItem[]): ItineraryItem[] {
  const ordered = dayItems
    .filter((i) => typeof i.sortOrder === 'number')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const unordered = dayItems
    .filter((i) => typeof i.sortOrder !== 'number')
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  if (ordered.length === 0) return unordered;

  const result = [...ordered];
  for (const item of unordered) {
    if (hasStartTime(item.startTime)) {
      const targetMin = timeToMinutes(item.startTime);
      const insertAt = result.findIndex(
        (existing) =>
          hasStartTime(existing.startTime) &&
          timeToMinutes(existing.startTime) > targetMin
      );
      if (insertAt === -1) {
        result.push(item);
      } else {
        result.splice(insertAt, 0, item);
      }
    } else {
      result.push(item);
    }
  }
  return result;
}

export function sortItemsByTime(items: ItineraryItem[]): ItineraryItem[] {
  const byDate = new Map<string, ItineraryItem[]>();
  for (const item of items) {
    const list = byDate.get(item.date);
    if (list) list.push(item);
    else byDate.set(item.date, [item]);
  }
  const dates = Array.from(byDate.keys()).sort();
  const out: ItineraryItem[] = [];
  for (const d of dates) {
    out.push(...sortDayItems(byDate.get(d)!));
  }
  return out;
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
