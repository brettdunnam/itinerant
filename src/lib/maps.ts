import type { LocationPoint, MapsProvider } from '../types';
import { AIRPORTS, findAirportByCode, RAIL_AND_BUS_HUBS } from '../data/transitHubs';

export interface PlaceSuggestion {
  key: string;
  code?: string;
  title: string;
  subtitle: string;
  address: string;
  lat: number;
  lng: number;
}

const GEOCODE_CACHE_KEY = 'itinerant:v1:geocode-cache';

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function resolveMapsProvider(pref: MapsProvider): 'apple' | 'google' {
  if (pref === 'apple') return 'apple';
  return 'google';
}

function getNativeDirectionsUrl(
  point: LocationPoint,
  provider: 'apple' | 'google'
): string | null {
  if (!isIOSDevice()) return null;
  const query = point.address || point.name || '';
  const hasCoords = typeof point.lat === 'number' && typeof point.lng === 'number';
  const dest = query || (hasCoords ? `${point.lat},${point.lng}` : '');
  if (!dest) return null;

  if (provider === 'google') {
    const params = new URLSearchParams();
    params.set('daddr', dest);
    params.set('directionsmode', 'driving');
    return `comgooglemaps://?${params.toString()}`;
  }

  const params = new URLSearchParams();
  params.set('daddr', dest);
  params.set('dirflg', 'd');
  return `maps://?${params.toString()}`;
}

function getNativeRouteBetweenUrl(
  from: LocationPoint,
  to: LocationPoint,
  mode: 'drive' | 'walk' | 'transit',
  provider: 'apple' | 'google'
): string | null {
  if (!isIOSDevice()) return null;
  const fromStr =
    from.address ||
    (from.lat != null && from.lng != null ? `${from.lat},${from.lng}` : from.name || '');
  const toStr =
    to.address ||
    (to.lat != null && to.lng != null ? `${to.lat},${to.lng}` : to.name || '');
  if (!toStr) return null;

  if (provider === 'google') {
    const params = new URLSearchParams();
    if (fromStr) params.set('saddr', fromStr);
    params.set('daddr', toStr);
    params.set(
      'directionsmode',
      mode === 'walk' ? 'walking' : mode === 'transit' ? 'transit' : 'driving'
    );
    return `comgooglemaps://?${params.toString()}`;
  }

  const params = new URLSearchParams();
  if (fromStr) params.set('saddr', fromStr);
  params.set('daddr', toStr);
  params.set('dirflg', mode === 'walk' ? 'w' : mode === 'transit' ? 'r' : 'd');
  return `maps://?${params.toString()}`;
}

function launchNativeWithFallback(nativeUrl: string, webUrl: string): void {
  const startedAt = Date.now();
  window.location.href = nativeUrl;
  window.setTimeout(() => {
    if (document.visibilityState === 'visible' && Date.now() - startedAt < 1800) {
      window.open(webUrl, '_blank', 'noopener,noreferrer');
    }
  }, 700);
}

export function openDirections(
  point: LocationPoint,
  pref: MapsProvider = 'google',
  event?: { preventDefault: () => void; stopPropagation: () => void }
): void {
  event?.stopPropagation();
  const provider = resolveMapsProvider(pref);
  const nativeUrl = getNativeDirectionsUrl(point, provider);
  if (nativeUrl) {
    event?.preventDefault();
    const webUrl = getDirectionsUrl(point, pref);
    launchNativeWithFallback(nativeUrl, webUrl);
  }
}

export function openRouteBetween(
  from: LocationPoint,
  to: LocationPoint,
  mode: 'drive' | 'walk' | 'transit' = 'drive',
  pref: MapsProvider = 'google',
  event?: { preventDefault: () => void; stopPropagation: () => void }
): void {
  event?.stopPropagation();
  const provider = resolveMapsProvider(pref);
  const nativeUrl = getNativeRouteBetweenUrl(from, to, mode, provider);
  if (nativeUrl) {
    event?.preventDefault();
    const webUrl = getRouteBetweenUrl(from, to, mode, pref);
    launchNativeWithFallback(nativeUrl, webUrl);
  }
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

export function getRouteBetweenUrl(
  from: LocationPoint,
  to: LocationPoint,
  mode: 'drive' | 'walk' | 'transit' = 'drive',
  pref: MapsProvider = 'auto'
): string {
  const provider = resolveMapsProvider(pref);
  const fromStr =
    from.address ||
    (from.lat != null && from.lng != null ? `${from.lat},${from.lng}` : from.name || '');
  const toStr =
    to.address ||
    (to.lat != null && to.lng != null ? `${to.lat},${to.lng}` : to.name || '');

  if (provider === 'apple') {
    const params = new URLSearchParams();
    if (fromStr) params.set('saddr', fromStr);
    if (toStr) params.set('daddr', toStr);
    params.set('dirflg', mode === 'walk' ? 'w' : mode === 'transit' ? 'r' : 'd');
    return `https://maps.apple.com/?${params.toString()}`;
  }

  const params = new URLSearchParams({ api: '1' });
  if (fromStr) params.set('origin', fromStr);
  if (toStr) params.set('destination', toStr);
  params.set(
    'travelmode',
    mode === 'walk' ? 'walking' : mode === 'transit' ? 'transit' : 'driving'
  );
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export interface TravelEstimate {
  miles: number;
  mode: 'walk' | 'drive';
  durationLabel: string;
  distanceLabel: string;
}

export function estimateTravelBetween(
  from: LocationPoint,
  to: LocationPoint
): TravelEstimate | null {
  if (
    typeof from.lat !== 'number' ||
    typeof from.lng !== 'number' ||
    typeof to.lat !== 'number' ||
    typeof to.lng !== 'number'
  ) {
    return null;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  const straightMiles = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  // Ignore virtually identical coordinates or intercontinental hops
  if (straightMiles < 0.08 || straightMiles > 800) return null;

  // Approximate road/walking distance from straight-line distance
  const roadMiles = straightMiles * 1.24;
  const isWalkable = roadMiles <= 1.2;

  const avgMph = isWalkable ? 3.0 : roadMiles < 8 ? 22 : roadMiles < 30 ? 38 : 56;
  const totalMinutes = Math.max(3, Math.round((roadMiles / avgMph) * 60));

  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const durationLabel =
    hrs === 0 ? `${mins} min` : mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
  const distanceLabel =
    roadMiles < 10 ? `${roadMiles.toFixed(1)} mi` : `${Math.round(roadMiles)} mi`;

  return {
    miles: roadMiles,
    mode: isWalkable ? 'walk' : 'drive',
    durationLabel,
    distanceLabel,
  };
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

export interface GeocodedPlace {
  lat: number;
  lng: number;
  address?: string;
}

async function queryPhotonSingle(
  query: string
): Promise<GeocodedPlace | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '1');
      url.searchParams.set('lang', 'en');

      const res = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 429 || res.status >= 500) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as { features?: PhotonFeature[] };
      const f = data.features?.[0];
      if (!f?.geometry?.coordinates) return null;
      const [lng, lat] = f.geometry.coordinates;
      const p = f.properties;
      const streetLine = [p?.housenumber, p?.street].filter(Boolean).join(' ').trim();
      const regionLine = [p?.city, p?.state, p?.postcode].filter(Boolean).join(', ').trim();
      const formatted = [
        p?.name && p.name !== streetLine ? p.name : '',
        streetLine,
        regionLine,
      ]
        .filter(Boolean)
        .join(', ');

      return { lat, lng, address: formatted || undefined };
    } catch {
      return null;
    }
  }
  return null;
}

export async function geocodeAddress(
  query: string,
  cityBias?: string
): Promise<GeocodedPlace | null> {
  const normalized = query.trim();
  if (!normalized) return null;

  // Instant built-in airport resolution for IATA codes like "PDX", "ORD Airport", "London Heathrow (LHR)"
  const codeMatch =
    normalized.match(/^\s*([A-Z]{3})(?:\s+Airport)?\s*$/i) ||
    normalized.match(/\(\s*([A-Z]{3})\s*\)/);
  if (codeMatch?.[1]) {
    const hub = findAirportByCode(codeMatch[1]);
    if (hub) return { lat: hub.lat, lng: hub.lng, address: hub.address };
  }

  const cityToken = cityBias?.split(',')[0]?.trim();
  const biasedQuery =
    cityBias &&
    cityToken &&
    !normalized.toLowerCase().includes(cityToken.toLowerCase())
      ? `${normalized}, ${cityBias}`
      : normalized;

  const cacheKey = biasedQuery.toLowerCase();
  const cache = readGeocodeCache();
  if (cache[cacheKey]) {
    return cache[cacheKey];
  }

  // 1. Photon POI + address search (fast, great for landmarks like "Apple Michigan Avenue, Chicago")
  const photonHit = await queryPhotonSingle(biasedQuery);
  if (photonHit) {
    cache[cacheKey] = { lat: photonHit.lat, lng: photonHit.lng };
    writeGeocodeCache(cache);
    return photonHit;
  }

  // 2. Nominatim fallback
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', biasedQuery);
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

export function searchLocalPlaces(query: string): PlaceSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const allHubs = [...AIRPORTS, ...RAIL_AND_BUS_HUBS];
  const scored: Array<{ s: PlaceSuggestion; score: number }> = [];

  for (const h of allHubs) {
    const code = (h.code || '').toLowerCase();
    const name = h.name.toLowerCase();
    const city = h.city.toLowerCase();
    const aliases = (h.aliases || []).map((a) => a.toLowerCase());

    let score = 0;
    if (code && code === q) score = 100;
    else if (code && code.startsWith(q)) score = 85;
    else if (aliases.some((a) => a === q || a.startsWith(q))) score = 80;
    else if (city === q || name.startsWith(q)) score = 75;
    else if (city.startsWith(q) || name.includes(q) || aliases.some((a) => a.includes(q))) {
      score = 55;
    }

    if (score > 0) {
      scored.push({
        score,
        s: {
          key: `local-${h.kind}-${h.code || h.name}`,
          code: h.code,
          title: h.name,
          subtitle: h.address,
          address: h.address,
          lat: h.lat,
          lng: h.lng,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.s.title.localeCompare(b.s.title));
  return scored.slice(0, 4).map((x) => x.s);
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    name?: string;
    housenumber?: string;
    street?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

export async function searchRemoteAddresses(
  query: string,
  signal?: AbortSignal,
  cityBias?: string
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const cityToken = cityBias?.split(',')[0]?.trim();
  const searchQuery =
    cityBias &&
    cityToken &&
    !q.toLowerCase().includes(cityToken.toLowerCase())
      ? `${q}, ${cityBias}`
      : q;

  const fetchPhoton = async (term: string): Promise<PhotonFeature[]> => {
    const url = new URL('https://photon.komoot.io/api/');
    url.searchParams.set('q', term);
    url.searchParams.set('limit', '6');
    url.searchParams.set('lang', 'en');
    const res = await fetch(url.toString(), {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    return data.features || [];
  };

  try {
    let features = await fetchPhoton(searchQuery);
    if (features.length === 0 && searchQuery !== q) {
      features = await fetchPhoton(q);
    }

    const results: PlaceSuggestion[] = [];
    const seen = new Set<string>();

    for (const f of features) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || !p) continue;
      const [lng, lat] = coords;

      const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
      const regionLine = [p.city, p.state, p.postcode].filter(Boolean).join(', ').trim();
      const fullAddress = [
        p.name && p.name !== streetLine ? p.name : '',
        streetLine,
        regionLine,
        p.country,
      ]
        .filter(Boolean)
        .join(', ');

      const title = p.name || streetLine || regionLine || q;
      const subtitle =
        (p.name && streetLine
          ? [streetLine, regionLine, p.country].filter(Boolean).join(', ')
          : [regionLine, p.country].filter(Boolean).join(', ')) || fullAddress;

      const dedupKey = `${title}|${subtitle}`.toLowerCase();
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      results.push({
        key: `photon-${p.osm_id || results.length}-${lat.toFixed(4)}`,
        title,
        subtitle,
        address: fullAddress || title,
        lat,
        lng,
      });
    }

    return results;
  } catch {
    return [];
  }
}
