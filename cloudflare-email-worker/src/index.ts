import PostalMime from 'postal-mime';

interface AiBinding {
  run(
    model: string,
    input: {
      messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
      max_tokens?: number;
      temperature?: number;
      response_format?: { type: string; json_schema?: Record<string, unknown> };
    }
  ): Promise<{ response?: unknown }>;
}

interface Env {
  SUPABASE_EDGE_URL: string;
  INBOUND_WEBHOOK_SECRET: string;
  AI: AiBinding;
}

interface ForwardableEmailMessage {
  readonly from: string;
  readonly to: string;
  readonly headers: Headers;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
}

const ALLOWED_ORIGINS = [
  'https://itinerant.brettdunnam.app',
  'https://brettdunnam.github.io',
];

function corsHeaders(origin: string | null): Record<string, string> {
  const isAllowed =
    Boolean(origin) &&
    (ALLOWED_ORIGINS.includes(origin!) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin!));
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin! : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        // Attempt graceful recovery if output was truncated mid-array
        const lastCompleteObj = candidate.lastIndexOf('},');
        if (lastCompleteObj > start) {
          try {
            return JSON.parse(
              candidate.slice(start, lastCompleteObj + 1) + ']}'
            ) as Record<string, unknown>;
          } catch {
            return null;
          }
        }
        return null;
      }
    }
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const headers = {
      ...corsHeaders(origin),
      'Content-Type': 'application/json',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/parse-document') {
      return new Response(JSON.stringify({ ok: false, error: 'Not found' }), {
        status: 404,
        headers,
      });
    }

    try {
      const body = (await request.json()) as {
        text?: string;
        fileName?: string;
        defaultDate?: string;
      };
      const rawText = String(body.text || '').trim();
      if (rawText.length < 12) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Document text is too short to parse.' }),
          { status: 400, headers }
        );
      }

      const clipped = rawText.slice(0, 18000);
      const defaultDate =
        body.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate)
          ? body.defaultDate
          : new Date().toISOString().slice(0, 10);

      const systemPrompt = `You extract structured itineraries from travel-agent documents, conference booklets, tour guides, and booking confirmations.
Return ONLY valid JSON with NO markdown or extra commentary, matching this exact schema:
{
  "tripTitle": "Concise trip or event title (e.g. 'AIA COD 2026 Chicago' or 'Switzerland & Italy')",
  "destination": "Primary city and state/country (e.g. 'Chicago, IL' or 'London & Zurich')",
  "items": [
    {
      "date": "YYYY-MM-DD",
      "startTime": "HH:mm (24h, e.g. '14:00'; for 'Morning' use '09:00', for 'TBD' use sensible sequential time after previous item)",
      "endTime": "HH:mm or null",
      "category": "flight" | "train" | "bus" | "car" | "stay" | "dining" | "ticket" | "activity",
      "title": "Clean event title ONLY — NEVER include times (like '2:00pm - 2:55pm') or 'DAY 1' in title. Examples: 'Tour', 'Registration', 'Hotel Check-In', 'Architecture Boat Tour', 'Welcome Reception', 'LHR → ZRH'",
      "subtitle": "Short context such as the venue name or room/sponsor if helpful (e.g. 'Apple Store, Michigan Avenue', 'Prime I, 2nd Floor', 'Wendella Tours & Cruises', 'Sponsored by Andersen Windows') or null",
      "locationName": "Specific venue, building, hotel, or landmark name (e.g. 'Apple Store, Michigan Avenue', 'InterContinental Chicago Magnificent Mile', 'The Salt Shed', 'Steppenwolf Theatre', 'Wrightwood 659') or null",
      "locationAddress": "Map-searchable place query ALWAYS qualified with the city & state/country from the document so a map geocoder finds the exact right place! Example: 'Apple Michigan Avenue, Chicago, IL' or 'InterContinental Chicago Magnificent Mile, Chicago, IL' or 'The Salt Shed, Chicago, IL'. If a street address is given, include it.",
      "arrivalName": "Only for flight/train/bus/car transit legs: destination hub or place, else null",
      "arrivalAddress": "Only for transit legs: city-qualified destination address, else null",
      "confirmationCode": "Booking/PNR code ONLY if explicitly in document, else null",
      "gateOrPlatform": "Terminal/Gate/Platform/Room ONLY if explicitly in document, else null",
      "seat": "Seat ONLY if explicitly in document, else null",
      "notes": "Brief useful note ONLY if explicitly present, else null"
    }
  ]
}
CRITICAL RULES:
1. NEVER put times ("1:55pm - 2:00pm") or day headings ("DAY 1") in the "title" field.
2. When a schedule entry has a generic label like "Tour", "Visit", "Walk By", "Registration", or "Welcome Reception" followed by a venue on the next line (e.g. "2:00pm - 2:55pm | Tour" followed by "Apple Store, Michigan Avenue"), set title="Tour", subtitle="Apple Store, Michigan Avenue", locationName="Apple Store, Michigan Avenue", and locationAddress="Apple Michigan Avenue, Chicago, IL".
3. Cross-reference the document's cover, welcome letter, map key, and project descriptions to identify the exact city and specific venue name (for example, "Architecture Boat Tour" in Chicago described as Wendella Architectural Boat Tour -> locationName="Wendella Tours & Cruises", locationAddress="Wendella Tours & Cruises, 400 N Michigan Ave, Chicago, IL").
4. Extract exact calendar dates from the cover/schedule headers (e.g. "April 16-19, 2026" + "DAY 1 Thursday, APRIL 16TH" -> "2026-04-16", DAY 2 -> "2026-04-17", etc.). Only use fallback date ${defaultDate} if no date exists anywhere in the document.
5. Categorize accurately: Hotel Check-In/Checkout -> "stay"; Breakfast/Lunch/Dinner/Reception -> "dining"; Board Buses + Travel -> "bus"; Tours/Galleries/Museums/Boat Tours -> "ticket"; Walking/Registration/Meetings -> "activity"; Flights -> "flight"; Trains -> "train".
6. Skip purely decorative/cover/bio/sponsor pages and "Note: adjustments may be required" disclaimers. Keep all actual scheduled items in chronological order.
7. Never invent confirmation codes, seat numbers, or room types.`;

      const userPrompt = `File: ${body.fileName || 'itinerary'}\nFallback start date (only if document has no dates): ${defaultDate}\n\nExtracted schedule & venue reference:\n${clipped}`;

      let aiResp: { response?: unknown } | null = null;
      try {
        aiResp = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 6144,
          temperature: 0.1,
        });
      } catch {
        aiResp = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 6144,
          temperature: 0.1,
        });
      }

      const rawOutput =
        typeof aiResp?.response === 'string'
          ? aiResp.response
          : JSON.stringify(aiResp?.response || {});

      const parsed = extractJsonObject(rawOutput);
      if (!parsed || !Array.isArray(parsed.items)) {
        return new Response(
          JSON.stringify({ ok: false, error: 'AI returned unparseable structure' }),
          { status: 502, headers }
        );
      }

      return new Response(
        JSON.stringify({
          ok: true,
          tripTitle: typeof parsed.tripTitle === 'string' ? parsed.tripTitle : '',
          destination: typeof parsed.destination === 'string' ? parsed.destination : '',
          items: parsed.items,
        }),
        { status: 200, headers }
      );
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Document parse error',
        }),
        { status: 500, headers }
      );
    }
  },

  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    try {
      const rawBuffer = await new Response(message.raw).arrayBuffer();
      const parser = new PostalMime();
      const parsed = await parser.parse(rawBuffer);

      const icsAttachments: string[] = [];
      for (const att of parsed.attachments || []) {
        const mime = (att.mimeType || '').toLowerCase();
        const name = (att.filename || '').toLowerCase();
        if (mime.includes('text/calendar') || name.endsWith('.ics')) {
          const text =
            typeof att.content === 'string'
              ? att.content
              : new TextDecoder().decode(att.content);
          if (text) icsAttachments.push(text);
        }
      }

      const payload = {
        from: parsed.from?.address || message.from,
        to: message.to,
        subject: parsed.subject || message.headers.get('subject') || '',
        text: parsed.text || '',
        html: parsed.html || '',
        ics: icsAttachments,
      };

      const res = await fetch(env.SUPABASE_EDGE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-inbound-secret': env.INBOUND_WEBHOOK_SECRET,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        console.error('Supabase receive-email error:', res.status, await res.text());
      }
    } catch (err) {
      console.error('Email worker failed:', err);
    }
  },
};
