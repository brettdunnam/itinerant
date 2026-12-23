import type { ItemCategory, ItineraryItem } from '../types';
import { createId } from './dates';

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const AIRLINES = [
  'Delta', 'United', 'American Airlines', 'Southwest', 'JetBlue', 'Alaska Airlines',
  'British Airways', 'Air France', 'Lufthansa', 'KLM', 'ANA', 'All Nippon',
  'Japan Airlines', 'JAL', 'Emirates', 'Qatar Airways', 'Singapore Airlines',
  'Qantas', 'Air Canada', 'Swiss', 'Iberia', 'TAP Air Portugal', 'Virgin Atlantic',
  'Ryanair', 'EasyJet', 'Turkish Airlines', 'Korean Air', 'Cathay Pacific',
];

const TRAIN_OPERATORS = [
  'Shinkansen', 'Nozomi', 'Hikari', 'JR Central', 'JR East', 'JR West',
  'Amtrak', 'Acela', 'Eurostar', 'TGV', 'SNCF', 'ICE', 'Deutsche Bahn',
  'Trenitalia', 'Frecciarossa', 'Italo', 'Renfe', 'AVE', 'Thalys', 'SBB',
  'OBB', 'Railjet', 'CP Comboios', 'LNER', 'Avanti',
];

const BUS_OPERATORS = [
  'FlixBus', 'Greyhound', 'Megabus', 'National Express', 'ALSA',
  'Rede Expressos', 'BlaBlaCar Bus', 'Peter Pan', 'Willer Express', 'Airport Limousine',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseTimeString(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.))?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  const meridiem = m[3]?.toLowerCase().replace(/\./g, '');

  if (minute > 59) return null;
  if (meridiem) {
    if (hour > 12 || hour < 1) return null;
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return `${pad2(hour)}:${pad2(minute)}`;
}

function extractAllTimes(text: string): string[] {
  const regex = /\b(\d{1,2}:\d{2}(?:\s*(?:am|pm|a\.m\.|p\.m\.))?)\b/gi;
  const times: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const parsed = parseTimeString(match[1]);
    if (parsed) times.push(parsed);
  }
  return times;
}

function extractAllDates(text: string, fallbackDate: string): string[] {
  const fallbackYear = parseInt(fallbackDate.slice(0, 4), 10) || new Date().getFullYear();
  const hits: Array<{ index: number; iso: string }> = [];

  for (const m of text.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g)) {
    hits.push({
      index: m.index ?? 0,
      iso: `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`,
    });
  }

  const mdyRegex =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(mdyRegex)) {
    const month = MONTHS[m[1].toLowerCase().replace(/\.$/, '')];
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      hits.push({
        index: m.index ?? 0,
        iso: `${year}-${pad2(month)}-${pad2(day)}`,
      });
    }
  }

  const dmyRegex =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(dmyRegex)) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase().replace(/\.$/, '')];
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      hits.push({
        index: m.index ?? 0,
        iso: `${year}-${pad2(month)}-${pad2(day)}`,
      });
    }
  }

  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|\d{2})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const month = a <= 12 ? a : b;
    const day = a <= 12 ? b : a;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      hits.push({
        index: m.index ?? 0,
        iso: `${y}-${pad2(month)}-${pad2(day)}`,
      });
    }
  }

  hits.sort((a, b) => a.index - b.index);
  const unique: string[] = [];
  for (const h of hits) {
    if (unique[unique.length - 1] !== h.iso) unique.push(h.iso);
  }
  return unique;
}

function extractDate(text: string, fallbackDate: string): string {
  return extractAllDates(text, fallbackDate)[0] || fallbackDate;
}

function includesTerm(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
}

function detectCategory(text: string): ItemCategory {
  // Explicit transit checks first
  if (
    /\b(flight|boarding pass|gate\s+[a-z]?\d+|terminal\s+\d|airlines?|airways)\b/i.test(text) ||
    AIRLINES.some((a) => includesTerm(text, a)) ||
    /\b[A-Z]{3}\s*(?:→|->|to|-)\s*[A-Z]{3}\b/.test(text)
  ) {
    return 'flight';
  }

  if (
    /\b(train|rail|station|platform\s+\d+|coach\s+\d+|car\s+\d+|shinkansen|amtrak|eurostar|tgv|nozomi)\b/i.test(
      text
    ) ||
    TRAIN_OPERATORS.some((t) => includesTerm(text, t))
  ) {
    return 'train';
  }

  if (
    /\b(bus|buses|bus terminal|coach station|flixbus|greyhound|megabus|shuttle)\b/i.test(text) ||
    BUS_OPERATORS.some((b) => includesTerm(text, b))
  ) {
    return 'bus';
  }

  if (
    /\b(car rental|rental car|hertz|avis|enterprise|national car|alamo|budget car|sixt|turo|dollar rent|thrifty|pick-?up location|drop-?off location)\b/i.test(
      text
    )
  ) {
    return 'car';
  }

  if (
    /\b(check-?in|check-?out|hotel|ryokan|airbnb|vrbo|hostel|resort|suite|nights? stay|lodging|room type)\b/i.test(
      text
    )
  ) {
    return 'stay';
  }

  if (
    /\b(museum|gallery|exhibition|timed entry|general admission|admission ticket|ticket #|concert|opera|theater|theatre|observatory|guided tour|castle|palace|cathedral)\b/i.test(
      text
    )
  ) {
    return 'ticket';
  }

  if (
    /\b(table for|party of|dinner|lunch|breakfast|brunch|restaurant|bistro|trattoria|izakaya|cafe|resy|opentable|tock|reservation at)\b/i.test(
      text
    )
  ) {
    return 'dining';
  }

  return 'activity';
}

function extractConfirmationCode(text: string): string | undefined {
  const patterns = [
    /(?:confirmation|booking\s*(?:ref(?:erence)?|code|id|#)|record\s*locator|pnr|reservation\s*(?:#|number|code|id)|order\s*(?:#|number|id)|ticket\s*(?:#|code|id))\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,16})\b/i,
    /\bref(?:\.|erence)?\s*[:#]\s*([A-Z0-9]{5,12})\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return undefined;
}

function extractSeat(text: string): string | undefined {
  const m = text.match(/\b(?:seat(?:s)?)\s*[:#]?\s*([0-9]{1,3}[A-K](?:\s*,\s*[0-9]{1,3}[A-K])*|[A-Z]?\d{1,3})\b/i);
  return m?.[1]?.toUpperCase();
}

function extractGateOrPlatform(text: string): string | undefined {
  const parts: string[] = [];
  const terminal = text.match(/\b(terminal\s+[A-Z0-9]+)\b/i);
  const gate = text.match(/\b(gate\s+[A-Z]?\d+[A-Z]?)\b/i);
  const platform = text.match(/\b((?:platform|track)\s+[A-Z]?\d+[A-Z]?)\b/i);
  const car = text.match(/\b((?:car|coach)\s+\d+)\b/i);

  if (terminal) parts.push(terminal[1].replace(/\s+/g, ' '));
  if (gate) parts.push(gate[1].replace(/\s+/g, ' '));
  if (platform) parts.push(platform[1].replace(/\s+/g, ' '));
  if (car) parts.push(car[1].replace(/\s+/g, ' '));

  if (parts.length === 0) return undefined;
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' · ');
}

function extractAddress(text: string): string | undefined {
  // Explicit Address / Location / Venue label
  const labeled = text.match(
    /(?:address|location|venue|meeting\s*point|departure\s*station|station)\s*:\s*([^\n\r]+)/i
  );
  if (labeled?.[1]) {
    return labeled[1].trim();
  }

  // Street line heuristic
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (
      /\d+\s+[\w\s.-]+\b(st(?:reet)?|ave(?:nue)?|rd|road|blvd|boulevard|ln|lane|dr|drive|way|pl|place|sq|square|rua|avenida|rue|platz|strasse|chome|dori)\b/i.test(
        line
      )
    ) {
      return line.replace(/^(?:address|location)\s*[:-]\s*/i, '').trim();
    }
  }
  return undefined;
}

function extractCarrierAndRoute(
  text: string,
  category: ItemCategory
): { carrier?: string; routeNumber?: string } {
  if (category === 'flight') {
    const carrier = AIRLINES.find((a) => includesTerm(text, a));
    const flightNo = text.match(/\b(?:flight\s*#?\s*)?([A-Z]{2})\s?(\d{1,4})\b/);
    const routeNumber = flightNo ? `${flightNo[1]} ${flightNo[2]}` : undefined;
    return { carrier, routeNumber };
  }

  if (category === 'train') {
    const carrier = TRAIN_OPERATORS.find((t) => includesTerm(text, t));
    const trainNo = text.match(/\b((?:Nozomi|Hikari|Eurostar|TGV|ICE|Amtrak|Train|Acela)\s*#?\s*\d{1,4})\b/i);
    return { carrier, routeNumber: trainNo?.[1]?.replace(/\s+/g, ' ') };
  }

  if (category === 'bus') {
    const carrier = BUS_OPERATORS.find((b) => includesTerm(text, b));
    const busNo = text.match(/\b((?:Bus|Line|Route|Coach)\s*#?\s*[A-Z0-9]{1,5})\b/i);
    return { carrier, routeNumber: busNo?.[1]?.replace(/\s+/g, ' ') };
  }

  return {};
}

function extractTitle(
  text: string,
  category: ItemCategory,
  carrier?: string,
  routeNumber?: string
): { title: string; origin?: string; destination?: string } {
  // Airport route e.g. JFK -> HND or SFO to NRT
  const iataRoute = text.match(/\b([A-Z]{3})\s*(?:→|->|–|-|to)\s*([A-Z]{3})\b/);
  if (category === 'flight' && iataRoute) {
    const title = `${iataRoute[1]} → ${iataRoute[2]}`;
    return { title, origin: `${iataRoute[1]} Airport`, destination: `${iataRoute[2]} Airport` };
  }

  // From X to Y (stay on same line or explicit Arrival line)
  const fromTo = text.match(
    /(?:from|depart(?:ing|ure)?)\s*[:]?[ \t]*([A-Za-z0-9 .,''-]{3,42}?)[ \t]*(?:→|->|\bto\b|\r?\n[ \t]*arriv(?:e|al|ing)\s*[:]?[ \t]*)([A-Za-z0-9 .,''-]{3,42})/i
  );
  if ((category === 'train' || category === 'bus' || category === 'flight') && fromTo) {
    const orig = fromTo[1].trim().replace(/[.,]+$/, '');
    const dest = fromTo[2].trim().replace(/[.,]+$/, '');
    return { title: `${orig} → ${dest}`, origin: orig, destination: dest };
  }

  // Named hotel / restaurant / museum line
  const labeledName = text.match(
    /(?:hotel|property|stay|restaurant|venue|museum|exhibition|event|attraction)\s*:\s*([^\n\r]+)/i
  );
  if (labeledName?.[1]) {
    return { title: labeledName[1].trim() };
  }

  // First meaningful non-generic line (strip leading time ranges like "2:00pm - 2:55pm ")
  const lines = text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(
          /^\s*\d{1,2}:\d{2}\s*(?:am|pm|a\.m\.|p\.m\.)?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}\s*(?:am|pm|a\.m\.|p\.m\.)?)?\s*[|·•-]?\s*/i,
          ''
        )
        .trim()
    )
    .filter(
      (l) =>
        l.length >= 3 &&
        !/^(subject|from|to|date|confirmation|booking|order|thank you|your booking|hi |hello |dear |day\s+\d+\b)/i.test(
          l
        )
    );

  if (lines[0]) {
    const clean = lines[0].replace(/^#+\s*/, '').slice(0, 72);
    return { title: clean };
  }

  if (carrier || routeNumber) {
    return { title: [carrier, routeNumber].filter(Boolean).join(' ') };
  }

  const fallbacks: Record<ItemCategory, string> = {
    flight: 'Flight',
    train: 'Train',
    bus: 'Bus',
    car: 'Drive / Car Rental',
    stay: 'Hotel Check-in',
    dining: 'Dining Reservation',
    ticket: 'Museum / Ticket',
    activity: 'Scheduled Stop',
  };
  return { title: fallbacks[category] };
}

function parseSingleBlock(block: string, fallbackDate: string): ItineraryItem {
  const category = detectCategory(block);
  const allDates = extractAllDates(block, fallbackDate);
  const date = allDates[0] || extractDate(block, fallbackDate);
  const supportsEndDate =
    category === 'stay' ||
    category === 'car' ||
    category === 'flight' ||
    category === 'train' ||
    category === 'bus';
  const endDate =
    supportsEndDate && allDates.length >= 2 && allDates[1] > date
      ? allDates[1]
      : undefined;

  const times = extractAllTimes(block);
  const startTime = times[0] || (category === 'stay' ? '15:00' : '10:00');
  const endTime =
    times.length >= 2 && times[1] !== times[0]
      ? times[1]
      : category === 'stay' && endDate
        ? '11:00'
        : undefined;

  const { carrier, routeNumber } = extractCarrierAndRoute(block, category);
  const { title, origin, destination } = extractTitle(block, category, carrier, routeNumber);
  const confirmationCode = extractConfirmationCode(block);
  const seat = extractSeat(block);
  const gateOrPlatform = extractGateOrPlatform(block);
  const address = extractAddress(block);

  const subtitleParts = [carrier, routeNumber].filter(Boolean);
  const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined;

  const locationAddress = address || origin;
  const location = locationAddress
    ? { name: origin || title, address: locationAddress }
    : undefined;

  const arrivalLocation = destination
    ? { name: destination, address: destination }
    : undefined;

  const partyMatch = block.match(/\b((?:table for|party of)\s+\d+(?:\s+guests?)?)\b/i);
  const notes = partyMatch ? partyMatch[1] : undefined;

  return {
    id: createId('item'),
    date,
    endDate,
    startTime,
    endTime,
    category,
    title,
    subtitle,
    location,
    arrivalLocation,
    confirmationCode,
    carrier,
    routeNumber,
    seat,
    gateOrPlatform,
    notes,
  };
}

export function parseConfirmationText(
  rawText: string,
  fallbackDate: string
): ItineraryItem[] {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  // Split multi-booking pastes separated by explicit dividers (--- or ===)
  const blocks = cleaned
    .split(/\n\s*(?:---+|\*\*\*+|===+)\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block) => parseSingleBlock(block, fallbackDate));
}

export const SAMPLE_CONFIRMATIONS: { label: string; text: string }[] = [
  {
    label: 'Flight',
    text: `Japan Airlines Flight JL 005
JFK -> HND
Date: Oct 12, 2026
Departs 13:20 · Arrives 16:35
Terminal 8 · Gate 12
Seat 14A
Confirmation #J7K9PQ
Address: John F. Kennedy International Airport, Queens, NY`,
  },
  {
    label: 'Train',
    text: `JR Central Shinkansen Nozomi 27
From Tokyo Station to Kyoto Station
Date: Oct 13, 2026
09:12 - 11:25
Platform 16 · Car 7 · Seat 8E
Booking Ref: SHK4821
Address: Tokyo Station, 1-9-1 Marunouchi, Chiyoda-ku, Tokyo`,
  },
  {
    label: 'Museum Ticket',
    text: `Museum: Mori Art Museum — Timed Entry
Date: Oct 14, 2026
14:00 - 16:00
Order #MAM-90421
Address: 6-10-1 Roppongi, Minato-ku, Tokyo 106-6150, Japan`,
  },
  {
    label: 'Dinner Reservation',
    text: `Restaurant: Monk Kyoto
Table for 2 guests
Date: Oct 13, 2026 at 7:30 PM
Confirmation #MNK204
Address: 147 Jodoji Shimominamidacho, Sakyo Ward, Kyoto, Japan`,
  },
];
