import React from 'react';
import { ArrowUpRight, Copy, Pencil, X } from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItineraryItem,
} from '../types';
import {
  formatDayHeading,
  formatDuration,
  formatTime,
} from '../lib/dates';
import {
  getDirectionsUrl,
  openDirections,
  resolveMapsProvider,
} from '../lib/maps';
import { CategoryGlyph, isTravelCategory } from './GeometricMark';

interface ItemDetailModalProps {
  item: ItineraryItem;
  settings: AppSettings;
  onEdit: (item: ItineraryItem) => void;
  onCopyCode: (code: string) => void;
  onClose: () => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  item,
  settings,
  onEdit,
  onCopyCode,
  onClose,
}) => {
  const meta = CATEGORY_META[item.category];
  const heading = formatDayHeading(item.date);
  const duration = formatDuration(item.startTime, item.endTime);
  const mapsLabel =
    resolveMapsProvider(settings.mapsProvider) === 'apple'
      ? 'Apple Maps'
      : 'Google Maps';

  const hasBothTransitEndpoints = Boolean(
    item.location &&
      item.arrivalLocation &&
      item.location.address !== item.arrivalLocation.address
  );

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <CategoryGlyph
              category={item.category}
              size={isTravelCategory(item.category) ? 16 : 12}
            />
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--ink-secondary)',
              }}
            >
              {meta.label}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onEdit(item)}
              aria-label="Edit item"
              title="Edit"
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="sheet-body">
          <div className="form-stack" style={{ gap: 22 }}>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: 24,
                  fontWeight: 700,
                  letterSpacing: '-0.03em',
                  lineHeight: 1.18,
                }}
              >
                {item.title}
              </h2>
              {item.subtitle && (
                <div
                  style={{
                    fontSize: 15,
                    color: 'var(--ink-secondary)',
                    marginTop: 5,
                  }}
                >
                  {item.subtitle}
                </div>
              )}
            </div>

            <div className="detail-grid">
              <div className="detail-item">
                <span className="field-label">Date</span>
                <span className="detail-value tabular">
                  {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                </span>
              </div>

              <div className="detail-item">
                <span className="field-label">Time</span>
                <span className="detail-value tabular">
                  {formatTime(item.startTime, settings.timeFormat)}
                  {item.endTime
                    ? ` – ${formatTime(item.endTime, settings.timeFormat)}`
                    : ''}
                  {duration ? ` · ${duration}` : ''}
                </span>
              </div>

              {item.confirmationCode && (
                <div className="detail-item">
                  <span className="field-label">Confirmation #</span>
                  <div>
                    <button
                      type="button"
                      className="code-chip"
                      style={{ fontSize: 13.5, padding: '4px 10px' }}
                      onClick={() => onCopyCode(item.confirmationCode!)}
                      title="Copy confirmation code"
                    >
                      <span>{item.confirmationCode}</span>
                      <Copy size={12} />
                    </button>
                  </div>
                </div>
              )}

              {item.gateOrPlatform && (
                <div className="detail-item">
                  <span className="field-label">
                    {isTravelCategory(item.category)
                      ? 'Terminal / Gate / Platform'
                      : 'Room / Entry'}
                  </span>
                  <span className="detail-value">{item.gateOrPlatform}</span>
                </div>
              )}

              {item.seat && (
                <div className="detail-item">
                  <span className="field-label">Seat</span>
                  <span className="detail-value tabular">{item.seat}</span>
                </div>
              )}
            </div>

            {hasBothTransitEndpoints ? (
              <div className="form-stack" style={{ gap: 14 }}>
                {item.location && (
                  <div className="detail-item">
                    <span className="field-label">Departure</span>
                    <span className="detail-value">
                      {item.location.name || item.location.address}
                    </span>
                    {item.location.name &&
                      item.location.address !== item.location.name && (
                        <span
                          style={{ fontSize: 13, color: 'var(--ink-secondary)' }}
                        >
                          {item.location.address}
                        </span>
                      )}
                    <a
                      href={getDirectionsUrl(item.location, settings.mapsProvider)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="address-link"
                      style={{ marginTop: 4 }}
                      onClick={(e) =>
                        openDirections(item.location!, settings.mapsProvider, e)
                      }
                    >
                      <span>Open in {mapsLabel}</span>
                      <ArrowUpRight size={14} />
                    </a>
                  </div>
                )}

                {item.arrivalLocation && (
                  <div className="detail-item">
                    <span className="field-label">Destination</span>
                    <span className="detail-value">
                      {item.arrivalLocation.name || item.arrivalLocation.address}
                    </span>
                    {item.arrivalLocation.name &&
                      item.arrivalLocation.address !== item.arrivalLocation.name && (
                        <span
                          style={{ fontSize: 13, color: 'var(--ink-secondary)' }}
                        >
                          {item.arrivalLocation.address}
                        </span>
                      )}
                    <a
                      href={getDirectionsUrl(
                        item.arrivalLocation,
                        settings.mapsProvider
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="address-link"
                      style={{ marginTop: 4 }}
                      onClick={(e) =>
                        openDirections(
                          item.arrivalLocation!,
                          settings.mapsProvider,
                          e
                        )
                      }
                    >
                      <span>Open in {mapsLabel}</span>
                      <ArrowUpRight size={14} />
                    </a>
                  </div>
                )}
              </div>
            ) : (
              item.location && (
                <div className="detail-item">
                  <span className="field-label">Location</span>
                  {item.location.name && item.location.name !== item.title && (
                    <span className="detail-value">{item.location.name}</span>
                  )}
                  <span style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>
                    {item.location.address}
                  </span>
                  <a
                    href={getDirectionsUrl(item.location, settings.mapsProvider)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="address-link"
                    style={{ marginTop: 4 }}
                    onClick={(e) =>
                      openDirections(item.location!, settings.mapsProvider, e)
                    }
                  >
                    <span>Open in {mapsLabel}</span>
                    <ArrowUpRight size={14} />
                  </a>
                </div>
              )
            )}

            {item.notes && (
              <div className="detail-item">
                <span className="field-label">Notes</span>
                <p
                  style={{
                    margin: 0,
                    fontSize: 14.5,
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {item.notes}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="sheet-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onEdit(item)}
          >
            <Pencil size={14} />
            Edit
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
