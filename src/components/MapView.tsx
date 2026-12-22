import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowUpRight, Compass, Loader2 } from 'lucide-react';
import type { AppSettings, ItemCategory, ItineraryItem } from '../types';
import { formatDayHeading, formatTime, sortItemsByTime } from '../lib/dates';
import { geocodeAddress, getDirectionsUrl } from '../lib/maps';

interface MapViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  onSelectDay: (day: string | 'all') => void;
  items: ItineraryItem[];
  resolvedTheme: 'light' | 'dark';
  settings: AppSettings;
  onEditItem: (item: ItineraryItem) => void;
  onUpdateItemCoords: (itemId: string, lat: number, lng: number) => void;
}

function getPinHex(category: ItemCategory, dark: boolean): string {
  switch (category) {
    case 'flight':
      return dark ? '#E25B4F' : '#D63B2F';
    case 'train':
    case 'bus':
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

export const MapView: React.FC<MapViewProps> = ({
  tripDates,
  selectedDay,
  onSelectDay,
  items,
  resolvedTheme,
  settings,
  onEditItem,
  onUpdateItemCoords,
}) => {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);

  const filteredItems = useMemo(() => {
    const list =
      selectedDay === 'all' ? items : items.filter((i) => i.date === selectedDay);
    return sortItemsByTime(list);
  }, [items, selectedDay]);

  const mappedItems = useMemo(
    () =>
      filteredItems.filter(
        (i) =>
          typeof i.location?.lat === 'number' && typeof i.location?.lng === 'number'
      ),
    [filteredItems]
  );

  const unmappedItems = useMemo(
    () =>
      filteredItems.filter(
        (i) =>
          Boolean(i.location?.address) &&
          (typeof i.location?.lat !== 'number' || typeof i.location?.lng !== 'number')
      ),
    [filteredItems]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      zoomControl: true,
      attributionControl: true,
    }).setView([35.6762, 139.6503], 12);

    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    // Ensure accurate sizing after layout settles
    const timer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // OpenStreetMap tiles (free, zero API key); light/dark styling applied via CSS on tile pane
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tileLayerRef.current) return;

    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }
    ).addTo(map);

    tileLayerRef.current = tiles;
  }, []);

  // Render numbered Paul Rand pins & sequence route line
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerByIdRef.current.clear();

    const coords: [number, number][] = [];
    const dark = resolvedTheme === 'dark';

    mappedItems.forEach((item, index) => {
      const lat = item.location!.lat!;
      const lng = item.location!.lng!;
      coords.push([lat, lng]);

      const color = getPinHex(item.category, dark);
      const icon = L.divIcon({
        className: '',
        html: `<div class="rand-map-pin" style="background:${color}">${index + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      const dirUrl = getDirectionsUrl(item.location!, settings.mapsProvider);
      const safeTitle = item.title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeAddr = (item.location?.address || '')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const timeLabel = formatTime(item.startTime, settings.timeFormat);

      const popupHtml = `
        <div style="min-width:190px">
          <div style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.65;margin-bottom:3px">${timeLabel}</div>
          <div style="font-size:14.5px;font-weight:700;margin-bottom:4px">${safeTitle}</div>
          <div style="font-size:12.5px;opacity:.75;margin-bottom:10px;line-height:1.35">${safeAddr}</div>
          <a href="${dirUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:600;color:${dark ? '#6293D6' : '#1F4E8C'};text-decoration:none">
            Route in Maps ↗
          </a>
        </div>
      `;

      const marker = L.marker([lat, lng], { icon })
        .addTo(layer)
        .bindPopup(popupHtml);

      marker.on('click', () => setSelectedId(item.id));
      markerByIdRef.current.set(item.id, marker);
    });

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: dark ? '#A5A39B' : '#121211',
        weight: 2,
        opacity: 0.45,
        dashArray: '5 7',
      }).addTo(layer);
    }

    if (coords.length === 1) {
      map.setView(coords[0], 14, { animate: true });
    } else if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [46, 46], maxZoom: 15 });
    }
  }, [mappedItems, resolvedTheme, settings.mapsProvider, settings.timeFormat]);

  const handleFocusStop = (item: ItineraryItem) => {
    setSelectedId(item.id);
    const map = mapRef.current;
    const marker = markerByIdRef.current.get(item.id);
    if (map && item.location?.lat != null && item.location?.lng != null) {
      map.flyTo([item.location.lat, item.location.lng], 15, { duration: 0.55 });
      marker?.openPopup();
    }
  };

  const handleLocateMissing = async () => {
    if (geocoding || unmappedItems.length === 0) return;
    setGeocoding(true);
    for (const item of unmappedItems) {
      if (!item.location?.address) continue;
      const result = await geocodeAddress(item.location.address);
      if (result) {
        onUpdateItemCoords(item.id, result.lat, result.lng);
      }
      // Gentle pause to respect Nominatim rate limit
      await new Promise((r) => setTimeout(r, 900));
    }
    setGeocoding(false);
  };

  return (
    <main className="workspace-map-shell">
      <div className="map-toolbar">
        <div className="day-strip" style={{ minWidth: 0 }}>
          <button
            type="button"
            className={`day-tab ${selectedDay === 'all' ? 'active' : ''}`}
            style={{ padding: '7px 13px', minWidth: 'auto' }}
            onClick={() => onSelectDay('all')}
          >
            <span className="day-tab-date" style={{ marginTop: 0, fontSize: 13 }}>
              All Days
            </span>
          </button>
          {tripDates.map((date, i) => {
            const h = formatDayHeading(date);
            return (
              <button
                key={date}
                type="button"
                className={`day-tab ${selectedDay === date ? 'active' : ''}`}
                style={{ padding: '7px 13px', minWidth: 'auto' }}
                onClick={() => onSelectDay(date)}
              >
                <span className="day-tab-date" style={{ marginTop: 0, fontSize: 13 }}>
                  Day {i + 1} · {h.compact}
                </span>
              </button>
            );
          })}
        </div>

        {unmappedItems.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLocateMissing}
            disabled={geocoding}
          >
            {geocoding ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Compass size={14} />
            )}
            {geocoding
              ? 'Locating…'
              : `Pin ${unmappedItems.length} ${unmappedItems.length === 1 ? 'address' : 'addresses'}`}
          </button>
        )}
      </div>

      <div className="map-body">
        <div className="map-canvas-wrap">
          <div ref={mapElRef} className="map-canvas" />
        </div>

        <aside className="map-stops-panel">
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--ink-muted)',
              marginBottom: 12,
            }}
          >
            {mappedItems.length} Mapped{' '}
            {mappedItems.length === 1 ? 'Location' : 'Locations'}
          </div>

          {mappedItems.length === 0 ? (
            <p style={{ color: 'var(--ink-secondary)', fontSize: 14 }}>
              No pinned locations for this selection yet. Add an address to any stop and
              tap <strong>Pin on Map</strong>.
            </p>
          ) : (
            mappedItems.map((item, idx) => {
              const color = getPinHex(item.category, resolvedTheme === 'dark');
              return (
                <div
                  key={item.id}
                  className={`map-stop-row ${selectedId === item.id ? 'selected' : ''}`}
                  onClick={() => handleFocusStop(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleFocusStop(item);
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
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      className="tabular"
                      style={{
                        fontSize: 12,
                        color: 'var(--ink-secondary)',
                        marginTop: 2,
                      }}
                    >
                      {formatDayHeading(item.date).compact} ·{' '}
                      {formatTime(item.startTime, settings.timeFormat)}
                    </div>
                    {item.location?.address && (
                      <a
                        href={getDirectionsUrl(item.location, settings.mapsProvider)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="address-link"
                        style={{ marginTop: 4, fontSize: 12.5 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="address-text">{item.location.address}</span>
                        <ArrowUpRight size={13} style={{ flexShrink: 0 }} />
                      </a>
                    )}
                    <div style={{ marginTop: 4 }}>
                      <button
                        type="button"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--ink-muted)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditItem(item);
                        }}
                      >
                        Edit details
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
