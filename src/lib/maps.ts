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

function launchNativeIOSMaps(
  nativeUrl: string,
  appleFallbackUrl: string | null
): void {
  // Never call window.open(..., '_blank') inside an iOS standalone PWA — that leaves an
  // empty white SFSafariViewController ("Search or enter website name" + X) sitting over
  // Itinerant when the user switches back from Maps.
  if (!appleFallbackUrl || nativeUrl === appleFallbackUrl) {
    window.location.href = nativeUrl;
    return;
  }

  let leftApp = false;
  let timerId: number | null = null;

  const cleanup = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    document.removeEventListener('visibilitychange', markLeft);
    window.removeEventListener('pagehide', markLeft);
    window.removeEventListener('blur', markLeft);
  };

  const markLeft = () => {
    leftApp = true;
    cleanup();
  };

  document.addEventListener('visibilitychange', markLeft);
  window.addEventListener('pagehide', markLeft);
  window.addEventListener('blur', markLeft);

  window.location.href = nativeUrl;

  // Only if Google Maps is NOT installed on this iPhone (user stayed focused inside Itinerant
  // for 1.5s without leaving), fall back natively to Apple Maps (maps://) — still zero white sheet.
  timerId = window.setTimeout(() => {
    const stillHere =
      !leftApp &&
      document.visibilityState === 'visible' &&
      (typeof document.hasFocus !== 'function' || document.hasFocus());
    cleanup();
    if (stillHere) {
      window.location.href = appleFallbackUrl;
    }
  }, 1500);
}

export function openDirections(
  point: LocationPoint,
  pref: MapsProvider = 'google',
  event?: {
    preventDefault: () => void;
    stopPropagation: () => void;
    currentTarget?: unknown;
  }
): void {
  event?.stopPropagation();
  const provider = resolveMapsProvider(pref);
  const nativeUrl = getNativeDirectionsUrl(point, provider);
  if (nativeUrl) {
    event?.preventDefault();
    const appleFallback =
      provider === 'google' ? getNativeDirectionsUrl(point, 'apple') : null;
    launchNativeIOSMaps(nativeUrl, appleFallback);
    return;
  }
  // If triggered from a <button> (not an <a target="_blank">), open web maps explicitly
  const isAnchor =
    typeof HTMLAnchorElement !== 'undefined' &&
    event?.currentTarget instanceof HTMLAnchorElement;
  if (!isAnchor) {
    event?.preventDefault();
    window.open(getDirectionsUrl(point, pref), '_blank', 'noopener,noreferrer');
  }
}

export function openRouteBetween(
  from: LocationPoint,
  to: LocationPoint,
  mode: 'drive' | 'walk' | 'transit' = 'drive',
  pref: MapsProvider = 'google',
  event?: {
    preventDefault: () => void;
    stopPropagation: () => void;
    currentTarget?: unknown;
  }
): void {
  event?.stopPropagation();
  const provider = resolveMapsProvider(pref);
  const nativeUrl = getNativeRouteBetweenUrl(from, to, mode, provider);
  if (nativeUrl) {
    event?.preventDefault();
    const appleFallback =
      provider === 'google'
        ? getNativeRouteBetweenUrl(from, to, mode, 'apple')
        : null;
    launchNativeIOSMaps(nativeUrl, appleFallback);
    return;
  }
  const isAnchor =
    typeof HTMLAnchorElement !== 'undefined' &&
    event?.currentTarget instanceof HTMLAnchorElement;
  if (!isAnchor) {
    event?.preventDefault();
    window.open(
      getRouteBetweenUrl(from, to, mode, pref),
      '_blank',
      'noopener,noreferrer'
    );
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
  if (!cityBias) return normalized;
  // Never append multi-city trip destinations like "London & Zurich" — they break geocoding
  if (/[&/+]|\band\b/i.test(cityBias)) return normalized;
  const cityToken = cityBias.split(',')[0]?.trim();
  if (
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

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    osm_key?: string;
    osm_value?: string;
    city?: string;
    locality?: string;
    district?: string;
    county?: string;
    state?: string;
    country?: string;
    postcode?: string;
    street?: string;
  };
}

function cleanPhotonLabel(raw?: string): string {
  if (!raw) return '';
  const first = raw.split('/')[0]?.trim() || raw.trim();
  const map: Record<string, string> = {
    Schweiz: 'Switzerland',
    Suisse: 'Switzerland',
    Svizzera: 'Switzerland',
    Deutschland: 'Germany',
    Österreich: 'Austria',
    Italia: 'Italy',
    España: 'Spain',
    Nederland: 'Netherlands',
    België: 'Belgium',
    Belgique: 'Belgium',
    Česko: 'Czechia',
    Sverige: 'Sweden',
    Norge: 'Norway',
    Danmark: 'Denmark',
    Polska: 'Poland',
  };
  return map[first] || first;
}

function formatPhotonTransitKind(key?: string, value?: string): string {
  if (key === 'railway' && (value === 'station' || value === 'halt')) {
    return 'Train Station';
  }
  if (key === 'amenity' && value === 'bus_station') {
    return 'Bus Station';
  }
  if (key === 'highway' && value === 'bus_stop') {
    return 'Bus Stop';
  }
  if (key === 'public_transport') {
    return 'Transit Station';
  }
  return 'Station';
}

async function queryPhotonStations(
  query: string,
  osmTags: string[],
  signal?: AbortSignal,
  proximity?: { lat: number; lng: number }
): Promise<PlaceSuggestion[]> {
  try {
    const url = new URL('https://photon.komoot.io/api/');
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '10');
    if (proximity) {
      url.searchParams.set('lat', proximity.lat.toFixed(4));
      url.searchParams.set('lon', proximity.lng.toFixed(4));
    }
    for (const tag of osmTags) {
      url.searchParams.append('osm_tag', tag);
    }

    const res = await fetchWithTimeout(
      url.toString(),
      { signal, headers: { Accept: 'application/json' } },
      4000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = Array.isArray(data.features) ? data.features : [];

    const results: PlaceSuggestion[] = [];
    const seen = new Set<string>();

    for (const f of features) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || coords.length < 2 || !p?.name) continue;
      const [lng, lat] = coords;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      const title = p.name.trim();
      const city = cleanPhotonLabel(p.city || p.locality || p.district);
      const state = cleanPhotonLabel(p.state || p.county);
      const country = cleanPhotonLabel(p.country);
      const kindLabel = formatPhotonTransitKind(p.osm_key, p.osm_value);

      const locParts = Array.from(
        new Set([city, state, country].filter(Boolean))
      );
      const addrStr = [title, ...locParts].join(', ');
      const subtitle = locParts.length
        ? `${kindLabel} · ${locParts.join(', ')}`
        : kindLabel;

      // Collapse opposite-direction platforms of the same station within ~200m
      const dedupKey = `${title.toLowerCase()}|${lat.toFixed(2)}|${lng.toFixed(2)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      results.push({
        key: `photon-${results.length}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
        title,
        subtitle,
        address: addrStr,
        lat,
        lng,
      });
    }

    return results;
  } catch {
    return [];
  }
}

/**
 * Global regional & local transit station autocomplete (OpenStreetMap Photon + ArcGIS fallback).
 * Finds regional rail halts (e.g., Chur, Ilanz/Glion), bus/PostAuto stops (e.g., Vals, Post / Therme),
 * and major stations worldwide with optional geographic proximity biasing.
 */
export async function searchTransitStations(
  query: string,
  mode: 'train' | 'bus',
  signal?: AbortSignal,
  proximity?: { lat: number; lng: number }
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const primaryTags =
    mode === 'train'
      ? ['railway:station', 'railway:halt', 'public_transport:station']
      : [
          'amenity:bus_station',
          'highway:bus_stop',
          'public_transport:station',
          'railway:station',
        ];

  let hits = await queryPhotonStations(q, primaryTags, signal, proximity);

  // If a train query hits a car-free/bus-only village (like Vals) with < 2 rail hits,
  // automatically supplement with regional bus stations & stops
  if (mode === 'train' && hits.length < 2 && !signal?.aborted) {
    const busHits = await queryPhotonStations(
      q,
      ['amenity:bus_station', 'highway:bus_stop'],
      signal,
      proximity
    );
    const seen = new Set(hits.map((h) => h.title.toLowerCase()));
    for (const bh of busHits) {
      if (!seen.has(bh.title.toLowerCase())) {
        seen.add(bh.title.toLowerCase());
        hits.push(bh);
      }
    }
  }

  // Fallback to ArcGIS Train/Bus Station POI category if Photon returned nothing
  if (hits.length === 0 && !signal?.aborted) {
    try {
      const url = new URL(
        'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates'
      );
      url.searchParams.set('SingleLine', q);
      url.searchParams.set(
        'category',
        mode === 'train'
          ? 'Train Station,Metro Station,Transit Hub'
          : 'Bus Station,Transit Hub,Train Station'
      );
      url.searchParams.set('f', 'json');
      url.searchParams.set('maxLocations', '6');
      url.searchParams.set('outFields', 'PlaceName,Place_addr,Addr_type');
      const res = await fetchWithTimeout(
        url.toString(),
        { signal, headers: { Accept: 'application/json' } },
        4000
      );
      if (res.ok) {
        const data = (await res.json()) as { candidates?: ArcGisCandidate[] };
        const candidates = Array.isArray(data.candidates) ? data.candidates : [];
        hits = candidates
          .filter(
            (c) =>
              typeof c.location?.y === 'number' &&
              typeof c.location?.x === 'number' &&
              (c.score ?? 0) >= 75
          )
          .map((c, idx) => {
            const title = c.attributes?.PlaceName?.trim() || c.address?.trim() || q;
            const fullAddress = formatArcGisAddress(c) || title;
            return {
              key: `arcgis-station-${idx}-${c.location!.y!.toFixed(4)}`,
              title,
              subtitle: c.attributes?.Place_addr?.trim() || fullAddress,
              address: fullAddress,
              lat: c.location!.y!,
              lng: c.location!.x!,
            };
          });
      }
    } catch {
      // Ignore fallback error
    }
  }

  return hits.slice(0, 7);
}
