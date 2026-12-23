import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  FileUp,
  Loader2,
  Mail,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type ItemCategory,
  type ItineraryItem,
} from '../types';
import {
  parseConfirmationText,
  SAMPLE_CONFIRMATIONS,
} from '../lib/importer';
import { geocodeAddress } from '../lib/maps';
import { getSharedForwardingAddress } from '../lib/supabase';
import { CategoryGlyph } from './GeometricMark';

interface ImportModalProps {
  defaultDate: string;
  activeTripTitle?: string | null;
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
  forwardingAddress,
  onOpenAccount,
  onCopyAddress,
  onImportItems,
  onImportAsNewTrip,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [drafts, setDrafts] = useState<ItineraryItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  // Document upload state (PDF / Word .docx)
  const [docLoading, setDocLoading] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSourceName, setDocSourceName] = useState<string | null>(null);
  const [parserMode, setParserMode] = useState<'local' | 'ai'>('local');
  const [dragOver, setDragOver] = useState(false);

  // Target trip mode: add to current trip OR create a brand-new trip
  const [importTarget, setImportTarget] = useState<'current' | 'new'>(
    activeTripTitle ? 'current' : 'new'
  );
  const [newTripTitle, setNewTripTitle] = useState('');
  const [newTripDestination, setNewTripDestination] = useState('');

  const applyDrafts = (items: ItineraryItem[]) => {
    setDrafts(items);
    setSelectedIds(new Set(items.map((i) => i.id)));
  };

  const handleParse = (text: string) => {
    setRawText(text);
    setDocError(null);
    setDocSourceName(null);
    setParserMode('local');
    if (!text.trim()) {
      applyDrafts([]);
      return;
    }
    applyDrafts(parseConfirmationText(text, defaultDate));
  };

  const handleDocumentFile = async (file: File) => {
    setDocError(null);
    setDocLoading('Preparing reader…');
    try {
      // Dynamically loaded so pdfjs-dist & mammoth add 0 kB to initial app load
      const { parseItineraryDocument } = await import('../lib/documentParser');
      const result = await parseItineraryDocument(file, defaultDate, (stage) =>
        setDocLoading(stage)
      );

      setDocLoading(null);
      setDocSourceName(file.name);
      setParserMode(result.parserMode);
      applyDrafts(result.items);

      if (result.items.length === 0) {
        setDocError('No itinerary items were detected in that document.');
        return;
      }

      if (result.tripTitle) setNewTripTitle(result.tripTitle);
      if (result.destination) setNewTripDestination(result.destination);

      // Default to "Create new trip" when a multi-day itinerary document is uploaded
      const distinctDays = new Set(result.items.map((i) => i.date)).size;
      if (!activeTripTitle || distinctDays >= 2 || result.items.length >= 3) {
        setImportTarget('new');
      }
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

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const checkedDrafts = drafts.filter((d) => selectedIds.has(d.id));

  const handleConfirmImport = async () => {
    if (checkedDrafts.length === 0 || importing) return;
    setImporting(true);

    const enriched: ItineraryItem[] = [];
    for (const item of checkedDrafts) {
      let nextItem = item;
      if (nextItem.location?.address && nextItem.location.lat === undefined) {
        const coords = await geocodeAddress(nextItem.location.address);
        if (coords) {
          nextItem = {
            ...nextItem,
            location: { ...nextItem.location, lat: coords.lat, lng: coords.lng },
          };
        }
      }
      if (
        nextItem.arrivalLocation?.address &&
        nextItem.arrivalLocation.lat === undefined
      ) {
        const arrCoords = await geocodeAddress(nextItem.arrivalLocation.address);
        if (arrCoords) {
          nextItem = {
            ...nextItem,
            arrivalLocation: {
              ...nextItem.arrivalLocation,
              lat: arrCoords.lat,
              lng: arrCoords.lng,
            },
          };
        }
      }
      enriched.push(nextItem);
    }

    setImporting(false);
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

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        style={{ maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Import confirmations or itinerary documents"
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">Import</h2>
          <button type="button" className="icon-btn icon-btn-subtle" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="form-stack">
            {/* Effortless Email Forwarding Box */}
            <div
              style={{
                background: 'var(--bg-subtle)',
                padding: '12px 14px',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <Mail size={13} />
                  <span>Forward Confirmation Emails</span>
                </div>
                {forwardingAddress ? (
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 13,
                      fontWeight: 600,
                      marginTop: 4,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {forwardingAddress}
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    Sign in to forward emails directly to{' '}
                    <code>{getSharedForwardingAddress()}</code>.
                  </div>
                )}
              </div>

              {forwardingAddress ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '7px 12px', fontSize: 12.5 }}
                  onClick={() => onCopyAddress(forwardingAddress)}
                >
                  <Copy size={13} />
                  Copy
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '7px 12px', fontSize: 12.5 }}
                  onClick={() => {
                    onClose();
                    onOpenAccount();
                  }}
                >
                  Sign In
                </button>
              )}
            </div>

            {/* PDF / Word Doc Travel-Agent Itinerary Upload */}
            <div
              className={`doc-dropzone ${dragOver ? 'drag-over' : ''}`}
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                <span className="vault-icon">
                  {docLoading ? (
                    <Loader2 size={17} className="spin" />
                  ) : (
                    <FileUp size={17} />
                  )}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-primary)' }}>
                    {docLoading
                      ? docLoading
                      : docSourceName
                        ? docSourceName
                        : 'Upload Travel-Agent PDF or Word Doc'}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 1 }}>
                    {docLoading
                      ? 'Extracting flights, stays, and schedule…'
                      : 'Drop a .pdf or .docx itinerary to load an entire trip'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '7px 12px', fontSize: 12.5 }}
                disabled={Boolean(docLoading)}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose File
              </button>
            </div>

            {docError && (
              <div style={{ fontSize: 13, color: 'var(--accent-vermilion)', fontWeight: 500 }}>
                {docError}
              </div>
            )}

            {/* Paste confirmation text (hidden once a document is loaded, unless user edits) */}
            {!docSourceName && (
              <>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  Or paste a confirmation below. Separate multiple bookings with{' '}
                  <code>---</code>.
                </p>

                <div>
                  <div className="import-samples">
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: 'var(--ink-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        marginRight: 4,
                      }}
                    >
                      Try sample:
                    </span>
                    {SAMPLE_CONFIRMATIONS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        className="sample-btn"
                        onClick={() => handleParse(sample.text)}
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    className="field-textarea"
                    style={{ minHeight: 120, fontFamily: 'var(--font-mono)' }}
                    value={rawText}
                    onChange={(e) => handleParse(e.target.value)}
                    placeholder={`Paste confirmation email or booking text here…\n\nExample:\nEurostar Train 9014\nLondon St Pancras to Paris Gare du Nord\nOct 15, 2026 · 09:31 - 12:47\nCoach 8 Seat 61 · Ref: EUR902`}
                  />
                </div>
              </>
            )}

            {/* Review & Confirm Checklist */}
            {drafts.length > 0 && (
              <div>
                {/* Destination Trip Selector (Create New Trip vs Add to Current Trip) */}
                {(docSourceName || !activeTripTitle) && (
                  <div className="import-trip-target">
                    {activeTripTitle && (
                      <div className="segmented-control" role="tablist" style={{ width: '100%' }}>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={importTarget === 'new'}
                          className={importTarget === 'new' ? 'active' : ''}
                          style={{ flex: 1, justifyContent: 'center' }}
                          onClick={() => setImportTarget('new')}
                        >
                          Create New Trip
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
                      <div className="form-grid-2" style={{ marginTop: 10 }}>
                        <div className="field">
                          <label className="field-label" htmlFor="import-trip-title">
                            Trip Title
                          </label>
                          <input
                            id="import-trip-title"
                            className="field-input"
                            value={newTripTitle}
                            onChange={(e) => setNewTripTitle(e.target.value)}
                            placeholder="Switzerland & Italy"
                          />
                        </div>
                        <div className="field">
                          <label className="field-label" htmlFor="import-trip-dest">
                            Destination
                          </label>
                          <input
                            id="import-trip-dest"
                            className="field-input"
                            value={newTripDestination}
                            onChange={(e) => setNewTripDestination(e.target.value)}
                            placeholder="Europe"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-secondary)',
                    marginBottom: 8,
                    marginTop: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <FileText size={14} />
                    <span>
                      Review {checkedDrafts.length} of {drafts.length}{' '}
                      {drafts.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  {docSourceName && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '3px 8px', fontSize: 12, textTransform: 'none', letterSpacing: 0 }}
                      onClick={() => {
                        setDocSourceName(null);
                        applyDrafts([]);
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                {drafts.map((item) => {
                  const isChecked = selectedIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className="parsed-item-row"
                      style={{ opacity: isChecked ? 1 : 0.45 }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelected(item.id)}
                            aria-label={`Include ${item.title}`}
                            style={{
                              width: 17,
                              height: 17,
                              accentColor: 'var(--ink-primary)',
                              cursor: 'pointer',
                            }}
                          />
                          <CategoryGlyph category={item.category} size={14} />
                          <select
                            className="field-select"
                            style={{
                              width: 'auto',
                              padding: '5px 10px',
                              fontSize: 12.5,
                              fontWeight: 600,
                            }}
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

                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Remove parsed entry"
                          onClick={() => removeDraft(item.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <input
                        className="field-input"
                        value={item.title}
                        onChange={(e) => updateDraft(item.id, { title: e.target.value })}
                        placeholder="Title"
                      />

                      <input
                        type="date"
                        className="field-input tabular"
                        value={item.date}
                        onChange={(e) => updateDraft(item.id, { date: e.target.value })}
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

                      <div className="form-grid-2">
                        <input
                          className="field-input"
                          value={item.location?.address || ''}
                          onChange={(e) =>
                            updateDraft(item.id, {
                              location: e.target.value
                                ? { name: item.title, address: e.target.value }
                                : undefined,
                            })
                          }
                          placeholder="Address or airport"
                        />
                        <input
                          className="field-input"
                          style={{ fontFamily: 'var(--font-mono)' }}
                          value={item.confirmationCode || ''}
                          onChange={(e) =>
                            updateDraft(item.id, {
                              confirmationCode: e.target.value.toUpperCase() || undefined,
                            })
                          }
                          placeholder="Confirmation #"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="sheet-footer">
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            {parserMode === 'ai' ? 'Extracted via AI · Review above' : 'Parsed locally on device'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={checkedDrafts.length === 0 || importing}
              onClick={handleConfirmImport}
            >
              <Check size={15} />
              {importing
                ? 'Adding…'
                : importTarget === 'new' || !activeTripTitle
                  ? `Create Trip (${checkedDrafts.length})`
                  : checkedDrafts.length === 1
                    ? `Add ${CATEGORY_META[checkedDrafts[0].category].noun}`
                    : checkedDrafts.length > 1
                      ? `Add ${checkedDrafts.length} Items`
                      : 'Add to Trip'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
