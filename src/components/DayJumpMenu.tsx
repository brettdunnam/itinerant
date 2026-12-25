import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ItineraryItem } from '../types';
import { formatDayHeading } from '../lib/dates';

interface DayJumpMenuProps {
  tripDates: string[];
  selectedDay: string | 'all';
  todayIso: string;
  items: ItineraryItem[];
  allowAll?: boolean;
  floating?: boolean;
  onSelectDay: (day: string | 'all') => void;
}

export const DayJumpMenu: React.FC<DayJumpMenuProps> = ({
  tripDates,
  selectedDay,
  todayIso,
  items,
  allowAll = true,
  floating = false,
  onSelectDay,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const countsByDate = new Map<string, number>();
  for (const item of items) {
    countsByDate.set(item.date, (countsByDate.get(item.date) || 0) + 1);
  }

  const isSingleDay = selectedDay !== 'all';
  const currentIdx = isSingleDay ? tripDates.indexOf(selectedDay) : -1;
  const prevDate = currentIdx > 0 ? tripDates[currentIdx - 1] : null;
  const nextDate =
    currentIdx >= 0 && currentIdx < tripDates.length - 1
      ? tripDates[currentIdx + 1]
      : null;

  const todayIdx = tripDates.indexOf(todayIso);
  const showTodayShortcut = todayIdx >= 0 && selectedDay !== todayIso;

  const triggerLabel = (() => {
    if (selectedDay === 'all') return 'All Days';
    const h = formatDayHeading(selectedDay);
    if (selectedDay === todayIso) return `Today · ${h.compact}`;
    return currentIdx >= 0 ? `Day ${currentIdx + 1} · ${h.compact}` : h.compact;
  })();

  return (
    <div ref={wrapRef} className="day-jump-wrap">
      {isSingleDay ? (
        <div
          className={`day-pill-group ${floating ? 'floating' : ''}`.trim()}
          role="group"
          aria-label="Day navigation"
        >
          <button
            type="button"
            className="day-pill-step"
            disabled={!prevDate}
            aria-label="Previous day"
            title="Previous day"
            onClick={() => {
              if (prevDate) {
                setOpen(false);
                onSelectDay(prevDate);
              }
            }}
          >
            <ChevronLeft size={15} strokeWidth={2.25} />
          </button>

          <button
            type="button"
            className="day-pill-trigger"
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="tabular">{triggerLabel}</span>
            <ChevronDown
              size={14}
              strokeWidth={2.25}
              style={{
                transform: open ? 'rotate(180deg)' : 'none',
                transition: 'transform 160ms ease',
                opacity: 0.72,
              }}
            />
          </button>

          <button
            type="button"
            className="day-pill-step"
            disabled={!nextDate}
            aria-label="Next day"
            title="Next day"
            onClick={() => {
              if (nextDate) {
                setOpen(false);
                onSelectDay(nextDate);
              }
            }}
          >
            <ChevronRight size={15} strokeWidth={2.25} />
          </button>

          {allowAll && (
            <button
              type="button"
              className="day-pill-clear"
              aria-label="Show all days"
              title="Show all days"
              onClick={() => {
                setOpen(false);
                onSelectDay('all');
              }}
            >
              <X size={14} strokeWidth={2.25} />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          className={floating ? 'floating-pill-btn' : 'btn btn-secondary'}
          style={floating ? undefined : { padding: '6px 13px' }}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="tabular">{triggerLabel}</span>
          <ChevronDown
            size={14}
            strokeWidth={2.25}
            style={{
              transform: open ? 'rotate(180deg)' : 'none',
              transition: 'transform 160ms ease',
              opacity: 0.72,
            }}
          />
        </button>
      )}

      {open && (
        <div className="day-jump-popover" role="listbox" aria-label="Jump to day">
          {showTodayShortcut && (
            <>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="day-jump-option day-jump-today-shortcut"
                onClick={() => {
                  onSelectDay(todayIso);
                  setOpen(false);
                }}
              >
                <span className="day-jump-opt-main">
                  <span className="day-jump-today-dot" aria-hidden="true" />
                  <span className="day-jump-opt-title tabular">
                    <span>Jump to Today</span>
                    <span className="day-jump-opt-sub">
                      Day {todayIdx + 1} · {formatDayHeading(todayIso).compact}
                    </span>
                  </span>
                </span>
              </button>
              <div className="day-jump-divider" />
            </>
          )}

          {allowAll && (
            <button
              type="button"
              role="option"
              aria-selected={selectedDay === 'all'}
              className={`day-jump-option ${selectedDay === 'all' ? 'active' : ''}`}
              onClick={() => {
                onSelectDay('all');
                setOpen(false);
              }}
            >
              <span className="day-jump-opt-main">
                <span className="day-jump-opt-title">All Days</span>
                <span className="day-jump-opt-sub tabular">
                  {tripDates.length} {tripDates.length === 1 ? 'day' : 'days'}
                </span>
              </span>
              {selectedDay === 'all' && <Check size={14} />}
            </button>
          )}

          {tripDates.map((date, idx) => {
            const h = formatDayHeading(date);
            const isToday = date === todayIso;
            const isSelected = selectedDay === date;
            const count = countsByDate.get(date) || 0;

            return (
              <button
                key={date}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`day-jump-option ${isSelected ? 'active' : ''}`}
                onClick={() => {
                  onSelectDay(date);
                  setOpen(false);
                }}
              >
                <span className="day-jump-opt-main">
                  <span className="day-jump-opt-title tabular">
                    <span>
                      Day {idx + 1} · {h.weekdayShort}, {h.compact}
                    </span>
                    {isToday && <span className="day-jump-today">Today</span>}
                  </span>
                  {count > 0 && (
                    <span className="day-jump-dot" title={`${count} scheduled`} />
                  )}
                </span>
                {isSelected && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
