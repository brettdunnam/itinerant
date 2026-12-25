import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';
import type { AppSettings, Trip } from '../types';

const TRIPS_KEY = 'itinerant:v1:trips';
const SETTINGS_KEY = 'itinerant:v1:settings';
const PENDING_UPSERTS_KEY = 'itinerant:v1:pending-upserts';
const PENDING_DELETES_KEY = 'itinerant:v1:pending-deletes';
const ONBOARDED_KEY = 'itinerant:v1:onboarded';

export function loadOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOnboarded(): void {
  try {
    localStorage.setItem(ONBOARDED_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

function readIdList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeIdList(key: string, ids: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(new Set(ids))));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('itinerant-sync-queue'));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getPendingSyncCount(): number {
  return (
    readIdList(PENDING_UPSERTS_KEY).length +
    readIdList(PENDING_DELETES_KEY).length
  );
}

export function loadPendingUpserts(): string[] {
  return readIdList(PENDING_UPSERTS_KEY);
}

export function markPendingUpsert(tripId: string): void {
  const next = readIdList(PENDING_UPSERTS_KEY);
  if (!next.includes(tripId)) {
    next.push(tripId);
    writeIdList(PENDING_UPSERTS_KEY, next);
  }
  clearPendingDelete(tripId);
}

export function clearPendingUpsert(tripId: string): void {
  const cur = readIdList(PENDING_UPSERTS_KEY);
  if (cur.includes(tripId)) {
    writeIdList(PENDING_UPSERTS_KEY, cur.filter((id) => id !== tripId));
  }
}

export function loadPendingDeletes(): string[] {
  return readIdList(PENDING_DELETES_KEY);
}

export function markPendingDelete(tripId: string): void {
  const next = readIdList(PENDING_DELETES_KEY);
  if (!next.includes(tripId)) {
    next.push(tripId);
    writeIdList(PENDING_DELETES_KEY, next);
  }
  clearPendingUpsert(tripId);
}

export function clearPendingDelete(tripId: string): void {
  const cur = readIdList(PENDING_DELETES_KEY);
  if (cur.includes(tripId)) {
    writeIdList(PENDING_DELETES_KEY, cur.filter((id) => id !== tripId));
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  mapsProvider: 'google',
  timeFormat: '12h',
  fullBleedColor: true,
};

/**
 * Storage adapter boundary so future cloud sync providers (GitHub Gist, Supabase, etc.)
 * can plug in cleanly without changing UI state logic.
 */
export interface SyncPayload {
  schema: 'itinerant-v1';
  exportedAt: string;
  trips: Trip[];
}

export function loadTrips(): Trip[] {
  try {
    const raw = localStorage.getItem(TRIPS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as Trip[];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveTrips(trips: Trip[]): void {
  try {
    localStorage.setItem(TRIPS_KEY, JSON.stringify(trips));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildExportPayload(trips: Trip[]): string {
  const payload: SyncPayload = {
    schema: 'itinerant-v1',
    exportedAt: new Date().toISOString(),
    trips,
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadTripsBackup(trips: Trip[], filename = 'itinerant-backup.json'): void {
  const json = buildExportPayload(trips);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseTripsJson(raw: string): Trip[] | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schema === 'itinerant-v1' && Array.isArray(parsed.trips)) {
      return parsed.trips as Trip[];
    }
    if (Array.isArray(parsed)) {
      return parsed.filter((t) => t && typeof t.id === 'string' && typeof t.title === 'string') as Trip[];
    }
    if (parsed && typeof parsed.id === 'string' && typeof parsed.title === 'string') {
      return [parsed as Trip];
    }
    return null;
  } catch {
    return null;
  }
}

export function createShareLink(trip: Trip): string {
  const sanitized: Trip = {
    ...trip,
    documents: undefined,
    items: trip.items.map((item) => ({ ...item, attachments: undefined })),
  };
  const compact = compressToEncodedURIComponent(JSON.stringify(sanitized));
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#share=${compact}`;
}

export function readSharedTripFromHash(): Trip | null {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#share=')) return null;
  try {
    const encoded = hash.slice('#share='.length);
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return null;
    const parsed = JSON.parse(json) as Trip;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.title === 'string' && Array.isArray(parsed.items)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearShareHash(): void {
  if (window.location.hash.startsWith('#share=')) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
}

export function mergeImportedTrips(
  existing: Trip[],
  incoming: Trip[],
  mode: 'merge' | 'copy' = 'merge'
): Trip[] {
  const byId = new Map<string, Trip>(existing.map((t) => [t.id, t]));

  for (const trip of incoming) {
    if (mode === 'copy' && byId.has(trip.id)) {
      const cloned: Trip = {
        ...trip,
        id: `trip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: `${trip.title} (Copy)`,
        updatedAt: new Date().toISOString(),
      };
      byId.set(cloned.id, cloned);
    } else {
      byId.set(trip.id, trip);
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.startDate.localeCompare(b.startDate));
}
