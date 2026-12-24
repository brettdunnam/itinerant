import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { geocodeBatch, type GeocodedPlace } from '../lib/maps';
import { getSharedForwardingAddress } from '../lib/supabase';
import { CategoryGlyph } from './GeometricMark';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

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
  const resolvedCoordsRef = useRef<Map<string, GeocodedPlace>>(new Map());
  const [pinProgress, setPinProgress] = useState<{
    done: number;
    total: number;
    hits: number;
  }>({ done: 0, total: 0, hits: 0 });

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

  const cityBias =
    (importTarget === 'new' ? newTripDestination : activeTripDestination) ||
    newTripDestination ||
    activeTripDestination ||
    undefined;

  // Pre-pin all unique places in parallel the moment Review Schedule opens
  // so clicking "Create Trip" is instant (0ms wait).
  useEffect(() => {
    if (drafts.length === 0) {
      setPinProgress({ done: 0, total: 0, hits: 0 });
      return;
    }

    const queries: string[] = [];
    for (const item of drafts) {
      if (item.location?.address && item.location.lat === undefined) {
        queries.push(item.location.address.trim());
      }
      if (item.arrivalLocation?.address && item.arrivalLocation.lat === undefined) {
        queries.push(item.arrivalLocation.address.trim());
      }
    }

    const unique = Array.from(new Set(queries.filter(Boolean)));
    if (unique.length === 0) {
      setPinProgress({ done: 0, total: 0, hits: 0 });
      return;
    }

    let cancelled = false;
    setPinProgress({ done: 0, total: unique.length, hits: 0 });

    void geocodeBatch(
      unique,
      cityBias,
      (done, total, hits) => {
        if (!cancelled) {
          setPinProgress({ done, total, hits });
        }
      },
      6
    ).then((hitsMap) => {
      if (cancelled) return;
      for (const [k, v] of hitsMap.entries()) {
        resolvedCoordsRef.current.set(k, v);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [drafts, cityBias]);

  const handleConfirmImport = () => {
    if (checkedDrafts.length === 0) return;

    // Apply every place already pinned in the background; any stragglers
    // (if the user clicked within <1s) finish silently in App.tsx without blocking.
    const resolvedMap = resolvedCoordsRef.current;
    const enriched: ItineraryItem[] = checkedDrafts.map((item) => {
      let nextItem = item;
      if (nextItem.location?.address && nextItem.location.lat === undefined) {
        const hit = resolvedMap.get(nextItem.location.address.trim());
        if (hit) {
          nextItem = {
            ...nextItem,
            location: {
              ...nextItem.location,
              address: hit.address || nextItem.location.address,
              lat: hit.lat,
              lng: hit.lng,
            },
          };
        }
      }
      if (
        nextItem.arrivalLocation?.address &&
        nextItem.arrivalLocation.lat === undefined
      ) {
        const hit = resolvedMap.get(nextItem.arrivalLocation.address.trim());
        if (hit) {
          nextItem = {
            ...nextItem,
            arrivalLocation: {
              ...nextItem.arrivalLocation,
              address: hit.address || nextItem.arrivalLocation.address,
              lat: hit.lat,
              lng: hit.lng,
            },
          };
        }
      }
      return nextItem;
    });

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

  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const resetToPicker = () => {
    applyDrafts([]);
    setSourceLabel(null);
    setDocError(null);
    setConfirmDiscard(false);
  };

  const isDirtyImport = inReviewStep || rawText.trim().length > 0;

  const requestClose = () => {
    if (isDirtyImport && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        if (isDirtyImport && !confirmDiscard) {
          setConfirmDiscard(true);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDirtyImport, confirmDiscard, onClose]);

  const swipe = useSheetSwipeDismiss(requestClose);

  return (
    <div
      className="sheet-backdrop"
      style={swipe.backdropStyle}
      onClick={requestClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="sheet-panel"
        style={{ maxWidth: 600, ...swipe.panelStyle }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Import itinerary"
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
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
                  <ChevronLeft size={16} strokeWidth={2} />
                </button>
              )}
              <h2 className="sheet-title">
                {inReviewStep ? 'Review Schedule' : 'Import'}
              </h2>
            </div>
            <button
              type="button"
              className="icon-btn icon-btn-subtle"
              onClick={requestClose}
              aria-label="Close"
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        </div>

        {confirmDiscard && (
          <div className="sheet-confirm-bar" role="alert">
            <span className="sheet-confirm-text">
              {inReviewStep ? 'Discard parsed schedule?' : 'Discard pasted text?'}
            </span>
            <div className="sheet-confirm-actions">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 12px', fontSize: 'var(--type-subhead)' }}
                onClick={() => setConfirmDiscard(false)}
              >
                Keep Reviewing
              </button>
              <button
                type="button"
                className="btn btn-danger-solid"
                style={{ padding: '6px 12px', fontSize: 'var(--type-subhead)' }}
                onClick={onClose}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        <div
          className={`sheet-body ${!inReviewStep ? 'sheet-body-no-footer' : ''}`.trim()}
          {...swipe.bodyTouchProps}
        >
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
                    <div style={{ fontSize: 'var(--type-body)', fontWeight: 600 }}>{docLoading}</div>
                    <div style={{ fontSize: 'var(--type-subhead)', color: 'var(--ink-secondary)' }}>
                      Finding dates, stops, and places on the map…
                    </div>
                  </div>
                ) : (
                  <div className="doc-hero-inner">
                    <span className="doc-hero-icon">
                      <FileUp size={20} />
                    </span>
                    <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ fontSize: 'var(--type-headline)', fontWeight: 600 }}>
                        Upload PDF or Word Doc
                      </div>
                      <div
                        style={{
                          fontSize: 'var(--type-subhead)',
                          color: 'var(--ink-secondary)',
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
                    fontSize: 'var(--type-subhead)',
                    color: 'var(--accent-vermilion)',
                    fontWeight: 500,
                  }}
                >
                  {docError}
                </div>
              )}

              {/* Quiet Email Forwarding Strip */}
              <div className="import-email-strip">
                <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 'var(--type-caption)',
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
                        fontSize: 'var(--type-subhead)',
                        fontWeight: 600,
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
                        fontSize: 'var(--type-subhead)',
                        color: 'var(--ink-muted)',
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
                    style={{ padding: '6px 12px' }}
                    onClick={() => onCopyAddress(forwardingAddress)}
                  >
                    <Copy size={13} />
                    Copy
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 12px' }}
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
            <div className="form-stack" style={{ gap: 16 }}>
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

        {inReviewStep && (
          <div className="sheet-footer">
            <span
              style={{
                fontSize: 'var(--type-subhead)',
                color: 'var(--ink-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {pinProgress.total > 0 && pinProgress.done < pinProgress.total ? (
                <>
                  <Loader2 size={12} className="spin" />
                  <span>
                    Pinning map ({pinProgress.done}/{pinProgress.total})…
                  </span>
                </>
              ) : pinProgress.total > 0 ? (
                <span>
                  {pinProgress.hits} of {pinProgress.total} places pinned on map
                </span>
              ) : parserMode === 'ai' ? (
                <span>Ready to add</span>
              ) : (
                <span>Parsed locally</span>
              )}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkedDrafts.length === 0}
              onClick={handleConfirmImport}
            >
              <Check size={15} />
              <span>
                {importTarget === 'new' || !activeTripTitle
                  ? `Create Trip (${checkedDrafts.length})`
                  : `Add ${checkedDrafts.length} ${
                      checkedDrafts.length === 1 ? 'Stop' : 'Stops'
                    }`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
