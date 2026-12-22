# Itinerant

A minimalist, offline-ready Progressive Web App for trip planning and itineraries—designed with Paul Rand modernist clarity, light and dark modes, and native iPhone ergonomics.

## Features
- **Day-by-Day & Hour-by-Hour Schedules:** Switch seamlessly between an open editorial agenda and a vertical hourly time-grid.
- **Interactive Maps & Routing:** View numbered stops and daily paths on Carto Positron (light) and Dark Matter (dark) maps, with one-tap routing in Apple Maps (on iOS/macOS) or Google Maps.
- **Smart Confirmation Importer:** Paste flight, train, bus, hotel, dining, or museum ticket confirmations to automatically extract dates, times, confirmation codes, seats/platforms, and addresses.
- **Responsive Desktop & Mobile:** Collapsible left sidebar with hamburger menu on desktop; auto-switches to an iPhone-native layout with slide-over drawer and bottom tab bar on mobile.
- **Local-First + Cross-Device Transfer:** Works offline once installed. Share a self-contained trip link or export/import `.json` backups to move trips between desktop and iPhone.

## Install on iPhone
1. Open the hosted GitHub Pages URL in Safari: `https://brettdunnam.github.io/itinerant/`
2. Tap **Share → Add to Home Screen**.

## Local Development
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
```
