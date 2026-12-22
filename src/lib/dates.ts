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
  }

  return Array.from(dateSet).sort();
}

export function formatDayHeading(isoDate: string): {
  weekdayShort: string;
  weekdayLong: string;
  monthShort: string;
  dayNum: string;
  full: string;
  compact: string;
} {
  const date = parseLocalDate(isoDate);
  const weekdayShort = date.toLocaleDateString('en-US', { weekday: 'short' });
  const weekdayLong = date.toLocaleDateString('en-US', { weekday: 'long' });
  const monthShort = date.toLocaleDateString('en-US', { month: 'short' });
  const dayNum = String(date.getDate());
  const full = date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return {
    weekdayShort,
    weekdayLong,
    monthShort,
    dayNum,
    full,
    compact: `${monthShort} ${dayNum}`,
  };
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

export function timeToMinutes(hhmm: string): number {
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

export function sortItemsByTime(items: ItineraryItem[]): ItineraryItem[] {
  return [...items].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
  });
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
