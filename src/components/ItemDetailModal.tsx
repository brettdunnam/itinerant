import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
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
  deleteItemAttachment,
  formatFileSize,
  getCachedAttachmentIds,
  loadAttachmentBlob,
  saveItemAttachment,
} from '../lib/attachments';
import { CategoryGlyph, isTravelCategory } from './GeometricMark';

interface ItemDetailModalProps {
  item: ItineraryItem;
  tripId: string;
  userId?: string;
  settings: AppSettings;
  onEdit: (item: ItineraryItem) => void;
  onUpdateAttachments: (itemId: string, attachments: ItemAttachment[]) => void;
  onCopyCode: (code: string) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const ItemDetailModal: React.FC<ItemDetailModalProps> = ({
  item,
  tripId,
  userId,
  settings,
  onEdit,
  onUpdateAttachments,
  onCopyCode,
  onToast,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    mimeType: string;
    url: string;
  } | null>(null);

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

  useEffect(() => {
    return () => {
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    };
  }, [previewDoc]);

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

  const handleOpenAttachment = async (att: ItemAttachment) => {
    if (openingId) return;
    setOpeningId(att.id);
    const blob = await loadAttachmentBlob(att);
    setOpeningId(null);

    if (!blob) {
      onToast('Document unavailable offline — connect once to sync it');
      return;
    }

    setCachedIds((prev) => new Set(prev).add(att.id));
    const url = URL.createObjectURL(blob);

    if (att.mimeType.startsWith('image/')) {
      setPreviewDoc({ name: att.name, mimeType: att.mimeType, url });
    } else {
      // Open PDF in native viewer / new tab (works cleanly on iOS & desktop)
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      if (!opened) {
        setPreviewDoc({ name: att.name, mimeType: att.mimeType, url });
      } else {
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    }
  };

  const handleRemoveAttachment = async (att: ItemAttachment) => {
    await deleteItemAttachment(att);
    const next = attachments.filter((a) => a.id !== att.id);
    onUpdateAttachments(item.id, next);
    onToast('Attachment removed');
  };

  return (
    <div
      className="sheet-backdrop"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
    >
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
            <CategoryGlyph category={item.category} size={16} />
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
              className="icon-btn icon-btn-subtle"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={17} />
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
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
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
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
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
                      {formatTime(item.startTime, settings.timeFormat)}
                      {item.endTime
                        ? ` – ${formatTime(item.endTime, settings.timeFormat)}`
                        : ''}
                      {timing.duration ? ` · ${timing.duration}` : ''}
                    </span>
                    {timing.tzNote && (
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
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

            {/* Offline Ticket & Document Vault */}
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
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif"
                  style={{ display: 'none' }}
                  onChange={handleAttachFile}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={13} />
                  <span>{uploading ? 'Saving…' : 'Attach Ticket / PDF'}</span>
                </button>
              </div>

              {attachments.length > 0 && (
                <div className="vault-list">
                  {attachments.map((att) => {
                    const isImage = att.mimeType.startsWith('image/');
                    const isCached = cachedIds.has(att.id);
                    return (
                      <div key={att.id} className="vault-row">
                        <button
                          type="button"
                          className="vault-open-btn"
                          onClick={() => void handleOpenAttachment(att)}
                          disabled={openingId === att.id}
                        >
                          <span className="vault-icon">
                            {isImage ? <ImageIcon size={16} /> : <FileText size={16} />}
                          </span>
                          <span className="vault-meta">
                            <span className="vault-name">{att.name}</span>
                            <span className="vault-sub tabular">
                              {openingId === att.id
                                ? 'Opening…'
                                : `${formatFileSize(att.size)}${
                                    isCached ? ' · Offline ready' : ' · Cloud'
                                  }`}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${att.name}`}
                          onClick={() => void handleRemoveAttachment(att)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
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

      {/* Inline Full-Screen Preview Lightbox for QR Boarding Passes & Images */}
      {previewDoc && (
        <div
          className="doc-lightbox"
          onClick={(e) => {
            e.stopPropagation();
            URL.revokeObjectURL(previewDoc.url);
            setPreviewDoc(null);
          }}
        >
          <div className="doc-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span className="doc-lightbox-title">{previewDoc.name}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <a
                href={previewDoc.url}
                download={previewDoc.name}
                className="icon-btn"
                style={{ color: '#ffffff' }}
                title="Download"
              >
                <Download size={18} />
              </a>
              <button
                type="button"
                className="icon-btn"
                style={{ color: '#ffffff' }}
                aria-label="Close preview"
                onClick={() => {
                  URL.revokeObjectURL(previewDoc.url);
                  setPreviewDoc(null);
                }}
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="doc-lightbox-body" onClick={(e) => e.stopPropagation()}>
            {previewDoc.mimeType.startsWith('image/') ? (
              <img src={previewDoc.url} alt={previewDoc.name} className="doc-lightbox-img" />
            ) : (
              <iframe
                src={previewDoc.url}
                title={previewDoc.name}
                className="doc-lightbox-frame"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
