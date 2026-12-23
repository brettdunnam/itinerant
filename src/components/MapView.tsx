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
  resolveMapsProvider,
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
  const stopsPanelRef = useRef<HTMLDivElement | null>(null);
  const stopRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const sheetDragStartYRef = useRef<number | null>(null);
  const sheetDraggedRef = useRef(false);
  const styleLoadedRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    let cancelled = false;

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

    loadEnglishStyle(resolvedTheme)
      .then((style) => {
        if (!cancelled && mapRef.current) {
          styleLoadedRef.current = false;
          mapRef.current.setStyle(style);
        }
      })
      .catch(() => undefined);

    const timer = window.setTimeout(() => map.resize(), 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
      styleLoadedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap between Bright (light) and Fiord (dark) English vector styles on theme change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let cancelled = false;

    loadEnglishStyle(resolvedTheme)
      .then((style) => {
        if (!cancelled && mapRef.current) {
          styleLoadedRef.current = false;
          mapRef.current.setStyle(style);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [resolvedTheme]);

  // Render numbered Paul Rand pins & dashed sequence route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Clear previous markers
    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    const coords: [number, number][] = [];
    const dark = resolvedTheme === 'dark';

    mappedPins.forEach((pin, index) => {
      const lat = pin.point.lat!;
      const lng = pin.point.lng!;
      coords.push([lng, lat]);

      const color = getPinHex(pin.item.category, dark);
      const pinEl = document.createElement('div');
      pinEl.className = 'rand-map-pin';
      pinEl.style.background = color;
      pinEl.textContent = String(index + 1);
      pinEl.style.cursor = 'pointer';

      const dirUrl = getDirectionsUrl(pin.point, settings.mapsProvider);
      const mapsName =
        resolveMapsProvider(settings.mapsProvider) === 'apple'
          ? 'Apple Maps'
          : 'Google Maps';
      const safeTitle = pin.label.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeAddr = (pin.point.address || '')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const timeLabel = formatTime(
        pin.roleTag === 'Arrival' && pin.item.endTime
          ? pin.item.endTime
          : pin.item.startTime,
        settings.timeFormat
      );
      const rolePrefix = pin.roleTag ? `${pin.roleTag} · ` : '';

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '190px';
      popupEl.innerHTML = `
        <div style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.65;margin-bottom:3px">${rolePrefix}${timeLabel}</div>
        <div style="font-size:14.5px;font-weight:700;margin-bottom:4px">${safeTitle}</div>
        <div style="font-size:12.5px;opacity:.75;margin-bottom:10px;line-height:1.35">${safeAddr}</div>
        <a href="${dirUrl}" target="_blank" rel="noopener noreferrer" data-maps-route="1" style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:600;color:${dark ? '#F3F2EC' : '#111111'};text-decoration:underline;text-underline-offset:3px;text-decoration-color:${dark ? 'rgba(243,242,236,0.35)' : 'rgba(17,17,17,0.3)'}">
          Open in ${mapsName} ↗
        </a>
      `;
      const routeLink = popupEl.querySelector('a[data-maps-route="1"]');
      routeLink?.addEventListener('click', (ev) => {
        openDirections(pin.point, settings.mapsProvider, ev);
      });

      const popup = new maplibregl.Popup({ offset: 18, closeButton: true }).setDOMContent(
        popupEl
      );

      pinEl.addEventListener('click', () => {
        setSelectedId(pin.pinKey);
        markersRef.current.forEach((m, id) => {
          const otherPopup = m.getPopup();
          if (id !== pin.pinKey && otherPopup?.isOpen()) m.togglePopup();
        });
        scrollStopIntoView(pin.pinKey);
      });

      const marker = new maplibregl.Marker({ element: pinEl })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(pin.pinKey, marker);
    });

    // Draw/update dashed route line on style when ready
    if (styleLoadedRef.current) {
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
    }

    // Fit map cleanly to stops, accounting for floating chrome & desktop panel / mobile bottom sheet
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    const fitPadding = isDesktop
      ? {
          top: 78,
          bottom: 56,
          left: 64,
          right: panelOpen ? 360 : 64,
        }
      : {
          top: 84,
          bottom: 330,
          left: 44,
          right: 44,
        };
    if (coords.length === 1) {
      map.flyTo({ center: coords[0], zoom: 14, duration: 500 });
    } else if (coords.length > 1) {
      const bounds = coords.reduce(
        (b, c) => b.extend(c),
        new maplibregl.LngLatBounds(coords[0], coords[0])
      );
      map.fitBounds(bounds, { padding: fitPadding, maxZoom: 15, duration: 500 });
    }
  }, [mappedPins, resolvedTheme, settings.mapsProvider, settings.timeFormat, styleVersion, panelOpen]);

  const handleFocusStop = (pin: MappedPin) => {
    setSelectedId(pin.pinKey);
    const map = mapRef.current;
    const marker = markersRef.current.get(pin.pinKey);
    if (map && pin.point.lat != null && pin.point.lng != null) {
      map.flyTo({
        center: [pin.point.lng, pin.point.lat],
        zoom: 13,
        duration: 550,
      });
      markersRef.current.forEach((m, id) => {
        const popup = m.getPopup();
        if (id !== pin.pinKey && popup?.isOpen()) m.togglePopup();
      });
      if (marker && !marker.getPopup()?.isOpen()) {
        marker.togglePopup();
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
            <Settings size={17} />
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
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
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
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="map-stops-scroll" ref={stopsPanelRef}>
            {mappedPins.length === 0 ? (
              <p style={{ color: 'var(--ink-secondary)', fontSize: 14, margin: '4px 0 0' }}>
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
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          letterSpacing: '-0.01em',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <CategoryGlyph category={pin.item.category} size={14} />
                        <span>{pin.label}</span>
                      </div>
                      <div
                        className="tabular"
                        style={{
                          fontSize: 12,
                          color: 'var(--ink-secondary)',
                          marginTop: 2,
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
                          style={{ marginTop: 4, fontSize: 12.5 }}
                          onClick={(e) => openDirections(pin.point, settings.mapsProvider, e)}
                        >
                          <span className="address-text">{pin.point.address}</span>
                          <ArrowUpRight size={13} style={{ flexShrink: 0 }} />
                        </a>
                      )}
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="inline-link"
                          style={{ fontSize: 12 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditItem(pin.item);
                          }}
                        >
                          View details
                        </button>
                      </div>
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

