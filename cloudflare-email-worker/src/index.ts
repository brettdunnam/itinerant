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

      const clipped = rawText.slice(0, 32000);
      const defaultDate =
        body.defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate)
          ? body.defaultDate
          : new Date().toISOString().slice(0, 10);

      const systemPrompt = `You are a precision travel itinerary extractor for the Itinerant app.
Extract every concrete bookable/scheduled travel item from the user's travel-agent document, PDF, or Word itinerary.
Return ONLY valid JSON with NO markdown or commentary, matching this exact shape:
{
  "tripTitle": "Short editorial trip title (e.g. 'Switzerland & Northern Italy' or 'Kyoto & Tokyo')",
  "destination": "Primary region/countries (e.g. 'Switzerland · Italy')",
  "items": [
    {
      "date": "YYYY-MM-DD",
      "startTime": "HH:mm (24-hour, e.g. '09:30'; use sensible defaults if omitted: hotel check-in '15:00', dinner '19:30', lunch '12:30', morning '09:00', afternoon '14:00')",
      "endTime": "HH:mm or null",
      "category": "flight" | "train" | "bus" | "car" | "stay" | "dining" | "ticket" | "activity",
      "title": "Concise title. For flights/trains use 'ORIG → DEST' (prefer 3-letter IATA codes for flights like 'PDX → LHR'). For hotels/restaurants/tours use the venue name.",
      "subtitle": "Short carrier/flight # or brief detail explicitly stated in the document (or null if none)",
      "locationName": "Departure airport/station or venue name",
      "locationAddress": "Full street address or airport/station name & city for Google Maps",
      "arrivalName": "For flights/trains/buses/cars: destination airport, station, or drop-off name, else null",
      "arrivalAddress": "For transit: destination address/city, else null",
      "confirmationCode": "Booking/PNR code if present, else null",
      "gateOrPlatform": "Terminal/Gate/Platform if present, else null",
      "seat": "Seat number if present, else null",
      "notes": "Helpful concise details (inclusion, meeting point, dress code, etc.) or null"
    }
  ]
}
Rules:
- Resolve relative days ("Day 1", "Day 2", "Day 3") using the first explicit date in the document, or fallback start date ${defaultDate}.
- Preserve exact flight numbers, confirmation codes, dates, times, hotel names, addresses, and restaurant names.
- Never invent or guess details (such as night counts, room types, confirmation codes, or seats) that are not explicitly in the document; use null when absent.
- Skip generic filler like "Enjoy breakfast at leisure" or terms & conditions / payment schedules / disclaimers unless it's a real scheduled event.
- Keep items sorted chronologically.`;

      const userPrompt = `File: ${body.fileName || 'itinerary'}\nFallback start date: ${defaultDate}\n\nDocument text:\n${clipped}`;

      let aiResp: { response?: unknown } | null = null;
      try {
        aiResp = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 4096,
          temperature: 0.1,
        });
      } catch {
        aiResp = await env.AI.run('@cf/meta/llama-3.1-8b-instruct-fast', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 4096,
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
