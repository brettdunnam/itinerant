import React, { useMemo, useRef } from 'react';
import { ChevronRight, PlaneLanding, Plus } from 'lucide-react';
import type { AppSettings, ItemCategory, ItineraryItem } from '../types';
import {
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  getDaySpan,
  hasStartTime,
  sortDayItems,
  timeToMinutes,
} from '../lib/dates';
import { resolveItemTransitTimezones } from '../data/transitHubs';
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
  readOnly?: boolean;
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

interface HourlyBlockInput {
  key: string;
  item: ItineraryItem;
  isArrival: boolean;
  labelSuffix?: string;
  startMin: number;
  endMin: number;
  displayTime: string;
  displayEndTime?: string;
}

interface PositionedEvent {
  key: string;
  item: ItineraryItem;
  isArrival: boolean;
  labelSuffix?: string;
  startMin: number;
  endMin: number;
  displayTime: string;
  displayEndTime?: string;
  col: number;
  totalCols: number;
  nextSameColStartMin: number | null;
}

function layoutEvents(blocks: HourlyBlockInput[]): PositionedEvent[] {
  const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
  const events: PositionedEvent[] = sorted.map((b, idx) => {
    let endMin = b.endMin;
    if (endMin <= b.startMin) {
      const nextStart = idx + 1 < sorted.length ? sorted[idx + 1].startMin : null;
      const defaultEnd = Math.min(24 * 60, b.startMin + 60);
      endMin =
        nextStart !== null && nextStart > b.startMin && nextStart < defaultEnd
          ? Math.max(b.startMin + 15, nextStart)
          : defaultEnd;
    }
    return {
      key: b.key,
      item: b.item,
      isArrival: b.isArrival,
      labelSuffix: b.labelSuffix,
      startMin: b.startMin,
      endMin,
      displayTime: b.displayTime,
      displayEndTime: b.displayEndTime,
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
  readOnly = false,
  onSelectDay,
  onEditItem,
  onAddAtHour,
}) => {
  const { dayBlocks, stayingBanners, anytimeItems } = useMemo(() => {
    const out: HourlyBlockInput[] = [];
    const banners: Array<{ item: ItineraryItem; nightNum: number; totalNights: number }> = [];
    const untimed: ItineraryItem[] = [];

    for (const item of items) {
      const isMultiDayTransit =
        item.category === 'flight' || item.category === 'train' || item.category === 'bus';
      const isMultiDayStay =
        item.category === 'stay' && Boolean(item.endDate && item.endDate > item.date);
      const isMultiDayRental =
        item.category === 'car' && Boolean(item.endDate && item.endDate > item.date);
      const tzPair = isMultiDayTransit ? resolveItemTransitTimezones(item) : {};
      const timing = formatTimezoneAwareDuration(
        item.date,
        item.startTime,
        item.endTime,
        tzPair.depTz,
        tzPair.arrTz,
        item.endDate,
        isMultiDayTransit
      );

      if (item.date === date) {
        if (!hasStartTime(item.startTime)) {
          untimed.push(item);
          if (isMultiDayStay && item.endDate) {
            banners.push({
              item,
              nightNum: 1,
              totalNights: getDaySpan(item.date, item.endDate),
            });
          }
          continue;
        }
        const startMin = timeToMinutes(item.startTime);
        let endMin = 0;
        if (isMultiDayStay) {
          endMin = Math.min(24 * 60, startMin + 45);
        } else if (isMultiDayRental) {
          endMin = Math.min(24 * 60, startMin + 45);
        } else if (timing.dayDelta > 0 && isMultiDayTransit) {
          // Overnight flight extends cleanly to midnight on departure day
          endMin = 24 * 60;
        } else if (item.endTime) {
          const parsedEnd = timeToMinutes(item.endTime);
          endMin = parsedEnd > startMin ? parsedEnd : Math.min(24 * 60, startMin + 30);
        }
        out.push({
          key: item.id,
          item,
          isArrival: false,
          labelSuffix: isMultiDayStay
            ? 'Check-in'
            : isMultiDayRental
              ? 'Pick-up'
              : undefined,
          startMin,
          endMin,
          displayTime: item.startTime,
          displayEndTime:
            isMultiDayStay || isMultiDayRental || timing.dayDelta > 0
              ? undefined
              : item.endTime,
        });
        if (isMultiDayStay && item.endDate) {
          banners.push({
            item,
            nightNum: 1,
            totalNights: getDaySpan(item.date, item.endDate),
          });
        }
      } else if (isMultiDayStay && item.endDate) {
        if (date === item.endDate) {
          const checkOutTime = item.endTime || '11:00';
          const startMin = timeToMinutes(checkOutTime);
          out.push({
            key: `${item.id}:checkout`,
            item,
            isArrival: false,
            labelSuffix: 'Check-out',
            startMin,
            endMin: Math.min(24 * 60, startMin + 45),
            displayTime: checkOutTime,
          });
        } else if (date > item.date && date < item.endDate) {
          banners.push({
            item,
            nightNum: getDaySpan(item.date, date) + 1,
            totalNights: getDaySpan(item.date, item.endDate),
          });
        }
      } else if (isMultiDayRental && item.endDate === date) {
        const dropTime = item.endTime || item.startTime || '10:00';
        const startMin = timeToMinutes(dropTime);
        out.push({
          key: `${item.id}:dropoff`,
          item,
          isArrival: false,
          labelSuffix: 'Drop-off',
          startMin,
          endMin: Math.min(24 * 60, startMin + 45),
          displayTime: dropTime,
        });
      } else if (
        isMultiDayTransit &&
        item.endTime &&
        timing.resolvedEndDate === date &&
        timing.dayDelta !== 0
      ) {
        // Landing-day arrival block ends right at the arrival timestamp (30m touchdown visual)
        const arrMin = timeToMinutes(item.endTime);
        const startMin = Math.max(0, arrMin - 30);
        out.push({
          key: `${item.id}:arrival`,
          item,
          isArrival: true,
          labelSuffix: 'Arrives',
          startMin,
          endMin: Math.max(startMin + 20, arrMin),
          displayTime: item.endTime,
        });
      }
    }
    return {
      dayBlocks: out.sort((a, b) => a.startMin - b.startMin),
      stayingBanners: banners,
      anytimeItems: sortDayItems(untimed),
    };
  }, [items, date]);

  const startHour = useMemo(() => {
    if (dayBlocks.length === 0) return 7;
    const earliest = Math.floor(dayBlocks[0].startMin / 60);
    return Math.max(0, Math.min(7, earliest));
  }, [dayBlocks]);

  const endHour = 23;
  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h++) arr.push(h);
    return arr;
  }, [startHour]);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const positioned = useMemo(() => layoutEvents(dayBlocks), [dayBlocks]);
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
        {!readOnly && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onAddAtHour(date, 10)}
          >
            <Plus size={13} strokeWidth={2} />
            Add
          </button>
        )}
      </div>

      {(stayingBanners.length > 0 || anytimeItems.length > 0) && (
        <div className="agenda-stay-banners" style={{ marginBottom: 18 }}>
          {stayingBanners.map(({ item, nightNum, totalNights }) => (
            <button
              key={`${item.id}:hourly-stay:${date}`}
              type="button"
              className="agenda-stay-banner"
              onClick={() => onEditItem(item)}
            >
              <CategoryGlyph category="stay" size={16} />
              <span className="agenda-stay-banner-title">
                Staying at {item.title}
              </span>
              <span className="agenda-stay-banner-meta tabular">
                {totalNights === 1
                  ? '1 night'
                  : `Night ${nightNum} of ${totalNights}`}
              </span>
              <ChevronRight size={14} style={{ opacity: 0.5, flexShrink: 0 }} />
            </button>
          ))}
          {anytimeItems.map((item) => (
            <button
              key={`${item.id}:hourly-anytime:${date}`}
              type="button"
              className="agenda-stay-banner"
              onClick={() => onEditItem(item)}
            >
              <CategoryGlyph category={item.category} size={16} />
              <span className="agenda-stay-banner-title">{item.title}</span>
              <span className="agenda-stay-banner-meta">Anytime</span>
              <ChevronRight size={14} style={{ opacity: 0.5, flexShrink: 0 }} />
            </button>
          ))}
        </div>
      )}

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
              style={{ height: HOUR_HEIGHT, cursor: readOnly ? 'default' : undefined }}
              onClick={readOnly ? undefined : () => onAddAtHour(date, h)}
            >
              {!readOnly && <span className="hourly-slot-add-hint">+ Add</span>}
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
            const timeLabel = formatTime(ev.displayTime, settings.timeFormat);
            const endTimeLabel = ev.displayEndTime
              ? ` – ${formatTime(ev.displayEndTime, settings.timeFormat)}`
              : '';

            return (
              <div
                key={ev.key}
                className={`hourly-event ${densityClass}`.trim()}
                title={`${ev.isArrival ? 'Arrives ' : ''}${timeLabel}${endTimeLabel} · ${ev.item.title}${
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
                    {ev.isArrival && ev.item.category === 'flight' ? (
                      <PlaneLanding
                        size={finalHeight < 24 ? 11 : 14}
                        strokeWidth={2}
                        style={{ color: 'var(--accent-vermilion)', flexShrink: 0 }}
                        aria-hidden="true"
                      />
                    ) : (
                      <CategoryGlyph
                        category={ev.item.category}
                        size={finalHeight < 24 ? 11 : 14}
                      />
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ev.labelSuffix
                        ? `${ev.item.title} · ${ev.labelSuffix}`
                        : ev.item.title}
                    </span>
                  </span>
                  <span className="hourly-event-time tabular">{timeLabel}</span>
                </div>
                {finalHeight >= 46 &&
                  (ev.isArrival
                    ? ev.item.arrivalLocation?.name || ev.item.subtitle
                    : ev.item.subtitle || ev.item.location?.address) && (
                    <div className="hourly-event-sub">
                      {ev.isArrival
                        ? ev.item.arrivalLocation?.name || ev.item.subtitle
                        : ev.item.subtitle || ev.item.location?.address}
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
