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
Return ONLY valid minified JSON with NO markdown or extra text. OMIT any field whose value is null or empty (do NOT output null fields).
Schema:
{"tripTitle":"Short title","destination":"City, State/Country","items":[{"date":"YYYY-MM-DD","endDate":"YYYY-MM-DD","startTime":"HH:mm","endTime":"HH:mm","category":"flight|train|bus|car|stay|dining|ticket|activity","title":"Clean event title","subtitle":"Optional brief detail","locationName":"Venue or place name","locationAddress":"City-qualified map search query","arrivalName":"Transit destination","arrivalAddress":"Transit destination address","confirmationCode":"Code","gateOrPlatform":"Gate/Room","seat":"Seat","notes":"Brief note"}]}
CRITICAL RULES:
1. OMIT all empty/null fields so output stays compact and fast. Only include "endDate" when an item ends on a different date than "date" (e.g. multi-night hotel check-in -> check-out, multi-day rental car pick-up -> drop-off, or +1 day overnight flight).
2. NEVER put times ("2:00pm - 2:55pm") or day headers ("DAY 1") in "title".
3. ALWAYS extract the venue/place into "locationName" AND a city-qualified map query into "locationAddress" (e.g. "Apple Michigan Avenue, Chicago, IL", "InterContinental Chicago Magnificent Mile, Chicago, IL", "The Salt Shed, Chicago, IL", "Steppenwolf Theatre, Chicago, IL", "Wrightwood 659, Chicago, IL", "Joe and Rika Mansueto Library, Chicago, IL", "Logan Center for the Arts, Chicago, IL", "David Rubenstein Forum, Chicago, IL", "WMS Boathouse at Clark Park, Chicago, IL", "Obama Presidential Center, Chicago, IL").
4. When a schedule entry says "Tour", "Visit", "Walk By", "Registration", "Hotel Check-In", or "Welcome Reception" followed by a venue on the next line (e.g. "2:00pm - 2:55pm | Tour" + "Apple Store, Michigan Avenue"), set title="Tour", subtitle="Apple Store, Michigan Avenue", locationName="Apple Store, Michigan Avenue", locationAddress="Apple Store Michigan Avenue, Chicago, IL".
5. Cross-reference the cover, welcome text, map key, and project pages for the city and full venue name (e.g. "Architecture Boat Tour" -> Wendella Tours & Cruises, 400 N Michigan Ave, Chicago, IL).
6. Resolve exact dates from the cover and day headers (e.g. "April 16-19, 2026" -> Day 1 = 2026-04-16, Day 2 = 2026-04-17, Day 3 = 2026-04-18, Day 4 = 2026-04-19). Use ${defaultDate} ONLY if no dates exist anywhere.
7. Categories: Hotel Check-In/Checkout/Stays -> "stay" (combine check-in + check-out of the same hotel into one item with "date" + "endDate" when a booking shows a stay range); Breakfast/Lunch/Dinner/Reception -> "dining"; Rental cars & drives -> "car"; Board Buses + Travel -> "bus"; Tours/Galleries/Museums/Boat Tours -> "ticket"; Walking/Registration/Meetings -> "activity"; Flights -> "flight"; Trains -> "train".
8. For "Morning" use "09:00"; for "TBD" use sensible sequential times after the prior item (e.g. 16:30, 17:15, 18:00, 19:00).
9. Never invent confirmation codes or seats.`;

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
