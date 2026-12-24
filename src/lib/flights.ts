import type { ItineraryItem } from '../types';

export const FLIGHT_LOOKUP_URL =
  'https://itinerant-email-inbound.itinerant-email-worker.workers.dev/flight-lookup';

export interface AirlineInfo {
  code: string;
  name: string;
  aliases?: string[];
}

export const AIRLINES: AirlineInfo[] = [
  // North America
  { code: 'AS', name: 'Alaska Airlines', aliases: ['Alaska'] },
  { code: 'DL', name: 'Delta Air Lines', aliases: ['Delta'] },
  { code: 'UA', name: 'United Airlines', aliases: ['United'] },
  { code: 'AA', name: 'American Airlines', aliases: ['American'] },
  { code: 'WN', name: 'Southwest Airlines', aliases: ['Southwest'] },
  { code: 'B6', name: 'JetBlue', aliases: ['JetBlue Airways'] },
  { code: 'HA', name: 'Hawaiian Airlines', aliases: ['Hawaiian'] },
  { code: 'NK', name: 'Spirit Airlines', aliases: ['Spirit'] },
  { code: 'F9', name: 'Frontier Airlines', aliases: ['Frontier'] },
  { code: 'SY', name: 'Sun Country Airlines', aliases: ['Sun Country'] },
  { code: 'AC', name: 'Air Canada' },
  { code: 'WS', name: 'WestJet' },
  { code: 'PD', name: 'Porter Airlines', aliases: ['Porter'] },
  { code: 'AM', name: 'Aeroméxico', aliases: ['Aeromexico'] },
  { code: 'Y4', name: 'Volaris' },

  // UK & Europe
  { code: 'BA', name: 'British Airways', aliases: ['British'] },
  { code: 'VS', name: 'Virgin Atlantic', aliases: ['Virgin'] },
  { code: 'EI', name: 'Aer Lingus' },
  { code: 'LX', name: 'SWISS', aliases: ['Swiss International Air Lines', 'Swiss Air'] },
  { code: 'LH', name: 'Lufthansa' },
  { code: 'AF', name: 'Air France' },
  { code: 'KL', name: 'KLM', aliases: ['KLM Royal Dutch Airlines'] },
  { code: 'IB', name: 'Iberia' },
  { code: 'TP', name: 'TAP Air Portugal', aliases: ['TAP'] },
  { code: 'AZ', name: 'ITA Airways', aliases: ['Alitalia'] },
  { code: 'OS', name: 'Austrian Airlines', aliases: ['Austrian'] },
  { code: 'SN', name: 'Brussels Airlines', aliases: ['Brussels'] },
  { code: 'SK', name: 'SAS', aliases: ['Scandinavian Airlines'] },
  { code: 'AY', name: 'Finnair' },
  { code: 'FI', name: 'Icelandair' },
  { code: 'DY', name: 'Norwegian' },
  { code: 'TK', name: 'Turkish Airlines', aliases: ['Turkish'] },
  { code: 'A3', name: 'Aegean Airlines', aliases: ['Aegean'] },
  { code: 'LO', name: 'LOT Polish Airlines', aliases: ['LOT'] },
  { code: 'U2', name: 'easyJet' },
  { code: 'FR', name: 'Ryanair' },
  { code: 'VY', name: 'Vueling' },
  { code: 'DE', name: 'Condor' },
  { code: 'EW', name: 'Eurowings' },

  // Asia, Middle East & Oceania
  { code: 'NH', name: 'ANA', aliases: ['All Nippon Airways'] },
  { code: 'JL', name: 'Japan Airlines', aliases: ['JAL'] },
  { code: 'KE', name: 'Korean Air', aliases: ['Korean'] },
  { code: 'OZ', name: 'Asiana Airlines', aliases: ['Asiana'] },
  { code: 'CX', name: 'Cathay Pacific', aliases: ['Cathay'] },
  { code: 'BR', name: 'EVA Air', aliases: ['EVA'] },
  { code: 'CI', name: 'China Airlines' },
  { code: 'JX', name: 'STARLUX Airlines', aliases: ['Starlux'] },
  { code: 'SQ', name: 'Singapore Airlines', aliases: ['Singapore'] },
  { code: 'TG', name: 'Thai Airways', aliases: ['Thai'] },
  { code: 'EK', name: 'Emirates' },
  { code: 'QR', name: 'Qatar Airways', aliases: ['Qatar'] },
  { code: 'EY', name: 'Etihad Airways', aliases: ['Etihad'] },
  { code: 'QF', name: 'Qantas' },
  { code: 'NZ', name: 'Air New Zealand' },
  { code: 'FJ', name: 'Fiji Airways', aliases: ['Fiji'] },
  { code: 'AI', name: 'Air India' },
  { code: 'LA', name: 'LATAM Airlines', aliases: ['LATAM'] },
  { code: 'AV', name: 'Avianca' },
  { code: 'CM', name: 'Copa Airlines', aliases: ['Copa'] },
];

export function findAirlineByCode(code: string): AirlineInfo | undefined {
  const clean = code.trim().toUpperCase();
  return AIRLINES.find((a) => a.code === clean);
}

export function searchAirlines(query: string): AirlineInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return AIRLINES.slice(0, 8);

  const scored: Array<{ airline: AirlineInfo; score: number }> = [];
  for (const airline of AIRLINES) {
    const code = airline.code.toLowerCase();
    const name = airline.name.toLowerCase();
    const aliases = (airline.aliases || []).map((a) => a.toLowerCase());

    let score = 0;
    if (code === q) score = 100;
    else if (name === q || aliases.includes(q)) score = 95;
    else if (code.startsWith(q)) score = 85;
    else if (name.startsWith(q) || aliases.some((a) => a.startsWith(q))) score = 75;
    else if (name.includes(q) || aliases.some((a) => a.includes(q))) score = 50;

    if (score > 0) scored.push({ airline, score });
  }

  scored.sort((a, b) => b.score - a.score || a.airline.name.localeCompare(b.airline.name));
  return scored.slice(0, 7).map((s) => s.airline);
}

/**
 * Parse airline & flight number from either structured fields or a combined subtitle
 * such as "Alaska Airlines 100", "AS3446", or "British Airways · Flight 48".
 */
export function parseAirlineAndFlight(
  subtitle?: string,
  carrier?: string,
  routeNumber?: string
): { airline: string; airlineCode: string; flightNumber: string } {
  if (carrier || routeNumber) {
    const numOnly = (routeNumber || '').replace(/^[A-Z0-9]{2}\s*/i, '').trim();
    const codeMatch =
      (routeNumber || '').match(/^([A-Z0-9]{2})\s*\d/i)?.[1]?.toUpperCase() ||
      AIRLINES.find(
        (a) =>
          a.name.toLowerCase() === (carrier || '').toLowerCase() ||
          a.code === (carrier || '').toUpperCase()
      )?.code ||
      '';
    return {
      airline: carrier || (codeMatch ? findAirlineByCode(codeMatch)?.name || codeMatch : ''),
      airlineCode: codeMatch,
      flightNumber: numOnly || (routeNumber || ''),
    };
  }

  const raw = (subtitle || '').trim();
  if (!raw) return { airline: '', airlineCode: '', flightNumber: '' };

  // Pattern 1: "AS3446" or "AS 100"
  const compact = raw.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])\s*-?\s*(\d{1,5})\b/i);
  if (compact) {
    const code = compact[1].toUpperCase();
    const hit = findAirlineByCode(code);
    return {
      airline: hit ? hit.name : code,
      airlineCode: code,
      flightNumber: compact[2],
    };
  }

  // Pattern 2: "Alaska Airlines · Flight 324" or "Alaska Airlines 100"
  const trailingNum = raw.match(/^(.+?)(?:\s*[·•-]\s*|\s+)(?:flight\s*)?#?(\d{1,5})$/i);
  if (trailingNum) {
    const rawName = trailingNum[1].trim();
    const num = trailingNum[2].trim();
    const matched = searchAirlines(rawName)[0];
    const exactish =
      matched &&
      (matched.name.toLowerCase() === rawName.toLowerCase() ||
        matched.code.toLowerCase() === rawName.toLowerCase() ||
        (matched.aliases || []).some((a) => a.toLowerCase() === rawName.toLowerCase()));
    return {
      airline: exactish ? matched.name : rawName,
      airlineCode: exactish ? matched.code : '',
      flightNumber: num,
    };
  }

  return { airline: raw, airlineCode: '', flightNumber: '' };
}

export function buildIataFlightCode(
  airlineInput: string,
  flightNumInput: string,
  explicitCode?: string
): string | null {
  const digits = flightNumInput.trim().replace(/^#/, '').replace(/^flight\s*/i, '').trim();
  if (!digits) return null;

  // If user typed "AS100" directly into flight #
  const direct = digits.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])\s*(\d{1,5})$/i);
  if (direct) return `${direct[1].toUpperCase()}${direct[2]}`;

  const cleanNum = digits.match(/\d{1,5}/)?.[0];
  if (!cleanNum) return null;

  let code = (explicitCode || '').trim().toUpperCase();
  if (!code && airlineInput.trim()) {
    const paren = airlineInput.match(/\(([A-Z0-9]{2})\)/i);
    if (paren) {
      code = paren[1].toUpperCase();
    } else if (/^([A-Z][A-Z0-9]|[0-9][A-Z])$/i.test(airlineInput.trim())) {
      code = airlineInput.trim().toUpperCase();
    } else {
      const hit = searchAirlines(airlineInput)[0];
      if (hit) code = hit.code;
    }
  }

  return code ? `${code}${cleanNum}` : null;
}

export interface FlightLookupData {
  flightNumber: string;
  airlineName?: string;
  airlineCode?: string;
  depCode?: string;
  depName?: string;
  depDate?: string;
  depTime?: string;
  depTerminal?: string;
  depGate?: string;
  arrCode?: string;
  arrName?: string;
  arrDate?: string;
  arrTime?: string;
  arrTerminal?: string;
  arrGate?: string;
  statusRaw?: string;
  liveStatusLabel?: string;
  liveStatusTone?: 'good' | 'warn' | 'alert' | 'neutral';
  delayMinutes?: number;
}

export interface FlightLookupResponse {
  ok: boolean;
  flight?: FlightLookupData;
  needsApiKey?: boolean;
  notPublishedYet?: boolean;
  error?: string;
}

const liveStatusCache = new Map<
  string,
  { fetchedAt: number; data: FlightLookupResponse }
>();
const CACHE_TTL_MS = 10 * 60 * 1000;

export async function lookupFlightSchedule(
  flightCode: string,
  date: string
): Promise<FlightLookupResponse> {
  const cleanCode = flightCode.replace(/\s+/g, '').toUpperCase();
  if (!cleanCode || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'Enter an airline, flight number, and date.' };
  }

  const cacheKey = `${cleanCode}:${date}`;
  const cached = liveStatusCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  try {
    const res = await fetch(FLIGHT_LOOKUP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flightNumber: cleanCode, date }),
    });
    const json = (await res.json()) as FlightLookupResponse;
    if (json.ok || json.needsApiKey) {
      liveStatusCache.set(cacheKey, { fetchedAt: Date.now(), data: json });
    }
    return json;
  } catch {
    return {
      ok: false,
      error: 'Could not reach flight lookup service — enter times manually below.',
    };
  }
}

export interface LiveFlightBadge {
  label: string;
  tone: 'good' | 'warn' | 'alert' | 'neutral';
  gate?: string;
  terminal?: string;
}

/**
 * Only return true when a flight is within [-4h, +24h] of right now.
 * Flights weeks or months away NEVER show live status badges.
 */
export function isWithinLiveFlightWindow(
  item: ItineraryItem,
  now: Date = new Date()
): boolean {
  if (item.category !== 'flight' || !item.date) return false;
  const [y, m, d] = item.date.split('-').map(Number);
  const [hh, mm] = (item.startTime || '12:00').split(':').map(Number);
  if (!y || !m || !d) return false;

  const depLocal = new Date(y, m - 1, d, hh || 0, mm || 0).getTime();
  const diffHours = (depLocal - now.getTime()) / (60 * 60 * 1000);
  if (diffHours >= -6 && diffHours <= 24) return true;

  if (item.endDate && item.endDate !== item.date) {
    const [ey, em, ed] = item.endDate.split('-').map(Number);
    const [eh, emin] = (item.endTime || '12:00').split(':').map(Number);
    const arrLocal = new Date(ey, em - 1, ed, eh || 0, emin || 0).getTime();
    const arrDiff = (arrLocal - now.getTime()) / (60 * 60 * 1000);
    if (arrDiff >= -4 && arrDiff <= 12) return true;
  }

  return false;
}

export function extractFlightCodeFromItem(item: ItineraryItem): string | null {
  if (item.category !== 'flight') return null;
  const parsed = parseAirlineAndFlight(item.subtitle, item.carrier, item.routeNumber);
  return buildIataFlightCode(parsed.airline, parsed.flightNumber, parsed.airlineCode);
}

export async function fetchLiveFlightBadge(
  item: ItineraryItem,
  now: Date = new Date()
): Promise<LiveFlightBadge | null> {
  if (!isWithinLiveFlightWindow(item, now)) return null;
  const code = extractFlightCodeFromItem(item);
  if (!code) return null;

  const res = await lookupFlightSchedule(code, item.date);
  if (!res.ok || !res.flight?.liveStatusLabel) return null;

  return {
    label: res.flight.liveStatusLabel,
    tone: res.flight.liveStatusTone || 'neutral',
    gate: res.flight.depGate,
    terminal: res.flight.depTerminal,
  };
}
