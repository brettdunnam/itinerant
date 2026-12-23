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

interface ExtractedPage {
  pageNum: number;
  text: string;
}

async function extractPdfPages(file: File): Promise<ExtractedPage[]> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const maxPages = Math.min(pdf.numPages, 120);
  const pages: ExtractedPage[] = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: Array<{
      y: number;
      parts: Array<{ x: number; w: number; text: string }>;
    }> = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str.trim()) continue;
      const transform = rawItem.transform as number[];
      const x = transform?.[4] ?? 0;
      const y = transform?.[5] ?? 0;
      const w = 'width' in rawItem && typeof rawItem.width === 'number' ? rawItem.width : 0;

      let line = lines.find((l) => Math.abs(l.y - y) < 5);
      if (!line) {
        line = { y, parts: [] };
        lines.push(line);
      }
      line.parts.push({ x, w, text: rawItem.str });
    }

    // PDF coordinates have larger Y higher on the page
    lines.sort((a, b) => b.y - a.y);
    const pageStr = lines
      .map((l) => {
        const sorted = l.parts.sort((a, b) => a.x - b.x);
        let out = '';
        for (let i = 0; i < sorted.length; i++) {
          const cur = sorted[i];
          if (i > 0) {
            const prev = sorted[i - 1];
            const gap = cur.x - (prev.x + prev.w);
            // Preserve two-column separation (e.g. "2:00pm - 2:55pm | Tour")
            out += gap > 22 ? ' | ' : ' ';
          }
          out += cur.text;
        }
        return out.replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean)
      .join('\n');

    if (pageStr) {
      pages.push({ pageNum: p, text: pageStr });
    }
  }

  return pages;
}

/**
 * For large booklets (like 50–80 page conference guides or travel-agent dossiers),
 * prioritize Cover + Schedule/Itinerary pages in full, plus compact venue/map
 * context snippets — stripping speaker bios and filler so the AI gets 100%
 * high-signal text well within fast inference limits.
 */
function buildCondensedPromptText(pages: ExtractedPage[]): string {
  const fullText = pages.map((p) => p.text).join('\n\n');
  if (fullText.length <= 15000) return fullText;

  const schedulePages: ExtractedPage[] = [];
  const contextPages: ExtractedPage[] = [];

  for (const page of pages) {
    const t = page.text;
    const timeHits = (t.match(/\b\d{1,2}:\d{2}\s*(?:am|pm|a\.m\.|p\.m\.)?\b/gi) || []).length;
    const hasDayHeading = /\bDAY\s+\d{1,2}\b/i.test(t);
    const hasScheduleKeyword =
      /\b(schedule|itinerary|check-?in|flight|departs|arrives|hotel|registration|board buses)\b/i.test(
        t
      );
    const isSpeakerBio =
      /\b(speakers|guides|faia|principal|founding partner|senior associate|acknowledgements|sponsors)\b/i.test(
        t
      ) && timeHits === 0;

    if (page.pageNum === 1 || timeHits >= 2 || (hasDayHeading && hasScheduleKeyword)) {
      schedulePages.push(page);
    } else if (!isSpeakerBio) {
      const isMapOrWelcome =
        /\b(map|welcome|located at|intersection|river|avenue|campus|neighborhood)\b/i.test(t) ||
        page.pageNum <= 5;
      if (isMapOrWelcome) {
        contextPages.push(page);
      }
    }
  }

  const sections: string[] = [];
  let charBudget = 12000;

  // 1. Always include Cover + all Schedule pages in full
  for (const p of schedulePages) {
    const chunk = `--- PAGE ${p.pageNum} ---\n${p.text}`;
    if (chunk.length <= charBudget) {
      sections.push(chunk);
      charBudget -= chunk.length + 2;
    }
  }

  // 2. Append compact venue/map context snippets (first ~380 chars per venue page)
  if (contextPages.length > 0 && charBudget > 500) {
    sections.push('--- VENUE & MAP CONTEXT ---');
    for (const p of contextPages) {
      if (charBudget < 200) break;
      const snippet = p.text.slice(0, 380).replace(/\n+/g, ' ');
      const line = `[p.${p.pageNum}] ${snippet}`;
      sections.push(line);
      charBudget -= line.length + 1;
    }
  }

  return sections.join('\n\n').slice(0, 17500);
}

async function extractDocxText(file: File): Promise<string> {
  const mammoth = await import('mammoth');
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value || '';
}

export async function extractDocumentForParsing(file: File): Promise<{
  aiText: string;
  rawText: string;
}> {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (name.endsWith('.pdf') || type === 'application/pdf') {
    const pages = await extractPdfPages(file);
    const rawText = pages.map((p) => p.text).join('\n\n');
    const aiText = buildCondensedPromptText(pages);
    return { aiText, rawText };
  }

  if (
    name.endsWith('.docx') ||
    type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const text = await extractDocxText(file);
    return { aiText: text.slice(0, 17500), rawText: text };
  }

  if (name.endsWith('.doc')) {
    throw new Error(
      'Legacy .doc files are not supported — save as .docx or PDF and try again.'
    );
  }

  if (name.endsWith('.txt') || name.endsWith('.md') || type.startsWith('text/')) {
    const text = await file.text();
    return { aiText: text.slice(0, 17500), rawText: text };
  }

  throw new Error('Please choose a PDF (.pdf) or Word document (.docx).');
}

function enrichLocation(
  name: string | null | undefined,
  address: string | null | undefined,
  category: ItemCategory,
  cityFallback?: string
): LocationPoint | undefined {
  const cleanName = (name || '').trim();
  const cleanAddr = (address || '').trim();
  if (!cleanName && !cleanAddr) return undefined;

  // Skip generic city-only placeholders (e.g. bare "Chicago, IL" on "Breakfast on Your Own")
  if (cityFallback) {
    const cityNorm = cityFallback.trim().toLowerCase();
    const cityHead = cityNorm.split(',')[0].trim();
    const addrNorm = (cleanAddr || cleanName).toLowerCase();
    if (addrNorm === cityNorm || addrNorm === cityHead) {
      return undefined;
    }
  }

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

  let finalAddr = cleanAddr || cleanName;
  if (
    cityFallback &&
    finalAddr &&
    !finalAddr.toLowerCase().includes(cityFallback.split(',')[0].trim().toLowerCase())
  ) {
    finalAddr = `${finalAddr}, ${cityFallback}`;
  }

  return {
    name: cleanName || undefined,
    address: finalAddr,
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
  endDate?: string | null;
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

function normalizeAiItems(
  rawItems: RawAiItem[],
  defaultDate: string,
  destination: string
): ItineraryItem[] {
  const result: ItineraryItem[] = [];
  for (const r of rawItems) {
    const rawTitle = String(r.title || '').trim();
    // Strip any accidental leading time range if LLM slipped one in
    const title = rawTitle
      .replace(
        /^\s*\d{1,2}:\d{2}\s*(?:am|pm)?(?:\s*[-–—to]+\s*\d{1,2}:\d{2}\s*(?:am|pm)?)?\s*[|·-]?\s*/i,
        ''
      )
      .trim();
    if (!title || /^DAY\s+\d+\b/i.test(title)) continue;

    const category: ItemCategory = VALID_CATEGORIES.has(r.category as ItemCategory)
      ? (r.category as ItemCategory)
      : 'activity';

    const date =
      typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date.trim())
        ? r.date.trim()
        : defaultDate;
    const rawEndDate =
      typeof r.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.endDate.trim())
        ? r.endDate.trim()
        : undefined;
    const endDate = rawEndDate && rawEndDate !== date ? rawEndDate : undefined;

    const startTime = normalizeTime(
      r.startTime,
      category === 'stay' ? '15:00' : '10:00'
    );
    const endTime =
      typeof r.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(r.endTime.trim())
        ? normalizeTime(r.endTime)
        : undefined;

    let location = enrichLocation(
      r.locationName,
      r.locationAddress,
      category,
      destination
    );
    let arrivalLocation = enrichLocation(
      r.arrivalName,
      r.arrivalAddress,
      category,
      destination
    );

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

    const subtitle =
      typeof r.subtitle === 'string' && r.subtitle.trim()
        ? r.subtitle.trim()
        : location?.name && location.name.toLowerCase() !== title.toLowerCase()
          ? location.name
          : undefined;

    result.push({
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
  // Try to detect a cover date range like "April 16-19, 2026"
  let baseDate = defaultDate;
  const rangeDate = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:\s*[-–—]\s*\d{1,2})?,?\s+(20\d{2})\b/i
  );
  if (rangeDate) {
    const parsedProbe = parseConfirmationText(
      `${rangeDate[1]} ${rangeDate[2]}, ${rangeDate[3]}`,
      defaultDate
    );
    if (parsedProbe[0]?.date) baseDate = parsedProbe[0].date;
  }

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
      const dayFallback = addDays(baseDate, Math.max(0, matches[i].dayNum - 1));

      const subBlocks = section
        .split(/\n(?=\s*\d{1,2}:\d{2}\s*(?:am|pm)?\b)/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10 && !/^Day\s+\d+\b/i.test(s));

      for (const blk of subBlocks) {
        const parsed = parseConfirmationText(blk, dayFallback);
        allItems.push(...parsed);
      }
    }
  } else {
    allItems.push(...parseConfirmationText(text, baseDate));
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

  const { aiText, rawText } = await extractDocumentForParsing(file);
  if (!aiText.trim() || aiText.trim().length < 12) {
    throw new Error(
      'No readable text found in this file (scanned image PDFs cannot be extracted yet).'
    );
  }

  onProgress?.('Extracting schedule & locations…');

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 90000);
    const res = await fetch(AI_DOC_PARSER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: aiText,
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
        const destination = data.destination?.trim() || '';
        const items = normalizeAiItems(data.items, defaultDate, destination);
        if (items.length > 0) {
          return {
            tripTitle:
              data.tripTitle?.trim() ||
              file.name.replace(/\.(pdf|docx|txt|md)$/i, '').replace(/[_-]+/g, ' '),
            destination,
            items,
            parserMode: 'ai',
          };
        }
      }
    }
  } catch {
    // Offline or timeout — fall back cleanly to local parser
  }

  return parseDocumentLocally(aiText || rawText, defaultDate, file.name);
}
