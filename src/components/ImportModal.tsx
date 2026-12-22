import React, { useState } from 'react';
import { Check, Copy, FileText, Mail, Trash2, X } from 'lucide-react';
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
  forwardingAddress?: string | null;
  onOpenAccount: () => void;
  onCopyAddress: (addr: string) => void;
  onImportItems: (items: ItineraryItem[]) => void;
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
  forwardingAddress,
  onOpenAccount,
  onCopyAddress,
  onImportItems,
  onClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [drafts, setDrafts] = useState<ItineraryItem[]>([]);
  const [importing, setImporting] = useState(false);

  const handleParse = (text: string) => {
    setRawText(text);
    if (!text.trim()) {
      setDrafts([]);
      return;
    }
    setDrafts(parseConfirmationText(text, defaultDate));
  };

  const updateDraft = (id: string, patch: Partial<ItineraryItem>) => {
    setDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
  };

  const handleConfirmImport = async () => {
    if (drafts.length === 0 || importing) return;
    setImporting(true);

    const enriched: ItineraryItem[] = [];
    for (const item of drafts) {
      if (item.location?.address && item.location.lat === undefined) {
        const coords = await geocodeAddress(item.location.address);
        if (coords) {
          enriched.push({
            ...item,
            location: { ...item.location, lat: coords.lat, lng: coords.lng },
          });
          continue;
        }
      }
      enriched.push(item);
    }

    setImporting(false);
    onImportItems(enriched);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        style={{ maxWidth: 640 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Import confirmations"
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">Import Confirmation</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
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
                  className="btn btn-primary"
                  style={{ padding: '7px 12px', fontSize: 12.5 }}
                  onClick={() => onCopyAddress(forwardingAddress)}
                >
                  <Copy size={13} />
                  Copy
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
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
                style={{ minHeight: 138, fontFamily: 'var(--font-mono)' }}
                value={rawText}
                onChange={(e) => handleParse(e.target.value)}
                placeholder={`Paste confirmation email or booking text here…\n\nExample:\nEurostar Train 9014\nLondon St Pancras to Paris Gare du Nord\nOct 15, 2026 · 09:31 - 12:47\nCoach 8 Seat 61 · Ref: EUR902`}
              />
            </div>

            {drafts.length > 0 && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-secondary)',
                    marginBottom: 8,
                  }}
                >
                  <FileText size={14} />
                  <span>
                    Detected {drafts.length}{' '}
                    {drafts.length === 1 ? 'entry' : 'entries'} — review before adding
                  </span>
                </div>

                {drafts.map((item) => (
                  <div key={item.id} className="parsed-item-row">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CategoryGlyph category={item.category} size={11} />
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

                    <div className="form-grid-2">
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
                        placeholder="Address or station"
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
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="sheet-footer">
          <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Parsed locally on device
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={drafts.length === 0 || importing}
              onClick={handleConfirmImport}
            >
              <Check size={15} />
              {importing
                ? 'Adding…'
                : drafts.length === 1
                  ? `Add ${CATEGORY_META[drafts[0].category].noun}`
                  : drafts.length > 1
                    ? `Add ${drafts.length} Items`
                    : 'Add to Trip'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
