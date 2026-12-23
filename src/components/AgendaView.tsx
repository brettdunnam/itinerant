import React from 'react';
import {
  ArrowUpRight,
  Car,
  ChevronRight,
  Footprints,
  Paperclip,
  Plus,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItineraryItem,
} from '../types';
import {
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  sortItemsByTime,
} from '../lib/dates';
import {
  estimateTravelBetween,
  getDirectionsUrl,
  getRouteBetweenUrl,
  openDirections,
  openRouteBetween,
} from '../lib/maps';
import { resolveItemTransitTimezones } from '../data/transitHubs';
import { CategoryGlyph } from './GeometricMark';

interface AgendaViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  todayIso: string;
  items: ItineraryItem[];
  settings: AppSettings;
  onSelectDay: (day: string | 'all') => void;
  onSelectItem: (item: ItineraryItem) => void;
  onAddForDay: (date: string) => void;
}

export const AgendaView: React.FC<AgendaViewProps> = ({
  tripDates,
  selectedDay,
  todayIso,
  items,
  settings,
  onSelectDay,
  onSelectItem,
  onAddForDay,
}) => {
  const visibleDates =
    selectedDay === 'all' ? tripDates : tripDates.filter((d) => d === selectedDay);
  const canIsolate = selectedDay === 'all' && tripDates.length > 1;

  return (
    <div>
      {visibleDates.map((date) => {
        const dayIndex = tripDates.indexOf(date) + 1;
        const heading = formatDayHeading(date);
        const dayItems = sortItemsByTime(items.filter((i) => i.date === date));
        const isToday = date === todayIso;

        return (
          <section
            key={date}
            id={`day-${date}`}
            className={`agenda-day-block ${isToday ? 'is-today' : ''}`}
          >
            <div className="agenda-day-header">
              {canIsolate ? (
                <button
                  type="button"
                  className="agenda-day-title-group agenda-day-isolate-btn"
                  title={`Focus on Day ${dayIndex}`}
                  onClick={() => onSelectDay(date)}
                >
                  <div className="agenda-day-kicker tabular">
                    <span className="agenda-day-num">Day {dayIndex}</span>
                    {isToday && <span className="agenda-today-label">· Today</span>}
                  </div>
                  <h2 className="agenda-day-date">
                    <span>
                      {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                    </span>
                    <ChevronRight size={17} className="agenda-day-chevron" />
                  </h2>
                </button>
              ) : (
                <div className="agenda-day-title-group">
                  <div className="agenda-day-kicker tabular">
                    <span className="agenda-day-num">Day {dayIndex}</span>
                    {isToday && <span className="agenda-today-label">· Today</span>}
                  </div>
                  <h2 className="agenda-day-date">
                    {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                  </h2>
                </div>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '5px 12px', fontSize: 12.5 }}
                onClick={() => onAddForDay(date)}
              >
                <Plus size={13} />
                Add
              </button>
            </div>

            {dayItems.length === 0 ? (
              <div className="empty-day-prompt">
                <span>Nothing scheduled.</span>
              </div>
            ) : (
              <div className="agenda-list">
                {dayItems.map((item, idx) => {
                  const meta = CATEGORY_META[item.category];
                  const hasNext = idx < dayItems.length - 1;
                  const routePoint = item.location?.address
                    ? item.location
                    : item.arrivalLocation?.address
                      ? item.arrivalLocation
                      : undefined;
                  const shortLocationLabel =
                    routePoint?.name || routePoint?.address || 'Open in Maps';

                  const tzPair = resolveItemTransitTimezones(item);
                  const timing = formatTimezoneAwareDuration(
                    item.date,
                    item.startTime,
                    item.endTime,
                    tzPair.depTz,
                    tzPair.arrTz
                  );
                  const attachmentCount = item.attachments?.length || 0;

                  const nextItem = dayItems[idx + 1];
                  const fromPoint =
                    item.arrivalLocation?.lat != null
                      ? item.arrivalLocation
                      : item.location;
                  const toPoint = nextItem?.location;
                  const showConnector =
                    Boolean(nextItem) &&
                    nextItem.category !== 'flight' &&
                    nextItem.category !== 'car' &&
                    Boolean(fromPoint) &&
                    Boolean(toPoint);
                  const travelEst =
                    showConnector && fromPoint && toPoint
                      ? estimateTravelBetween(fromPoint, toPoint)
                      : null;

                  return (
                    <React.Fragment key={item.id}>
                      <article
                        className="agenda-row"
                        onClick={() => onSelectItem(item)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectItem(item);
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
                              {timing.nextDay ? ' +1' : ''}
                            </div>
                          )}
                        </div>

                        <div className="agenda-glyph-col" title={meta.label}>
                          <span className="agenda-glyph-node">
                            <CategoryGlyph category={item.category} size={16} />
                          </span>
                          {hasNext && (
                            <span className="agenda-spine-line" aria-hidden="true" />
                          )}
                        </div>

                        <div className="agenda-body">
                          <div className="agenda-title-line">
                            <h3 className="agenda-item-title">{item.title}</h3>
                            {attachmentCount > 0 && (
                              <span
                                className="agenda-attachment-dot"
                                title={`${attachmentCount} ${attachmentCount === 1 ? 'document' : 'documents'} attached`}
                              >
                                <Paperclip size={12} />
                                {attachmentCount > 1 && <span>{attachmentCount}</span>}
                              </span>
                            )}
                          </div>

                          {item.subtitle && (
                            <div className="agenda-subtitle">{item.subtitle}</div>
                          )}

                          {routePoint && (
                            <div>
                              <a
                                href={getDirectionsUrl(routePoint, settings.mapsProvider)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="address-link"
                                title="Open in Maps"
                                onClick={(e) =>
                                  openDirections(routePoint, settings.mapsProvider, e)
                                }
                              >
                                <span className="address-text">{shortLocationLabel}</span>
                                <ArrowUpRight size={14} style={{ flexShrink: 0 }} />
                              </a>
                            </div>
                          )}
                        </div>
                      </article>

                      {travelEst && fromPoint && toPoint && (
                        <div className="travel-connector">
                          <span className="travel-connector-line" aria-hidden="true" />
                          <a
                            href={getRouteBetweenUrl(
                              fromPoint,
                              toPoint,
                              travelEst.mode,
                              settings.mapsProvider
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="travel-connector-link tabular"
                            title="Open directions between stops"
                            onClick={(e) =>
                              openRouteBetween(
                                fromPoint,
                                toPoint,
                                travelEst.mode,
                                settings.mapsProvider,
                                e
                              )
                            }
                          >
                            {travelEst.mode === 'walk' ? (
                              <Footprints size={13} />
                            ) : (
                              <Car size={13} />
                            )}
                            <span>
                              ~{travelEst.durationLabel}{' '}
                              {travelEst.mode === 'walk' ? 'walk' : 'drive'} ·{' '}
                              {travelEst.distanceLabel}
                            </span>
                            <span className="travel-connector-cta">
                              Directions <ArrowUpRight size={12} />
                            </span>
                          </a>
                        </div>
                      )}
                    </React.Fragment>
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
