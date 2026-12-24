import React, { useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  TRIP_ACCENTS,
  getTripAccentSpec,
  type Trip,
  type TripAccent,
} from '../types';
import { addDays, createId, toIsoDate } from '../lib/dates';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

interface TripModalProps {
  initialTrip?: Trip;
  canDelete?: boolean;
  onSave: (trip: Trip) => void;
  onDelete?: (tripId: string) => void;
  onClose: () => void;
}

export const TripModal: React.FC<TripModalProps> = ({
  initialTrip,
  canDelete = false,
  onSave,
  onDelete,
  onClose,
}) => {
  const today = toIsoDate(new Date());
  const [title, setTitle] = useState(initialTrip?.title || '');
  const [destination, setDestination] = useState(initialTrip?.destination || '');
  const [startDate, setStartDate] = useState(initialTrip?.startDate || today);
  const [endDate, setEndDate] = useState(initialTrip?.endDate || addDays(today, 3));
  const [accent, setAccent] = useState<TripAccent>(initialTrip?.accent || 'vermilion');
  const [notes, setNotes] = useState(initialTrip?.notes || '');
  const swipe = useSheetSwipeDismiss(onClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const safeEnd = endDate >= startDate ? endDate : startDate;
    const trip: Trip = {
      id: initialTrip?.id || createId('trip'),
      title: title.trim(),
      destination: destination.trim() || title.trim(),
      startDate,
      endDate: safeEnd,
      accent,
      notes: notes.trim() || undefined,
      items: initialTrip?.items || [],
      updatedAt: new Date().toISOString(),
    };
    onSave(trip);
  };

  return (
    <div className="sheet-backdrop" style={swipe.backdropStyle} onClick={onClose}>
      <div
        className="sheet-panel"
        style={swipe.panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={initialTrip ? 'Edit trip' : 'New trip'}
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
          <div className="sheet-grabber" />
          <div className="sheet-header">
            <h2 className="sheet-title">{initialTrip ? 'Edit Trip' : 'New Trip'}</h2>
            <button type="button" className="icon-btn icon-btn-subtle" onClick={onClose} aria-label="Close">
              <X size={17} />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'contents' }}>
          <div className="sheet-body" {...swipe.bodyTouchProps}>
            <div className="form-stack">
              <div className="field">
                <label className="field-label" htmlFor="trip-title">
                  Trip Name
                </label>
                <input
                  id="trip-title"
                  className="field-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Rome & Florence"
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="trip-dest">
                  Destination / Region
                </label>
                <input
                  id="trip-dest"
                  className="field-input"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Italy"
                />
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="trip-start">
                    Start Date
                  </label>
                  <input
                    id="trip-start"
                    type="date"
                    className="field-input tabular"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (e.target.value > endDate) setEndDate(e.target.value);
                    }}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="trip-end">
                    End Date
                  </label>
                  <input
                    id="trip-end"
                    type="date"
                    className="field-input tabular"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span className="field-label">Trip Color</span>
                  <span
                    style={{
                      fontSize: 'var(--type-subhead)',
                      fontWeight: 500,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {getTripAccentSpec(accent).label}
                  </span>
                </div>
                <div className="accent-swatches" role="radiogroup" aria-label="Trip color">
                  {TRIP_ACCENTS.map((swatch) => {
                    const isSelected = accent === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`accent-swatch ${isSelected ? 'active' : ''}`}
                        style={{ background: swatch.bg }}
                        title={swatch.label}
                        aria-label={swatch.label}
                        onClick={() => setAccent(swatch.id)}
                      >
                        {isSelected && (
                          <Check size={15} strokeWidth={2.8} color="#FFFFFF" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="trip-notes">
                  Notes
                </label>
                <textarea
                  id="trip-notes"
                  className="field-textarea"
                  style={{ minHeight: 80 }}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="High-level goals, travel companions, or packing notes"
                />
              </div>
            </div>
          </div>

          <div className="sheet-footer">
            {initialTrip && canDelete && onDelete ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onDelete(initialTrip.id)}
              >
                <Trash2 size={15} />
                Delete Trip
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className="btn btn-primary">
              {initialTrip ? 'Save Trip' : 'Create Trip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
