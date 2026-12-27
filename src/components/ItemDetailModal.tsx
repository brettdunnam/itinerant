import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarPlus,
  Copy,
  CopyPlus,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItemAttachment,
  type ItineraryItem,
} from '../types';
import {
  formatDayDelta,
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  getDaySpan,
} from '../lib/dates';
import {
  getDirectionsUrl,
  openDirections,
  resolveMapsProvider,
} from '../lib/maps';
import { resolveItemTransitTimezones } from '../data/transitHubs';
import {
  extractFlightCodeFromItem,
  getFlightGoogleStatusUrl,
} from '../lib/flights';
import {
  deleteItemAttachment,
  formatFileSize,
  getCachedAttachmentIds,
  saveItemAttachment,
} from '../lib/attachments';
import { CategoryGlyph, isTravelCategory } from './GeometricMark';
import { DocumentLightbox } from './DocumentLightbox';
import { downloadItemIcs } from '../lib/calendar';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

interface ItemDetailModalProps {
  item: ItineraryItem;
  tripId: string;
  tripTitle?: string;
  userId?: string;
  settings: AppSettings;
  readOnly?: boolean;
  mapDocked?: boolean;
  onEdit: (item: ItineraryItem) => void;
  onDuplicate?: (item: ItineraryItem) => void;
  onUpdateAttachments: (itemId: string, attachments: ItemAttachment[]) => void;
  onCopyCode: (code: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  item,
  tripId,
  tripTitle,
  userId,
  settings,
  readOnly = false,
  mapDocked = false,
  onEdit,
  onDuplicate,
  onUpdateAttachments,
  onCopyCode,
  onToast,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const swipe = useSheetSwipeDismiss(onClose);

  const attachments = item.attachments || [];

  useEffect(() => {
    let active = true;
    const ids = attachments.map((a) => a.id);
    if (ids.length > 0) {
      getCachedAttachmentIds(ids).then((set) => {
        if (active) setCachedIds(set);
      });
    } else {
      setCachedIds(new Set());
    }
    return () => {
      active = false;
    };
  }, [attachments]);

  const meta = CATEGORY_META[item.category];
  const heading = formatDayHeading(item.date);
  const tzPair = resolveItemTransitTimezones(item);
  const isMultiDayCapable =
    item.category === 'flight' || item.category === 'train' || item.category === 'bus';
  const timing = formatTimezoneAwareDuration(
    item.date,
    item.startTime,
    item.endTime,
    tzPair.depTz,
    tzPair.arrTz,
    item.endDate,
    isMultiDayCapable
  );
  const isMultiDayStay =
    item.category === 'stay' && Boolean(item.endDate && item.endDate > item.date);
  const isMultiDayRental =
    item.category === 'car' && Boolean(item.endDate && item.endDate > item.date);
  const spanDays =
    item.endDate && item.endDate > item.date
      ? getDaySpan(item.date, item.endDate)
      : 0;
  const arrivalHeading =
    isMultiDayStay || isMultiDayRental
      ? formatDayHeading(item.endDate!)
      : timing.dayDelta !== 0
        ? formatDayHeading(timing.resolvedEndDate)
        : null;
  const flightCode = extractFlightCodeFromItem(item);
  const mapsLabel =
    resolveMapsProvider(settings.mapsProvider) === 'apple'
      ? 'Apple Maps'
      : 'Google Maps';

  const hasBothTransitEndpoints = Boolean(
    item.location &&
      item.arrivalLocation &&
      item.location.address !== item.arrivalLocation.address
  );

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    const { attachment, error, syncedToCloud } = await saveItemAttachment({
      userId,
      tripId,
      itemId: item.id,
      file,
    });
    setUploading(false);

    if (error || !attachment) {
      onToast(error || 'Could not attach file');
      return;
    }

    const next = [...attachments, attachment];
    onUpdateAttachments(item.id, next);
    setCachedIds((prev) => new Set(prev).add(attachment.id));
    onToast(
      syncedToCloud
        ? 'Attached & saved offline'
        : 'Saved offline on this device'
    );
  };

  const handleRemoveAttachment = async (att: ItemAttachment) => {
    await deleteItemAttachment(att);
    const next = attachments.filter((a) => a.id !== att.id);
    onUpdateAttachments(item.id, next);
    onToast('Attachment removed');
  };

  return (
    <div
      className={`sheet-backdrop ${mapDocked ? 'map-docked-detail' : ''}`.trim()}
      style={mapDocked ? undefined : swipe.backdropStyle}
      onClick={mapDocked ? undefined : onClose}
      onWheel={(e) => {
        if (!mapDocked) e.stopPropagation();
      }}
      onTouchMove={(e) => {
        if (!mapDocked && e.target === e.currentTarget) e.preventDefault();
      }}
    >
      <div
        className={`sheet-panel ${mapDocked ? 'map-docked-detail-panel' : ''}`.trim()}
        style={swipe.panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal={!mapDocked}
        aria-label={item.title}
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
          <div className="sheet-grabber" />
          <div className="sheet-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <CategoryGlyph category={item.category} size={16} />
              <span
                style={{
                  fontSize: 'var(--type-caption)',
                  fontWeight: 600,
                  letterSpacing: '0.06em',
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
                onClick={() => {
                  downloadItemIcs(item, tripTitle);
                  onToast('Calendar event downloaded (.ics)');
                }}
                aria-label="Add to Calendar"
                title="Add to Calendar (.ics)"
              >
                <CalendarPlus size={16} strokeWidth={2} />
              </button>
              {!readOnly && onDuplicate && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onDuplicate(item)}
                  aria-label="Duplicate stop"
                  title="Duplicate"
                >
                  <CopyPlus size={16} strokeWidth={2} />
                </button>
              )}
              {!readOnly && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onEdit(item)}
                  aria-label="Edit item"
                  title="Edit"
                >
                  <Pencil size={16} strokeWidth={2} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn icon-btn-subtle"
                onClick={onClose}
                aria-label="Close"
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>

        <div className="sheet-body sheet-body-no-footer" {...swipe.bodyTouchProps}>
          <div className="form-stack" style={{ gap: 24 }}>
            <div className="detail-header-stack">
              <h2
                style={{
                  margin: 0,
                  fontSize: 'var(--type-title)',
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.2,
                }}
              >
                {item.title}
              </h2>
              {item.subtitle && (
                <div
                  style={{
                    fontSize: 'var(--type-body)',
                    lineHeight: 1.4,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  {item.subtitle}
                </div>
              )}
              {flightCode && (
                <a
                  href={getFlightGoogleStatusUrl(flightCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-link"
                >
                  <span>Check {flightCode} status</span>
                  <ArrowUpRight size={13} strokeWidth={1.75} />
                </a>
              )}
            </div>

            <div className="detail-grid">
              {arrivalHeading && (isMultiDayStay || isMultiDayRental) ? (
                <>
                  <div className="detail-item">
                    <span className="field-label">
                      {isMultiDayStay ? 'Check-in' : 'Pick-up'}
                    </span>
                    <span className="detail-value tabular">
                      {heading.weekdayShort}, {heading.monthShort} {heading.dayNum} ·{' '}
                      {formatTime(item.startTime, settings.timeFormat)}
                    </span>
                  </div>
                  <div className="detail-item">
                    <span className="field-label">
                      {isMultiDayStay ? 'Check-out' : 'Drop-off'}
                    </span>
                    <span className="detail-value tabular">
                      {arrivalHeading.weekdayShort}, {arrivalHeading.monthShort}{' '}
                      {arrivalHeading.dayNum}
                      {item.endTime
                        ? ` · ${formatTime(item.endTime, settings.timeFormat)}`
                        : ''}
                    </span>
                    {spanDays > 0 && (
                      <span style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-muted)' }}>
                        {spanDays}{' '}
                        {isMultiDayStay
                          ? spanDays === 1
                            ? 'night'
                            : 'nights'
                          : spanDays === 1
                            ? 'day'
                            : 'days'}
                      </span>
                    )}
                  </div>
                </>
              ) : arrivalHeading && item.endTime ? (
                <>
                  <div className="detail-item">
                    <span className="field-label">Departs</span>
                    <span className="detail-value tabular">
                      {heading.weekdayShort}, {heading.monthShort} {heading.dayNum} ·{' '}
                      {formatTime(item.startTime, settings.timeFormat)}
                    </span>
                  </div>
                  <div className="detail-item">
                    <span className="field-label">Arrives</span>
                    <span className="detail-value tabular">
                      {arrivalHeading.weekdayShort}, {arrivalHeading.monthShort}{' '}
                      {arrivalHeading.dayNum} ·{' '}
                      {formatTime(item.endTime, settings.timeFormat)}{' '}
                      ({formatDayDelta(timing.dayDelta)}d)
                    </span>
                    {(timing.duration || timing.tzNote) && (
                      <span style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-muted)' }}>
                        {[timing.duration, timing.tzNote].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="detail-item">
                    <span className="field-label">Date</span>
                    <span className="detail-value tabular">
                      {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                    </span>
                  </div>

                  <div className="detail-item">
                    <span className="field-label">Time</span>
                    <span className="detail-value tabular">
                      {item.startTime ? (
                        <>
                          {formatTime(item.startTime, settings.timeFormat)}
                          {item.endTime
                            ? ` – ${formatTime(item.endTime, settings.timeFormat)}`
                            : ''}
                          {timing.duration ? ` · ${timing.duration}` : ''}
                        </>
                      ) : (
                        'Anytime'
                      )}
                    </span>
                    {timing.tzNote && (
                      <span style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-muted)' }}>
                        {timing.tzNote}
                      </span>
                    )}
                  </div>
                </>
              )}

              {item.confirmationCode && (
                <div className="detail-item">
                  <span className="field-label">Confirmation #</span>
                  <div>
                    <button
                      type="button"
                      className="code-chip"
                      style={{ padding: '4px 10px' }}
                      onClick={() => onCopyCode(item.confirmationCode!)}
                      title="Copy confirmation code"
                    >
                      <span>{item.confirmationCode}</span>
                      <Copy size={13} strokeWidth={1.75} />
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
              <div className="form-stack" style={{ gap: 16 }}>
                {item.location && (
                  <div className="detail-item">
                    <span className="field-label">Departure</span>
                    <span className="detail-value">
                      {item.location.name || item.location.address}
                    </span>
                    {item.location.name &&
                      item.location.address !== item.location.name && (
                        <span
                          style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-secondary)' }}
                        >
                          {item.location.address}
                        </span>
                      )}
                    <a
                      href={getDirectionsUrl(item.location, settings.mapsProvider)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="address-link"
                      onClick={(e) =>
                        openDirections(item.location!, settings.mapsProvider, e)
                      }
                    >
                      <span>Open in {mapsLabel}</span>
                      <ArrowUpRight size={13} strokeWidth={1.75} />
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
                          style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-secondary)' }}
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
                      onClick={(e) =>
                        openDirections(
                          item.arrivalLocation!,
                          settings.mapsProvider,
                          e
                        )
                      }
                    >
                      <span>Open in {mapsLabel}</span>
                      <ArrowUpRight size={13} strokeWidth={1.75} />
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
                  <span style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-secondary)' }}>
                    {item.location.address}
                  </span>
                  <a
                    href={getDirectionsUrl(item.location, settings.mapsProvider)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="address-link"
                    onClick={(e) =>
                      openDirections(item.location!, settings.mapsProvider, e)
                    }
                  >
                    <span>Open in {mapsLabel}</span>
                    <ArrowUpRight size={13} strokeWidth={1.75} />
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
                    fontSize: 'var(--type-body)',
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {item.notes}
                </p>
              </div>
            )}

            {/* Offline Ticket & Document Vault */}
            {(!readOnly || attachments.length > 0) && (
              <div className="detail-item">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <span className="field-label">Tickets &amp; Documents</span>
                  {!readOnly && (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif"
                        style={{ display: 'none' }}
                        onChange={handleAttachFile}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Paperclip size={13} strokeWidth={1.75} />
                        <span>{uploading ? 'Saving…' : 'Attach Ticket / PDF'}</span>
                      </button>
                    </>
                  )}
                </div>

                {attachments.length > 0 && (
                  <div className="vault-list">
                    {attachments.map((att, attIdx) => {
                      const isImage = att.mimeType.startsWith('image/');
                      const isCached = cachedIds.has(att.id);
                      return (
                        <div key={att.id} className="vault-row">
                          <button
                            type="button"
                            className="vault-open-btn"
                            onClick={() => setPreviewIndex(attIdx)}
                          >
                            <span className="vault-icon">
                              {isImage ? <ImageIcon size={16} /> : <FileText size={16} />}
                            </span>
                            <span className="vault-meta">
                              <span className="vault-name">{att.name}</span>
                              <span className="vault-sub tabular">
                                {`${formatFileSize(att.size)}${
                                  isCached ? ' · Offline ready' : ' · Cloud'
                                }`}
                              </span>
                            </span>
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Remove ${att.name}`}
                              onClick={() => void handleRemoveAttachment(att)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Full-Screen Preview Lightbox for QR Boarding Passes, Images & PDFs */}
      {previewIndex !== null && attachments.length > 0 && (
        <DocumentLightbox
          attachments={attachments}
          initialIndex={previewIndex}
          onToast={onToast}
          onClose={() => setPreviewIndex(null)}
        />
      )}
    </div>
  );
};
