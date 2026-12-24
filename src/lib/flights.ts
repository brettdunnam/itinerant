import type { ItineraryItem } from '../types';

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

export function extractFlightCodeFromItem(item: ItineraryItem): string | null {
  if (item.category !== 'flight') return null;
  const parsed = parseAirlineAndFlight(item.subtitle, item.carrier, item.routeNumber);
  return buildIataFlightCode(parsed.airline, parsed.flightNumber, parsed.airlineCode);
}

export function getFlightGoogleStatusUrl(flightCode: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`${flightCode} flight status`)}`;
}
