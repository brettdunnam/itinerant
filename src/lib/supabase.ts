import { createClient, type RealtimeChannel, type User } from '@supabase/supabase-js';
import type { ItineraryItem, Trip, TripAccent } from '../types';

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
  items: ItineraryItem[] | null;
  updated_at: string;
}

export function getForwardingAddress(token: string): string {
  return `${INBOUND_EMAIL_PREFIX}+${token}@${INBOUND_EMAIL_DOMAIN}`;
}

export function getSharedForwardingAddress(): string {
  return `${INBOUND_EMAIL_PREFIX}@${INBOUND_EMAIL_DOMAIN}`;
}

function rowToTrip(row: CloudTripRow): Trip {
  const validAccents: TripAccent[] = [
    'vermilion',
    'cobalt',
    'ochre',
    'pine',
    'terracotta',
  ];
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
    items: trip.items || [],
    updated_at: trip.updatedAt || new Date().toISOString(),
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
  const { error } = await supabase
    .from('trips')
    .upsert(tripToRow(userId, trip), { onConflict: 'user_id,id' });
  return !error;
}

export async function deleteCloudTrip(userId: string, tripId: string): Promise<boolean> {
  const { error } = await supabase
    .from('trips')
    .delete()
    .eq('user_id', userId)
    .eq('id', tripId);
  return !error;
}

const SAMPLE_TRIP_IDS = new Set([
  'trip_kyoto_tokyo_2026',
  'trip_lisbon_2026',
]);

/**
 * Merges local trips with cloud trips by latest updatedAt timestamp,
 * ignoring legacy sample trips so deleting them stays permanent across devices.
 */
export async function syncLocalAndCloudTrips(
  userId: string,
  localTrips: Trip[]
): Promise<Trip[] | null> {
  const cloudTrips = await fetchCloudTrips(userId);
  if (cloudTrips === null) return null;

  const merged = new Map<string, Trip>();
  const toUpload: Trip[] = [];

  for (const ct of cloudTrips) {
    merged.set(ct.id, ct);
  }

  for (const lt of localTrips) {
    if (SAMPLE_TRIP_IDS.has(lt.id)) continue;
    const existing = merged.get(lt.id);
    if (!existing) {
      merged.set(lt.id, lt);
      toUpload.push(lt);
    } else if (lt.updatedAt > existing.updatedAt) {
      merged.set(lt.id, lt);
      toUpload.push(lt);
    }
  }

  if (toUpload.length > 0) {
    await supabase
      .from('trips')
      .upsert(
        toUpload.map((t) => tripToRow(userId, t)),
        { onConflict: 'user_id,id' }
      );
  }

  return Array.from(merged.values()).sort((a, b) =>
    a.startDate.localeCompare(b.startDate)
  );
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
