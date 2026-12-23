import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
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

  const triggerLabel = (() => {
    if (selectedDay === 'all') return 'All Days';
    const idx = tripDates.indexOf(selectedDay);
    const h = formatDayHeading(selectedDay);
    if (selectedDay === todayIso) return `Today · ${h.compact}`;
    return idx >= 0 ? `Day ${idx + 1} · ${h.compact}` : h.compact;
  })();

  return (
    <div ref={wrapRef} className="day-jump-wrap">
      <button
        type="button"
        className={floating ? 'floating-pill-btn' : 'btn btn-secondary'}
        style={floating ? undefined : { padding: '6px 13px', fontSize: 13 }}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="tabular">{triggerLabel}</span>
        <ChevronDown
          size={14}
          style={{
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 160ms ease',
            opacity: 0.72,
          }}
        />
      </button>

      {open && (
        <div className="day-jump-popover" role="listbox" aria-label="Jump to day">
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
