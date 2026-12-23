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
  address?: string;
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

const SPECIFIC_ARCGIS_TYPES = new Set([
  'POI',
  'PointAddress',
  'Subaddress',
  'StreetAddress',
  'StreetInt',
]);

interface ArcGisCandidate {
  address?: string;
  location?: { x?: number; y?: number };
  score?: number;
  attributes?: {
    PlaceName?: string;
    Place_addr?: string;
    Addr_type?: string;
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 4000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function formatArcGisAddress(c: ArcGisCandidate): string | undefined {
  const placeName = c.attributes?.PlaceName?.trim() || '';
  const placeAddr = c.attributes?.Place_addr?.trim() || '';
  if (placeName && placeAddr) {
    if (placeAddr.toLowerCase().startsWith(placeName.toLowerCase())) {
      return placeAddr;
    }
    return `${placeName}, ${placeAddr}`;
  }
  return placeAddr || c.address?.trim() || placeName || undefined;
}

async function queryArcGisCandidates(
  query: string,
  maxLocations = 4,
  timeoutMs = 4000,
  signal?: AbortSignal
): Promise<ArcGisCandidate[]> {
  try {
    const url = new URL(
      'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates'
    );
    url.searchParams.set('SingleLine', query);
    url.searchParams.set('f', 'json');
    url.searchParams.set('maxLocations', String(maxLocations));
    url.searchParams.set('outFields', 'PlaceName,Place_addr,Addr_type');

    const res = await fetchWithTimeout(
      url.toString(),
      { signal, headers: { Accept: 'application/json' } },
      timeoutMs
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { candidates?: ArcGisCandidate[] };
    return Array.isArray(data.candidates) ? data.candidates : [];
  } catch {
    return [];
  }
}

function pickBestArcGisHit(candidates: ArcGisCandidate[]): GeocodedPlace | null {
  if (candidates.length === 0) return null;

  const valid = candidates.filter(
    (c) =>
      typeof c.location?.y === 'number' &&
      typeof c.location?.x === 'number' &&
      !Number.isNaN(c.location.y) &&
      !Number.isNaN(c.location.x)
  );
  if (valid.length === 0) return null;

  // Prefer specific POI / street-level matches over generic StreetName or city Locality fallbacks
  const specific = valid.find(
    (c) =>
      SPECIFIC_ARCGIS_TYPES.has(c.attributes?.Addr_type || '') &&
      (c.score ?? 0) >= 75
  );
  if (specific?.location) {
    return {
      lat: specific.location.y!,
      lng: specific.location.x!,
      address: formatArcGisAddress(specific),
    };
  }

  const street = valid.find(
    (c) => c.attributes?.Addr_type === 'StreetName' && (c.score ?? 0) >= 85
  );
  if (street?.location) {
    return {
      lat: street.location.y!,
      lng: street.location.x!,
      address: formatArcGisAddress(street),
    };
  }

  return null;
}

function withCityBias(query: string, cityBias?: string): string {
  const normalized = query.trim();
  const cityToken = cityBias?.split(',')[0]?.trim();
  if (
    cityBias &&
    cityToken &&
    !normalized.toLowerCase().includes(cityToken.toLowerCase())
  ) {
    return `${normalized}, ${cityBias}`;
  }
  return normalized;
}

export async function geocodeAddress(
  query: string,
  cityBias?: string
): Promise<GeocodedPlace | null> {
  const normalized = query.trim();
  if (!normalized) return null;

  // 1. Instant built-in airport resolution for IATA codes like "PDX", "ORD Airport", "London Heathrow (LHR)"
  const codeMatch =
    normalized.match(/^\s*([A-Z]{3})(?:\s+Airport)?\s*$/i) ||
    normalized.match(/\(\s*([A-Z]{3})\s*\)/);
  if (codeMatch?.[1]) {
    const hub = findAirportByCode(codeMatch[1]);
    if (hub) return { lat: hub.lat, lng: hub.lng, address: hub.address };
  }

  const biasedQuery = withCityBias(normalized, cityBias);
  const cacheKey = biasedQuery.toLowerCase();
  const cache = readGeocodeCache();
  if (cache[cacheKey]) {
    return cache[cacheKey];
  }

  const saveHit = (hit: GeocodedPlace): GeocodedPlace => {
    const fresh = readGeocodeCache();
    fresh[cacheKey] = { lat: hit.lat, lng: hit.lng, address: hit.address };
    writeGeocodeCache(fresh);
    return hit;
  };

  // 2. Primary: ArcGIS World Geocoding Service (fast global CDN, ~150-300ms, strong POI & address coverage)
  const primaryCandidates = await queryArcGisCandidates(biasedQuery, 4, 4000);
  const arcgisHit = pickBestArcGisHit(primaryCandidates);
  if (arcgisHit) {
    return saveHit(arcgisHit);
  }

  // 2b. Compound venue fallback (e.g. "Nature Boardwalk and Pavilion" -> "Nature Boardwalk, Chicago, IL")
  const headVenue = normalized.split(/\s+(?:and|&|\+)\s+/i)[0]?.trim();
  if (headVenue && headVenue.length >= 4 && headVenue !== normalized) {
    const clauseCandidates = await queryArcGisCandidates(
      withCityBias(headVenue, cityBias),
      3,
      3500
    );
    const clauseHit = pickBestArcGisHit(clauseCandidates);
    if (clauseHit) {
      return saveHit(clauseHit);
    }
  }

  // 3. Fast Nominatim fallback (3.5s hard timeout so nothing can ever stall)
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', biasedQuery);
    url.searchParams.set('format', 'json');
    url.searchParams.set('limit', '1');

    const res = await fetchWithTimeout(
      url.toString(),
      { headers: { Accept: 'application/json' } },
      3500
    );
    if (!res.ok) return null;

    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    if (!Array.isArray(data) || data.length === 0) return null;

    const lat = Number(data[0].lat);
    const lng = Number(data[0].lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;

    return saveHit({ lat, lng });
  } catch {
    return null;
  }
}

/**
 * Resolve a deduplicated list of place queries in parallel (default 6 concurrent)
 * so 20 unique places finish in ~0.8–1.5s total instead of sequential stalls.
 */
export async function geocodeBatch(
  queries: string[],
  cityBias?: string,
  onProgress?: (done: number, total: number, hitCount: number) => void,
  concurrency = 6
): Promise<Map<string, GeocodedPlace>> {
  const unique = Array.from(
    new Set(queries.map((q) => q.trim()).filter(Boolean))
  );
  const results = new Map<string, GeocodedPlace>();
  const total = unique.length;
  if (total === 0) return results;

  let cursor = 0;
  let done = 0;
  let hits = 0;

  const worker = async () => {
    while (cursor < total) {
      const idx = cursor++;
      const q = unique[idx];
      const hit = await geocodeAddress(q, cityBias);
      if (hit) {
        results.set(q, hit);
        hits += 1;
      }
      done += 1;
      onProgress?.(done, total, hits);
    }
  };

  const workerCount = Math.min(concurrency, total);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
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

export async function searchRemoteAddresses(
  query: string,
  signal?: AbortSignal,
  cityBias?: string
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const searchQuery = withCityBias(q, cityBias);

  try {
    let candidates = await queryArcGisCandidates(searchQuery, 6, 4000, signal);
    if (candidates.length === 0 && searchQuery !== q) {
      candidates = await queryArcGisCandidates(q, 6, 4000, signal);
    }

    const results: PlaceSuggestion[] = [];
    const seen = new Set<string>();

    for (const c of candidates) {
      if (
        typeof c.location?.y !== 'number' ||
        typeof c.location?.x !== 'number' ||
        (c.score ?? 0) < 70
      ) {
        continue;
      }
      const lat = c.location.y;
      const lng = c.location.x;
      const placeName = c.attributes?.PlaceName?.trim() || '';
      const placeAddr = c.attributes?.Place_addr?.trim() || '';
      const title = placeName || c.address?.trim() || q;
      const subtitle =
        placeAddr && placeAddr.toLowerCase() !== title.toLowerCase()
          ? placeAddr
          : c.address?.trim() || title;
      const fullAddress = formatArcGisAddress(c) || title;

      const dedupKey = `${title}|${subtitle}`.toLowerCase();
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      results.push({
        key: `arcgis-${results.length}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        title,
        subtitle,
        address: fullAddress,
        lat,
        lng,
      });
    }

    return results;
  } catch {
    return [];
  }
}
