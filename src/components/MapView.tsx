import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {
  type ExpressionSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowUpRight,
  Compass,
  Loader2,
  Minus,
  Plus,
  Scan,
  Settings,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  DesktopLayout,
  ItemCategory,
  ItineraryItem,
  LocationPoint,
  MobileSheetDetent,
} from '../types';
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
import { DayJumpMenu } from './DayJumpMenu';
import { CategoryGlyph } from './GeometricMark';

interface MapViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  todayIso: string;
  onSelectDay: (day: string | 'all') => void;
  items: ItineraryItem[];
  resolvedTheme: 'light' | 'dark';
  settings: AppSettings;
  desktopLayout: DesktopLayout;
  mobileDetent: MobileSheetDetent;
  panelOpen: boolean;
  onTogglePanel: () => void;
  highlightedItemId?: string | null;
  onSelectPinItem?: (item: ItineraryItem) => void;
  onOpenItemDetail: (item: ItineraryItem) => void;
  onOpenSettings: () => void;
  syncDotColor?: string;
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
 * matching Itinerant's #131312 dark theme.
 */
function toWarmGraphite(value: unknown, isText = false): unknown {
  if (typeof value === 'string') {
    const parsed = parseColorToLightnessAndAlpha(value);
    if (!parsed) return value;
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

  for (const key of Object.keys(rawPaint)) {
    if (key.includes('color')) {
      const isText = key === 'text-color';
      rawPaint[key] = toWarmGraphite(rawPaint[key], isText);
    }
  }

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

export const MapView: React.FC<MapViewProps> = ({
  tripDates,
  selectedDay,
  todayIso,
  onSelectDay,
  items,
  resolvedTheme,
  settings,
  desktopLayout,
  mobileDetent,
  panelOpen,
  onTogglePanel,
  highlightedItemId,
  onSelectPinItem,
  onOpenItemDetail,
  onOpenSettings,
  syncDotColor,
  onUpdateItemCoords,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopsPanelRef = useRef<HTMLDivElement | null>(null);
  const stopRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const markerMetaRef = useRef<
    Array<{
      pin: MappedPin;
      number: number;
      lat: number;
      lng: number;
      marker: maplibregl.Marker;
      anchorEl: HTMLDivElement;
      innerEl: HTMLDivElement;
    }>
  >([]);
  const clusterMarkersRef = useRef<maplibregl.Marker[]>([]);
  const layoutRafRef = useRef<number | null>(null);
  const appliedThemeRef = useRef<'light' | 'dark' | null>(null);
  const lastFittedSignatureRef = useRef<string>('');
  const isFittingOverviewRef = useRef(false);
  const overviewZoomRef = useRef<number | null>(null);
  const onOpenDetailRef = useRef(onOpenItemDetail);
  onOpenDetailRef.current = onOpenItemDetail;
  const onSelectPinRef = useRef(onSelectPinItem);
  onSelectPinRef.current = onSelectPinItem;
  const selectedIdRef = useRef<string | null>(null);
  const hoveredItemIdRef = useRef<string | null>(null);
  const highlightedItemIdRef = useRef<string | null>(highlightedItemId ?? null);
  highlightedItemIdRef.current = highlightedItemId ?? null;
  const mobileDetentRef = useRef<MobileSheetDetent>(mobileDetent);
  mobileDetentRef.current = mobileDetent;
  const panelOpenRef = useRef<boolean>(panelOpen);
  panelOpenRef.current = panelOpen;
  const mappedPinsRef = useRef<MappedPin[]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  selectedIdRef.current = selectedId;
  const [showOverview, setShowOverview] = useState(false);
  const [geocoding, setGeocoding] = useState(false);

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

  mappedPinsRef.current = mappedPins;

  const unmappedItems = useMemo(
    () =>
      filteredItems.filter(
        (i) => Boolean(i.location?.address) && !resolvePointCoords(i.location)
      ),
    [filteredItems]
  );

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

  const getMapPadding = (targetDetent: MobileSheetDetent = mobileDetentRef.current) => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    if (isDesktop) {
      return {
        top: 88,
        bottom: 64,
        left: 72,
        right: panelOpenRef.current ? 368 : 72,
      };
    }
    const vh =
      (mapElRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 760));
    if (targetDetent === 'peek') {
      return {
        top: 68,
        bottom: Math.min(vh - 120, Math.round(vh * 0.68) + 18),
        left: 34,
        right: 34,
      };
    }
    if (targetDetent === 'map') {
      return {
        top: 84,
        bottom: 164,
        left: 36,
        right: 36,
      };
    }
    // 'half' or 'full' (ready state)
    return {
      top: 82,
      bottom: Math.min(vh - 150, Math.round(vh * 0.48) + 22),
      left: 36,
      right: 36,
    };
  };

  const getContextualStopZoom = (category: ItemCategory, currentZoom: number) => {
    if (category === 'flight') {
      // Whole airport footprint + surrounding highways / metro context
      return Math.min(13.2, Math.max(currentZoom, 12.4));
    }
    if (category === 'train' || category === 'bus' || category === 'car') {
      return Math.min(13.8, Math.max(currentZoom, 13.0));
    }
    // Neighborhood context (~1–2 km across) rather than single-building zoom
    return Math.min(14.0, Math.max(currentZoom, 13.2));
  };

  const getDetailMapPadding = () => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    if (isDesktop) {
      return {
        top: 84,
        bottom: 56,
        left: 72,
        right: 430,
      };
    }
    const vh =
      mapElRef.current?.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 760);
    return {
      top: 72,
      bottom: Math.min(vh - 140, Math.round(vh * 0.56) + 12),
      left: 36,
      right: 36,
    };
  };

  const getMotionDuration = (ms: number) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return 0;
    }
    return ms;
  };

  // Initialize MapLibre GL map once + observe container resizes (split <-> map <-> sidebar toggle)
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

    mapRef.current = map;
    appliedThemeRef.current = null;
    lastFittedSignatureRef.current = '';

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    if (ro && mapElRef.current) ro.observe(mapElRef.current);

    const timer = window.setTimeout(() => map.resize(), 120);

    return () => {
      window.clearTimeout(timer);
      ro?.disconnect();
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

  // Render individual color-coded numbered pins + zoom-driven charcoal/off-white "+" clusters
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const previouslyOpenPinKey = Array.from(markersRef.current.entries()).find(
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
      '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true" style="display:block"><path d="M6 1.5v9M1.5 6h9"/></svg>';

    mappedPins.forEach((pin, idx) => {
      const number = idx + 1;
      const lat = pin.point.lat!;
      const lng = pin.point.lng!;

      const anchorEl = document.createElement('div');
      anchorEl.className = 'rand-pin-anchor';

      const pinEl = document.createElement('div');
      pinEl.className =
        selectedIdRef.current === pin.pinKey
          ? 'rand-map-pin is-selected'
          : 'rand-map-pin';
      pinEl.style.background = getPinHex(pin.item.category, dark);
      pinEl.textContent = String(number);
      anchorEl.appendChild(pinEl);

      const dirUrl = getDirectionsUrl(pin.point, settings.mapsProvider);
      const safeTitle = escapeHtml(pin.label);
      const shortAddr = escapeHtml(pin.point.address || '');
      const dateCompact = formatDayHeading(pin.displayDate || pin.item.date).compact;
      const timeLabel =
        formatTime(
          pin.roleTag === 'Arrival' && pin.item.endTime
            ? pin.item.endTime
            : pin.item.startTime,
          settings.timeFormat
        ) || 'Anytime';
      const metaLine = [pin.roleTag, dateCompact, timeLabel]
        .filter(Boolean)
        .join(' · ');

      const popupEl = document.createElement('div');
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
        onOpenDetailRef.current(pin.item);
      });
      const routeLink = popupEl.querySelector('a[data-maps-route="1"]');
      routeLink?.addEventListener('click', (ev) => {
        openDirections(pin.point, settings.mapsProvider, ev);
      });

      const popup = new maplibregl.Popup({
        offset: [0, -18],
        closeButton: false,
        focusAfterOpen: false,
        maxWidth: '264px',
      }).setDOMContent(popupEl);

      popup.on('close', () => {
        if (!rebuilding && selectedIdRef.current === pin.pinKey) {
          setSelectedId(null);
        }
      });

      anchorEl.addEventListener('click', () => {
        setSelectedId(pin.pinKey);
        markersRef.current.forEach((m, id) => {
          const otherPopup = m.getPopup();
          if (id !== pin.pinKey && otherPopup?.isOpen()) m.togglePopup();
        });
        onSelectPinRef.current?.(pin.item);
      });

      const marker = new maplibregl.Marker({ element: anchorEl })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(pin.pinKey, marker);
      markerMetaRef.current.push({
        pin,
        number,
        lat,
        lng,
        marker,
        anchorEl,
        innerEl: pinEl,
      });

      if (previouslyOpenPinKey === pin.pinKey) {
        marker.togglePopup();
      }
    });

    const applyOverlapLayout = () => {
      const itemsMeta = markerMetaRef.current;
      if (itemsMeta.length === 0) return;

      clusterMarkersRef.current.forEach((cm) => cm.remove());
      clusterMarkersRef.current = [];

      const zoom = map.getZoom();
      const projected = itemsMeta.map((m) => map.project([m.lng, m.lat]));
      const clusteredIndices = new Set<number>();

      const openPopupIndices = new Set<number>();
      itemsMeta.forEach((m, idx) => {
        if (m.marker.getPopup()?.isOpen()) openPopupIndices.add(idx);
      });

      if (zoom < 12.0 && itemsMeta.length >= 2) {
        const CLUSTER_RADIUS = 52;
        const SWEEP_RADIUS = 50;

        interface ClusterBucket {
          members: number[];
          cx: number;
          cy: number;
        }

        const buckets: ClusterBucket[] = [];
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
              if (Math.hypot(dx, dy) <= CLUSTER_RADIUS) {
                visited.add(j);
                queue.push(j);
              }
            }
          }

          if (component.length >= 2) {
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
          let sumLat = 0;
          let sumLng = 0;
          const bounds = new maplibregl.LngLatBounds();

          for (const idx of bucket.members) {
            const m = itemsMeta[idx];
            sumLat += m.lat;
            sumLng += m.lng;
            bounds.extend([m.lng, m.lat]);
          }

          const cLat = sumLat / bucket.members.length;
          const cLng = sumLng / bucket.members.length;

          let maxMeters = 0;
          for (let a = 0; a < bucket.members.length; a++) {
            for (let b = a + 1; b < bucket.members.length; b++) {
              const ma = itemsMeta[bucket.members[a]];
              const mb = itemsMeta[bucket.members[b]];
              const dist = metersBetween(ma.lat, ma.lng, mb.lat, mb.lng);
              if (dist > maxMeters) maxMeters = dist;
            }
          }

          const clusterAnchor = document.createElement('div');
          clusterAnchor.className = 'rand-pin-anchor';

          const clusterBtn = document.createElement('button');
          clusterBtn.type = 'button';
          clusterBtn.className = 'rand-map-group-pin';
          clusterBtn.innerHTML = PLUS_ICON_SVG;
          clusterBtn.title = `Zoom into ${bucket.members.length} stops`;
          clusterBtn.setAttribute(
            'aria-label',
            `Zoom into ${bucket.members.length} stops`
          );
          clusterBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (maxMeters <= 80) {
              map.easeTo({
                center: [cLng, cLat],
                zoom: Math.max(map.getZoom() + 1.5, 12.6),
                padding: getMapPadding(),
                duration: getMotionDuration(460),
              });
            } else {
              map.fitBounds(bounds, {
                padding: getMapPadding(),
                maxZoom: 13.2,
                duration: getMotionDuration(460),
              });
            }
          });

          clusterAnchor.appendChild(clusterBtn);

          const clusterMarker = new maplibregl.Marker({ element: clusterAnchor })
            .setLngLat([cLng, cLat])
            .addTo(map);
          clusterMarkersRef.current.push(clusterMarker);
        }
      }

      const visibleIndices: number[] = [];
      for (let i = 0; i < itemsMeta.length; i++) {
        if (clusteredIndices.has(i)) {
          itemsMeta[i].anchorEl.style.display = 'none';
          itemsMeta[i].innerEl.style.transform = '';
          itemsMeta[i].marker.getPopup()?.setOffset([0, -18]);
        } else {
          itemsMeta[i].anchorEl.style.display = '';
          visibleIndices.push(i);
        }
      }

      const offsets = visibleIndices.map(() => ({ dx: 0, dy: 0 }));
      const fanned = new Set<number>();

      for (let a = 0; a < visibleIndices.length; a++) {
        if (fanned.has(a)) continue;
        const idxA = visibleIndices[a];
        const stack = [a];
        for (let b = a + 1; b < visibleIndices.length; b++) {
          if (fanned.has(b)) continue;
          const idxB = visibleIndices[b];
          const d = Math.hypot(
            projected[idxA].x - projected[idxB].x,
            projected[idxA].y - projected[idxB].y
          );
          if (d < 6) stack.push(b);
        }
        if (stack.length >= 2) {
          stack.forEach((k) => fanned.add(k));
          const count = stack.length;
          if (count === 2) {
            offsets[stack[0]].dx = -17;
            offsets[stack[1]].dx = 17;
          } else {
            const radius = Math.max(20, Math.min(44, (count * 34) / (Math.PI * 2)));
            const startAngle = -Math.PI / 2;
            stack.forEach((k, pos) => {
              const angle = startAngle + (pos * Math.PI * 2) / count;
              offsets[k].dx = Math.cos(angle) * radius;
              offsets[k].dy = Math.sin(angle) * radius;
            });
          }
        }
      }

      const MIN_DIST = 34;
      for (let iter = 0; iter < 6; iter++) {
        for (let a = 0; a < visibleIndices.length; a++) {
          for (let b = a + 1; b < visibleIndices.length; b++) {
            const idxA = visibleIndices[a];
            const idxB = visibleIndices[b];
            const ax = projected[idxA].x + offsets[a].dx;
            const ay = projected[idxA].y + offsets[a].dy;
            const bx = projected[idxB].x + offsets[b].dx;
            const by = projected[idxB].y + offsets[b].dy;

            const vx = bx - ax;
            const vy = by - ay;
            const dist = Math.hypot(vx, vy);

            if (dist < MIN_DIST) {
              const angle =
                dist < 0.01
                  ? ((a + b) * 1.1) % (Math.PI * 2)
                  : Math.atan2(vy, vx);
              const push = (MIN_DIST - dist) * 0.52;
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

      const MAX_SHIFT = 46;
      for (let k = 0; k < visibleIndices.length; k++) {
        const idx = visibleIndices[k];
        const mag = Math.hypot(offsets[k].dx, offsets[k].dy);
        if (mag < 1) {
          itemsMeta[idx].innerEl.style.transform = '';
          itemsMeta[idx].marker.getPopup()?.setOffset([0, -18]);
        } else {
          const scale = mag > MAX_SHIFT ? MAX_SHIFT / mag : 1;
          const fx = offsets[k].dx * scale;
          const fy = offsets[k].dy * scale;
          itemsMeta[idx].innerEl.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(1)}px, 0)`;
          itemsMeta[idx].marker
            .getPopup()
            ?.setOffset([Math.round(fx), Math.round(fy) - 18]);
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

    const evaluateOverviewVisibility = () => {
      const itemsMeta = markerMetaRef.current;
      if (itemsMeta.length === 0) {
        setShowOverview(false);
        return;
      }
      if (isFittingOverviewRef.current) {
        isFittingOverviewRef.current = false;
        overviewZoomRef.current = map.getZoom();
        setShowOverview(false);
        return;
      }

      const container = map.getContainer();
      const width = container.clientWidth;
      const height = container.clientHeight;
      const pad = getMapPadding();
      const margin = 22;

      let anyOutside = false;
      for (const m of itemsMeta) {
        const pt = map.project([m.lng, m.lat]);
        if (
          pt.x < pad.left - margin ||
          pt.x > width - pad.right + margin ||
          pt.y < pad.top - margin ||
          pt.y > height - pad.bottom + margin
        ) {
          anyOutside = true;
          break;
        }
      }

      const zoomChanged =
        overviewZoomRef.current !== null &&
        Math.abs(map.getZoom() - overviewZoomRef.current) > 1.1;

      setShowOverview(anyOutside || zoomChanged);
    };

    const handleMoveEnd = () => {
      scheduleOverlapLayout();
      evaluateOverviewVisibility();
    };

    applyOverlapLayout();
    map.on('zoom', scheduleOverlapLayout);
    map.on('moveend', handleMoveEnd);
    map.on('resize', scheduleOverlapLayout);

    return () => {
      rebuilding = true;
      map.off('zoom', scheduleOverlapLayout);
      map.off('moveend', handleMoveEnd);
      map.off('resize', scheduleOverlapLayout);
      if (layoutRafRef.current !== null) {
        window.cancelAnimationFrame(layoutRafRef.current);
        layoutRafRef.current = null;
      }
      clusterMarkersRef.current.forEach((cm) => cm.remove());
      clusterMarkersRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappedPins, resolvedTheme, settings.mapsProvider, settings.timeFormat]);

  // Keep selected / hovered ring highlight synced without rebuilding markers or re-rendering
  const syncMarkerHighlights = () => {
    const activeHover = hoveredItemIdRef.current;
    const activeHighlight = highlightedItemIdRef.current;
    const activePinKey = selectedIdRef.current;
    markerMetaRef.current.forEach(({ pin, innerEl }) => {
      const isActive =
        pin.pinKey === activePinKey ||
        (Boolean(activeHighlight) && pin.item.id === activeHighlight) ||
        (Boolean(activeHover) &&
          (pin.pinKey === activeHover || pin.item.id === activeHover));
      innerEl.classList.toggle('is-selected', isActive);
    });
  };

  useEffect(() => {
    syncMarkerHighlights();
  }, [selectedId, highlightedItemId]);

  useEffect(() => {
    const onPinHover = (ev: Event) => {
      hoveredItemIdRef.current =
        (ev as CustomEvent<string | null>).detail ?? null;
      syncMarkerHighlights();
    };
    window.addEventListener('itinerant-pin-hover', onPinHover);
    return () => window.removeEventListener('itinerant-pin-hover', onPinHover);
  }, []);

  useEffect(() => {
    const onFocusItem = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ itemId: string; forDetailCard?: boolean }>
      ).detail;
      if (!detail?.itemId) return;
      const map = mapRef.current;
      const pin = mappedPinsRef.current.find((p) => p.item.id === detail.itemId);
      if (!map || !pin || pin.point.lat == null || pin.point.lng == null) return;

      setSelectedId(pin.pinKey);
      selectedIdRef.current = pin.pinKey;
      syncMarkerHighlights();

      // Close popups when the full Detail Card is open so the pin stays unobstructed
      if (detail.forDetailCard) {
        markersRef.current.forEach((m) => {
          if (m.getPopup()?.isOpen()) m.togglePopup();
        });
      }

      const targetZoom = getContextualStopZoom(pin.item.category, map.getZoom());
      map.easeTo({
        center: [pin.point.lng, pin.point.lat],
        zoom: targetZoom,
        padding: detail.forDetailCard ? getDetailMapPadding() : getMapPadding(),
        duration: getMotionDuration(480),
      });
    };
    window.addEventListener('itinerant-focus-item', onFocusItem);
    return () => window.removeEventListener('itinerant-focus-item', onFocusItem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fitOverview = (targetDetent: MobileSheetDetent = mobileDetentRef.current) => {
    const map = mapRef.current;
    if (!map || mappedPins.length === 0) return;

    const coords: [number, number][] = mappedPins.map((p) => [
      p.point.lng!,
      p.point.lat!,
    ]);
    const fitPadding = getMapPadding(targetDetent);

    isFittingOverviewRef.current = true;
    setShowOverview(false);

    if (coords.length === 1) {
      map.easeTo({
        center: coords[0],
        zoom: 12.6,
        padding: fitPadding,
        duration: getMotionDuration(420),
      });
    } else {
      const bounds = coords.reduce(
        (b, c) => b.extend(c),
        new maplibregl.LngLatBounds(coords[0], coords[0])
      );
      map.fitBounds(bounds, {
        padding: fitPadding,
        maxZoom: 13.2,
        duration: getMotionDuration(460),
      });
    }
  };

  const handleResetOverview = () => {
    markersRef.current.forEach((m) => {
      if (m.getPopup()?.isOpen()) m.togglePopup();
    });
    setSelectedId(null);
    fitOverview(mobileDetentRef.current);
  };

  // Fit map bounds ONLY when the set of mapped coordinates changes (trip/day switch or new pin)
  useEffect(() => {
    if (!mapRef.current || !boundsSignature) {
      setShowOverview(false);
      return;
    }
    if (lastFittedSignatureRef.current === boundsSignature) return;
    lastFittedSignatureRef.current = boundsSignature;
    fitOverview(mobileDetentRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsSignature]);

  // When mobile detent changes (peek / half / map) while at overview, re-frame pins cleanly into the visible window
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 900) return;
    if (mobileDetent === 'full' || !mapRef.current || mappedPins.length === 0) return;
    if (showOverview) return;
    const t = window.setTimeout(() => {
      fitOverview(mobileDetent);
    }, 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobileDetent]);

  // Scroll matching row into view inside the Desktop Liquid Glass Locations panel when a pin is selected
  useEffect(() => {
    if (!selectedId || !panelOpen) return;
    if (typeof window !== 'undefined' && window.innerWidth < 900) return;
    const rowEl = stopRowRefs.current.get(selectedId);
    const panelEl = stopsPanelRef.current;
    if (!rowEl || !panelEl) return;
    const pRect = panelEl.getBoundingClientRect();
    const rRect = rowEl.getBoundingClientRect();
    if (rRect.top < pRect.top + 8 || rRect.bottom > pRect.bottom - 8) {
      const targetTop =
        panelEl.scrollTop +
        (rRect.top - pRect.top) -
        Math.max(12, (panelEl.clientHeight - rowEl.offsetHeight) / 3);
      panelEl.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }
  }, [selectedId, panelOpen]);

  // Refit cleanly when desktop enters Map view or toggles the glass Locations panel while at overview
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth < 900) return;
    if (desktopLayout !== 'map' || !mapRef.current) return;
    const t = window.setTimeout(() => {
      mapRef.current?.resize();
      if (!showOverview && mappedPins.length > 0) {
        fitOverview('half');
      }
    }, 180);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktopLayout, panelOpen]);

  const handleFocusStop = (pin: MappedPin) => {
    const map = mapRef.current;
    const marker = markersRef.current.get(pin.pinKey);
    const isPopupAlreadyOpen = Boolean(marker?.getPopup()?.isOpen());

    // Second click on an already-focused stop row (whose callout is open) opens its full Detail Sheet
    if (selectedId === pin.pinKey && isPopupAlreadyOpen) {
      onOpenDetailRef.current(pin.item);
      return;
    }

    setSelectedId(pin.pinKey);
    selectedIdRef.current = pin.pinKey;

    if (map && pin.point.lat != null && pin.point.lng != null) {
      const targetZoom = getContextualStopZoom(pin.item.category, map.getZoom());
      map.easeTo({
        center: [pin.point.lng, pin.point.lat],
        zoom: targetZoom,
        padding: getMapPadding('half'),
        duration: getMotionDuration(480),
      });
      markersRef.current.forEach((m, id) => {
        const popup = m.getPopup();
        if (id !== pin.pinKey && popup?.isOpen()) m.togglePopup();
      });
      if (marker && !isPopupAlreadyOpen) {
        marker.togglePopup();
      }
    }
  };

  // Desktop keyboard shortcut: press "0" to smoothly return to map Overview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '0' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('.sheet-backdrop')) return;
      if (!showOverview) return;
      e.preventDefault();
      handleResetOverview();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverview, mappedPins]);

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

  return (
    <div className="map-canvas-wrap">
      <div ref={mapElRef} className="map-canvas" />

      {/* Mobile-only Liquid Glass Settings button at top-right of exposed Map */}
      <button
        type="button"
        className="glass-icon-btn mobile-map-settings-btn"
        aria-label="Settings and account"
        onClick={onOpenSettings}
      >
        <Settings size={17} strokeWidth={2.25} />
        {syncDotColor && (
          <span
            className="mobile-settings-dot"
            style={{ background: syncDotColor }}
          />
        )}
      </button>

      {/* Mobile floating Day Pill + Locate Missing */}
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
              <Loader2 size={15} strokeWidth={2.25} className="spin" />
            ) : (
              <Compass size={15} strokeWidth={2.25} />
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

      {/* Bottom-left Liquid Glass camera stack: +/− zoom pill with circular Overview button tucked underneath */}
      <div className="map-camera-controls">
        <div className="map-zoom-pill" role="group" aria-label="Map zoom">
          <button
            type="button"
            className="map-zoom-btn"
            onClick={() =>
              mapRef.current?.zoomIn({ duration: getMotionDuration(220) })
            }
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus size={17} strokeWidth={2.5} />
          </button>
          <span className="map-zoom-divider" aria-hidden="true" />
          <button
            type="button"
            className="map-zoom-btn"
            onClick={() =>
              mapRef.current?.zoomOut({ duration: getMotionDuration(220) })
            }
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus size={17} strokeWidth={2.5} />
          </button>
        </div>

        <div className={`map-overview-slot ${showOverview ? 'visible' : ''}`}>
          <button
            type="button"
            className="glass-icon-btn map-overview-circle"
            onClick={handleResetOverview}
            aria-label="Zoom back out to overview"
            aria-hidden={!showOverview}
            tabIndex={showOverview ? 0 : -1}
            title="Overview (0)"
          >
            <Scan size={17} strokeWidth={2.35} />
          </button>
        </div>
      </div>

      {/* Desktop-only Floating Liquid Glass Mapped Locations Card (on mobile, the draggable Agenda sheet is the list) */}
      <aside
        className={`map-stops-panel ${panelOpen ? '' : 'desktop-hidden'}`.trim()}
        aria-label="Mapped locations"
      >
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
            className="icon-btn"
            style={{ width: 28, height: 28 }}
            onClick={onTogglePanel}
            aria-label="Hide locations list"
            title="Hide locations list"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        <div className="map-stops-scroll" ref={stopsPanelRef}>
          {mappedPins.length === 0 ? (
            <p
              style={{
                color: 'var(--ink-secondary)',
                fontSize: 'var(--type-subhead)',
                margin: '4px 0 0',
              }}
            >
              No pinned locations for this selection yet. Add an address or
              airport to any stop and it will appear here automatically.
            </p>
          ) : (
            mappedPins.map((pin, idx) => {
              const color = getPinHex(
                pin.item.category,
                resolvedTheme === 'dark'
              );
              return (
                <div
                  key={pin.pinKey}
                  ref={(el) => {
                    if (el) stopRowRefs.current.set(pin.pinKey, el);
                    else stopRowRefs.current.delete(pin.pinKey);
                  }}
                  className={`map-stop-row ${
                    selectedId === pin.pinKey ? 'selected' : ''
                  }`}
                  onClick={() => handleFocusStop(pin)}
                  onMouseEnter={() => {
                    hoveredItemIdRef.current = pin.pinKey;
                    syncMarkerHighlights();
                  }}
                  onMouseLeave={() => {
                    hoveredItemIdRef.current = null;
                    syncMarkerHighlights();
                  }}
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
                      {formatDayHeading(pin.displayDate || pin.item.date).compact}{' '}
                      ·{' '}
                      {formatTime(
                        pin.roleTag === 'Arrival' && pin.item.endTime
                          ? pin.item.endTime
                          : pin.item.startTime,
                        settings.timeFormat
                      ) || 'Anytime'}
                    </div>
                    {pin.point.address && (
                      <a
                        href={getDirectionsUrl(pin.point, settings.mapsProvider)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="address-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDirections(pin.point, settings.mapsProvider, e);
                        }}
                      >
                        <span className="address-text">{pin.point.address}</span>
                        <ArrowUpRight
                          size={13}
                          strokeWidth={1.75}
                          style={{ flexShrink: 0 }}
                        />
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
  );
};

export default MapView;
