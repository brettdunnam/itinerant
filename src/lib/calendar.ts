import type { ItineraryItem, Trip } from '../types';
import { addDays, formatTimezoneAwareDuration, hasStartTime } from './dates';
import { resolveItemTransitTimezones } from '../data/transitHubs';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const chunkLen = cursor === 0 ? 75 : 74;
    const chunk = line.slice(cursor, cursor + chunkLen);
    parts.push(cursor === 0 ? chunk : ` ${chunk}`);
    cursor += chunkLen;
  }
  return parts.join('\r\n');
}

function formatUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function formatLocalDateTime(isoDate: string, hhmm: string): string {
  const cleanDate = isoDate.replace(/-/g, '');
  const [hStr = '09', mStr = '00'] = (hhmm || '09:00').split(':');
  const h = String(Math.max(0, Math.min(23, parseInt(hStr, 10) || 0))).padStart(2, '0');
  const m = String(Math.max(0, Math.min(59, parseInt(mStr, 10) || 0))).padStart(2, '0');
  return `${cleanDate}T${h}${m}00`;
}

function addMinutesToDateTime(
  isoDate: string,
  hhmm: string,
  addMins: number
): { date: string; time: string } {
  const [hStr = '09', mStr = '00'] = (hhmm || '09:00').split(':');
  const total =
    (parseInt(hStr, 10) || 0) * 60 + (parseInt(mStr, 10) || 0) + addMins;
  const dayOffset = Math.floor(total / 1440);
  const rem = ((total % 1440) + 1440) % 1440;
  const h = String(Math.floor(rem / 60)).padStart(2, '0');
  const m = String(rem % 60).padStart(2, '0');
  return {
    date: dayOffset === 0 ? isoDate : addDays(isoDate, dayOffset),
    time: `${h}:${m}`,
  };
}

function buildVEventLines(item: ItineraryItem, tripTitle?: string): string[] {
  const stamp = formatUtcStamp(new Date());
  const isTransit =
    item.category === 'flight' ||
    item.category === 'train' ||
    item.category === 'bus';

  let endIsoDate = item.endDate || item.date;
  let endHhmm = item.endTime;

  if (isTransit && item.endTime) {
    const tzPair = resolveItemTransitTimezones(item);
    const timing = formatTimezoneAwareDuration(
      item.date,
      item.startTime,
      item.endTime,
      tzPair.depTz,
      tzPair.arrTz,
      item.endDate,
      true
    );
    endIsoDate = timing.resolvedEndDate;
  } else if (!endHhmm) {
    if (item.category === 'stay' && item.endDate && item.endDate > item.date) {
      endHhmm = '11:00';
    } else {
      const fallback = addMinutesToDateTime(item.date, item.startTime || '09:00', 60);
      endIsoDate = fallback.date;
      endHhmm = fallback.time;
    }
  } else if (endIsoDate === item.date && endHhmm <= (item.startTime || '09:00')) {
    const fallback = addMinutesToDateTime(item.date, item.startTime || '09:00', 60);
    endIsoDate = fallback.date;
    endHhmm = fallback.time;
  }

  const descParts: string[] = [];
  if (tripTitle) descParts.push(`Trip: ${tripTitle}`);
  if (item.subtitle) descParts.push(item.subtitle);
  if (item.confirmationCode) descParts.push(`Confirmation: ${item.confirmationCode}`);
  if (item.gateOrPlatform) descParts.push(`Gate / Entry: ${item.gateOrPlatform}`);
  if (item.seat) descParts.push(`Seat: ${item.seat}`);
  if (item.arrivalLocation?.address) {
    descParts.push(
      `Destination: ${item.arrivalLocation.name || item.arrivalLocation.address}`
    );
  }
  if (item.notes) descParts.push(item.notes);

  const locationStr = item.location?.address || item.location?.name || '';
  const isAllDay = !hasStartTime(item.startTime);

  const lines = [
    'BEGIN:VEVENT',
    `UID:${item.id}@itinerant.brettdunnam.app`,
    `DTSTAMP:${stamp}`,
    ...(isAllDay
      ? [
          `DTSTART;VALUE=DATE:${item.date.replace(/-/g, '')}`,
          `DTEND;VALUE=DATE:${addDays(endIsoDate, 1).replace(/-/g, '')}`,
        ]
      : [
          `DTSTART:${formatLocalDateTime(item.date, item.startTime)}`,
          `DTEND:${formatLocalDateTime(endIsoDate, endHhmm || item.startTime)}`,
        ]),
    `SUMMARY:${escapeIcsText(item.title)}`,
  ];

  if (locationStr) {
    lines.push(`LOCATION:${escapeIcsText(locationStr)}`);
  }
  if (descParts.length > 0) {
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
  }
  lines.push('END:VEVENT');
  return lines;
}

function buildIcsDocument(events: string[], calName: string): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Itinerant//Travel Itinerary//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ...events,
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

function triggerIcsDownload(content: string, filenameBase: string): void {
  const safeSlug =
    filenameBase
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'itinerary';
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSlug}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadItemIcs(item: ItineraryItem, tripTitle?: string): void {
  const doc = buildIcsDocument(
    buildVEventLines(item, tripTitle),
    tripTitle ? `${tripTitle} — ${item.title}` : item.title
  );
  triggerIcsDownload(doc, item.title);
}

export function downloadTripIcs(trip: Trip): void {
  const eventLines = trip.items.flatMap((item) =>
    buildVEventLines(item, trip.title)
  );
  const doc = buildIcsDocument(eventLines, trip.title);
  triggerIcsDownload(doc, trip.title);
}
