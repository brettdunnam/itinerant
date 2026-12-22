import PostalMime from 'postal-mime';

interface Env {
  SUPABASE_EDGE_URL: string;
  INBOUND_WEBHOOK_SECRET: string;
}

interface ForwardableEmailMessage {
  readonly from: string;
  readonly to: string;
  readonly headers: Headers;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
}

export default {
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
