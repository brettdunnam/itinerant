import React, { useCallback, useEffect, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  TRIP_ACCENTS,
  getTripAccentSpec,
  type Trip,
  type TripAccent,
} from '../types';
import { addDays, createId, parseLocalDate, toIsoDate } from '../lib/dates';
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
  const [shiftItems, setShiftItems] = useState(true);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const startDayDelta =
    initialTrip && startDate && initialTrip.startDate
      ? Math.round(
          (parseLocalDate(startDate).getTime() -
            parseLocalDate(initialTrip.startDate).getTime()) /
            (24 * 60 * 60 * 1000)
        )
      : 0;
  const canShiftItems = Boolean(
    initialTrip && initialTrip.items.length > 0 && startDayDelta !== 0
  );

  const isDesktopPointer =
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const isDirty = initialTrip
    ? title.trim() !== (initialTrip.title || '').trim() ||
      destination.trim() !== (initialTrip.destination || '').trim() ||
      startDate !== initialTrip.startDate ||
      endDate !== initialTrip.endDate ||
      accent !== initialTrip.accent ||
      notes.trim() !== (initialTrip.notes || '').trim()
    : Boolean(title.trim() || destination.trim() || notes.trim());

  const requestClose = useCallback(() => {
    if (isDirty && !confirmDiscard) {
      setConfirmDelete(false);
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [isDirty, confirmDiscard, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        requestClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  const swipe = useSheetSwipeDismiss(requestClose);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Enter a trip name to continue.');
      return;
    }
    setFormError(null);

    const safeEnd = endDate >= startDate ? endDate : startDate;
    const nextItems =
      canShiftItems && shiftItems && initialTrip
        ? initialTrip.items.map((item) => ({
            ...item,
            date: addDays(item.date, startDayDelta),
            endDate: item.endDate
              ? addDays(item.endDate, startDayDelta)
              : undefined,
          }))
        : initialTrip?.items || [];

    const trip: Trip = {
      id: initialTrip?.id || createId('trip'),
      title: title.trim(),
      destination: destination.trim() || title.trim(),
      startDate,
      endDate: safeEnd,
      accent,
      notes: notes.trim() || undefined,
      documents: initialTrip?.documents,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    };
    onSave(trip);
  };

  return (
    <div className="sheet-backdrop" style={swipe.backdropStyle} onClick={requestClose}>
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
            <button type="button" className="icon-btn icon-btn-subtle" onClick={requestClose} aria-label="Close">
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        </div>

        {confirmDiscard && (
          <div className="sheet-confirm-bar" role="alert">
            <span className="sheet-confirm-text">Discard unsaved changes?</span>
            <div className="sheet-confirm-actions">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 12px', fontSize: 'var(--type-subhead)' }}
                onClick={() => setConfirmDiscard(false)}
              >
                Keep Editing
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
                  autoFocus={isDesktopPointer}
                  enterKeyHint="next"
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Rome & Florence"
                  required
                />
                {formError && <span className="field-error-text">{formError}</span>}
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
                      const nextStart = e.target.value;
                      setStartDate(nextStart);
                      if (initialTrip && nextStart && initialTrip.startDate && shiftItems) {
                        const delta = Math.round(
                          (parseLocalDate(nextStart).getTime() -
                            parseLocalDate(initialTrip.startDate).getTime()) /
                            (24 * 60 * 60 * 1000)
                        );
                        setEndDate(addDays(initialTrip.endDate, delta));
                      } else if (nextStart > endDate) {
                        setEndDate(nextStart);
                      }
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

              {canShiftItems && initialTrip && (
                <label className="trip-shift-toggle">
                  <input
                    type="checkbox"
                    checked={shiftItems}
                    onChange={(e) => setShiftItems(e.target.checked)}
                  />
                  <span>
                    Shift all {initialTrip.items.length}{' '}
                    {initialTrip.items.length === 1 ? 'stop' : 'stops'} by{' '}
                    <strong>
                      {startDayDelta > 0 ? `+${startDayDelta}` : startDayDelta}{' '}
                      {Math.abs(startDayDelta) === 1 ? 'day' : 'days'}
                    </strong>
                  </span>
                </label>
              )}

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

          {confirmDelete && initialTrip && onDelete ? (
            <div className="sheet-footer sheet-footer-confirm" role="alert">
              <span className="sheet-confirm-text">
                Delete &ldquo;{initialTrip.title}&rdquo; and all its stops?
              </span>
              <div className="sheet-confirm-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '7px 14px' }}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger-solid"
                  style={{ padding: '7px 14px' }}
                  onClick={() => onDelete(initialTrip.id)}
                >
                  Delete Trip
                </button>
              </div>
            </div>
          ) : (
            <div className="sheet-footer">
              {initialTrip && canDelete && onDelete ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    setConfirmDiscard(false);
                    setConfirmDelete(true);
                  }}
                >
                  <Trash2 size={16} strokeWidth={2} />
                  Delete Trip
                </button>
              ) : (
                <span />
              )}
              <button type="submit" className="btn btn-primary">
                {initialTrip ? 'Save Trip' : 'Create Trip'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
