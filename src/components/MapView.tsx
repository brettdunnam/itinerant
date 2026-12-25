import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {
  type ExpressionSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrowUpRight, Compass, Loader2, Settings, X } from 'lucide-react';
import type { AppSettings, ItemCategory, ItineraryItem } from '../types';
import {
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  sortItemsByTime,
} from '../lib/dates';
import {
  geocodeBatch,
  getDirectionsUrl,
  openDirections,
} from '../lib/maps';
import {
  findAirportByCode,
  resolveItemTransitTimezones,
} from '../data/transitHubs';
import { CategoryGlyph } from './GeometricMark';
import { DayJumpMenu } from './DayJumpMenu';
import type { LocationPoint } from '../types';

interface MapViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  todayIso: string;
  onSelectDay: (day: string | 'all') => void;
  items: ItineraryItem[];
  resolvedTheme: 'light' | 'dark';
  settings: AppSettings;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenSettings: () => void;
  syncDotColor?: string;
  tripThemeBg?: string;
  onEditItem: (item: ItineraryItem) => void;
  onUpdateItemCoords: (itemId: string, lat: number, lng: number) => void;
}

const STYLE_URLS = {
  light: 'https://tiles.openfreemap.org/styles/bright',
  dark: 'https://tiles.openfreemap.org/styles/fiord',
} as const;

const ENGLISH_TEXT_EXPR: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  '',
];

const styleCache: Partial<Record<'light' | 'dark', StyleSpecification>> = {};

function parseColorToLightnessAndAlpha(
  color: string
): { l: number; a: number } | null {
  const s = color.trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw = hex[1];
    const r =
      parseInt(raw.length === 3 ? raw[0] + raw[0] : raw.slice(0, 2), 16) / 255;
    const g =
      parseInt(raw.length === 3 ? raw[1] + raw[1] : raw.slice(2, 4), 16) / 255;
    const b =
      parseInt(raw.length === 3 ? raw[2] + raw[2] : raw.slice(4, 6), 16) / 255;
    const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    return { l: l * 100, a: 1 };
  }
  const hsl = s.match(
    /^hsla?\(\s*[\d.]+\s*,\s*[\d.]+%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i
  );
  if (hsl) {
    return { l: parseFloat(hsl[1]), a: hsl[2] !== undefined ? parseFloat(hsl[2]) : 1 };
  }
  const rgb = s.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i
  );
  if (rgb) {
    const r = parseFloat(rgb[1]) / 255;
    const g = parseFloat(rgb[2]) / 255;
    const b = parseFloat(rgb[3]) / 255;
    const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    return { l: l * 100, a: rgb[4] !== undefined ? parseFloat(rgb[4]) : 1 };
  }
  return null;
}

/**
 * Strip cold blue saturation from Fiord colors and map into warm obsidian/graphite
 * (hue 45°, saturation 3–4%) matching Itinerant's #131312 dark theme.
 */
function toWarmGraphite(value: unknown, isText = false): unknown {
  if (typeof value === 'string') {
    const parsed = parseColorToLightnessAndAlpha(value);
    if (!parsed) return value;
    // Deepen dark/midtone fills so land & roads sit in rich charcoal rather than bright slate;
    // keep text labels crisp and legible in warm silver.
    const mappedL = isText
      ? Math.max(14, Math.min(84, parsed.l * 1.05))
      : Math.max(7, Math.min(58, parsed.l * 0.56));
    const sat = isText ? 5 : 3;
    return parsed.a < 0.999
      ? `hsla(45, ${sat}%, ${mappedL.toFixed(1)}%, ${parsed.a})`
      : `hsl(45, ${sat}%, ${mappedL.toFixed(1)}%)`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toWarmGraphite(item, isText));
  }
  return value;
}

function applyObsidianDarkLayer(
  layer: StyleSpecification['layers'][number]
): StyleSpecification['layers'][number] {
  const id = layer.id.toLowerCase();
  const rawPaint =
    'paint' in layer && layer.paint
      ? ({ ...(layer.paint as Record<string, unknown>) } as Record<string, unknown>)
      : null;

  if (!rawPaint) return layer;

  // Desaturate all color properties across every layer first
  for (const key of Object.keys(rawPaint)) {
    if (key.includes('color')) {
      const isText = key === 'text-color';
      rawPaint[key] = toWarmGraphite(rawPaint[key], isText);
    }
  }

  // Hand-tune key cartographic anchor layers for high-contrast architectural obsidian/graphite
  if (id === 'background') {
    rawPaint['background-color'] = '#1b1b19';
  } else if (id === 'water') {
    rawPaint['fill-color'] = '#0d0d0c';
  } else if (id === 'waterway') {
    rawPaint['line-color'] = '#111110';
    rawPaint['line-opacity'] = 0.9;
  } else if (id === 'building') {
    rawPaint['fill-color'] = '#242421';
    rawPaint['fill-opacity'] = 0.65;
  } else if (id === 'park' || id === 'landcover_wood') {
    rawPaint['fill-color'] = '#1f211d';
    rawPaint['fill-opacity'] = 0.55;
  } else if (id === 'park_outline') {
    rawPaint['line-color'] = '#2a2c27';
  } else if (id === 'landuse_residential') {
    rawPaint['fill-color'] = '#1e1e1c';
    rawPaint['fill-opacity'] = 0.45;
  } else if (id === 'road_area_pier' || id === 'road_pier') {
    if ('fill-color' in rawPaint) rawPaint['fill-color'] = '#232320';
    if ('line-color' in rawPaint) rawPaint['line-color'] = '#2c2c29';
  } else if (id === 'highway_minor' || id === 'highway_path') {
    rawPaint['line-color'] = '#2e2e2b';
  } else if (id === 'highway_major_casing' || id === 'highway_motorway_casing') {
    rawPaint['line-color'] = '#40403c';
  } else if (id === 'highway_major_inner' || id === 'tunnel_motorway_inner') {
    rawPaint['line-color'] = '#252522';
  } else if (id === 'highway_major_subtle') {
    rawPaint['line-color'] = '#343430';
  } else if (id.startsWith('railway')) {
    rawPaint['line-color'] = id.includes('dash') ? '#3b3b37' : '#181816';
  } else if (id === 'highway_name_other' || id === 'water_name') {
    rawPaint['text-color'] = '#9c9a92';
    rawPaint['text-halo-color'] = '#141412';
  } else if (id === 'highway_ref') {
    rawPaint['text-color'] = '#c9c7bf';
    rawPaint['text-halo-color'] = '#141412';
  } else if (id.startsWith('place_')) {
    const isMajor =
      id.includes('city') || id.includes('town') || id.includes('country');
    rawPaint['text-color'] = isMajor ? '#dcdad2' : '#a8a69e';
    rawPaint['text-halo-color'] = 'rgba(18, 18, 16, 0.85)';
  }

  return {
    ...layer,
    paint: rawPaint,
  } as StyleSpecification['layers'][number];
}

async function loadEnglishStyle(
  theme: 'light' | 'dark'
): Promise<StyleSpecification> {
  if (styleCache[theme]) return styleCache[theme]!;

  const res = await fetch(STYLE_URLS[theme]);
  if (!res.ok) throw new Error('Failed to load map style');
  const style = (await res.json()) as StyleSpecification;

  const layers = (style.layers || [])
    // Remove dashed ferry lines in oceans for clean water presentation
    .filter((layer) => !layer.id.toLowerCase().includes('ferry'))
    .map((layer) => {
      let nextLayer = layer;
      if (
        nextLayer.type === 'symbol' &&
        nextLayer.layout &&
        'text-field' in nextLayer.layout &&
        !nextLayer.id.includes('shield')
      ) {
        nextLayer = {
          ...nextLayer,
          layout: {
            ...nextLayer.layout,
            'text-field': ENGLISH_TEXT_EXPR,
          },
        };
      }
      if (theme === 'dark') {
        nextLayer = applyObsidianDarkLayer(nextLayer);
      }
      return nextLayer;
    });

  const processed: StyleSpecification = { ...style, layers };
  styleCache[theme] = processed;
  return processed;
}

function getPinHex(category: ItemCategory, dark: boolean): string {
  switch (category) {
    case 'flight':
      return dark ? '#E25B4F' : '#D63B2F';
    case 'train':
    case 'bus':
    case 'car':
      return dark ? '#6293D6' : '#1F4E8C';
    case 'stay':
      return dark ? '#D8A03C' : '#B87D14';
    case 'dining':
      return dark ? '#C87F5D' : '#8A4B2E';
    case 'ticket':
      return dark ? '#53A281' : '#26614A';
    default:
      return dark ? '#5A5A56' : '#121211';
  }
}

interface MappedPin {
  pinKey: string;
  item: ItineraryItem;
  point: LocationPoint;
  label: string;
  roleTag?: string;
  displayDate?: string;
}

interface PinGroupEntry {
  pin: MappedPin;
  number: number;
}

interface PinGroup {
  groupKey: string;
  lat: number;
  lng: number;
  entries: PinGroupEntry[];
  pinKeys: string[];
}

function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function resolvePointCoords(point?: LocationPoint): LocationPoint | null {
  if (!point) return null;
  if (typeof point.lat === 'number' && typeof point.lng === 'number') {
    return point;
  }
  const text = `${point.name || ''} ${point.address || ''}`;
  const m =
    text.match(/\(\s*([A-Z]{3})\s*\)/) ||
    text.match(/\b([A-Z]{3})\s+Airport\b/i) ||
    text.match(/^\s*([A-Z]{3})\s*$/);
  if (m?.[1]) {
    const hub = findAirportByCode(m[1]);
    if (hub) {
      return {
        name: hub.name,
        address: hub.address,
        lat: hub.lat,
        lng: hub.lng,
      };
    }
  }
  return null;
}

const ROUTE_SOURCE_ID = 'itinerant-route-source';
const ROUTE_LAYER_ID = 'itinerant-route-layer';

export const MapView: React.FC<MapViewProps> = ({
  tripDates,
  selectedDay,
  todayIso,
  onSelectDay,
  items,
  resolvedTheme,
  settings,
  panelOpen,
  onTogglePanel,
  onOpenSettings,
  syncDotColor,
  tripThemeBg,
  onEditItem,
  onUpdateItemCoords,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const markerMetaRef = useRef<
    Array<{
      group: PinGroup;
      marker: maplibregl.Marker;
      anchorEl: HTMLDivElement;
      innerEl: HTMLDivElement;
    }>
  >([]);
  const clusterMarkersRef = useRef<maplibregl.Marker[]>([]);
  const layoutRafRef = useRef<number | null>(null);
  const stopsPanelRef = useRef<HTMLDivElement | null>(null);
  const stopRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const sheetDragStartYRef = useRef<number | null>(null);
  const sheetDraggedRef = useRef(false);
  const styleLoadedRef = useRef(false);
  const appliedThemeRef = useRef<'light' | 'dark' | null>(null);
  const lastFittedSignatureRef = useRef<string>('');
  const onEditItemRef = useRef(onEditItem);
  onEditItemRef.current = onEditItem;
  const selectedIdRef = useRef<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  selectedIdRef.current = selectedId;
  const [sheetDetent, setSheetDetent] = useState<'peek' | 'half' | 'full'>('half');

  const scrollStopIntoView = (pinKey: string) => {
    const scrollNow = () => {
      const panel = stopsPanelRef.current;
      const rowEl = stopRowRefs.current.get(pinKey);
      if (!panel || !rowEl) return;
      const panelRect = panel.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();
      const targetTop =
        panel.scrollTop +
        (rowRect.top - panelRect.top) -
        Math.max(12, (panel.clientHeight - rowEl.offsetHeight) / 2);
      panel.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    };
    setSheetDetent((curr) => {
      if (curr === 'peek') {
        window.setTimeout(scrollNow, 260);
        return 'half';
      }
      scrollNow();
      return curr;
    });
  };
  const [geocoding, setGeocoding] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);

  const filteredItems = useMemo(() => {
    const list =
      selectedDay === 'all' ? items : items.filter((i) => i.date === selectedDay);
    return sortItemsByTime(list);
  }, [items, selectedDay]);

  const mappedPins = useMemo<MappedPin[]>(() => {
    const pins: MappedPin[] = [];
    for (const item of filteredItems) {
      const dep = resolvePointCoords(item.location);
      const arr = resolvePointCoords(item.arrivalLocation);
      if (dep) {
        pins.push({
          pinKey: `${item.id}:dep`,
          item,
          point: dep,
          label: arr ? `${dep.name || item.title}` : item.title,
          roleTag: arr ? 'Departure' : undefined,
          displayDate: item.date,
        });
      }
      if (arr) {
        const isMultiDayCapable =
          item.category === 'flight' || item.category === 'train' || item.category === 'bus';
        const tzPair = isMultiDayCapable ? resolveItemTransitTimezones(item) : {};
        const timing = formatTimezoneAwareDuration(
          item.date,
          item.startTime,
          item.endTime,
          tzPair.depTz,
          tzPair.arrTz,
          item.endDate,
          isMultiDayCapable
        );
        const sameSpot =
          dep &&
          Math.abs((dep.lat ?? 0) - (arr.lat ?? 0)) < 0.001 &&
          Math.abs((dep.lng ?? 0) - (arr.lng ?? 0)) < 0.001;
        if (!sameSpot) {
          pins.push({
            pinKey: `${item.id}:arr`,
            item,
            point: arr,
            label: arr.name || item.title,
            roleTag: 'Arrival',
            displayDate: timing.resolvedEndDate,
          });
        }
      }
    }

    // When isolated to a single day, also pin arrivals of overnight flights/transit,
    // ongoing multi-night stays, and returning rental cars on that day
    if (selectedDay !== 'all') {
      for (const item of items) {
        if (item.date === selectedDay) continue;

        if (item.category === 'stay' && item.endDate && item.endDate > item.date) {
          if (selectedDay > item.date && selectedDay <= item.endDate) {
            const loc = resolvePointCoords(item.location);
            if (loc) {
              pins.unshift({
                pinKey: `${item.id}:stay-day`,
                item,
                point: loc,
                label: item.title,
                roleTag: selectedDay === item.endDate ? 'Check-out' : 'Staying',
                displayDate: selectedDay,
              });
            }
          }
          continue;
        }

        if (item.category === 'car' && item.endDate === selectedDay) {
          const drop = resolvePointCoords(item.arrivalLocation || item.location);
          if (drop) {
            pins.unshift({
              pinKey: `${item.id}:dropoff-day`,
              item,
              point: drop,
              label: drop.name || item.title,
              roleTag: 'Drop-off',
              displayDate: selectedDay,
            });
          }
          continue;
        }

        if (
          item.category !== 'flight' &&
          item.category !== 'train' &&
          item.category !== 'bus'
        ) {
          continue;
        }
        const arr = resolvePointCoords(item.arrivalLocation);
        if (!arr) continue;
        const tzPair = resolveItemTransitTimezones(item);
        const timing = formatTimezoneAwareDuration(
          item.date,
          item.startTime,
          item.endTime,
          tzPair.depTz,
          tzPair.arrTz,
          item.endDate,
          true
        );
        if (timing.resolvedEndDate === selectedDay && timing.dayDelta !== 0) {
          pins.unshift({
            pinKey: `${item.id}:arr-day`,
            item,
            point: arr,
            label: arr.name || item.title,
            roleTag: 'Arrival',
            displayDate: selectedDay,
          });
        }
      }
    }

    return pins;
  }, [filteredItems, items, selectedDay]);

  const unmappedItems = useMemo(
    () =>
      filteredItems.filter(
        (i) => Boolean(i.location?.address) && !resolvePointCoords(i.location)
      ),
    [filteredItems]
  );

  const { pinGroups, pinToGroupKey } = useMemo(() => {
    const groups: PinGroup[] = [];
    const lookup = new Map<string, string>();

    mappedPins.forEach((pin, idx) => {
      const lat = pin.point.lat!;
      const lng = pin.point.lng!;
      const number = idx + 1;

      // Co-located stops within 100 meters (same building or station/bus plaza) share one clean pill
      const existing = groups.find(
        (g) => metersBetween(g.lat, g.lng, lat, lng) <= 100
      );
      if (existing) {
        const count = existing.entries.length;
        existing.lat = (existing.lat * count + lat) / (count + 1);
        existing.lng = (existing.lng * count + lng) / (count + 1);
        existing.entries.push({ pin, number });
        existing.pinKeys.push(pin.pinKey);
      } else {
        groups.push({
          groupKey: pin.pinKey,
          lat,
          lng,
          entries: [{ pin, number }],
          pinKeys: [pin.pinKey],
        });
      }
    });

    for (const g of groups) {
      g.groupKey = g.pinKeys.join('|');
      for (const pk of g.pinKeys) {
        lookup.set(pk, g.groupKey);
      }
    }

    return { pinGroups: groups, pinToGroupKey: lookup };
  }, [mappedPins]);

  const boundsSignature = useMemo(
    () =>
      mappedPins
        .map(
          (p) =>
            `${p.pinKey}@${p.point.lat?.toFixed(4) ?? ''},${p.point.lng?.toFixed(4) ?? ''}`
        )
        .join('|'),
    [mappedPins]
  );

  const getMapPadding = (targetDetent: 'peek' | 'half' | 'full' = sheetDetent) => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    if (isDesktop) {
      return {
        top: 84,
        bottom: 56,
        left: 64,
        right: panelOpen ? 364 : 64,
      };
    }
    const bottomPad =
      targetDetent === 'peek' ? 160 : targetDetent === 'full' ? 360 : 336;
    return {
      top: 92,
      bottom: bottomPad,
      left: 36,
      right: 36,
    };
  };

  // Initialize MapLibre GL map once (style is loaded cleanly by the theme effect below)
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapElRef.current,
      center: [139.72, 35.67],
      zoom: 11,
      attributionControl: false,
    });

    map.addControl(
      new maplibregl.AttributionControl({ compact: false }),
      'bottom-right'
    );

    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'bottom-left'
    );

    map.on('style.load', () => {
      styleLoadedRef.current = true;
      setStyleVersion((v) => v + 1);
    });

    mapRef.current = map;
    appliedThemeRef.current = null;
    lastFittedSignatureRef.current = '';

    const timer = window.setTimeout(() => map.resize(), 120);

    return () => {
      window.clearTimeout(timer);
      if (layoutRafRef.current !== null) {
        window.cancelAnimationFrame(layoutRafRef.current);
        layoutRafRef.current = null;
      }
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      markerMetaRef.current = [];
      clusterMarkersRef.current.forEach((m) => m.remove());
      clusterMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      styleLoadedRef.current = false;
      appliedThemeRef.current = null;
      lastFittedSignatureRef.current = '';
    };
  }, []);

  // Load initial style once and swap cleanly only when resolvedTheme actually changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedThemeRef.current === resolvedTheme) return;
    let cancelled = false;
    appliedThemeRef.current = resolvedTheme;

    loadEnglishStyle(resolvedTheme)
      .then((style) => {
        if (!cancelled && mapRef.current) {
          styleLoadedRef.current = false;
          mapRef.current.setStyle(style);
        }
      })
      .catch(() => {
        if (!cancelled) appliedThemeRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedTheme]);

  // Render Option A Paul Rand circular pins:
  // - Individual stop: filled category-colored circle with sequence number
  // - Collapsed group (co-located stops OR zoomed-out geographic cluster):
  //   crisp white/dark circle with concentric dashed outer ring + "+" (no number, no pills)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const previouslyOpenGroupKey = Array.from(markersRef.current.entries()).find(
      ([, m]) => m.getPopup()?.isOpen()
    )?.[0];

    let rebuilding = true;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();
    markerMetaRef.current = [];
    clusterMarkersRef.current.forEach((m) => m.remove());
    clusterMarkersRef.current = [];
    rebuilding = false;

    const dark = resolvedTheme === 'dark';
    const PLUS_ICON_SVG =
      '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 2.5v9M2.5 7h9"/></svg>';

    pinGroups.forEach((group) => {
      const { entries } = group;
      const isMulti = entries.length > 1;
      const first = entries[0];

      const anchorEl = document.createElement('div');
      anchorEl.className = 'rand-pin-anchor';

      const pinEl = document.createElement('div');
      if (isMulti) {
        pinEl.className = 'rand-map-group-pin';
        pinEl.innerHTML = PLUS_ICON_SVG;
        const label = `${entries.length} stops at this location`;
        pinEl.title = label;
        pinEl.setAttribute('aria-label', label);
      } else {
        pinEl.className = 'rand-map-pin';
        pinEl.style.background = getPinHex(first.pin.item.category, dark);
        pinEl.textContent = String(first.number);
      }
      anchorEl.appendChild(pinEl);

      const popupEl = document.createElement('div');

      if (!isMulti) {
        const pin = first.pin;
        const dirUrl = getDirectionsUrl(pin.point, settings.mapsProvider);
        const safeTitle = escapeHtml(pin.label);
        const shortAddr = escapeHtml(pin.point.address || '');
        const dateCompact = formatDayHeading(pin.displayDate || pin.item.date).compact;
        const timeLabel = formatTime(
          pin.roleTag === 'Arrival' && pin.item.endTime
            ? pin.item.endTime
            : pin.item.startTime,
          settings.timeFormat
        );
        const metaLine = [pin.roleTag, dateCompact, timeLabel]
          .filter(Boolean)
          .join(' · ');

        popupEl.className = 'map-callout';
        popupEl.innerHTML = `
          <button type="button" class="map-callout-title-btn" data-open-detail="1">
            <span class="map-callout-title">${safeTitle}</span>
            <span class="map-callout-chevron" aria-hidden="true">›</span>
          </button>
          <div class="map-callout-meta tabular">${metaLine}</div>
          ${
            shortAddr
              ? `<a href="${dirUrl}" target="_blank" rel="noopener noreferrer" data-maps-route="1" class="address-link map-callout-addr">
                   <span class="address-text">${shortAddr}</span>
                   <span aria-hidden="true">↗</span>
                 </a>`
              : ''
          }
        `;
        popupEl.addEventListener('click', (ev) => {
          const target = ev.target as HTMLElement | null;
          if (target?.closest('a[data-maps-route="1"]')) return;
          ev.stopPropagation();
          onEditItemRef.current(pin.item);
        });
        const routeLink = popupEl.querySelector('a[data-maps-route="1"]');
        routeLink?.addEventListener('click', (ev) => {
          openDirections(pin.point, settings.mapsProvider, ev);
        });
      } else {
        const sharedPoint = first.pin.point;
        const dirUrl = getDirectionsUrl(sharedPoint, settings.mapsProvider);
        const shortAddr = escapeHtml(sharedPoint.address || sharedPoint.name || '');

        popupEl.className = 'map-callout map-callout-multi';
        const rowsHtml = entries
          .map(({ pin, number }) => {
            const safeTitle = escapeHtml(pin.label);
            const dateCompact = formatDayHeading(
              pin.displayDate || pin.item.date
            ).compact;
            const timeLabel = formatTime(
              pin.roleTag === 'Arrival' && pin.item.endTime
                ? pin.item.endTime
                : pin.item.startTime,
              settings.timeFormat
            );
            const metaLine = [pin.roleTag, dateCompact, timeLabel]
              .filter(Boolean)
              .join(' · ');
            const badgeColor = getPinHex(pin.item.category, dark);
            return `
              <button type="button" class="map-callout-stop-row" data-pin-key="${escapeHtml(pin.pinKey)}">
                <span class="map-callout-stop-num tabular" style="background:${badgeColor}">${number}</span>
                <span class="map-callout-stop-info">
                  <span class="map-callout-stop-title">${safeTitle}</span>
                  <span class="map-callout-meta tabular">${metaLine}</span>
                </span>
                <span class="map-callout-chevron" aria-hidden="true">›</span>
              </button>
            `;
          })
          .join('');

        popupEl.innerHTML = `
          <div class="map-callout-multi-list">${rowsHtml}</div>
          ${
            shortAddr
              ? `<a href="${dirUrl}" target="_blank" rel="noopener noreferrer" data-maps-route="1" class="address-link map-callout-addr map-callout-multi-addr">
                   <span class="address-text">${shortAddr}</span>
                   <span aria-hidden="true">↗</span>
                 </a>`
              : ''
          }
        `;

        const entryByKey = new Map(entries.map((e) => [e.pin.pinKey, e.pin]));
        popupEl.querySelectorAll<HTMLButtonElement>('button[data-pin-key]').forEach((btn) => {
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const pk = btn.dataset.pinKey;
            const hit = pk ? entryByKey.get(pk) : undefined;
            if (hit) onEditItemRef.current(hit.item);
          });
        });
        const routeLink = popupEl.querySelector('a[data-maps-route="1"]');
        routeLink?.addEventListener('click', (ev) => {
          openDirections(sharedPoint, settings.mapsProvider, ev);
        });
      }

      const popup = new maplibregl.Popup({
        offset: 18,
        closeButton: false,
        focusAfterOpen: false,
        maxWidth: isMulti ? '284px' : '264px',
      }).setDOMContent(popupEl);

      popup.on('close', () => {
        if (
          !rebuilding &&
          selectedIdRef.current &&
          group.pinKeys.includes(selectedIdRef.current)
        ) {
          setSelectedId(null);
        }
      });

      anchorEl.addEventListener('click', () => {
        const focusKey = first.pin.pinKey;
        setSelectedId(focusKey);
        markersRef.current.forEach((m, id) => {
          const otherPopup = m.getPopup();
          if (id !== group.groupKey && otherPopup?.isOpen()) m.togglePopup();
        });
        scrollStopIntoView(focusKey);
      });

      const marker = new maplibregl.Marker({ element: anchorEl })
        .setLngLat([group.lng, group.lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(group.groupKey, marker);
      markerMetaRef.current.push({ group, marker, anchorEl, innerEl: pinEl });

      if (previouslyOpenGroupKey === group.groupKey) {
        marker.togglePopup();
      }
    });

    // Option A overlap & clustering layout:
    // - Regional zoom (< 13): ANY 2+ colliding pins within 56px merge completely into one
    //   concentric dashed-ring "+" circle, hiding 100% of absorbed pins underneath.
    // - Street zoom (>= 13): 4+ colliding pins within 46px collapse into a dashed-ring circle;
    //   2–3 distinct nearby pins within 36px gently nudge apart and settle back to 0px on zoom-in.
    const applyOverlapLayout = () => {
      const itemsMeta = markerMetaRef.current;
      if (itemsMeta.length === 0) return;

      clusterMarkersRef.current.forEach((cm) => cm.remove());
      clusterMarkersRef.current = [];

      const zoom = map.getZoom();
      const projected = itemsMeta.map((m) => map.project([m.group.lng, m.group.lat]));
      const clusteredIndices = new Set<number>();

      // Never hide a pin whose popup is currently open
      const openPopupIndices = new Set<number>();
      itemsMeta.forEach((m, idx) => {
        if (m.marker.getPopup()?.isOpen()) openPopupIndices.add(idx);
      });

      const isRegional = zoom < 13;
      const clusterRadius = isRegional ? 56 : 46;
      const minClusterSize = isRegional ? 2 : 4;

      interface ClusterBucket {
        members: number[];
        cx: number;
        cy: number;
      }

      const buckets: ClusterBucket[] = [];

      if (zoom < 15.5 && itemsMeta.length >= minClusterSize) {
        const visited = new Set<number>(openPopupIndices);

        for (let i = 0; i < itemsMeta.length; i++) {
          if (visited.has(i)) continue;
          const component: number[] = [];
          const queue = [i];
          visited.add(i);

          while (queue.length > 0) {
            const curr = queue.shift()!;
            component.push(curr);
            for (let j = 0; j < itemsMeta.length; j++) {
              if (visited.has(j)) continue;
              const dx = projected[curr].x - projected[j].x;
              const dy = projected[curr].y - projected[j].y;
              if (Math.hypot(dx, dy) <= clusterRadius) {
                visited.add(j);
                queue.push(j);
              }
            }
          }

          if (component.length >= minClusterSize) {
            let sumX = 0;
            let sumY = 0;
            for (const idx of component) {
              clusteredIndices.add(idx);
              sumX += projected[idx].x;
              sumY += projected[idx].y;
            }
            buckets.push({
              members: component,
              cx: sumX / component.length,
              cy: sumY / component.length,
            });
          }
        }

        // Sweep: absorb any stray pin sitting within 54px of a cluster centroid,
        // and merge any two clusters whose centroids sit within 54px of each other
        // so zero circles can ever peek out underneath a collapsed cluster.
        const SWEEP_RADIUS = 54;
        let changed = true;
        while (changed && buckets.length > 0) {
          changed = false;

          for (let i = 0; i < itemsMeta.length; i++) {
            if (clusteredIndices.has(i) || openPopupIndices.has(i)) continue;
            let nearestBucket: ClusterBucket | null = null;
            let nearestDist = SWEEP_RADIUS;
            for (const b of buckets) {
              const d = Math.hypot(projected[i].x - b.cx, projected[i].y - b.cy);
              if (d <= nearestDist) {
                nearestDist = d;
                nearestBucket = b;
              }
            }
            if (nearestBucket) {
              nearestBucket.members.push(i);
              clusteredIndices.add(i);
              const n = nearestBucket.members.length;
              nearestBucket.cx = (nearestBucket.cx * (n - 1) + projected[i].x) / n;
              nearestBucket.cy = (nearestBucket.cy * (n - 1) + projected[i].y) / n;
              changed = true;
            }
          }

          for (let a = 0; a < buckets.length; a++) {
            for (let b = a + 1; b < buckets.length; b++) {
              const d = Math.hypot(
                buckets[a].cx - buckets[b].cx,
                buckets[a].cy - buckets[b].cy
              );
              if (d <= SWEEP_RADIUS) {
                const merged = [...buckets[a].members, ...buckets[b].members];
                let sumX = 0;
                let sumY = 0;
                for (const idx of merged) {
                  sumX += projected[idx].x;
                  sumY += projected[idx].y;
                }
                buckets[a] = {
                  members: merged,
                  cx: sumX / merged.length,
                  cy: sumY / merged.length,
                };
                buckets.splice(b, 1);
                changed = true;
                break;
              }
            }
            if (changed) break;
          }
        }

        for (const bucket of buckets) {
          let totalStops = 0;
          let sumLat = 0;
          let sumLng = 0;
          const bounds = new maplibregl.LngLatBounds();

          for (const idx of bucket.members) {
            const g = itemsMeta[idx].group;
            totalStops += g.entries.length;
            sumLat += g.lat;
            sumLng += g.lng;
            bounds.extend([g.lng, g.lat]);
          }

          const cLat = sumLat / bucket.members.length;
          const cLng = sumLng / bucket.members.length;

          const clusterAnchor = document.createElement('div');
          clusterAnchor.className = 'rand-pin-anchor';

          const clusterBtn = document.createElement('button');
          clusterBtn.type = 'button';
          clusterBtn.className = 'rand-map-group-pin';
          clusterBtn.innerHTML = PLUS_ICON_SVG;
          clusterBtn.title = `Zoom into ${totalStops} stops`;
          clusterBtn.setAttribute('aria-label', `Zoom into ${totalStops} stops`);
          clusterBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            map.fitBounds(bounds, {
              padding: getMapPadding(),
              maxZoom: 16.5,
              duration: getMotionDuration(480),
            });
          });

          clusterAnchor.appendChild(clusterBtn);

          const clusterMarker = new maplibregl.Marker({ element: clusterAnchor })
            .setLngLat([cLng, cLat])
            .addTo(map);
          clusterMarkersRef.current.push(clusterMarker);
        }
      }

      // 2. Hard-hide absorbed markers (display: none) and gently nudge remaining colliding pins
      const visibleIndices: number[] = [];
      for (let i = 0; i < itemsMeta.length; i++) {
        if (clusteredIndices.has(i)) {
          itemsMeta[i].anchorEl.style.display = 'none';
          itemsMeta[i].innerEl.style.transform = '';
        } else {
          itemsMeta[i].anchorEl.style.display = '';
          visibleIndices.push(i);
        }
      }

      const offsets = visibleIndices.map(() => ({ dx: 0, dy: 0 }));
      const radii = visibleIndices.map((idx) =>
        itemsMeta[idx].group.entries.length > 1 ? 21 : 17
      );

      for (let iter = 0; iter < 6; iter++) {
        for (let a = 0; a < visibleIndices.length; a++) {
          for (let b = a + 1; b < visibleIndices.length; b++) {
            const idxA = visibleIndices[a];
            const idxB = visibleIndices[b];
            const ax = projected[idxA].x + offsets[a].dx;
            const ay = projected[idxA].y + offsets[a].dy;
            const bx = projected[idxB].x + offsets[b].dx;
            const by = projected[idxB].y + offsets[b].dy;

            const minDist = radii[a] + radii[b] + 2;
            const vx = bx - ax;
            const vy = by - ay;
            const dist = Math.hypot(vx, vy);

            if (dist < minDist) {
              const angle =
                dist < 0.01
                  ? ((a + b) * 1.1) % (Math.PI * 2)
                  : Math.atan2(vy, vx);
              const push = (minDist - dist) * 0.52;
              const pushX = Math.cos(angle) * push;
              const pushY = Math.sin(angle) * push;

              offsets[a].dx -= pushX;
              offsets[a].dy -= pushY;
              offsets[b].dx += pushX;
              offsets[b].dy += pushY;
            }
          }
        }
      }

      const MAX_SHIFT = 28;
      for (let k = 0; k < visibleIndices.length; k++) {
        const idx = visibleIndices[k];
        const mag = Math.hypot(offsets[k].dx, offsets[k].dy);
        if (mag < 1) {
          itemsMeta[idx].innerEl.style.transform = '';
        } else {
          const scale = mag > MAX_SHIFT ? MAX_SHIFT / mag : 1;
          const fx = offsets[k].dx * scale;
          const fy = offsets[k].dy * scale;
          itemsMeta[idx].innerEl.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(1)}px, 0)`;
        }
      }
    };

    const scheduleOverlapLayout = () => {
      if (layoutRafRef.current !== null) return;
      layoutRafRef.current = window.requestAnimationFrame(() => {
        layoutRafRef.current = null;
        applyOverlapLayout();
      });
    };

    applyOverlapLayout();
    map.on('zoom', scheduleOverlapLayout);
    map.on('moveend', scheduleOverlapLayout);
    map.on('resize', scheduleOverlapLayout);

    return () => {
      rebuilding = true;
      map.off('zoom', scheduleOverlapLayout);
      map.off('moveend', scheduleOverlapLayout);
      map.off('resize', scheduleOverlapLayout);
      if (layoutRafRef.current !== null) {
        window.cancelAnimationFrame(layoutRafRef.current);
        layoutRafRef.current = null;
      }
      clusterMarkersRef.current.forEach((cm) => cm.remove());
      clusterMarkersRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinGroups, resolvedTheme, settings.mapsProvider, settings.timeFormat]);

  // Draw/update dashed sequence route line on style when ready (without touching markers or camera)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;

    const coords: [number, number][] = mappedPins.map((p) => [
      p.point.lng!,
      p.point.lat!,
    ]);
    const dark = resolvedTheme === 'dark';

    try {
      const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      };

      const existingSource = map.getSource(ROUTE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;

      if (existingSource) {
        existingSource.setData(geojson);
      } else if (coords.length >= 2) {
        map.addSource(ROUTE_SOURCE_ID, { type: 'geojson', data: geojson });
        map.addLayer({
          id: ROUTE_LAYER_ID,
          type: 'line',
          source: ROUTE_SOURCE_ID,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': dark ? '#E2E0D8' : '#121211',
            'line-width': 2.25,
            'line-opacity': 0.5,
            'line-dasharray': [2, 2.5],
          },
        });
      }
    } catch {
      // Style still transitioning; next style.load will attach it
    }
  }, [mappedPins, resolvedTheme, styleVersion]);

  const getMotionDuration = (ms: number) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return 0;
    }
    return ms;
  };

  // Fit map bounds ONLY when the set of mapped coordinates actually changes (trip/day switch or new pin),
  // never overwriting a user's focused zoom on style reload, cloud sync, or panel toggle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !boundsSignature) return;
    if (lastFittedSignatureRef.current === boundsSignature) return;
    lastFittedSignatureRef.current = boundsSignature;

    const coords: [number, number][] = mappedPins.map((p) => [
      p.point.lng!,
      p.point.lat!,
    ]);
    const fitPadding = getMapPadding('half');

    if (coords.length === 1) {
      map.easeTo({
        center: coords[0],
        zoom: 14,
        padding: fitPadding,
        duration: getMotionDuration(450),
      });
    } else if (coords.length > 1) {
      const bounds = coords.reduce(
        (b, c) => b.extend(c),
        new maplibregl.LngLatBounds(coords[0], coords[0])
      );
      map.fitBounds(bounds, {
        padding: fitPadding,
        maxZoom: 15,
        duration: getMotionDuration(500),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsSignature]);

  const handleFocusStop = (pin: MappedPin) => {
    const map = mapRef.current;
    const groupKey = pinToGroupKey.get(pin.pinKey) || pin.pinKey;
    const marker = markersRef.current.get(groupKey);
    const isPopupAlreadyOpen = Boolean(marker?.getPopup()?.isOpen());

    // Second tap on an already-focused stop row (whose callout is open) opens its full Detail Sheet
    if (selectedId === pin.pinKey && isPopupAlreadyOpen) {
      onEditItem(pin.item);
      return;
    }

    // If mobile bottom sheet is expanded full-screen, settle back to half so the map & callout are visible
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 900;
    const nextDetent = isMobile && sheetDetent === 'full' ? 'half' : sheetDetent;
    if (nextDetent !== sheetDetent) {
      setSheetDetent(nextDetent);
    }

    setSelectedId(pin.pinKey);

    if (map && pin.point.lat != null && pin.point.lng != null) {
      const targetZoom = Math.min(16, Math.max(map.getZoom(), 14.5));
      map.easeTo({
        center: [pin.point.lng, pin.point.lat],
        zoom: targetZoom,
        padding: getMapPadding(nextDetent),
        duration: getMotionDuration(500),
      });
      markersRef.current.forEach((m, id) => {
        const popup = m.getPopup();
        if (id !== groupKey && popup?.isOpen()) m.togglePopup();
      });
      if (marker && !isPopupAlreadyOpen) {
        marker.togglePopup();
      }
      // Highlight the matching row inside a multi-stop callout
      const popupRoot = marker?.getPopup()?.getElement();
      if (popupRoot) {
        popupRoot
          .querySelectorAll<HTMLElement>('.map-callout-stop-row')
          .forEach((row) => {
            row.classList.toggle('focused', row.dataset.pinKey === pin.pinKey);
          });
      }
    }
  };

  const handleLocateMissing = async () => {
    if (geocoding || unmappedItems.length === 0) return;
    setGeocoding(true);
    const queries = unmappedItems
      .map((i) => i.location?.address?.trim() || '')
      .filter(Boolean);
    const resolved = await geocodeBatch(queries, undefined, undefined, 6);
    for (const item of unmappedItems) {
      const addr = item.location?.address?.trim();
      if (!addr) continue;
      const hit = resolved.get(addr);
      if (hit) {
        onUpdateItemCoords(item.id, hit.lat, hit.lng);
      }
    }
    setGeocoding(false);
  };

  const handleSheetHandleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    sheetDragStartYRef.current = e.touches[0].clientY;
    sheetDraggedRef.current = false;
  };

  const handleSheetHandleTouchEnd = (e: React.TouchEvent) => {
    const startY = sheetDragStartYRef.current;
    sheetDragStartYRef.current = null;
    if (startY === null || e.changedTouches.length !== 1) return;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dy) >= 32) {
      sheetDraggedRef.current = true;
      if (dy < 0) {
        // Swiped up → expand
        setSheetDetent((d) => (d === 'peek' ? 'half' : 'full'));
      } else {
        // Swiped down → collapse
        setSheetDetent((d) => (d === 'full' ? 'half' : 'peek'));
      }
    }
  };

  const handleSheetHandleClick = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 900) return;
    if (sheetDraggedRef.current) {
      sheetDraggedRef.current = false;
      return;
    }
    setSheetDetent((d) => (d === 'peek' ? 'half' : d === 'half' ? 'full' : 'half'));
  };

  return (
    <main className="workspace-map-shell">
      <div className={`map-body detent-${sheetDetent}`}>
        <div className="map-canvas-wrap">
          <div ref={mapElRef} className="map-canvas" />

          {/* Mobile-only Liquid Glass Settings button at top-right of Map */}
          <button
            type="button"
            className="glass-icon-btn mobile-map-settings-btn"
            aria-label="Settings and account"
            onClick={onOpenSettings}
          >
            <Settings size={16} strokeWidth={2} />
            {syncDotColor && (
              <span
                className="mobile-settings-dot"
                style={{ background: syncDotColor }}
              />
            )}
          </button>

          {/* Mobile floating Day Pill (on Desktop, Day Pill lives in the single top toolbar) + Locate Missing */}
          <div className="map-floating-controls">
            {tripDates.length > 1 && (
              <div className="mobile-only-inline">
                <DayJumpMenu
                  tripDates={tripDates}
                  selectedDay={selectedDay}
                  todayIso={todayIso}
                  items={items}
                  allowAll={true}
                  floating={true}
                  onSelectDay={onSelectDay}
                />
              </div>
            )}

            {unmappedItems.length > 0 && (
              <button
                type="button"
                className="floating-pill-btn"
                onClick={handleLocateMissing}
                disabled={geocoding}
              >
                {geocoding ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Compass size={14} />
                )}
                <span>
                  {geocoding
                    ? 'Locating…'
                    : `Pin ${unmappedItems.length} ${
                        unmappedItems.length === 1 ? 'address' : 'addresses'
                      }`}
                </span>
              </button>
            )}
          </div>
        </div>

        <aside
          className={`map-stops-panel detent-${sheetDetent} ${
            !panelOpen ? 'desktop-hidden' : ''
          } ${tripThemeBg ? 'map-sheet-themed' : ''}`.trim()}
          style={
            tripThemeBg
              ? ({ '--trip-bg': tripThemeBg } as React.CSSProperties)
              : undefined
          }
        >
          <div
            className="map-sheet-handle"
            onTouchStart={handleSheetHandleTouchStart}
            onTouchEnd={handleSheetHandleTouchEnd}
            onClick={handleSheetHandleClick}
          >
            <div className="map-sheet-grabber" aria-hidden="true" />
            <div className="map-stops-panel-header">
              <div
                style={{
                  fontSize: 'var(--type-caption)',
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--ink-muted)',
                }}
              >
                {mappedPins.length} Mapped{' '}
                {mappedPins.length === 1 ? 'Location' : 'Locations'}
              </div>
              <button
                type="button"
                className="icon-btn map-panel-close-btn"
                style={{ width: 28, height: 28 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePanel();
                }}
                aria-label="Hide locations list"
                title="Hide locations list"
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>
          </div>

          <div className="map-stops-scroll" ref={stopsPanelRef}>
            {mappedPins.length === 0 ? (
              <p style={{ color: 'var(--ink-secondary)', fontSize: 'var(--type-subhead)', margin: '4px 0 0' }}>
                No pinned locations for this selection yet. Add an address or airport to
                any stop and it will appear here automatically.
              </p>
            ) : (
              mappedPins.map((pin, idx) => {
                const color = getPinHex(pin.item.category, resolvedTheme === 'dark');
                return (
                  <div
                    key={pin.pinKey}
                    ref={(el) => {
                      if (el) stopRowRefs.current.set(pin.pinKey, el);
                      else stopRowRefs.current.delete(pin.pinKey);
                    }}
                    className={`map-stop-row ${selectedId === pin.pinKey ? 'selected' : ''}`}
                    onClick={() => handleFocusStop(pin)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleFocusStop(pin);
                      }
                    }}
                  >
                    <span
                      className="map-pin-badge tabular"
                      style={{ background: color }}
                    >
                      {idx + 1}
                    </span>
                    <div className="map-stop-body">
                      <div
                        style={{
                          fontSize: 'var(--type-headline)',
                          fontWeight: 600,
                          lineHeight: 1.3,
                          letterSpacing: '-0.015em',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <CategoryGlyph category={pin.item.category} size={16} />
                        <span>{pin.label}</span>
                      </div>
                      <div
                        className="tabular"
                        style={{
                          fontSize: 'var(--type-subhead)',
                          lineHeight: 1.4,
                          color: 'var(--ink-secondary)',
                        }}
                      >
                        {pin.roleTag ? `${pin.roleTag} · ` : ''}
                        {formatDayHeading(pin.displayDate || pin.item.date).compact} ·{' '}
                        {formatTime(
                          pin.roleTag === 'Arrival' && pin.item.endTime
                            ? pin.item.endTime
                            : pin.item.startTime,
                          settings.timeFormat
                        )}
                      </div>
                      {pin.point.address && (
                        <a
                          href={getDirectionsUrl(pin.point, settings.mapsProvider)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="address-link"
                          onClick={(e) => openDirections(pin.point, settings.mapsProvider, e)}
                        >
                          <span className="address-text">{pin.point.address}</span>
                          <ArrowUpRight size={13} strokeWidth={1.75} style={{ flexShrink: 0 }} />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </main>
  );
};

export default MapView;

