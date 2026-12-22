# Itinerant Cloudflare Email Worker (`brettdunnam.app`)

Receives forwarded flight, train, bus, hotel, dining, and museum confirmation emails via Cloudflare Email Routing and forwards parsed text/HTML/`.ics` attachments to the Supabase `receive-email` Edge Function.

## Deploy in 3 Steps

1. Install dependencies & log in to Cloudflare:
```powershell
npm install
npx wrangler login
```

2. Set the shared webhook secret (must match `INBOUND_WEBHOOK_SECRET` in Supabase):
```powershell
npx wrangler secret put INBOUND_WEBHOOK_SECRET
```

3. Deploy the Worker:
```powershell
npm run deploy
```

4. In Cloudflare Dashboard → **brettdunnam.app** → **Email** → **Email Routing**:
   - Enable Email Routing (Cloudflare automatically configures MX records).
   - Under **Routing rules → Custom addresses**, create `plans@brettdunnam.app` and set Action to **Send to a Worker → `itinerant-email-inbound`**.
   - Both `plans@brettdunnam.app` (matches sender email) and `plans+<user-token>@brettdunnam.app` (matches any sender via user's token) route automatically to this Worker!
