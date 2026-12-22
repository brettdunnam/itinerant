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
  "Delta", "United", "American Airlines", "Southwest", "JetBlue", "Alaska Airlines",
  "British Airways", "Air France", "Lufthansa", "KLM", "ANA", "All Nippon",
  "Japan Airlines", "JAL", "Emirates", "Qatar Airways", "Singapore Airlines",
  "Qantas", "Air Canada", "Swiss", "Iberia", "TAP Air Portugal", "Virgin Atlantic",
  "Ryanair", "EasyJet", "Turkish Airlines", "Korean Air", "Cathay Pacific",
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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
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
  // Support plans+<token>@domain.app OR <8-char-token>@domain.app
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

function extractDate(text: string, fallbackDate: string): string {
  const fallbackYear = parseInt(fallbackDate.slice(0, 4), 10) || new Date().getFullYear();

  const iso = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;

  const mdy = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/i
  );
  if (mdy) {
    const month = MONTHS[mdy[1].toLowerCase().replace(/\.$/, "")];
    const day = Number(mdy[2]);
    const year = mdy[3] ? Number(mdy[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  const dmy = text.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?:,?\s+(20\d{2}))?\b/i
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = MONTHS[dmy[2].toLowerCase().replace(/\.$/, "")];
    const year = dmy[3] ? Number(dmy[3]) : fallbackYear;
    if (month && day >= 1 && day <= 31) return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|\d{2})\b/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    const month = a <= 12 ? a : b;
    const day = a <= 12 ? b : a;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return fallbackDate;
}

function detectCategory(text: string): ItemCategory {
  const lower = text.toLowerCase();
  if (
    /\b(flight|boarding pass|gate\s+[a-z]?\d+|terminal\s+\d|airlines?|airways)\b/i.test(text) ||
    AIRLINES.some((a) => lower.includes(a.toLowerCase())) ||
    /\b[A-Z]{3}\s*(?:→|->|to|-)\s*[A-Z]{3}\b/.test(text)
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
      const codeMatch = combined.match(/(?:confirmation|booking\s*(?:ref|code|#)|pnr|order\s*#?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,16})\b/i);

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

function parseEmailBody(subject: string, body: string): ItineraryItem[] {
  const combined = `${subject}\n${body}`.trim();
  if (!combined) return [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const category = detectCategory(combined);
  const date = extractDate(combined, todayIso);
  const times = extractAllTimes(combined);
  const startTime = times[0] || (category === "stay" ? "15:00" : "10:00");
  const endTime = times.length >= 2 && times[1] !== times[0] ? times[1] : undefined;

  const lower = combined.toLowerCase();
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
  if (category === "flight" && iataRoute) {
    title = `${iataRoute[1]} → ${iataRoute[2]}`;
  } else if (!title) {
    title = [carrier, routeNumber].filter(Boolean).join(" ") || "Imported Booking";
  }

  const codeMatch = combined.match(
    /(?:confirmation|booking\s*(?:ref(?:erence)?|code|id|#)|record\s*locator|pnr|reservation\s*(?:#|number|code|id)|order\s*(?:#|number|id))\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,16})\b/i
  );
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
      confirmationCode: codeMatch?.[1]?.toUpperCase(),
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
        "User-Agent": "ItinerantPWA/1.0 (https://brettdunnam.app)",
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

  const expectedSecret = Deno.env.get("INBOUND_WEBHOOK_SECRET");
  const providedSecret = req.headers.get("x-inbound-secret") || "";
  if (!expectedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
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

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, serviceKey);

  // 1. Identify the user via inbound token in `to` OR fallback to `from` email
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

  // 2. Parse calendar attachments first; fall back to plain text / stripped HTML
  const subject = (payload.subject || "").trim();
  const textBody = (payload.text || "").trim() || stripHtml(payload.html || "");

  let parsedItems =
    Array.isArray(payload.ics) && payload.ics.length > 0
      ? parseIcsEvents(payload.ics)
      : [];

  if (parsedItems.length === 0) {
    parsedItems = parseEmailBody(subject, textBody);
  }

  // 3. Best-effort geocode for first 3 items with addresses
  for (const item of parsedItems.slice(0, 3)) {
    if (item.location?.address && item.location.lat === undefined) {
      const coords = await geocodeAddress(item.location.address);
      if (coords) {
        item.location = { ...item.location, lat: coords.lat, lng: coords.lng };
      }
    }
  }

  // 4. Find matching trip by date window (±2 days) or create a new trip
  const { data: userTrips } = await supabase
    .from("trips")
    .select("*")
    .eq("user_id", userId)
    .order("start_date", { ascending: true });

  const firstDate = parsedItems[0]?.date || new Date().toISOString().slice(0, 10);
  const lastDate =
    parsedItems.map((i) => i.date).sort().at(-1) || firstDate;

  let matchedTrip = (userTrips || []).find((t) => {
    const windowStart = addDaysIso(t.start_date, -2);
    const windowEnd = addDaysIso(t.end_date, 2);
    return firstDate >= windowStart && firstDate <= windowEnd;
  });

  let targetTripId: string;
  if (matchedTrip) {
    targetTripId = matchedTrip.id;
    const existingItems: ItineraryItem[] = Array.isArray(matchedTrip.items)
      ? matchedTrip.items
      : [];

    // Deduplicate by confirmationCode + date + startTime
    const freshItems = parsedItems.filter(
      (candidate) =>
        !existingItems.some(
          (ex) =>
            ex.date === candidate.date &&
            ex.startTime === candidate.startTime &&
            ((candidate.confirmationCode &&
              ex.confirmationCode === candidate.confirmationCode) ||
              ex.title === candidate.title)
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
    const tripTitle = parsedItems[0]?.title || "Email Import Trip";
    const destination =
      parsedItems[0]?.location?.name ||
      parsedItems[0]?.location?.address ||
      "Upcoming Trip";

    await supabase.from("trips").insert({
      user_id: userId,
      id: targetTripId,
      title: tripTitle.slice(0, 60),
      destination: destination.slice(0, 60),
      start_date: firstDate,
      end_date: lastDate,
      accent: "vermilion",
      items: parsedItems,
      updated_at: new Date().toISOString(),
    });
  }

  // 5. Record audit entry in inbound_emails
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
