import React from 'react';
import {
  ArrowUpRight,
  Car,
  ChevronRight,
  Footprints,
  Paperclip,
  PlaneLanding,
  Plus,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItineraryItem,
} from '../types';
import {
  formatDayDelta,
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  getDaySpan,
  timeToMinutes,
  type TimezoneTimingResult,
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

interface AgendaDayEntry {
  key: string;
  kind: 'primary' | 'arrival' | 'checkout' | 'dropoff';
  sortMinutes: number;
  item: ItineraryItem;
  timing: TimezoneTimingResult;
}

interface ActiveStayBanner {
  item: ItineraryItem;
  nightNum: number;
  totalNights: number;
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

  // Precompute timezone-aware timings once so multi-day flights/transit appear cleanly on both departure & arrival days
  const timingById = new Map<string, TimezoneTimingResult>();
  for (const item of items) {
    const isMultiDayTransit =
      item.category === 'flight' || item.category === 'train' || item.category === 'bus';
    const tzPair = isMultiDayTransit ? resolveItemTransitTimezones(item) : {};
    timingById.set(
      item.id,
      formatTimezoneAwareDuration(
        item.date,
        item.startTime,
        item.endTime,
        tzPair.depTz,
        tzPair.arrTz,
        item.endDate,
        isMultiDayTransit
      )
    );
  }

  return (
    <div>
      {visibleDates.map((date) => {
        const dayIndex = tripDates.indexOf(date) + 1;
        const heading = formatDayHeading(date);
        const isToday = date === todayIso;

        const dayEntries: AgendaDayEntry[] = [];
        const stayingBanners: ActiveStayBanner[] = [];

        for (const item of items) {
          const timing = timingById.get(item.id)!;
          const isMultiDayStay =
            item.category === 'stay' && Boolean(item.endDate && item.endDate > item.date);
          const isMultiDayRental =
            item.category === 'car' && Boolean(item.endDate && item.endDate > item.date);

          if (item.date === date) {
            dayEntries.push({
              key: item.id,
              kind: 'primary',
              sortMinutes: timeToMinutes(item.startTime),
              item,
              timing,
            });
            if (isMultiDayStay && item.endDate) {
              const totalNights = getDaySpan(item.date, item.endDate);
              stayingBanners.push({ item, nightNum: 1, totalNights });
            }
          } else if (isMultiDayStay && item.endDate) {
            if (date === item.endDate) {
              dayEntries.push({
                key: `${item.id}:checkout`,
                kind: 'checkout',
                sortMinutes: timeToMinutes(item.endTime || '11:00'),
                item,
                timing,
              });
            } else if (date > item.date && date < item.endDate) {
              const totalNights = getDaySpan(item.date, item.endDate);
              const nightNum = getDaySpan(item.date, date) + 1;
              stayingBanners.push({ item, nightNum, totalNights });
            }
          } else if (isMultiDayRental && item.endDate === date) {
            dayEntries.push({
              key: `${item.id}:dropoff`,
              kind: 'dropoff',
              sortMinutes: timeToMinutes(item.endTime || item.startTime || '10:00'),
              item,
              timing,
            });
          } else if (
            item.endTime &&
            (item.category === 'flight' ||
              item.category === 'train' ||
              item.category === 'bus') &&
            timing.resolvedEndDate === date &&
            timing.dayDelta !== 0
          ) {
            dayEntries.push({
              key: `${item.id}:arrival`,
              kind: 'arrival',
              sortMinutes: timeToMinutes(item.endTime),
              item,
              timing,
            });
          }
        }
        dayEntries.sort((a, b) => a.sortMinutes - b.sortMinutes);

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

            {stayingBanners.length > 0 && (
              <div className="agenda-stay-banners">
                {stayingBanners.map(({ item, nightNum, totalNights }) => (
                  <button
                    key={`${item.id}:staying:${date}`}
                    type="button"
                    className="agenda-stay-banner"
                    onClick={() => onSelectItem(item)}
                  >
                    <CategoryGlyph category="stay" size={14} />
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
              </div>
            )}

            {dayEntries.length === 0 ? (
              <div className="empty-day-prompt">
                <span>Nothing scheduled.</span>
              </div>
            ) : (
              <div className="agenda-list">
                {dayEntries.map((entry, idx) => {
                  const { item, timing, kind } = entry;
                  const isArrival = kind === 'arrival';
                  const isCheckout = kind === 'checkout';
                  const isDropoff = kind === 'dropoff';
                  const isMultiDayStayPrimary =
                    kind === 'primary' &&
                    item.category === 'stay' &&
                    Boolean(item.endDate && item.endDate > item.date);
                  const isMultiDayRentalPrimary =
                    kind === 'primary' &&
                    item.category === 'car' &&
                    Boolean(item.endDate && item.endDate > item.date);
                  const meta = CATEGORY_META[item.category];
                  const hasNext = idx < dayEntries.length - 1;

                  const routePoint = isArrival
                    ? item.arrivalLocation?.address
                      ? item.arrivalLocation
                      : undefined
                    : isDropoff
                      ? item.arrivalLocation?.address
                        ? item.arrivalLocation
                        : item.location?.address
                          ? item.location
                          : undefined
                      : item.location?.address
                        ? item.location
                        : item.arrivalLocation?.address
                          ? item.arrivalLocation
                          : undefined;
                  const shortLocationLabel =
                    routePoint?.name || routePoint?.address || 'Open in Maps';
                  const attachmentCount = item.attachments?.length || 0;

                  const nextEntry = dayEntries[idx + 1];
                  const fromPoint =
                    isArrival || isDropoff
                      ? item.arrivalLocation || item.location
                      : timing.dayDelta === 0 && item.arrivalLocation?.lat != null
                        ? item.arrivalLocation
                        : item.location;
                  const toPoint = nextEntry
                    ? nextEntry.kind === 'arrival' || nextEntry.kind === 'dropoff'
                      ? nextEntry.item.arrivalLocation || nextEntry.item.location
                      : nextEntry.item.location
                    : undefined;
                  const showConnector =
                    Boolean(nextEntry) &&
                    nextEntry.kind === 'primary' &&
                    nextEntry.item.category !== 'flight' &&
                    nextEntry.item.category !== 'car' &&
                    !(
                      kind === 'primary' &&
                      timing.dayDelta !== 0 &&
                      item.category === 'flight'
                    ) &&
                    Boolean(fromPoint) &&
                    Boolean(toPoint);
                  const travelEst =
                    showConnector && fromPoint && toPoint
                      ? estimateTravelBetween(fromPoint, toPoint)
                      : null;

                  const depCompact = formatDayHeading(item.date).compact;
                  const staySpan =
                    item.endDate && item.endDate > item.date
                      ? getDaySpan(item.date, item.endDate)
                      : 0;

                  const statusTag = isArrival
                    ? item.category === 'flight'
                      ? 'Landing'
                      : 'Arrives'
                    : isMultiDayStayPrimary
                      ? 'Check-in'
                      : isCheckout
                        ? 'Check-out'
                        : isMultiDayRentalPrimary
                          ? 'Pick-up'
                          : isDropoff
                            ? 'Drop-off'
                            : null;

                  const subtitleText = isArrival
                    ? [item.subtitle, `Departed ${depCompact}`]
                        .filter(Boolean)
                        .join(' · ')
                    : isMultiDayStayPrimary
                      ? [
                          staySpan > 0
                            ? `${staySpan} ${staySpan === 1 ? 'night' : 'nights'}`
                            : null,
                          item.subtitle,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : isCheckout
                        ? [item.subtitle, `Checked in ${depCompact}`]
                            .filter(Boolean)
                            .join(' · ')
                        : isMultiDayRentalPrimary
                          ? [
                              staySpan > 0
                                ? `${staySpan} ${staySpan === 1 ? 'day' : 'days'}`
                                : null,
                              item.subtitle &&
                              item.subtitle.toLowerCase() !== item.title.toLowerCase()
                                ? item.subtitle
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : isDropoff
                            ? [
                                item.subtitle &&
                                item.subtitle.toLowerCase() !== item.title.toLowerCase()
                                  ? item.subtitle
                                  : null,
                                `Picked up ${depCompact}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : item.subtitle;

                  return (
                    <React.Fragment key={entry.key}>
                      <article
                        className={`agenda-row ${
                          isArrival || isCheckout || isDropoff ? 'agenda-row-arrival' : ''
                        }`.trim()}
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
                          {isArrival ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.endTime, settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Arrives</div>
                            </>
                          ) : isCheckout ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.endTime || '11:00', settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Check-out</div>
                            </>
                          ) : isDropoff ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(
                                  item.endTime || item.startTime || '10:00',
                                  settings.timeFormat
                                )}
                              </div>
                              <div className="agenda-end-time">Drop-off</div>
                            </>
                          ) : isMultiDayStayPrimary ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.startTime, settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Check-in</div>
                            </>
                          ) : isMultiDayRentalPrimary ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.startTime, settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Pick-up</div>
                            </>
                          ) : (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.startTime, settings.timeFormat)}
                              </div>
                              {item.endTime && (
                                <div className="agenda-end-time">
                                  {formatTime(item.endTime, settings.timeFormat)}
                                  {timing.dayDelta !== 0
                                    ? ` ${formatDayDelta(timing.dayDelta)}`
                                    : ''}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        <div
                          className="agenda-glyph-col"
                          title={statusTag ? `${meta.label} · ${statusTag}` : meta.label}
                        >
                          <span className="agenda-glyph-node">
                            {isArrival && item.category === 'flight' ? (
                              <PlaneLanding
                                size={16}
                                strokeWidth={2}
                                style={{
                                  color: 'var(--accent-vermilion)',
                                  flexShrink: 0,
                                }}
                                aria-hidden="true"
                              />
                            ) : (
                              <CategoryGlyph category={item.category} size={16} />
                            )}
                          </span>
                          {hasNext && (
                            <span className="agenda-spine-line" aria-hidden="true" />
                          )}
                        </div>

                        <div className="agenda-body">
                          <div className="agenda-title-line">
                            <h3 className="agenda-item-title">{item.title}</h3>
                            {statusTag && (
                              <span className="agenda-arrival-tag">{statusTag}</span>
                            )}
                            {kind === 'primary' && attachmentCount > 0 && (
                              <span
                                className="agenda-attachment-dot"
                                title={`${attachmentCount} ${attachmentCount === 1 ? 'document' : 'documents'} attached`}
                              >
                                <Paperclip size={12} />
                                {attachmentCount > 1 && <span>{attachmentCount}</span>}
                              </span>
                            )}
                          </div>

                          {subtitleText && (
                            <div className="agenda-subtitle">{subtitleText}</div>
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
