import React, { useMemo, useRef } from 'react';
import { Plus } from 'lucide-react';
import type { AppSettings, ItemCategory, ItineraryItem } from '../types';
import {
  formatDayHeading,
  formatTime,
  sortItemsByTime,
  timeToMinutes,
} from '../lib/dates';
import { CategoryGlyph } from './GeometricMark';
import { DayJumpMenu } from './DayJumpMenu';

interface HourlyViewProps {
  date: string;
  tripDates: string[];
  todayIso: string;
  dayNumber: number;
  isToday?: boolean;
  items: ItineraryItem[];
  settings: AppSettings;
  onSelectDay: (day: string | 'all') => void;
  onEditItem: (item: ItineraryItem) => void;
  onAddAtHour: (date: string, hour: number) => void;
}

const HOUR_HEIGHT = 96;

function getCategoryAccent(category: ItemCategory): { border: string; bg: string } {
  switch (category) {
    case 'flight':
      return { border: 'var(--accent-vermilion)', bg: 'var(--wash-vermilion)' };
    case 'train':
    case 'bus':
    case 'car':
      return { border: 'var(--accent-cobalt)', bg: 'var(--wash-cobalt)' };
    case 'stay':
      return { border: 'var(--accent-ochre)', bg: 'var(--wash-ochre)' };
    case 'dining':
      return { border: 'var(--accent-terracotta)', bg: 'var(--wash-terracotta)' };
    case 'ticket':
      return { border: 'var(--accent-pine)', bg: 'var(--wash-pine)' };
    default:
      return { border: 'var(--ink-primary)', bg: 'var(--wash-neutral)' };
  }
}

interface PositionedEvent {
  item: ItineraryItem;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
  nextSameColStartMin: number | null;
}

function layoutEvents(items: ItineraryItem[]): PositionedEvent[] {
  const sorted = sortItemsByTime(items);
  const events: PositionedEvent[] = sorted.map((item, idx) => {
    const startMin = timeToMinutes(item.startTime);
    let endMin: number;
    if (item.endTime) {
      endMin = timeToMinutes(item.endTime);
      if (endMin <= startMin) endMin = Math.min(24 * 60, startMin + 30);
    } else {
      // No end time: default to 60m, but never artificially collide with the next scheduled item
      const nextStart =
        idx + 1 < sorted.length ? timeToMinutes(sorted[idx + 1].startTime) : null;
      const defaultEnd = Math.min(24 * 60, startMin + 60);
      endMin =
        nextStart !== null && nextStart > startMin && nextStart < defaultEnd
          ? Math.max(startMin + 15, nextStart)
          : defaultEnd;
    }
    return {
      item,
      startMin,
      endMin,
      col: 0,
      totalCols: 1,
      nextSameColStartMin: null,
    };
  });

  const active: PositionedEvent[] = [];
  for (const ev of events) {
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].endMin <= ev.startMin) {
        active.splice(i, 1);
      }
    }
    const usedCols = new Set(active.map((a) => a.col));
    let col = 0;
    while (usedCols.has(col)) col++;
    ev.col = col;
    active.push(ev);

    const maxCols = Math.max(...active.map((a) => a.col + 1));
    for (const a of active) {
      a.totalCols = Math.max(a.totalCols, maxCols);
    }
  }

  // Record the start time of the next event sharing each column so short blocks
  // never visually extend past a back-to-back sequential event.
  for (let i = 0; i < events.length; i++) {
    const cur = events[i];
    for (let j = i + 1; j < events.length; j++) {
      if (events[j].col === cur.col && events[j].startMin >= cur.endMin) {
        cur.nextSameColStartMin = events[j].startMin;
        break;
      }
    }
  }

  return events;
}

export const HourlyView: React.FC<HourlyViewProps> = ({
  date,
  tripDates,
  todayIso,
  dayNumber,
  isToday = false,
  items,
  settings,
  onSelectDay,
  onEditItem,
  onAddAtHour,
}) => {
  const dayItems = useMemo(
    () => sortItemsByTime(items.filter((i) => i.date === date)),
    [items, date]
  );

  const startHour = useMemo(() => {
    if (dayItems.length === 0) return 7;
    const earliest = Math.floor(timeToMinutes(dayItems[0].startTime) / 60);
    return Math.max(0, Math.min(7, earliest));
  }, [dayItems]);

  const endHour = 23;
  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) arr.push(h);
    return arr;
  }, [startHour]);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const positioned = useMemo(() => layoutEvents(dayItems), [dayItems]);
  const heading = formatDayHeading(date);
  const currentIdx = tripDates.indexOf(date);
  const prevDate = currentIdx > 0 ? tripDates[currentIdx - 1] : null;
  const nextDate =
    currentIdx >= 0 && currentIdx < tripDates.length - 1
      ? tripDates[currentIdx + 1]
      : null;

  const handleSwipeStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleSwipeEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0 && nextDate) {
        onSelectDay(nextDate);
      } else if (dx > 0 && prevDate) {
        onSelectDay(prevDate);
      }
    }
  };

  return (
    <div onTouchStart={handleSwipeStart} onTouchEnd={handleSwipeEnd}>
      {tripDates.length > 1 && (
        <div className="day-controls-bar mobile-only-bar">
          <DayJumpMenu
            tripDates={tripDates}
            selectedDay={date}
            todayIso={todayIso}
            items={items}
            allowAll={false}
            onSelectDay={onSelectDay}
          />
        </div>
      )}

      <div className="hourly-header">
        <div className="agenda-day-title-group">
          <div className="agenda-day-kicker tabular">
            <span className="agenda-day-num">Day {dayNumber}</span>
            {isToday && <span className="agenda-today-label">· Today</span>}
          </div>
          <h2 className="agenda-day-date">
            {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
          </h2>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '5px 12px', fontSize: 12.5 }}
          onClick={() => onAddAtHour(date, 10)}
        >
          <Plus size={13} />
          Add
        </button>
      </div>

      <div className="hourly-grid-container">
        <div
          className="hourly-gutter"
          style={{ height: hours.length * HOUR_HEIGHT }}
        >
          {hours.map((h, idx) => (
            <div
              key={h}
              className="hourly-label tabular"
              style={{ top: idx * HOUR_HEIGHT }}
            >
              {formatTime(`${String(h).padStart(2, '0')}:00`, settings.timeFormat)}
            </div>
          ))}
        </div>

        <div
          className="hourly-canvas"
          style={{ height: hours.length * HOUR_HEIGHT }}
        >
          {hours.map((h) => (
            <div
              key={h}
              className="hourly-slot"
              style={{ height: HOUR_HEIGHT }}
              onClick={() => onAddAtHour(date, h)}
            >
              <span className="hourly-slot-add-hint">+ Add</span>
            </div>
          ))}

          {positioned.map((ev) => {
            const topPx = ((ev.startMin - startHour * 60) / 60) * HOUR_HEIGHT;
            const exactHeightPx =
              ((ev.endMin - ev.startMin) / 60) * HOUR_HEIGHT - 2;
            const maxBeforeNextPx =
              ev.nextSameColStartMin !== null
                ? ((ev.nextSameColStartMin - ev.startMin) / 60) * HOUR_HEIGHT - 2
                : Infinity;
            // Enforce exact proportional height and NEVER bleed into the next sequential block
            const heightPx = Math.max(
              Math.min(exactHeightPx, maxBeforeNextPx),
              Math.min(22, maxBeforeNextPx)
            );
            const finalHeight = Math.max(8, heightPx);
            const densityClass =
              finalHeight < 24 ? 'micro' : finalHeight < 44 ? 'compact' : '';

            const palette = getCategoryAccent(ev.item.category);
            const widthPct = 100 / ev.totalCols;
            const leftPct = ev.col * widthPct;
            const timeLabel = formatTime(ev.item.startTime, settings.timeFormat);
            const endTimeLabel = ev.item.endTime
              ? ` – ${formatTime(ev.item.endTime, settings.timeFormat)}`
              : '';

            return (
              <div
                key={ev.item.id}
                className={`hourly-event ${densityClass}`.trim()}
                title={`${timeLabel}${endTimeLabel} · ${ev.item.title}${
                  ev.item.subtitle ? ` (${ev.item.subtitle})` : ''
                }`}
                style={{
                  top: Math.max(0, topPx + 1),
                  height: finalHeight,
                  left: `calc(${leftPct}% + 4px)`,
                  width: `calc(${widthPct}% - 8px)`,
                  borderLeftColor: palette.border,
                  background: palette.bg,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onEditItem(ev.item);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onEditItem(ev.item);
                  }
                }}
              >
                <div className="hourly-event-top">
                  <span
                    className="hourly-event-title"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <CategoryGlyph
                      category={ev.item.category}
                      size={finalHeight < 24 ? 11 : 14}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ev.item.title}
                    </span>
                  </span>
                  <span className="hourly-event-time tabular">{timeLabel}</span>
                </div>
                {finalHeight >= 46 && (ev.item.subtitle || ev.item.location?.address) && (
                  <div className="hourly-event-sub">
                    {ev.item.subtitle || ev.item.location?.address}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
