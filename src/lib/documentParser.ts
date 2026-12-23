import type { ItemCategory, ItineraryItem, LocationPoint } from '../types';
import { AIRPORTS, RAIL_AND_BUS_HUBS, findAirportByCode } from '../data/transitHubs';
import { addDays, createId, sortItemsByTime } from './dates';
import { parseConfirmationText } from './importer';

const AI_DOC_PARSER_URL =
  'https://itinerant-email-inbound.itinerant-email-worker.workers.dev/parse-document';

export interface ParsedDocumentResult {
  tripTitle: string;
  destination: string;
  items: ItineraryItem[];
  parserMode: 'ai' | 'local';
}

const VALID_CATEGORIES = new Set<ItemCategory>([
  'flight',
  'train',
  'bus',
  'car',
  'stay',
  'dining',
  'ticket',
  'activity',
]);

async function extractPdfText(file: File): Promise<string> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const maxPages = Math.min(pdf.numPages, 40);
  const pageTexts: string[] = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: Array<{ y: number; parts: Array<{ x: number; text: string }> }> = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const transform = rawItem.transform as number[];
      const x = transform?.[4] ?? 0;
      const y = transform?.[5] ?? 0;

      let line = lines.find((l) => Math.abs(l.y - y) < 4);
      if (!line) {
        line = { y, parts: [] };
        lines.push(line);
      }
      line.parts.push({ x, text: rawItem.str });
    }

    // PDF coordinates have larger Y higher on the page
    lines.sort((a, b) => b.y - a.y);
    const pageStr = lines
      .map((l) =>
        l.parts
          .sort((a, b) => a.x - b.x)
          .map((pt) => pt.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n');

    if (pageStr) pageTexts.push(pageStr);
  }

  return pageTexts.join('\n\n');
}

async function extractDocxText(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value || '';
}

export async function extractDocumentText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (name.endsWith('.pdf') || type === 'application/pdf') {
    return extractPdfText(file);
  }

  if (
    name.endsWith('.docx') ||
    type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return extractDocxText(file);
  }

  if (name.endsWith('.doc')) {
    throw new Error(
      'Legacy .doc files are not supported — save as .docx or PDF and try again.'
    );
  }

  if (name.endsWith('.txt') || name.endsWith('.md') || type.startsWith('text/')) {
    return file.text();
  }

  throw new Error('Please choose a PDF (.pdf) or Word document (.docx).');
}

function enrichLocation(
  name: string | null | undefined,
  address: string | null | undefined,
  category: ItemCategory
): LocationPoint | undefined {
  const cleanName = (name || '').trim();
  const cleanAddr = (address || '').trim();
  if (!cleanName && !cleanAddr) return undefined;

  const combined = `${cleanName} ${cleanAddr}`;
  if (category === 'flight' || category === 'train' || category === 'bus') {
    const codeMatch =
      combined.match(/\(\s*([A-Z]{3})\s*\)/) || combined.match(/\b([A-Z]{3})\b/);
    if (codeMatch?.[1]) {
      const airport = findAirportByCode(codeMatch[1]);
      if (airport) {
        return {
          name: `${airport.name} (${airport.code})`,
          address: airport.address,
          lat: airport.lat,
          lng: airport.lng,
        };
      }
    }
    const lower = combined.toLowerCase();
    const hub = [...AIRPORTS, ...RAIL_AND_BUS_HUBS].find((h) =>
      lower.includes(h.name.toLowerCase())
    );
    if (hub) {
      return {
        name: hub.code && hub.kind === 'airport' ? `${hub.name} (${hub.code})` : hub.name,
        address: hub.address,
        lat: hub.lat,
        lng: hub.lng,
      };
    }
  }

  return {
    name: cleanName || undefined,
    address: cleanAddr || cleanName,
  };
}

function normalizeTime(raw: unknown, fallback = '10:00'): string {
  if (typeof raw !== 'string') return fallback;
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
  const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

interface RawAiItem {
  date?: string;
  startTime?: string;
  endTime?: string | null;
  category?: string;
  title?: string;
  subtitle?: string | null;
  locationName?: string | null;
  locationAddress?: string | null;
  arrivalName?: string | null;
  arrivalAddress?: string | null;
  confirmationCode?: string | null;
  gateOrPlatform?: string | null;
  seat?: string | null;
  notes?: string | null;
}

function normalizeAiItems(rawItems: RawAiItem[], defaultDate: string): ItineraryItem[] {
  const result: ItineraryItem[] = [];
  for (const r of rawItems) {
    const title = String(r.title || '').trim();
    if (!title) continue;

    const category: ItemCategory = VALID_CATEGORIES.has(r.category as ItemCategory)
      ? (r.category as ItemCategory)
      : 'activity';

    const date =
      typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date.trim())
        ? r.date.trim()
        : defaultDate;

    const startTime = normalizeTime(
      r.startTime,
      category === 'stay' ? '15:00' : '10:00'
    );
    const endTime =
      typeof r.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(r.endTime.trim())
        ? normalizeTime(r.endTime)
        : undefined;

    let location = enrichLocation(r.locationName, r.locationAddress, category);
    let arrivalLocation = enrichLocation(r.arrivalName, r.arrivalAddress, category);

    // Enrich airports from "LHR → ZRH" title if not already pinned
    if (category === 'flight') {
      const route = title.match(/\b([A-Z]{3})\s*(?:→|->|to)\s*([A-Z]{3})\b/);
      if (route) {
        if (!location?.lat) {
          const dep = findAirportByCode(route[1]);
          if (dep) {
            location = {
              name: `${dep.name} (${dep.code})`,
              address: dep.address,
              lat: dep.lat,
              lng: dep.lng,
            };
          }
        }
        if (!arrivalLocation?.lat) {
          const arr = findAirportByCode(route[2]);
          if (arr) {
            arrivalLocation = {
              name: `${arr.name} (${arr.code})`,
              address: arr.address,
              lat: arr.lat,
              lng: arr.lng,
            };
          }
        }
      }
    }

    result.push({
      id: createId('item'),
      date,
      startTime,
      endTime,
      category,
      title,
      subtitle: typeof r.subtitle === 'string' && r.subtitle.trim() ? r.subtitle.trim() : undefined,
      location,
      arrivalLocation,
      confirmationCode:
        typeof r.confirmationCode === 'string' && r.confirmationCode.trim()
          ? r.confirmationCode.trim().toUpperCase()
          : undefined,
      gateOrPlatform:
        typeof r.gateOrPlatform === 'string' && r.gateOrPlatform.trim()
          ? r.gateOrPlatform.trim()
          : undefined,
      seat:
        typeof r.seat === 'string' && r.seat.trim()
          ? r.seat.trim().toUpperCase()
          : undefined,
      notes:
        typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : undefined,
    });
  }

  return sortItemsByTime(result);
}

function parseDocumentLocally(
  text: string,
  defaultDate: string,
  fileName: string
): ParsedDocumentResult {
  // Split travel-agent itineraries by "Day 1", "Day 2", etc.
  const dayRegex = /(?:^|\n)\s*(Day\s+(\d{1,2})\b[^\n]*)/gi;
  const matches: Array<{ index: number; dayNum: number; header: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(text)) !== null) {
    matches.push({
      index: m.index,
      dayNum: parseInt(m[2], 10),
      header: m[1],
    });
  }

  const allItems: ItineraryItem[] = [];

  if (matches.length >= 2) {
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index;
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
      const section = text.slice(start, end).trim();
      const dayFallback = addDays(defaultDate, Math.max(0, matches[i].dayNum - 1));

      // Split into time-stamped or paragraph entries inside the day
      const subBlocks = section
        .split(/\n(?=\s*(?:\d{1,2}:\d{2}\s*(?:am|pm)?\b|•|-|\*)\s*)/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10 && !/^Day\s+\d+\b/i.test(s));

      const targets = subBlocks.length > 0 ? subBlocks : [section];
      for (const blk of targets) {
        const parsed = parseConfirmationText(blk, dayFallback);
        allItems.push(...parsed);
      }
    }
  } else {
    const parsed = parseConfirmationText(text, defaultDate);
    allItems.push(...parsed);
  }

  const cleanFileTitle = fileName
    .replace(/\.(pdf|docx|txt|md)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return {
    tripTitle: cleanFileTitle || 'Imported Trip',
    destination: '',
    items: sortItemsByTime(allItems),
    parserMode: 'local',
  };
}

export async function parseItineraryDocument(
  file: File,
  defaultDate: string,
  onProgress?: (stage: string) => void
): Promise<ParsedDocumentResult> {
  onProgress?.(
    file.name.toLowerCase().endsWith('.pdf')
      ? 'Reading PDF…'
      : 'Reading document…'
  );

  const text = await extractDocumentText(file);
  if (!text.trim() || text.trim().length < 12) {
    throw new Error(
      'No readable text found in this file (scanned image PDFs cannot be extracted yet).'
    );
  }

  onProgress?.('Extracting itinerary…');

  // Primary path: Cloudflare Workers AI structured extraction
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);
    const res = await fetch(AI_DOC_PARSER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        fileName: file.name,
        defaultDate,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (res.ok) {
      const data = (await res.json()) as {
        ok?: boolean;
        tripTitle?: string;
        destination?: string;
        items?: RawAiItem[];
      };
      if (data.ok && Array.isArray(data.items) && data.items.length > 0) {
        const items = normalizeAiItems(data.items, defaultDate);
        if (items.length > 0) {
          return {
            tripTitle:
              data.tripTitle?.trim() ||
              file.name.replace(/\.(pdf|docx|txt|md)$/i, '').replace(/[_-]+/g, ' '),
            destination: data.destination?.trim() || '',
            items,
            parserMode: 'ai',
          };
        }
      }
    }
  } catch {
    // Offline or network timeout — fall back cleanly to local parser
  }

  return parseDocumentLocally(text, defaultDate, file.name);
}
