import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

type ItemCategory =
  | "flight"
  | "train"
  | "bus"
  | "stay"
  | "dining"
  | "ticket"
  | "activity";

interface LocationPoint {
  name?: string;
  address: string;
  lat?: number;
  lng?: number;
}

interface ItineraryItem {
  id: string;
  date: string;
  startTime: string;
  endTime?: string;
  category: ItemCategory;
  title: string;
  subtitle?: string;
  location?: LocationPoint;
  arrivalLocation?: LocationPoint;
  confirmationCode?: string;
  carrier?: string;
  routeNumber?: string;
  seat?: string;
  gateOrPlatform?: string;
  notes?: string;
}

interface InboundPayload {
  from: string;
  to: string;
  subject?: string;
  text?: string;
  html?: string;
  ics?: string[];
}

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
  "Alaska Airlines", "Alaska", "Delta", "United", "American Airlines",
  "Southwest", "JetBlue", "British Airways", "Air France", "Lufthansa",
  "KLM", "ANA", "All Nippon", "Japan Airlines", "JAL", "Emirates",
  "Qatar Airways", "Singapore Airlines", "Qantas", "Air Canada", "Swiss",
  "Iberia", "TAP Air Portugal", "Virgin Atlantic", "Ryanair", "EasyJet",
  "Turkish Airlines", "Korean Air", "Cathay Pacific", "Hawaiian Airlines",
];

const TRAIN_OPERATORS = [
  "Shinkansen", "Nozomi", "Hikari", "JR Central", "JR East", "JR West",
  "Amtrak", "Acela", "Eurostar", "TGV", "SNCF", "ICE", "Deutsche Bahn",
  "Trenitalia", "Frecciarossa", "Italo", "Renfe", "AVE", "Thalys", "SBB",
  "OBB", "Railjet", "CP Comboios", "LNER", "Avanti",
];

const BUS_OPERATORS = [
  "FlixBus", "Greyhound", "Megabus", "National Express", "ALSA",
  "Rede Expressos", "BlaBlaCar Bus", "Peter Pan", "Willer Express", "Airport Limousine",
];

const NON_AIRPORT_CODES = new Set([
  "THE", "AND", "FOR", "YOU", "ARE", "ALL", "OUT", "OUR", "NOT", "GET",
  "HAS", "CAN", "MAY", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN",
  "JAN", "FEB", "MAR", "APR", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV",
  "DEC", "EST", "PST", "CST", "MST", "PDT", "EDT", "CDT", "MDT", "UTC",
  "GMT", "USD", "EUR", "GBP", "JPY", "NON", "VIA", "AIR", "FLT", "PNR",
  "APP", "COM", "NET", "ORG", "FWD", "ADD", "NEW", "DAY", "ONE", "TWO",
  "AIA", "LLC", "INC", "TEL", "FAX", "WEB", "PDF", "ICS", "VIP", "TSA",
]);

const BAD_CONFIRMATION_WORDS = new Set([
  "LETTER", "EMAIL", "CODE", "NUMBER", "RECEIPT", "DETAILS", "BELOW",
  "ABOVE", "SUMMARY", "TICKET", "ITINERARY", "FLIGHT", "BOARDING",
  "PASS", "CHECK", "TERMS", "PLEASE", "THANK", "ALASKA", "DELTA",
  "UNITED", "AMERICAN", "MAIN", "BASIC", "CLASS", "SEAT", "TOTAL",
  "TRIP", "TRIPS", "VIEW", "CLICK", "HERE", "ONLINE", "STATUS",
]);

const AIRPORT_DIRECTORY: Record<string, LocationPoint> = {
  PDX: { name: "Portland International Airport (PDX)", address: "7000 NE Airport Way, Portland, OR 97218", lat: 45.5898, lng: -122.5951 },
  SEA: { name: "Seattle-Tacoma International Airport (SEA)", address: "17801 International Blvd, SeaTac, WA 98158", lat: 47.4502, lng: -122.3088 },
  ORD: { name: "Chicago O'Hare International Airport (ORD)", address: "10000 W Balmoral Ave, Chicago, IL 60666", lat: 41.9742, lng: -87.9073 },
  MDW: { name: "Chicago Midway International Airport (MDW)", address: "5700 S Cicero Ave, Chicago, IL 60638", lat: 41.7868, lng: -87.7522 },
  MKE: { name: "Milwaukee Mitchell International Airport (MKE)", address: "5300 S Howell Ave, Milwaukee, WI 53207", lat: 42.9472, lng: -87.8966 },
  SFO: { name: "San Francisco International Airport (SFO)", address: "San Francisco, CA 94128", lat: 37.6213, lng: -122.3790 },
  LAX: { name: "Los Angeles International Airport (LAX)", address: "1 World Way, Los Angeles, CA 90045", lat: 33.9416, lng: -118.4085 },
  SAN: { name: "San Diego International Airport (SAN)", address: "3225 N Harbor Dr, San Diego, CA 92101", lat: 32.7338, lng: -117.1933 },
  DEN: { name: "Denver International Airport (DEN)", address: "8500 Peña Blvd, Denver, CO 80249", lat: 39.8561, lng: -104.6737 },
  PHX: { name: "Phoenix Sky Harbor International Airport (PHX)", address: "3400 E Sky Harbor Blvd, Phoenix, AZ 85034", lat: 33.4373, lng: -112.0078 },
  LAS: { name: "Harry Reid International Airport (LAS)", address: "5757 Wayne Newton Blvd, Las Vegas, NV 89119", lat: 36.0840, lng: -115.1537 },
  SLC: { name: "Salt Lake City International Airport (SLC)", address: "3920 W Terminal Dr, Salt Lake City, UT 84122", lat: 40.7899, lng: -111.9791 },
  MSP: { name: "Minneapolis-Saint Paul International Airport (MSP)", address: "4300 Glumack Dr, St Paul, MN 55111", lat: 44.8848, lng: -93.2223 },
  DTW: { name: "Detroit Metropolitan Airport (DTW)", address: "11050 Rogell Dr, Detroit, MI 48242", lat: 42.2162, lng: -83.3554 },
  DFW: { name: "Dallas/Fort Worth International Airport (DFW)", address: "2400 Aviation Dr, DFW Airport, TX 75261", lat: 32.8998, lng: -97.0403 },
  IAH: { name: "George Bush Intercontinental Airport (IAH)", address: "2800 N Terminal Rd, Houston, TX 77032", lat: 29.9902, lng: -95.3368 },
  AUS: { name: "Austin-Bergstrom International Airport (AUS)", address: "3600 Presidential Blvd, Austin, TX 78719", lat: 30.1975, lng: -97.6664 },
  ATL: { name: "Hartsfield-Jackson Atlanta International Airport (ATL)", address: "6000 N Terminal Pkwy, Atlanta, GA 30320", lat: 33.6407, lng: -84.4277 },
  MIA: { name: "Miami International Airport (MIA)", address: "2100 NW 42nd Ave, Miami, FL 33142", lat: 25.7959, lng: -80.2870 },
  JFK: { name: "John F. Kennedy International Airport (JFK)", address: "Queens, NY 11430", lat: 40.6413, lng: -73.7781 },
  LGA: { name: "LaGuardia Airport (LGA)", address: "Queens, NY 11371", lat: 40.7769, lng: -73.8740 },
  EWR: { name: "Newark Liberty International Airport (EWR)", address: "3 Brewster Rd, Newark, NJ 07114", lat: 40.6895, lng: -74.1745 },
  BOS: { name: "Boston Logan International Airport (BOS)", address: "1 Harborside Dr, Boston, MA 02128", lat: 42.3656, lng: -71.0096 },
  DCA: { name: "Reagan National Airport (DCA)", address: "2401 Smith Blvd, Arlington, VA 22202", lat: 38.8512, lng: -77.0402 },
  IAD: { name: "Washington Dulles International Airport (IAD)", address: "1 Saarinen Cir, Dulles, VA 20166", lat: 38.9531, lng: -77.4565 },
  HNL: { name: "Honolulu International Airport (HNL)", address: "300 Rodgers Blvd, Honolulu, HI 96819", lat: 21.3187, lng: -157.9225 },
  LHR: { name: "London Heathrow Airport (LHR)", address: "Longford TW6, United Kingdom", lat: 51.4700, lng: -0.4543 },
  LGW: { name: "London Gatwick Airport (LGW)", address: "Horley, Gatwick RH6 0NP, United Kingdom", lat: 51.1537, lng: -0.1821 },
  LCY: { name: "London City Airport (LCY)", address: "Hartmann Rd, London E16 2PX, United Kingdom", lat: 51.5048, lng: 0.0495 },
  STN: { name: "London Stansted Airport (STN)", address: "Bassingbourn Rd, Stansted CM24 1QW, UK", lat: 51.8860, lng: 0.2389 },
  LTN: { name: "London Luton Airport (LTN)", address: "Airport Way, Luton LU2 9LY, United Kingdom", lat: 51.8747, lng: -0.3683 },
  ZRH: { name: "Zurich Airport (ZRH)", address: "8058 Kloten, Switzerland", lat: 47.4647, lng: 8.5492 },
  GVA: { name: "Geneva Airport (GVA)", address: "Route de l'Aéroport 21, 1215 Le Grand-Saconnex", lat: 46.2381, lng: 6.1089 },
  CDG: { name: "Paris Charles de Gaulle Airport (CDG)", address: "95700 Roissy-en-France, France", lat: 49.0097, lng: 2.5479 },
  AMS: { name: "Amsterdam Airport Schiphol (AMS)", address: "1118 CP Schiphol, Netherlands", lat: 52.3105, lng: 4.7683 },
  FRA: { name: "Frankfurt Airport (FRA)", address: "60549 Frankfurt am Main, Germany", lat: 50.0379, lng: 8.5622 },
  MUC: { name: "Munich Airport (MUC)", address: "85356 München, Germany", lat: 48.3537, lng: 11.7750 },
  LIS: { name: "Lisbon Humberto Delgado Airport (LIS)", address: "1700-111 Lisboa, Portugal", lat: 38.7742, lng: -9.1342 },
  FCO: { name: "Rome Fiumicino Airport (FCO)", address: "00054 Fiumicino, Italy", lat: 41.8003, lng: 12.2389 },
  HND: { name: "Tokyo Haneda Airport (HND)", address: "Hanedakuko, Ota City, Tokyo, Japan", lat: 35.5494, lng: 139.7798 },
  NRT: { name: "Tokyo Narita International Airport (NRT)", address: "Narita, Chiba 282-0004, Japan", lat: 35.7720, lng: 140.3929 },
  KIX: { name: "Kansai International Airport (KIX)", address: "Izumisano, Osaka, Japan", lat: 34.4347, lng: 135.2441 },
  YVR: { name: "Vancouver International Airport (YVR)", address: "Richmond, BC, Canada", lat: 49.1967, lng: -123.1815 },
  YYZ: { name: "Toronto Pearson International Airport (YYZ)", address: "Mississauga, ON, Canada", lat: 43.6777, lng: -79.6248 },
};

function airportLocation(code: string, fallbackName?: string): LocationPoint {
  const clean = code.trim().toUpperCase();
  if (AIRPORT_DIRECTORY[clean]) return { ...AIRPORT_DIRECTORY[clean] };
  return {
    name: fallbackName || `${clean} Airport`,
    address: `${fallbackName || clean} Airport`,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/td|\/th)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#8594;|&rarr;/gi, " → ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function extractBareEmail(header: string): string {
  const m = header.match(/<([^>]+)>/);
  return (m ? m[1] : header).trim().toLowerCase();
}

function extractInboundToken(toHeader: string): string | null {
  const bare = extractBareEmail(toHeader);
  const [local] = bare.split("@");
  if (!local) return null;
  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) {
    const tag = local.slice(plusIdx + 1).trim();
    return tag || null;
  }
  if (/^[a-z0-9]{8}$/.test(local)) {
    return local;
  }
  return null;
}

function parseTimeString(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.))?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  const meridiem = m[3]?.toLowerCase().replace(/\./g, "");
  if (minute > 59) return null;
  if (meridiem) {
    if (hour > 12 || hour < 1) return null;
    if (meridiem === "pm" && hour !== 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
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

interface ParsedDateHit {
  index: number;
  iso: string;
  explicitYear: boolean;
}

function extractAllDatesDetailed(text: string, fallbackYear: number): ParsedDateHit[] {
  const results: ParsedDateHit[] = [];

  for (const m of text.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g)) {
    results.push({
      index: m.index ?? 0,
      iso: `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`,
      explicitYear: true,
    });
  }

  const mdyRegex =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(mdyRegex)) {
    const month = MONTHS[m[1].toLowerCase().replace(/\.$/, "")];
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      results.push({
        index: m.index ?? 0,
        iso: `${year}-${pad2(month)}-${pad2(day)}`,
        explicitYear: Boolean(m[3]),
      });
    }
  }

  const dmyRegex =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(dmyRegex)) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase().replace(/\.$/, "")];
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      results.push({
        index: m.index ?? 0,
        iso: `${year}-${pad2(month)}-${pad2(day)}`,
        explicitYear: Boolean(m[3]),
      });
    }
  }

  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      results.push({
        index: m.index ?? 0,
        iso: `${year}-${pad2(month)}-${pad2(day)}`,
        explicitYear: true,
      });
    }
  }

  results.sort((a, b) => a.index - b.index);
  return results;
}

function extractConfirmationCode(text: string): string | undefined {
  const patterns = [
    /(?:confirmation\s*(?:code|number|#)|record\s*locator|booking\s*(?:ref(?:erence)?|code|#)|pnr)\s*[:#-]?\s*[\r\n\s]{0,24}([A-Z0-9]{5,8})\b/gi,
    /(?:reservation\s*(?:#|number|code)|order\s*(?:#|number))\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{4,14})\b/gi,
  ];

  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      const candidate = m[1]?.trim().toUpperCase();
      if (!candidate) continue;
      if (BAD_CONFIRMATION_WORDS.has(candidate)) continue;
      // Reject pure lowercase English words that got uppercased unless all-uppercase in source
      const rawToken = m[1];
      if (rawToken !== rawToken.toUpperCase() && !/\d/.test(rawToken)) continue;
      return candidate;
    }
  }
  return undefined;
}

function detectCategory(text: string): ItemCategory {
  const lower = text.toLowerCase();
  if (
    /\b(flight|boarding pass|gate\s+[a-z]?\d+|terminal\s+\d|airlines?|airways|confirmation code)\b/i.test(text) ||
    AIRLINES.some((a) => lower.includes(a.toLowerCase())) ||
    /\b[A-Z]{3}\s*(?:→|->|to)\s*[A-Z]{3}\b/.test(text)
  ) {
    return "flight";
  }
  if (
    /\b(train|rail|station|platform\s+\d+|coach\s+\d+|car\s+\d+|shinkansen|amtrak|eurostar|tgv|nozomi)\b/i.test(text) ||
    TRAIN_OPERATORS.some((t) => lower.includes(t.toLowerCase()))
  ) {
    return "train";
  }
  if (
    /\b(bus|bus terminal|coach station|flixbus|greyhound|megabus|shuttle)\b/i.test(text) ||
    BUS_OPERATORS.some((b) => lower.includes(b.toLowerCase()))
  ) {
    return "bus";
  }
  if (/\b(check-?in|check-?out|hotel|ryokan|airbnb|vrbo|hostel|resort|suite|nights? stay|lodging|room type)\b/i.test(text)) {
    return "stay";
  }
  if (/\b(museum|gallery|exhibition|timed entry|general admission|admission ticket|ticket #|concert|opera|theater|theatre|observatory|guided tour|castle|palace|cathedral)\b/i.test(text)) {
    return "ticket";
  }
  if (/\b(table for|party of|dinner|lunch|breakfast|brunch|restaurant|bistro|trattoria|izakaya|cafe|resy|opentable|tock|reservation at)\b/i.test(text)) {
    return "dining";
  }
  return "activity";
}

function parseIcsEvents(icsList: string[]): ItineraryItem[] {
  const items: ItineraryItem[] = [];
  for (const raw of icsList) {
    const unfolded = raw.replace(/\r?\n[ \t]/g, "");
    const eventBlocks = unfolded.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/gi) || [];
    for (const block of eventBlocks) {
      const getField = (name: string): string | undefined => {
        const m = block.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, "im"));
        return m?.[1]?.trim().replace(/\\n/g, " ").replace(/\\,/g, ",");
      };
      const summary = getField("SUMMARY");
      const dtStart = getField("DTSTART");
      const dtEnd = getField("DTEND");
      const locationStr = getField("LOCATION");
      const description = getField("DESCRIPTION");
      if (!summary || !dtStart) continue;

      const dateMatch = dtStart.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
      if (!dateMatch) continue;
      const date = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
      const startTime = dateMatch[4] && dateMatch[5] ? `${dateMatch[4]}:${dateMatch[5]}` : "10:00";

      let endTime: string | undefined;
      if (dtEnd) {
        const endMatch = dtEnd.match(/T(\d{2})(\d{2})/);
        if (endMatch) endTime = `${endMatch[1]}:${endMatch[2]}`;
      }

      const combined = `${summary}\n${locationStr || ""}\n${description || ""}`;
      const category = detectCategory(combined);
      const confirmationCode = extractConfirmationCode(combined);

      items.push({
        id: `item_${crypto.randomUUID().slice(0, 10)}`,
        date,
        startTime,
        endTime,
        category,
        title: summary.slice(0, 80),
        location: locationStr ? { name: summary.slice(0, 60), address: locationStr } : undefined,
        confirmationCode,
        notes: description ? description.slice(0, 240) : undefined,
      });
    }
  }
  return items;
}

function applyYearRollover(segments: Array<{ item: ItineraryItem; explicitYear: boolean }>): ItineraryItem[] {
  let prevDate = "";
  return segments.map(({ item, explicitYear }) => {
    let date = item.date;
    if (prevDate && !explicitYear && date < prevDate) {
      const prevYear = Number(prevDate.slice(0, 4));
      const rolled = `${prevYear + 1}${date.slice(4)}`;
      if (rolled >= prevDate) {
        date = rolled;
      }
    }
    prevDate = date;
    return { ...item, date };
  });
}

function extractFlightSegments(
  text: string,
  carrier: string | undefined,
  confirmationCode: string | undefined,
  fallbackYear: number
): ItineraryItem[] {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Strategy 1: Repeated airline flight-row blocks (e.g. "Alaska 324 ... Alaska 325", "Delta 124 ... Delta 125")
  // Strictly scan FORWARD from each flight header so Flight 2 NEVER bleeds into Flight 1's dates/times!
  const flightBlockRegex =
    /(?:^|\n)[ \t]*(?:Flight\s+#?|Alaska(?:\s+Airlines)?\s+|Delta\s+|United\s+|American\s+|Southwest\s+|JetBlue\s+|British\s+Airways\s+|AS\s+|DL\s+|UA\s+|AA\s+)(\d{2,4})\b/gi;
  const blockMatches = Array.from(text.matchAll(flightBlockRegex));

  if (blockMatches.length >= 1) {
    const rawSegments: Array<{ item: ItineraryItem; explicitYear: boolean }> = [];

    blockMatches.forEach((bm, idx) => {
      const startPos = bm.index ?? 0;
      const nextPos = blockMatches[idx + 1]?.index ?? Math.min(text.length, startPos + 900);
      const chunk = text.slice(startPos, nextPos);

      // Extract parenthesized IATA codes like "( PDX)" and "( ORD)" first!
      const parenCodes = Array.from(chunk.matchAll(/\(\s*([A-Z]{3})\s*\)/g))
        .map((x) => x[1])
        .filter((c) => c && !NON_AIRPORT_CODES.has(c));

      const fallbackCodes =
        parenCodes.length >= 2
          ? parenCodes
          : Array.from(chunk.matchAll(/\b([A-Z]{3})\b/g))
              .map((x) => x[1])
              .filter((c) => c && !NON_AIRPORT_CODES.has(c));

      const uniqueCodes: string[] = [];
      for (const c of fallbackCodes) {
        if (uniqueCodes[uniqueCodes.length - 1] !== c) uniqueCodes.push(c);
      }

      const dep = uniqueCodes[0];
      const dest = uniqueCodes[1];
      const dates = extractAllDatesDetailed(chunk, fallbackYear);
      const times = extractAllTimes(chunk);

      if (!dep || !dest) return;

      // Seat like "8F★" or "12F*" or "Seat 14A"
      const seatMatch =
        chunk.match(/\bseat(?:s)?\s*[:#]?\s*([1-9]\d?[A-K])\b/i) ||
        chunk.match(/(?:^|\n)[ \t]*([1-9]\d?[A-K])[★*]?[ \t]*(?:$|\n)/m);

      const routeNumber = `Flight ${bm[1]}`;
      const depLoc = airportLocation(dep);
      const destLoc = airportLocation(dest);

      rawSegments.push({
        explicitYear: dates[0]?.explicitYear ?? false,
        item: {
          id: `item_${crypto.randomUUID().slice(0, 10)}`,
          date: dates[0]?.iso || todayIso,
          startTime: times[0] || "09:00",
          endTime: times[1] && times[1] !== times[0] ? times[1] : undefined,
          category: "flight",
          title: `${dep} → ${dest}`,
          subtitle: [carrier, routeNumber].filter(Boolean).join(" · "),
          carrier,
          routeNumber,
          confirmationCode,
          seat: seatMatch?.[1]?.toUpperCase(),
          location: depLoc,
          arrivalLocation: destLoc,
        },
      });
    });

    if (rawSegments.length > 0) {
      return applyYearRollover(rawSegments);
    }
  }

  // Strategy 2: Explicit "SEA -> ORD" or "Seattle (SEA) to Chicago (ORD)" pairs
  const pairRegex =
    /(?:([A-Za-z][A-Za-z .'-]{1,28})\s*\(\s*([A-Z]{3})\s*\)|\b([A-Z]{3})\b)\s*(?:→|->|–|-|\bto\b)\s*(?:([A-Za-z][A-Za-z .'-]{1,28})\s*\(\s*([A-Z]{3})\s*\)|\b([A-Z]{3})\b)/g;

  const matches = Array.from(text.matchAll(pairRegex)).filter((m) => {
    const c1 = m[2] || m[3];
    const c2 = m[5] || m[6];
    return (
      c1 &&
      c2 &&
      c1 !== c2 &&
      !NON_AIRPORT_CODES.has(c1) &&
      !NON_AIRPORT_CODES.has(c2)
    );
  });

  if (matches.length > 0) {
    const rawSegments: Array<{ item: ItineraryItem; explicitYear: boolean }> = [];
    matches.forEach((m, idx) => {
      const depCode = (m[2] || m[3])!;
      const destCode = (m[5] || m[6])!;

      const startPos = m.index ?? 0;
      const nextMatchPos = matches[idx + 1]?.index ?? Math.min(text.length, startPos + 500);
      const windowText = text.slice(startPos, nextMatchPos);

      const dates = extractAllDatesDetailed(windowText, fallbackYear);
      const times = extractAllTimes(windowText);
      const fnMatch = windowText.match(/\b(?:flight\s*#?\s*)?([A-Z]{2}\s?\d{1,4})\b/);
      const seatMatch = windowText.match(/\b(?:seat(?:s)?)\s*[:#]?\s*([1-9]\d?[A-K])\b/i);

      const routeNumber = fnMatch?.[1]?.replace(/\s+/g, " ");
      const subtitle = [carrier, routeNumber].filter(Boolean).join(" · ") || undefined;

      rawSegments.push({
        explicitYear: dates[0]?.explicitYear ?? false,
        item: {
          id: `item_${crypto.randomUUID().slice(0, 10)}`,
          date: dates[0]?.iso || todayIso,
          startTime: times[0] || "09:00",
          endTime: times[1] && times[1] !== times[0] ? times[1] : undefined,
          category: "flight",
          title: `${depCode} → ${destCode}`,
          subtitle,
          carrier,
          routeNumber,
          confirmationCode,
          seat: seatMatch?.[1]?.toUpperCase(),
          location: airportLocation(depCode, m[1]?.trim()),
          arrivalLocation: airportLocation(destCode, m[4]?.trim()),
        },
      });
    });
    return applyYearRollover(rawSegments);
  }

  return [];
}

function parseEmailBody(subject: string, body: string): ItineraryItem[] {
  const combined = `${subject}\n${body}`.trim();
  if (!combined) return [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const fallbackYear = Number(todayIso.slice(0, 4));
  const category = detectCategory(combined);
  const lower = combined.toLowerCase();
  const confirmationCode = extractConfirmationCode(combined);

  if (category === "flight") {
    const carrier = AIRLINES.find((a) => lower.includes(a.toLowerCase()));
    const multiLegs = extractFlightSegments(combined, carrier, confirmationCode, fallbackYear);
    if (multiLegs.length > 0) {
      return multiLegs;
    }
  }

  const dates = extractAllDatesDetailed(combined, fallbackYear);
  const date = dates[0]?.iso || todayIso;
  const times = extractAllTimes(combined);
  const startTime = times[0] || (category === "stay" ? "15:00" : "10:00");
  const endTime = times.length >= 2 && times[1] !== times[0] ? times[1] : undefined;

  let carrier: string | undefined;
  let routeNumber: string | undefined;
  if (category === "flight") {
    carrier = AIRLINES.find((a) => lower.includes(a.toLowerCase()));
    const fn = combined.match(/\b(?:flight\s*#?\s*)?([A-Z]{2})\s?(\d{1,4})\b/);
    if (fn) routeNumber = `${fn[1]} ${fn[2]}`;
  } else if (category === "train") {
    carrier = TRAIN_OPERATORS.find((t) => lower.includes(t.toLowerCase()));
    const tn = combined.match(/\b((?:Nozomi|Hikari|Eurostar|TGV|ICE|Amtrak|Train|Acela)\s*#?\s*\d{1,4})\b/i);
    if (tn) routeNumber = tn[1].replace(/\s+/g, " ");
  } else if (category === "bus") {
    carrier = BUS_OPERATORS.find((b) => lower.includes(b.toLowerCase()));
  }

  let title = subject.replace(/^(?:fwd?|re)\s*:\s*/gi, "").trim();
  const iataRoute = combined.match(/\b([A-Z]{3})\s*(?:→|->|–|-|to)\s*([A-Z]{3})\b/);
  if (category === "flight" && iataRoute && !NON_AIRPORT_CODES.has(iataRoute[1]) && !NON_AIRPORT_CODES.has(iataRoute[2])) {
    title = `${iataRoute[1]} → ${iataRoute[2]}`;
  } else if (!title) {
    title = [carrier, routeNumber].filter(Boolean).join(" ") || "Imported Booking";
  }

  const seatMatch = combined.match(/\b(?:seat(?:s)?)\s*[:#]?\s*([1-9]\d?[A-K])\b/i);
  const addrMatch = combined.match(/(?:address|location|venue|station)\s*:\s*([^\n\r]+)/i);
  const subtitle = [carrier, routeNumber].filter(Boolean).join(" · ") || undefined;

  return [
    {
      id: `item_${crypto.randomUUID().slice(0, 10)}`,
      date,
      startTime,
      endTime,
      category,
      title: title.slice(0, 80),
      subtitle,
      carrier,
      routeNumber,
      confirmationCode,
      seat: seatMatch?.[1]?.toUpperCase(),
      location: addrMatch?.[1]
        ? { name: title.slice(0, 60), address: addrMatch[1].trim() }
        : undefined,
    },
  ];
}

async function geocodeAddress(query: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", "1");
    const res = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "ItinerantPWA/1.0 (https://itinerant.brettdunnam.app)",
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null;
    const lat = Number(data[0].lat);
    const lng = Number(data[0].lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey);

  const providedSecret = (req.headers.get("x-inbound-secret") || "").trim();
  const envSecret = (Deno.env.get("INBOUND_WEBHOOK_SECRET") || "").trim();
  const { data: dbSecretRow } = await supabase
    .from("inbound_webhook_secrets")
    .select("secret")
    .eq("key", "cloudflare_email_worker")
    .maybeSingle();
  const dbSecret = (dbSecretRow?.secret || "").trim();

  const authorized =
    (Boolean(dbSecret) && timingSafeEqual(providedSecret, dbSecret)) ||
    (Boolean(envSecret) && timingSafeEqual(providedSecret, envSecret));

  if (!authorized) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  let payload: InboundPayload;
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const token = extractInboundToken(payload.to || "");
  const senderEmail = extractBareEmail(payload.from || "");

  let userId: string | null = null;
  if (token) {
    const { data } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("inbound_token", token)
      .maybeSingle();
    if (data?.user_id) userId = data.user_id;
  }

  if (!userId && senderEmail) {
    const { data } = await supabase
      .from("profiles")
      .select("user_id")
      .ilike("email", senderEmail)
      .maybeSingle();
    if (data?.user_id) userId = data.user_id;
  }

  if (!userId) {
    return new Response(JSON.stringify({ status: "unmatched_user" }), {
      status: 202,
      headers: { "Content-Type": "application/json" },
    });
  }

  const subject = (payload.subject || "").trim();
  const textBody = (payload.text || "").trim() || stripHtml(payload.html || "");

  let parsedItems =
    Array.isArray(payload.ics) && payload.ics.length > 0
      ? parseIcsEvents(payload.ics)
      : [];

  if (parsedItems.length === 0) {
    parsedItems = parseEmailBody(subject, textBody);
  }

  for (const item of parsedItems.slice(0, 4)) {
    if (item.location?.address && item.location.lat === undefined) {
      const coords = await geocodeAddress(item.location.address);
      if (coords) {
        item.location = { ...item.location, lat: coords.lat, lng: coords.lng };
      }
    }
    if (item.arrivalLocation?.address && item.arrivalLocation.lat === undefined) {
      const coords = await geocodeAddress(item.arrivalLocation.address);
      if (coords) {
        item.arrivalLocation = { ...item.arrivalLocation, lat: coords.lat, lng: coords.lng };
      }
    }
  }

  const allDates = parsedItems.map((i) => i.date).filter(Boolean).sort();
  const firstDate = allDates[0] || new Date().toISOString().slice(0, 10);
  const lastDate = allDates[allDates.length - 1] || firstDate;

  const { data: userTrips } = await supabase
    .from("trips")
    .select("*")
    .eq("user_id", userId)
    .order("start_date", { ascending: true });

  const matchedTrip = (userTrips || []).find((t) => {
    const windowStart = addDaysIso(t.start_date, -2);
    const windowEnd = addDaysIso(t.end_date, 2);
    return firstDate <= windowEnd && lastDate >= windowStart;
  });

  let targetTripId: string;
  if (matchedTrip) {
    targetTripId = matchedTrip.id;
    const existingItems: ItineraryItem[] = Array.isArray(matchedTrip.items)
      ? matchedTrip.items
      : [];

    const freshItems = parsedItems.filter(
      (candidate) =>
        !existingItems.some(
          (ex) =>
            ex.date === candidate.date &&
            ex.startTime === candidate.startTime &&
            ex.title === candidate.title
        )
    );

    const nextStart =
      firstDate < matchedTrip.start_date ? firstDate : matchedTrip.start_date;
    const nextEnd =
      lastDate > matchedTrip.end_date ? lastDate : matchedTrip.end_date;

    await supabase
      .from("trips")
      .update({
        start_date: nextStart,
        end_date: nextEnd,
        items: [...existingItems, ...freshItems],
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("id", targetTripId);
  } else {
    targetTripId = `trip_${crypto.randomUUID().slice(0, 10)}`;
    const first = parsedItems[0];
    const destName =
      first?.arrivalLocation?.name ||
      first?.location?.name ||
      first?.title ||
      "New Trip";

    await supabase.from("trips").insert({
      user_id: userId,
      id: targetTripId,
      title: destName.slice(0, 60),
      destination: destName.slice(0, 60),
      start_date: firstDate,
      end_date: lastDate,
      accent: "vermilion",
      items: parsedItems,
      updated_at: new Date().toISOString(),
    });
  }

  await supabase.from("inbound_emails").insert({
    user_id: userId,
    from_address: senderEmail || payload.from || "unknown",
    to_address: extractBareEmail(payload.to || ""),
    subject: subject.slice(0, 200),
    parsed_items: parsedItems,
    target_trip_id: targetTripId,
    status: "applied",
  });

  return new Response(
    JSON.stringify({
      status: "applied",
      tripId: targetTripId,
      itemCount: parsedItems.length,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
});
