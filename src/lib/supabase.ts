import { createClient, type RealtimeChannel, type User } from '@supabase/supabase-js';
import {
  TRIP_ACCENTS,
  type ItemAttachment,
  type ItineraryItem,
  type Trip,
  type TripAccent,
} from '../types';
import {
  clearPendingDelete,
  clearPendingUpsert,
  loadPendingDeletes,
  loadPendingUpserts,
  markPendingDelete,
  markPendingUpsert,
} from './storage';

export const SUPABASE_URL = 'https://jyqwjfthxyvpbmxpxkeq.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_wHh4VkgeHaCwVSC_dlZLgw_g66lDcv3';

// Change this single constant if you move to a dedicated domain later
export const INBOUND_EMAIL_DOMAIN = 'itinerant.brettdunnam.app';
export const INBOUND_EMAIL_PREFIX = 'plans';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export interface UserProfile {
  user_id: string;
  email: string;
  inbound_token: string;
}

interface CloudTripRow {
  user_id: string;
  id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  accent: string;
  notes: string | null;
  documents?: ItemAttachment[] | null;
  items: ItineraryItem[] | null;
  updated_at: string;
}

export function getForwardingAddress(token: string): string {
  return `${INBOUND_EMAIL_PREFIX}+${token}@${INBOUND_EMAIL_DOMAIN}`;
}

export function getSharedForwardingAddress(): string {
  return `${INBOUND_EMAIL_PREFIX}@${INBOUND_EMAIL_DOMAIN}`;
}

let lastLocalWriteAt = 0;

export function markLocalCloudWrite(): void {
  lastLocalWriteAt = Date.now();
}

export function isRecentLocalCloudWrite(windowMs = 3500): boolean {
  return Date.now() - lastLocalWriteAt < windowMs;
}

function normalizeIsoTimestamp(value?: string | null): string {
  if (!value) return new Date().toISOString();
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? new Date().toISOString() : new Date(ms).toISOString();
}

function parseTimestampMs(value?: string | null): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

function rowToTrip(row: CloudTripRow): Trip {
  const validAccents = TRIP_ACCENTS.map((a) => a.id);
  const accent = validAccents.includes(row.accent as TripAccent)
    ? (row.accent as TripAccent)
    : 'vermilion';

  return {
    id: row.id,
    title: row.title,
    destination: row.destination || '',
    startDate: row.start_date,
    endDate: row.end_date,
    accent,
    notes: row.notes || undefined,
    documents:
      Array.isArray(row.documents) && row.documents.length > 0
        ? row.documents
        : undefined,
    items: Array.isArray(row.items) ? row.items : [],
    updatedAt: normalizeIsoTimestamp(row.updated_at),
  };
}

function tripToRow(userId: string, trip: Trip): CloudTripRow {
  return {
    user_id: userId,
    id: trip.id,
    title: trip.title,
    destination: trip.destination || '',
    start_date: trip.startDate,
    end_date: trip.endDate,
    accent: trip.accent,
    notes: trip.notes || null,
    documents: trip.documents || [],
    items: trip.items || [],
    updated_at: normalizeIsoTimestamp(trip.updatedAt),
  };
}

export async function ensureUserProfile(user: User): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, email, inbound_token')
    .eq('user_id', user.id)
    .maybeSingle();

  if (data) return data as UserProfile;
  if (error) return null;

  const fallbackToken = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  const { data: inserted } = await supabase
    .from('profiles')
    .insert({
      user_id: user.id,
      email: user.email || '',
      inbound_token: fallbackToken,
    })
    .select('user_id, email, inbound_token')
    .single();

  return (inserted as UserProfile) || null;
}

export async function fetchCloudTrips(userId: string): Promise<Trip[] | null> {
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('user_id', userId)
    .order('start_date', { ascending: true });

  if (error || !data) return null;
  return (data as CloudTripRow[]).map(rowToTrip);
}

export async function upsertCloudTrip(userId: string, trip: Trip): Promise<boolean> {
  markPendingUpsert(trip.id);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    markLocalCloudWrite();
    const { error } = await supabase
      .from('trips')
      .upsert(tripToRow(userId, trip), { onConflict: 'user_id,id' });
    if (!error) {
      clearPendingUpsert(trip.id);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function deleteCloudTrip(userId: string, tripId: string): Promise<boolean> {
  markPendingDelete(tripId);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    markLocalCloudWrite();
    const { error } = await supabase
      .from('trips')
      .delete()
      .eq('user_id', userId)
      .eq('id', tripId);
    if (!error) {
      clearPendingDelete(tripId);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const SAMPLE_TRIP_IDS = new Set([
  'trip_kyoto_tokyo_2026',
  'trip_lisbon_2026',
]);

/**
 * Offline-first sync:
 * 1. Flushes any trips deleted while offline.
 * 2. Flushes any trips created/edited while offline (pending upserts).
 * 3. On initial sign-in (`uploadUntrackedLocal`), uploads any local-only trips.
 * 4. Pulls the authoritative cloud list without ever clobbering newer unsynced local edits
 *    or resurrecting cross-device deletions.
 */
export async function syncLocalAndCloudTrips(
  userId: string,
  localTrips: Trip[],
  options?: { uploadUntrackedLocal?: boolean }
): Promise<{ trips: Trip[]; flushedCount: number } | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  let flushedCount = 0;
  const localById = new Map(localTrips.map((t) => [t.id, t]));

  // 1. Flush offline deletions first
  const pendingDeletes = loadPendingDeletes();
  for (const delId of pendingDeletes) {
    try {
      markLocalCloudWrite();
      const { error } = await supabase
        .from('trips')
        .delete()
        .eq('user_id', userId)
        .eq('id', delId);
      if (!error) {
        clearPendingDelete(delId);
        flushedCount += 1;
      }
    } catch {
      // Still offline — keep queued
    }
  }

  // 2. Flush offline creates & edits
  const pendingUpserts = loadPendingUpserts();
  for (const upId of pendingUpserts) {
    const localTrip = localById.get(upId);
    if (!localTrip) {
      clearPendingUpsert(upId);
      continue;
    }
    try {
      markLocalCloudWrite();
      const { error } = await supabase
        .from('trips')
        .upsert(tripToRow(userId, localTrip), { onConflict: 'user_id,id' });
      if (!error) {
        clearPendingUpsert(upId);
        flushedCount += 1;
      }
    } catch {
      // Still offline — keep queued
    }
  }

  const cloudTrips = await fetchCloudTrips(userId);
  if (cloudTrips === null) return null;

  const remainingDeletes = new Set(loadPendingDeletes());
  const remainingUpserts = new Set(loadPendingUpserts());

  const merged = new Map<string, Trip>();
  const toUpload: Trip[] = [];

  for (const ct of cloudTrips) {
    if (!remainingDeletes.has(ct.id)) {
      merged.set(ct.id, ct);
    }
  }

  for (const lt of localTrips) {
    if (SAMPLE_TRIP_IDS.has(lt.id) || remainingDeletes.has(lt.id)) continue;
    const existing = merged.get(lt.id);
    if (remainingUpserts.has(lt.id)) {
      // Keep unsynced local version on top until upload succeeds
      merged.set(lt.id, lt);
    } else if (!existing && options?.uploadUntrackedLocal) {
      merged.set(lt.id, lt);
      toUpload.push(lt);
    } else if (
      existing &&
      parseTimestampMs(lt.updatedAt) > parseTimestampMs(existing.updatedAt) + 2000
    ) {
      // Compare numerically (never lexicographically, since JS 'Z' > Postgres '+00:00')
      merged.set(lt.id, lt);
      toUpload.push(lt);
    }
  }

  if (toUpload.length > 0) {
    markLocalCloudWrite();
    const { error } = await supabase
      .from('trips')
      .upsert(
        toUpload.map((t) => tripToRow(userId, t)),
        { onConflict: 'user_id,id' }
      );
    if (!error) {
      flushedCount += toUpload.length;
    }
  }

  return {
    trips: Array.from(merged.values()).sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    ),
    flushedCount,
  };
}

export function subscribeToCloudTrips(
  userId: string,
  onRemoteUpdate: () => void
): RealtimeChannel {
  return supabase
    .channel(`itinerant-trips-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'trips',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onRemoteUpdate();
      }
    )
    .subscribe();
}

function generateShareToken(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function buildLiveShareUrl(token: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?share=${encodeURIComponent(token)}`;
}

export async function getTripShareToken(
  userId: string,
  tripId: string
): Promise<string | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const { data, error } = await supabase
      .from('trip_shares')
      .select('share_token')
      .eq('user_id', userId)
      .eq('trip_id', tripId)
      .maybeSingle();
    if (error || !data) return null;
    return (data as { share_token: string }).share_token;
  } catch {
    return null;
  }
}

export async function createOrGetTripShareToken(
  userId: string,
  trip: Trip
): Promise<{ token: string | null; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { token: null, error: 'You are offline — connect to create a live link' };
  }

  // Ensure the trip exists in Supabase before linking trip_shares
  const synced = await upsertCloudTrip(userId, trip);
  if (!synced) {
    return { token: null, error: 'Could not sync trip before sharing' };
  }

  const existing = await getTripShareToken(userId, trip.id);
  if (existing) return { token: existing };

  const token = generateShareToken();
  const { error } = await supabase.from('trip_shares').insert({
    share_token: token,
    user_id: userId,
    trip_id: trip.id,
  });

  if (error) {
    return { token: null, error: error.message };
  }
  return { token };
}

export async function revokeTripShareToken(
  userId: string,
  tripId: string
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    const { error } = await supabase
      .from('trip_shares')
      .delete()
      .eq('user_id', userId)
      .eq('trip_id', tripId);
    return !error;
  } catch {
    return false;
  }
}

interface SharedTripRpcRow {
  id: string;
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  accent: string;
  notes: string | null;
  documents?: ItemAttachment[] | null;
  items: ItineraryItem[] | null;
  updated_at: string;
}

export async function fetchLiveSharedTrip(token: string): Promise<Trip | null> {
  const clean = token.trim();
  if (!clean) return null;
  try {
    const { data, error } = await supabase.rpc('get_shared_trip', {
      p_token: clean,
    });
    if (error || !data) return null;
    const rows = Array.isArray(data) ? (data as SharedTripRpcRow[]) : [data as SharedTripRpcRow];
    const row = rows[0];
    if (!row || !row.id) return null;

    const validAccents = TRIP_ACCENTS.map((a) => a.id);
    const accent = validAccents.includes(row.accent as TripAccent)
      ? (row.accent as TripAccent)
      : 'vermilion';

    return {
      id: row.id,
      title: row.title,
      destination: row.destination || '',
      startDate: row.start_date,
      endDate: row.end_date,
      accent,
      notes: row.notes || undefined,
      items: Array.isArray(row.items) ? row.items : [],
      updatedAt: row.updated_at || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
