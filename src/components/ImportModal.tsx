import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileUp,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItemCategory,
  type ItineraryItem,
} from '../types';
import { formatDayHeading, formatTime } from '../lib/dates';
import { parseConfirmationText } from '../lib/importer';
import { geocodeAddress } from '../lib/maps';
import { getSharedForwardingAddress } from '../lib/supabase';
import { CategoryGlyph } from './GeometricMark';

interface ImportModalProps {
  defaultDate: string;
  activeTripTitle?: string | null;
  activeTripDestination?: string | null;
  timeFormat: AppSettings['timeFormat'];
  forwardingAddress?: string | null;
  onOpenAccount: () => void;
  onCopyAddress: (addr: string) => void;
  onImportItems: (items: ItineraryItem[]) => void;
  onImportAsNewTrip: (
    title: string,
    destination: string,
    items: ItineraryItem[]
  ) => void;
  onClose: () => void;
}

const CATEGORIES: ItemCategory[] = [
  'flight',
  'train',
  'bus',
  'car',
  'stay',
  'dining',
  'ticket',
  'activity',
];

export const ImportModal: React.FC<ImportModalProps> = ({
  defaultDate,
  activeTripTitle,
  activeTripDestination,
  timeFormat,
  forwardingAddress,
  onOpenAccount,
  onCopyAddress,
  onImportItems,
  onImportAsNewTrip,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);

  const [drafts, setDrafts] = useState<ItineraryItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [importingStatus, setImportingStatus] = useState<string | null>(null);

  // Document upload state (PDF / Word .docx)
  const [docLoading, setDocLoading] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [parserMode, setParserMode] = useState<'local' | 'ai'>('local');
  const [dragOver, setDragOver] = useState(false);

  // Target trip mode
  const [importTarget, setImportTarget] = useState<'current' | 'new'>(
    activeTripTitle ? 'current' : 'new'
  );
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripDestination, setNewTripDestination] = useState('');

  const inReviewStep = drafts.length > 0;

  const applyDrafts = (items: ItineraryItem[]) => {
    setDrafts(items);
    setSelectedIds(new Set(items.map((i) => i.id)));
    setEditingRowId(null);
  };

  const handleParsePaste = () => {
    if (!rawText.trim()) return;
    setDocError(null);
    setParserMode('local');
    const parsed = parseConfirmationText(rawText, defaultDate);
    if (parsed.length === 0) {
      setDocError('Could not detect any schedule items in that text.');
      return;
    }
    setSourceLabel('Pasted confirmation');
    applyDrafts(parsed);
  };

  const handleDocumentFile = async (file: File) => {
    setDocError(null);
    setDocLoading('Reading file…');
    try {
      const { parseItineraryDocument } = await import('../lib/documentParser');
      const result = await parseItineraryDocument(file, defaultDate, (stage) =>
        setDocLoading(stage)
      );

      setDocLoading(null);
      setParserMode(result.parserMode);

      if (result.items.length === 0) {
        setDocError('No schedule items were found in that document.');
        return;
      }

      setSourceLabel(file.name);
      if (result.tripTitle) setNewTripTitle(result.tripTitle);
      if (result.destination) setNewTripDestination(result.destination);

      const distinctDays = new Set(result.items.map((i) => i.date)).size;
      if (!activeTripTitle || distinctDays >= 2 || result.items.length >= 3) {
        setImportTarget('new');
      }
      applyDrafts(result.items);
    } catch (err) {
      setDocLoading(null);
      setDocError(
        err instanceof Error ? err.message : 'Could not read that document.'
      );
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateDraft = (id: string, patch: Partial<ItineraryItem>) => {
    setDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const checkedDrafts = useMemo(
    () => drafts.filter((d) => selectedIds.has(d.id)),
    [drafts, selectedIds]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<string, ItineraryItem[]>();
    for (const item of drafts) {
      const arr = map.get(item.date) || [];
      arr.push(item);
      map.set(item.date, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [drafts]);

  const handleConfirmImport = async () => {
    if (checkedDrafts.length === 0 || importingStatus) return;

    const cityBias =
      (importTarget === 'new' ? newTripDestination : activeTripDestination) ||
      newTripDestination ||
      activeTripDestination ||
      undefined;

    const toPin = checkedDrafts.filter(
      (item) =>
        (item.location?.address && item.location.lat === undefined) ||
        (item.arrivalLocation?.address && item.arrivalLocation.lat === undefined)
    );

    setImportingStatus(
      toPin.length > 0 ? `Pinning locations (0/${toPin.length})…` : 'Adding…'
    );

    const enriched: ItineraryItem[] = [...checkedDrafts];
    let pinnedCount = 0;

    // Geocode in small parallel batches of 4 for fast POI resolution
    const batchSize = 4;
    for (let i = 0; i < enriched.length; i += batchSize) {
      const slice = enriched.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (item, offset) => {
          let nextItem = item;
          let neededPin = false;

          if (nextItem.location?.address && nextItem.location.lat === undefined) {
            neededPin = true;
            const coords = await geocodeAddress(nextItem.location.address, cityBias);
            if (coords) {
              nextItem = {
                ...nextItem,
                location: {
                  ...nextItem.location,
                  address: coords.address || nextItem.location.address,
                  lat: coords.lat,
                  lng: coords.lng,
                },
              };
            }
          }

          if (
            nextItem.arrivalLocation?.address &&
            nextItem.arrivalLocation.lat === undefined
          ) {
            neededPin = true;
            const arrCoords = await geocodeAddress(
              nextItem.arrivalLocation.address,
              cityBias
            );
            if (arrCoords) {
              nextItem = {
                ...nextItem,
                arrivalLocation: {
                  ...nextItem.arrivalLocation,
                  address: arrCoords.address || nextItem.arrivalLocation.address,
                  lat: arrCoords.lat,
                  lng: arrCoords.lng,
                },
              };
            }
          }

          enriched[i + offset] = nextItem;
          if (neededPin) {
            pinnedCount += 1;
            setImportingStatus(`Pinning locations (${pinnedCount}/${toPin.length})…`);
          }
        })
      );
    }

    setImportingStatus(null);
    if (importTarget === 'new' || !activeTripTitle) {
      onImportAsNewTrip(
        newTripTitle.trim() || enriched[0]?.title || 'New Trip',
        newTripDestination.trim(),
        enriched
      );
    } else {
      onImportItems(enriched);
    }
  };

  const resetToPicker = () => {
    applyDrafts([]);
    setSourceLabel(null);
    setDocError(null);
  };

  return (
    <div
      className="sheet-backdrop"
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="sheet-panel"
        style={{ maxWidth: 600 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Import itinerary"
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {inReviewStep && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 32, height: 32, marginLeft: -6 }}
                onClick={resetToPicker}
                aria-label="Back to import options"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            <h2 className="sheet-title">
              {inReviewStep ? 'Review Schedule' : 'Import'}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn-subtle"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        <div className="sheet-body">
          {!inReviewStep ? (
            /* STEP 1: Calm, Uncluttered Import Entry */
            <div className="form-stack" style={{ gap: 16 }}>
              {/* Primary Action: PDF or Word Doc Upload */}
              <div
                className={`doc-dropzone doc-dropzone-hero ${dragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void handleDocumentFile(dropped);
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    e.target.value = '';
                    if (picked) void handleDocumentFile(picked);
                  }}
                />

                {docLoading ? (
                  <div className="doc-loading-state">
                    <Loader2 size={22} className="spin" />
                    <div style={{ fontSize: 15, fontWeight: 600 }}>{docLoading}</div>
                    <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                      Finding dates, stops, and places on the map…
                    </div>
                  </div>
                ) : (
                  <div className="doc-hero-inner">
                    <span className="doc-hero-icon">
                      <FileUp size={20} />
                    </span>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 15.5, fontWeight: 600 }}>
                        Upload PDF or Word Doc
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: 'var(--ink-secondary)',
                          marginTop: 3,
                        }}
                      >
                        Travel itineraries, conference booklets, or tickets
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ marginTop: 4 }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Choose File
                    </button>
                  </div>
                )}
              </div>

              {docError && (
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--accent-vermilion)',
                    fontWeight: 500,
                  }}
                >
                  {docError}
                </div>
              )}

              {/* Quiet Email Forwarding Strip */}
              <div className="import-email-strip">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    <Mail size={13} />
                    <span>Forward confirmation emails</span>
                  </div>
                  {forwardingAddress ? (
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12.5,
                        fontWeight: 600,
                        marginTop: 3,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {forwardingAddress}
                    </div>
                  ) : (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--ink-muted)',
                        marginTop: 2,
                      }}
                    >
                      Sign in to forward emails to {getSharedForwardingAddress()}
                    </div>
                  )}
                </div>

                {forwardingAddress ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => onCopyAddress(forwardingAddress)}
                  >
                    <Copy size={13} />
                    Copy
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                    onClick={() => {
                      onClose();
                      onOpenAccount();
                    }}
                  >
                    Sign In
                  </button>
                )}
              </div>

              {/* Progressive Disclosure: Paste Confirmation Text */}
              <div>
                <button
                  type="button"
                  className="disclosure-toggle"
                  onClick={() => setShowPasteBox((v) => !v)}
                >
                  {showPasteBox ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span>Paste confirmation text instead</span>
                </button>

                {showPasteBox && (
                  <div className="form-stack" style={{ marginTop: 10, gap: 10 }}>
                    <textarea
                      className="field-textarea"
                      style={{ minHeight: 110 }}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      placeholder="Paste flight, train, hotel, or dinner confirmation text…"
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!rawText.trim()}
                        onClick={handleParsePaste}
                      >
                        Review Items
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* STEP 2: Calm, Scannable Day-Grouped Review Checklist */
            <div className="form-stack" style={{ gap: 18 }}>
              {/* Target Trip Selection */}
              <div className="import-trip-target">
                {activeTripTitle && (
                  <div
                    className="segmented-control"
                    role="tablist"
                    style={{ width: '100%' }}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={importTarget === 'new'}
                      className={importTarget === 'new' ? 'active' : ''}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setImportTarget('new')}
                    >
                      New Trip
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={importTarget === 'current'}
                      className={importTarget === 'current' ? 'active' : ''}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setImportTarget('current')}
                    >
                      Add to {activeTripTitle}
                    </button>
                  </div>
                )}

                {(importTarget === 'new' || !activeTripTitle) && (
                  <div className="form-grid-2" style={{ marginTop: activeTripTitle ? 12 : 0 }}>
                    <div className="field">
                      <label className="field-label" htmlFor="import-trip-title">
                        Trip Name
                      </label>
                      <input
                        id="import-trip-title"
                        className="field-input"
                        value={newTripTitle}
                        onChange={(e) => setNewTripTitle(e.target.value)}
                        placeholder="Trip name"
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="import-trip-dest">
                        City / Destination
                      </label>
                      <input
                        id="import-trip-dest"
                        className="field-input"
                        value={newTripDestination}
                        onChange={(e) => setNewTripDestination(e.target.value)}
                        placeholder="Chicago, IL"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Checklist Controls */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span className="field-label">
                  {checkedDrafts.length} of {drafts.length} selected
                  {sourceLabel ? ` · ${sourceLabel}` : ''}
                </span>
                <button
                  type="button"
                  className="inline-link"
                  style={{ fontSize: 12.5 }}
                  onClick={() => {
                    if (selectedIds.size === drafts.length) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(drafts.map((d) => d.id)));
                    }
                  }}
                >
                  {selectedIds.size === drafts.length ? 'Deselect all' : 'Select all'}
                </button>
              </div>

              {/* Clean Day-Grouped Scannable Rows (Tap Pencil to Edit One Item) */}
              <div className="import-review-days">
                {groupedByDate.map(([date, dayItems]) => {
                  const heading = formatDayHeading(date);
                  return (
                    <div key={date} className="import-review-day-group">
                      <div className="import-review-day-label tabular">
                        {heading.weekdayShort}, {heading.monthShort} {heading.dayNum}
                      </div>

                      {dayItems.map((item) => {
                        const isChecked = selectedIds.has(item.id);
                        const isEditing = editingRowId === item.id;
                        const locDisplay =
                          item.location?.name || item.location?.address || '';

                        return (
                          <div
                            key={item.id}
                            className={`import-review-row ${!isChecked ? 'unchecked' : ''}`}
                          >
                            <div className="import-review-summary">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelected(item.id)}
                                aria-label={`Include ${item.title}`}
                                className="import-review-check"
                              />

                              <span className="import-review-time tabular">
                                {formatTime(item.startTime, timeFormat)}
                              </span>

                              <CategoryGlyph category={item.category} size={14} />

                              <div className="import-review-text">
                                <div className="import-review-title">{item.title}</div>
                                {(locDisplay || item.subtitle) && (
                                  <div className="import-review-sub">
                                    {locDisplay ? (
                                      <>
                                        <MapPin size={11} style={{ flexShrink: 0 }} />
                                        <span>{locDisplay}</span>
                                      </>
                                    ) : (
                                      <span>{item.subtitle}</span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 30, height: 30 }}
                                aria-label={`Edit ${item.title}`}
                                onClick={() =>
                                  setEditingRowId(isEditing ? null : item.id)
                                }
                              >
                                <Pencil size={13} />
                              </button>
                            </div>

                            {isEditing && (
                              <div className="import-review-editor">
                                <div className="form-grid-2">
                                  <input
                                    className="field-input"
                                    value={item.title}
                                    onChange={(e) =>
                                      updateDraft(item.id, { title: e.target.value })
                                    }
                                    placeholder="Event title"
                                  />
                                  <select
                                    className="field-select"
                                    value={item.category}
                                    onChange={(e) =>
                                      updateDraft(item.id, {
                                        category: e.target.value as ItemCategory,
                                      })
                                    }
                                  >
                                    {CATEGORIES.map((c) => (
                                      <option key={c} value={c}>
                                        {CATEGORY_META[c].label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <input
                                  className="field-input"
                                  value={item.location?.address || ''}
                                  onChange={(e) =>
                                    updateDraft(item.id, {
                                      location: e.target.value
                                        ? {
                                            name: e.target.value,
                                            address: e.target.value,
                                          }
                                        : undefined,
                                    })
                                  }
                                  placeholder="Place name or address (searched on map)"
                                />

                                <input
                                  type="date"
                                  className="field-input tabular"
                                  value={item.date}
                                  onChange={(e) =>
                                    updateDraft(item.id, { date: e.target.value })
                                  }
                                />

                                <div className="form-grid-2">
                                  <input
                                    type="time"
                                    className="field-input tabular"
                                    value={item.startTime}
                                    onChange={(e) =>
                                      updateDraft(item.id, { startTime: e.target.value })
                                    }
                                  />
                                  <input
                                    type="time"
                                    className="field-input tabular"
                                    value={item.endTime || ''}
                                    onChange={(e) =>
                                      updateDraft(item.id, {
                                        endTime: e.target.value || undefined,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="sheet-footer">
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            {inReviewStep
              ? parserMode === 'ai'
                ? 'Locations pin automatically'
                : 'Parsed locally'
              : 'PDF, Word (.docx), or email'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            {inReviewStep && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={checkedDrafts.length === 0 || Boolean(importingStatus)}
                onClick={handleConfirmImport}
              >
                {importingStatus ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Check size={15} />
                )}
                <span>
                  {importingStatus
                    ? importingStatus
                    : importTarget === 'new' || !activeTripTitle
                      ? `Create Trip (${checkedDrafts.length})`
                      : `Add ${checkedDrafts.length} ${
                          checkedDrafts.length === 1 ? 'Stop' : 'Stops'
                        }`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
