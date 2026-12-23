import React, { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, {
  type ExpressionSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrowUpRight, Compass, List, Loader2, X } from 'lucide-react';
import type { AppSettings, ItemCategory, ItineraryItem } from '../types';
import { formatDayHeading, formatTime, sortItemsByTime } from '../lib/dates';
import {
  geocodeBatch,
  getDirectionsUrl,
  openDirections,
  resolveMapsProvider,
} from '../lib/maps';
import { findAirportByCode } from '../data/transitHubs';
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
      if (
        layer.type === 'symbol' &&
        layer.layout &&
        'text-field' in layer.layout &&
        !layer.id.includes('shield')
      ) {
        return {
          ...layer,
          layout: {
            ...layer.layout,
            'text-field': ENGLISH_TEXT_EXPR,
          },
        };
      }
      return layer;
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
  onEditItem,
  onUpdateItemCoords,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const stopsPanelRef = useRef<HTMLElement | null>(null);
  const stopRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const styleLoadedRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const scrollStopIntoView = (pinKey: string) => {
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
        });
      }
      if (arr) {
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
          });
        }
      }
    }
    return pins;
  }, [filteredItems]);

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
      attributionControl: { compact: true },
    });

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

    // Fit map cleanly to stops, accounting for desktop floating top chrome & right Locations panel
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    const fitPadding = isDesktop
      ? {
          top: 96,
          bottom: 56,
          left: 64,
          right: panelOpen ? 360 : 64,
        }
      : 56;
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

  return (
    <main className="workspace-map-shell">
      <div className="map-body">
        <div className="map-canvas-wrap">
          <div ref={mapElRef} className="map-canvas" />

          {/* iOS 26 Liquid Glass floating capsules directly over the edge-to-edge map */}
          <div className="map-floating-controls">
            {tripDates.length > 1 && (
              <DayJumpMenu
                tripDates={tripDates}
                selectedDay={selectedDay}
                todayIso={todayIso}
                items={items}
                allowAll={true}
                floating={true}
                onSelectDay={onSelectDay}
              />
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

        {!panelOpen && (
          <button
            type="button"
            className="floating-pill-btn map-panel-reopen-btn"
            onClick={onTogglePanel}
            aria-label="Show mapped locations"
          >
            <List size={14} />
            <span className="tabular">
              {mappedPins.length}{' '}
              {mappedPins.length === 1 ? 'Location' : 'Locations'}
            </span>
          </button>
        )}

        <aside
          className={`map-stops-panel ${!panelOpen ? 'desktop-hidden' : ''}`.trim()}
          ref={stopsPanelRef}
        >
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
              onClick={onTogglePanel}
              aria-label="Hide locations list"
              title="Hide locations list"
            >
              <X size={14} />
            </button>
          </div>

          {mappedPins.length === 0 ? (
            <p style={{ color: 'var(--ink-secondary)', fontSize: 14 }}>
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
                      {formatDayHeading(pin.item.date).compact} ·{' '}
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
        </aside>
      </div>
    </main>
  );
};

export default MapView;

