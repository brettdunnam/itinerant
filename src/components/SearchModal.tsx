import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { AppSettings, ItineraryItem, Trip } from '../types';
import { formatDateRange, formatDayHeading, formatTime } from '../lib/dates';
import { CategoryGlyph } from './GeometricMark';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

interface SearchModalProps {
  trips: Trip[];
  activeTrip: Trip | null;
  settings: AppSettings;
  onSelectStop: (tripId: string, item: ItineraryItem) => void;
  onSelectTrip: (tripId: string) => void;
  onClose: () => void;
}

type SearchResult =
  | {
      kind: 'stop';
      key: string;
      trip: Trip;
      item: ItineraryItem;
      isCurrentTrip: boolean;
      matchHint?: string;
    }
  | {
      kind: 'trip';
      key: string;
      trip: Trip;
    };

export const SearchModal: React.FC<SearchModalProps> = ({
  trips,
  activeTrip,
  settings,
  onSelectStop,
  onSelectTrip,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const swipe = useSheetSwipeDismiss(onClose);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchResult[] = [];

    const matchItem = (item: ItineraryItem): string | null => {
      if (!q) return '';
      if (item.title.toLowerCase().includes(q)) return '';
      if (item.confirmationCode?.toLowerCase().includes(q)) {
        return `Code ${item.confirmationCode}`;
      }
      if (item.subtitle?.toLowerCase().includes(q)) return item.subtitle;
      if (item.location?.name?.toLowerCase().includes(q)) return item.location.name;
      if (item.location?.address?.toLowerCase().includes(q)) {
        return item.location.address;
      }
      if (item.arrivalLocation?.name?.toLowerCase().includes(q)) {
        return item.arrivalLocation.name;
      }
      if (item.arrivalLocation?.address?.toLowerCase().includes(q)) {
        return item.arrivalLocation.address;
      }
      if (item.gateOrPlatform?.toLowerCase().includes(q)) {
        return item.gateOrPlatform;
      }
      if (item.notes?.toLowerCase().includes(q)) return item.notes;
      return null;
    };

    // 1. Current trip stops first
    if (activeTrip) {
      const sorted = [...activeTrip.items].sort((a, b) =>
        `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)
      );
      for (const item of sorted) {
        const hint = matchItem(item);
        if (hint !== null) {
          out.push({
            kind: 'stop',
            key: `cur-${item.id}`,
            trip: activeTrip,
            item,
            isCurrentTrip: true,
            matchHint: hint || undefined,
          });
        }
        if (!q && out.length >= 8) break;
      }
    }

    // 2. Other trips & their matching stops when a search term is entered
    if (q) {
      for (const trip of trips) {
        if (activeTrip && trip.id === activeTrip.id) continue;
        if (
          trip.title.toLowerCase().includes(q) ||
          trip.destination.toLowerCase().includes(q)
        ) {
          out.push({ kind: 'trip', key: `trip-${trip.id}`, trip });
        }
        for (const item of trip.items) {
          const hint = matchItem(item);
          if (hint !== null) {
            out.push({
              kind: 'stop',
              key: `other-${trip.id}-${item.id}`,
              trip,
              item,
              isCurrentTrip: false,
              matchHint: hint || undefined,
            });
          }
        }
      }
    }

    return out.slice(0, 24);
  }, [query, trips, activeTrip]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(results.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        const chosen = results[activeIndex];
        if (chosen.kind === 'stop') {
          onSelectStop(chosen.trip.id, chosen.item);
        } else {
          onSelectTrip(chosen.trip.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [results, activeIndex, onSelectStop, onSelectTrip, onClose]);

  return (
    <div
      className="sheet-backdrop search-backdrop"
      style={swipe.backdropStyle}
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="sheet-panel search-panel"
        style={swipe.panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Search itinerary"
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
          <div className="sheet-grabber" />
          <div className="search-input-bar">
            <Search size={16} strokeWidth={2} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
            <input
              ref={inputRef}
              type="text"
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeTrip
                  ? `Search ${activeTrip.title}, codes, stations, or trips…`
                  : 'Search stops, confirmation codes, or trips…'
              }
              enterKeyHint="search"
            />
            {query ? (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
              >
                <X size={14} strokeWidth={2} />
              </button>
            ) : (
              <button
                type="button"
                className="icon-btn icon-btn-subtle"
                style={{ width: 28, height: 28 }}
                aria-label="Close search"
                onClick={onClose}
              >
                <X size={15} strokeWidth={2} />
              </button>
            )}
          </div>
        </div>

        <div className="sheet-body sheet-body-no-footer search-results-body" {...swipe.bodyTouchProps}>
          {results.length === 0 ? (
            <div className="search-empty">
              {query.trim()
                ? `No matches for “${query.trim()}”.`
                : 'No stops scheduled yet.'}
            </div>
          ) : (
            <div className="search-results-list" role="listbox">
              {results.map((r, idx) => {
                const selected = idx === activeIndex;
                if (r.kind === 'trip') {
                  return (
                    <button
                      key={r.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`search-result-row ${selected ? 'active' : ''}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelectTrip(r.trip.id)}
                    >
                      <span className="search-result-badge">Trip</span>
                      <div className="search-result-main">
                        <div className="search-result-title">{r.trip.title}</div>
                        <div className="search-result-sub tabular">
                          {r.trip.destination ? `${r.trip.destination} · ` : ''}
                          {formatDateRange(r.trip.startDate, r.trip.endDate)}
                        </div>
                      </div>
                    </button>
                  );
                }

                const dayLabel = formatDayHeading(r.item.date).compact;
                const timeLabel = formatTime(r.item.startTime, settings.timeFormat);
                return (
                  <button
                    key={r.key}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`search-result-row ${selected ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => onSelectStop(r.trip.id, r.item)}
                  >
                    <span className="search-result-glyph">
                      <CategoryGlyph category={r.item.category} size={16} />
                    </span>
                    <div className="search-result-main">
                      <div className="search-result-title">{r.item.title}</div>
                      <div className="search-result-sub tabular">
                        {!r.isCurrentTrip ? `${r.trip.title} · ` : ''}
                        {dayLabel} · {timeLabel}
                        {r.item.confirmationCode
                          ? ` · ${r.item.confirmationCode}`
                          : r.matchHint
                            ? ` · ${r.matchHint}`
                            : r.item.location?.name &&
                                r.item.location.name.toLowerCase() !==
                                  r.item.title.toLowerCase()
                              ? ` · ${r.item.location.name}`
                              : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
