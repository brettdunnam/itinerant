import React from 'react';
import { Clock, Paperclip, Pencil, Search, Settings } from 'lucide-react';
import type { Trip } from '../types';
import { formatDateRange, getTripStatus } from '../lib/dates';
import { getAccentCssVar } from './GeometricMark';

interface DestinationLocalTime {
  placeLabel: string;
  timeText: string;
  diffLabel: string;
}

interface TripHeroProps {
  trip: Trip;
  totalDays: number;
  todayIso: string;
  isReadOnlyShare: boolean;
  isMobileColorTrip: boolean;
  syncAlertDotColor?: string;
  destinationLocalTime: DestinationLocalTime | null;
  onEditTrip: () => void;
  onOpenDocs: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export const TripHero: React.FC<TripHeroProps> = React.memo(
  ({
    trip,
    totalDays,
    todayIso,
    isReadOnlyShare,
    isMobileColorTrip,
    syncAlertDotColor,
    destinationLocalTime,
    onEditTrip,
    onOpenDocs,
    onOpenSearch,
    onOpenSettings,
  }) => {
    const status = getTripStatus(trip.startDate, trip.endDate, totalDays, todayIso);
    const hasDocs = Boolean(trip.documents && trip.documents.length > 0);

    return (
      <header className="trip-hero">
        <div className="trip-title-row">
          <div className="trip-title-with-edit">
            <h1
              className="trip-title"
              style={{
                color: isMobileColorTrip ? '#FFFFFF' : getAccentCssVar(trip.accent),
              }}
            >
              {trip.title}
            </h1>
            {!isReadOnlyShare && (
              <button
                type="button"
                className="icon-btn trip-edit-btn"
                aria-label="Edit trip"
                title="Edit trip"
                onClick={onEditTrip}
              >
                <Pencil size={15} />
              </button>
            )}
          </div>

          {/* Mobile-only uniform top-right utility row: Passes + Search (6+ stops) + Settings */}
          <div className="mobile-hero-actions">
            {(!isReadOnlyShare || hasDocs) && (
              <button
                type="button"
                className="mobile-settings-btn"
                aria-label="Trip passes and documents"
                onClick={onOpenDocs}
              >
                <Paperclip size={17} strokeWidth={2.25} />
                {hasDocs && <span className="toolbar-icon-dot" aria-hidden="true" />}
              </button>
            )}
            {trip.items.length >= 6 && (
              <button
                type="button"
                className="mobile-settings-btn"
                aria-label="Search itinerary"
                onClick={onOpenSearch}
              >
                <Search size={17} strokeWidth={2.25} />
              </button>
            )}
            <button
              type="button"
              className="mobile-settings-btn"
              aria-label="Settings and account"
              onClick={onOpenSettings}
            >
              <Settings size={17} strokeWidth={2.25} />
              {syncAlertDotColor && (
                <span
                  className="mobile-settings-dot"
                  style={{ background: syncAlertDotColor }}
                />
              )}
            </button>
          </div>
        </div>

        <div className="trip-meta-stack">
          {trip.destination &&
            trip.destination.toLowerCase() !== trip.title.toLowerCase() && (
              <div className="trip-destination">{trip.destination}</div>
            )}

          <div className="trip-dates-line tabular">
            {formatDateRange(trip.startDate, trip.endDate)}
          </div>

          <div className="trip-status-row tabular">
            {status.progress !== undefined && (
              <span className="trip-progress-track" aria-hidden="true">
                <span
                  className="trip-progress-fill"
                  style={{ width: `${Math.round(status.progress * 100)}%` }}
                />
              </span>
            )}
            <span>{status.label}</span>
            {destinationLocalTime && (
              <>
                <span className="trip-localtime-dot" aria-hidden="true">
                  ·
                </span>
                <span
                  className="trip-localtime-glance tabular"
                  title={`Current local time in ${destinationLocalTime.placeLabel}`}
                >
                  <Clock size={12} strokeWidth={2} />
                  <span>
                    {destinationLocalTime.placeLabel} {destinationLocalTime.timeText} (
                    {destinationLocalTime.diffLabel})
                  </span>
                </span>
              </>
            )}
          </div>
        </div>

        {trip.notes && <p className="trip-notes-line">{trip.notes}</p>}
      </header>
    );
  }
);
