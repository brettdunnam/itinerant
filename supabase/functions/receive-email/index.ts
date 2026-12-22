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

function extractAllDates(text: string, fallbackYear: number): string[] {
  const results: Array<{ index: number; iso: string }> = [];

  // ISO: 2026-10-14
  for (const m of text.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g)) {
    results.push({
      index: m.index ?? 0,
      iso: `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`,
    });
  }

  // Month DD, YYYY or Month DD
  const mdyRegex =
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(mdyRegex)) {
    const month = MONTHS[m[1].toLowerCase().replace(/\.$/, "")];
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      results.push({ index: m.index ?? 0, iso: `${year}-${pad2(month)}-${pad2(day)}` });
    }
  }

  // DD Month YYYY
  const dmyRegex =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:,?\s+(20\d{2}))?\b/gi;
  for (const m of text.matchAll(dmyRegex)) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase().replace(/\.$/, "")];
    const year = m[3] ? Number(m[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) {
      results.push({ index: m.index ?? 0, iso: `${year}-${pad2(month)}-${pad2(day)}` });
    }
  }

  // MM/DD/YYYY
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) {
    const month = Number(m[1]);
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      results.push({ index: m.index ?? 0, iso: `${year}-${pad2(month)}-${pad2(day)}` });
    }
  }

  results.sort((a, b) => a.index - b.index);
  return results.map((r) => r.iso);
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
      const codeMatch = combined.match(/(?:confirmation(?:\s*code)?|booking\s*(?:ref|code|#)|pnr|order\s*#?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,16})\b/i);

      items.push({
        id: `item_${crypto.randomUUID().slice(0, 10)}`,
        date,
        startTime,
        endTime,
        category,
        title: summary.slice(0, 80),
        location: locationStr ? { name: summary.slice(0, 60), address: locationStr } : undefined,
        confirmationCode: codeMatch?.[1]?.toUpperCase(),
        notes: description ? description.slice(0, 240) : undefined,
      });
    }
  }
  return items;
}

function extractFlightSegments(
  text: string,
  carrier: string | undefined,
  confirmationCode: string | undefined,
  fallbackYear: number
): ItineraryItem[] {
  const segments: ItineraryItem[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  // Strategy 1: Match airport-to-airport pairs like "Seattle (SEA) ... Chicago (ORD)" or "SEA -> ORD" or "Flight 1 ... Flight 2"
  const pairRegex =
    /(?:([A-Za-z][A-Za-z .'-]{1,28})\s*\(([A-Z]{3})\)|\b([A-Z]{3})\b)\s*(?:→|->|–|-|\bto\b)\s*(?:([A-Za-z][A-Za-z .'-]{1,28})\s*\(([A-Z]{3})\)|\b([A-Z]{3})\b)/g;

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
    matches.forEach((m, idx) => {
      const depCode = (m[2] || m[3])!;
      const destCode = (m[5] || m[6])!;
      const depLabel = m[1] ? `${m[1].trim()} (${depCode})` : depCode;
      const destLabel = m[4] ? `${m[4].trim()} (${destCode})` : destCode;

      const startPos = Math.max(0, (m.index ?? 0) - 220);
      const nextMatchPos = matches[idx + 1]?.index ?? text.length;
      const endPos = Math.min(nextMatchPos, (m.index ?? 0) + 450);
      const windowText = text.slice(startPos, endPos);

      const dates = extractAllDates(windowText, fallbackYear);
      const times = extractAllTimes(windowText);
      const fnMatch = windowText.match(
        /\b(?:flight\s*#?\s*|Alaska\s+|Delta\s+|United\s+|American\s+)?([A-Z]{2}\s?\d{1,4}|\bFlight\s+\d{1,4})\b/i
      );
      const seatMatch = windowText.match(/\b(?:seat(?:s)?)\s*[:#]?\s*([0-9]{1,3}[A-K])\b/i);

      const routeNumber = fnMatch?.[1]?.replace(/\s+/g, " ");
      const subtitle = [carrier, routeNumber].filter(Boolean).join(" · ") || undefined;

      segments.push({
        id: `item_${crypto.randomUUID().slice(0, 10)}`,
        date: dates[0] || todayIso,
        startTime: times[0] || "09:00",
        endTime: times[1] && times[1] !== times[0] ? times[1] : undefined,
        category: "flight",
        title: `${depLabel} → ${destLabel}`,
        subtitle,
        carrier,
        routeNumber,
        confirmationCode,
        seat: seatMatch?.[1]?.toUpperCase(),
        location: { name: depLabel, address: `${depLabel} Airport` },
        arrivalLocation: { name: destLabel, address: `${destLabel} Airport` },
      });
    });
    return segments;
  }

  // Strategy 2: Match repeated "Flight <number>" blocks (very common in Alaska / Delta / United HTML emails)
  const flightBlockRegex =
    /(?:^|\n)[^\n]{0,40}\b(?:Flight\s+#?|Alaska\s+|AS\s*|DL\s*|UA\s*|AA\s*)(\d{2,4})\b/gi;
  const blockMatches = Array.from(text.matchAll(flightBlockRegex));

  if (blockMatches.length >= 2) {
    blockMatches.forEach((bm, idx) => {
      const startPos = Math.max(0, (bm.index ?? 0) - 160);
      const endPos = blockMatches[idx + 1]?.index ?? Math.min(text.length, startPos + 600);
      const chunk = text.slice(startPos, endPos);

      const dates = extractAllDates(chunk, fallbackYear);
      const times = extractAllTimes(chunk);
      const iataMatches = Array.from(chunk.matchAll(/\(([A-Z]{3})\)|\b([A-Z]{3})\b/g))
        .map((x) => x[1] || x[2])
        .filter((c) => c && !NON_AIRPORT_CODES.has(c));

      const uniqueCodes: string[] = [];
      for (const c of iataMatches) {
        if (uniqueCodes[uniqueCodes.length - 1] !== c) uniqueCodes.push(c);
      }

      const dep = uniqueCodes[0];
      const dest = uniqueCodes[1];
      if (!dep && !dest && dates.length === 0) return;

      const routeNumber = `Flight ${bm[1]}`;
      segments.push({
        id: `item_${crypto.randomUUID().slice(0, 10)}`,
        date: dates[0] || todayIso,
        startTime: times[0] || "09:00",
        endTime: times[1] && times[1] !== times[0] ? times[1] : undefined,
        category: "flight",
        title: dep && dest ? `${dep} → ${dest}` : `${carrier || "Flight"} ${bm[1]}`,
        subtitle: [carrier, routeNumber].filter(Boolean).join(" · "),
        carrier,
        routeNumber,
        confirmationCode,
        location: dep ? { name: dep, address: `${dep} Airport` } : undefined,
        arrivalLocation: dest ? { name: dest, address: `${dest} Airport` } : undefined,
      });
    });
    if (segments.length > 0) return segments;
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

  const codeMatch = combined.match(
    /(?:confirmation(?:\s*code|\s*#|\s*number)?|booking\s*(?:ref(?:erence)?|code|id|#)|record\s*locator|pnr|reservation\s*(?:#|number|code|id)|order\s*(?:#|number|id))\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,16})\b/i
  );
  const confirmationCode = codeMatch?.[1]?.toUpperCase();

  if (category === "flight") {
    const carrier = AIRLINES.find((a) => lower.includes(a.toLowerCase()));
    const multiLegs = extractFlightSegments(combined, carrier, confirmationCode, fallbackYear);
    if (multiLegs.length > 0) {
      return multiLegs;
    }
  }

  const dates = extractAllDates(combined, fallbackYear);
  const date = dates[0] || todayIso;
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

  const seatMatch = combined.match(/\b(?:seat(?:s)?)\s*[:#]?\s*([0-9]{1,3}[A-K]|[A-Z]?\d{1,3})\b/i);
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

  // Geocode up to 4 locations best-effort
  for (const item of parsedItems.slice(0, 4)) {
    if (item.location?.address && item.location.lat === undefined) {
      const coords = await geocodeAddress(item.location.address);
      if (coords) {
        item.location = { ...item.location, lat: coords.lat, lng: coords.lng };
      }
    }
  }

  // Determine full date span across all parsed items
  const allDates = parsedItems.map((i) => i.date).filter(Boolean).sort();
  const firstDate = allDates[0] || new Date().toISOString().slice(0, 10);
  const lastDate = allDates[allDates.length - 1] || firstDate;

  const { data: userTrips } = await supabase
    .from("trips")
    .select("*")
    .eq("user_id", userId)
    .order("start_date", { ascending: true });

  // Match an existing trip if its date range overlaps [firstDate - 2d, lastDate + 2d]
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
