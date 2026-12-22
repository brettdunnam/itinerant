import React from 'react';
import { ArrowUpRight, Copy, Plus, Pencil, Trash2 } from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItineraryItem,
} from '../types';
import {
  formatDayHeading,
  formatDuration,
  formatTime,
  sortItemsByTime,
} from '../lib/dates';
import { getDirectionsUrl } from '../lib/maps';
import { CategoryGlyph, isTravelCategory } from './GeometricMark';

interface AgendaViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  items: ItineraryItem[];
  settings: AppSettings;
  onEditItem: (item: ItineraryItem) => void;
  onDeleteItem: (itemId: string) => void;
  onAddForDay: (date: string) => void;
  onCopyCode: (code: string) => void;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  tripDates,
  selectedDay,
  items,
  settings,
  onEditItem,
  onDeleteItem,
  onAddForDay,
  onCopyCode,
}) => {
  const visibleDates =
    selectedDay === 'all' ? tripDates : tripDates.filter((d) => d === selectedDay);

  return (
    <div>
      {visibleDates.map((date) => {
        const dayIndex = tripDates.indexOf(date) + 1;
        const heading = formatDayHeading(date);
        const dayItems = sortItemsByTime(items.filter((i) => i.date === date));

        return (
          <section key={date} className="agenda-day-block">
            <div className="agenda-day-header">
              <div className="agenda-day-title-group">
                <span className="agenda-day-num tabular">Day {dayIndex}</span>
                <h2 className="agenda-day-date">
                  {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                </h2>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="agenda-day-count tabular">
                  {dayItems.length === 0
                    ? 'Open day'
                    : `${dayItems.length} ${dayItems.length === 1 ? 'stop' : 'stops'}`}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  onClick={() => onAddForDay(date)}
                >
                  <Plus size={13} />
                  Add
                </button>
              </div>
            </div>

            {dayItems.length === 0 ? (
              <div className="empty-day-prompt">
                <span>Nothing scheduled yet.</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onAddForDay(date)}
                >
                  <Plus size={14} />
                  Add to Day {dayIndex}
                </button>
              </div>
            ) : (
              <div className="agenda-list">
                {dayItems.map((item) => {
                  const meta = CATEGORY_META[item.category];
                  const duration = formatDuration(item.startTime, item.endTime);
                  const routePoint = item.location?.address
                    ? item.location
                    : item.arrivalLocation?.address
                      ? item.arrivalLocation
                      : undefined;

                  return (
                    <article
                      key={item.id}
                      className="agenda-row"
                      onClick={() => onEditItem(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onEditItem(item);
                        }
                      }}
                    >
                      <div className="agenda-time-col tabular">
                        <div className="agenda-start-time">
                          {formatTime(item.startTime, settings.timeFormat)}
                        </div>
                        {item.endTime && (
                          <div className="agenda-end-time">
                            {formatTime(item.endTime, settings.timeFormat)}
                            {duration ? ` · ${duration}` : ''}
                          </div>
                        )}
                      </div>

                      <div className="agenda-glyph-col" title={meta.label}>
                        <CategoryGlyph
                          category={item.category}
                          size={isTravelCategory(item.category) ? 16 : 12}
                        />
                      </div>

                      <div className="agenda-body">
                        <div className="agenda-title-line">
                          <h3 className="agenda-item-title">{item.title}</h3>
                          <span className="agenda-category-tag">{meta.shortLabel}</span>
                        </div>

                        {item.subtitle && (
                          <div className="agenda-subtitle">{item.subtitle}</div>
                        )}

                        {(item.confirmationCode || item.gateOrPlatform || item.seat) && (
                          <div className="agenda-meta-row">
                            {item.confirmationCode && (
                              <button
                                type="button"
                                className="code-chip"
                                title="Copy confirmation code"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCopyCode(item.confirmationCode!);
                                }}
                              >
                                <span>{item.confirmationCode}</span>
                                <Copy size={11} />
                              </button>
                            )}
                            {item.gateOrPlatform && <span>{item.gateOrPlatform}</span>}
                            {item.seat && <span>Seat {item.seat}</span>}
                          </div>
                        )}

                        {routePoint && (
                          <div>
                            <a
                              href={getDirectionsUrl(routePoint, settings.mapsProvider)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="address-link"
                              title="Open route in Maps"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="address-text">{routePoint.address}</span>
                              <ArrowUpRight size={14} style={{ flexShrink: 0 }} />
                            </a>
                          </div>
                        )}

                        {item.notes && <p className="agenda-notes">{item.notes}</p>}
                      </div>

                      <div
                        className="agenda-row-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit item"
                          onClick={() => onEditItem(item)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Delete item"
                          onClick={() => onDeleteItem(item.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
