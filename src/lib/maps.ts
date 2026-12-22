import type { LocationPoint, MapsProvider } from '../types';
import { findAirportByCode } from '../data/transitHubs';

const GEOCODE_CACHE_KEY = 'itinerant:v1:geocode-cache';

export function isAppleDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    /Mac/.test(platform) ||
    (platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function resolveMapsProvider(pref: MapsProvider): 'apple' | 'google' {
  if (pref === 'apple' || pref === 'google') return pref;
  return isAppleDevice() ? 'apple' : 'google';
}

export function getDirectionsUrl(
  point: LocationPoint,
  pref: MapsProvider = 'auto'
): string {
  const provider = resolveMapsProvider(pref);
  const query = point.address || point.name || '';
  const hasCoords = typeof point.lat === 'number' && typeof point.lng === 'number';

  if (provider === 'apple') {
    const params = new URLSearchParams();
    if (query) {
      params.set('daddr', query);
    } else if (hasCoords) {
      params.set('daddr', `${point.lat},${point.lng}`);
    }
    if (hasCoords) {
      params.set('ll', `${point.lat},${point.lng}`);
    }
    params.set('dirflg', 'd');
    return `https://maps.apple.com/?${params.toString()}`;
  }

  const params = new URLSearchParams({ api: '1' });
  params.set('destination', query || (hasCoords ? `${point.lat},${point.lng}` : ''));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function getMapSearchUrl(
  point: LocationPoint,
  pref: MapsProvider = 'auto'
): string {
  const provider = resolveMapsProvider(pref);
  const query = point.address || point.name || '';
  const hasCoords = typeof point.lat === 'number' && typeof point.lng === 'number';

  if (provider === 'apple') {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (hasCoords) params.set('ll', `${point.lat},${point.lng}`);
    return `https://maps.apple.com/?${params.toString()}`;
  }

  const params = new URLSearchParams({ api: '1' });
  params.set('query', query || (hasCoords ? `${point.lat},${point.lng}` : ''));
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

interface CachedCoords {
  lat: number;
  lng: number;
}

function readGeocodeCache(): Record<string, CachedCoords> {
  try {
    const raw = localStorage.getItem(GEOCODE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CachedCoords>) : {};
  } catch {
    return {};
  }
}

function writeGeocodeCache(cache: Record<string, CachedCoords>): void {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore quota errors
  }
}

export async function geocodeAddress(
  query: string
): Promise<{ lat: number; lng: number } | null> {
  const normalized = query.trim();
  if (!normalized) return null;

  // Instant built-in airport resolution for IATA codes like "PDX", "ORD Airport", "London Heathrow (LHR)"
  const codeMatch =
    normalized.match(/^\s*([A-Z]{3})(?:\s+Airport)?\s*$/i) ||
    normalized.match(/\(\s*([A-Z]{3})\s*\)/);
  if (codeMatch?.[1]) {
    const hub = findAirportByCode(codeMatch[1]);
    if (hub) return { lat: hub.lat, lng: hub.lng };
  }

  const cacheKey = normalized.toLowerCase();
  const cache = readGeocodeCache();
  if (cache[cacheKey]) {
    return cache[cacheKey];
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', normalized);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');

    const res = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;

    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    if (!Array.isArray(data) || data.length === 0) return null;

    const lat = Number(data[0].lat);
    const lng = Number(data[0].lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;

    cache[cacheKey] = { lat, lng };
    writeGeocodeCache(cache);
    return { lat, lng };
  } catch {
    return null;
  }
}
