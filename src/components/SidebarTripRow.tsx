import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  CopyPlus,
  Link2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { Trip } from '../types';
import { formatDateRange } from '../lib/dates';

interface SidebarTripRowProps {
  trip: Trip;
  isActive: boolean;
  accentColor: string;
  menuOpen: boolean;
  swipeOpen: boolean;
  onSetMenuOpen: (id: string | null) => void;
  onSetSwipeOpen: (id: string | null) => void;
  onSelect: (tripId: string) => void;
  onEdit: (trip: Trip) => void;
  onDuplicate: (trip: Trip) => void;
  onShare: (trip: Trip) => void;
  onExportIcs: (trip: Trip) => void;
  onDelete: (tripId: string) => void;
}

const SWIPE_WIDTH = 124;

export const SidebarTripRow: React.FC<SidebarTripRowProps> = ({
  trip,
  isActive,
  accentColor,
  menuOpen,
  swipeOpen,
  onSetMenuOpen,
  onSetSwipeOpen,
  onSelect,
  onEdit,
  onDuplicate,
  onShare,
  onExportIcs,
  onDelete,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    baseOffset: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);

  useEffect(() => {
    if (!menuOpen) setConfirmDelete(false);
  }, [menuOpen]);

  const offset = dragOffset !== null ? dragOffset : swipeOpen ? -SWIPE_WIDTH : 0;
  const isDragging = dragOffset !== null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 900) return;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      baseOffset: swipeOpen ? -SWIPE_WIDTH : 0,
      locked: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const st = touchRef.current;
    if (!st || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = t.clientY - st.startY;

    if (st.locked === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.locked = 'vertical';
        return;
      }
      st.locked = 'horizontal';
    }
    if (st.locked !== 'horizontal') return;
    e.stopPropagation();

    const raw = st.baseOffset + dx;
    const clamped = Math.max(-SWIPE_WIDTH - 14, Math.min(0, raw));
    setDragOffset(clamped);
  };

  const handleTouchEnd = () => {
    const st = touchRef.current;
    touchRef.current = null;
    if (!st || st.locked !== 'horizontal') {
      setDragOffset(null);
      return;
    }
    const finalOffset = dragOffset ?? 0;
    setDragOffset(null);
    if (finalOffset < -48) {
      onSetSwipeOpen(trip.id);
    } else {
      onSetSwipeOpen(null);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth < 900) return;
    e.preventDefault();
    e.stopPropagation();
    onSetMenuOpen(menuOpen ? null : trip.id);
  };

  return (
    <div
      className={`trip-nav-wrap ${menuOpen ? 'menu-open' : ''}`.trim()}
      onContextMenu={handleContextMenu}
    >
      {/* Mobile swipe-left reveal tray (Edit + Delete) */}
      <div className="trip-swipe-clip">
        <div
          className="trip-swipe-tray"
          aria-hidden={offset >= 0}
          style={{
            opacity: offset < -4 ? 1 : 0,
            pointerEvents: offset < -36 ? 'auto' : 'none',
          }}
        >
          <button
            type="button"
            className="trip-swipe-btn edit"
            onClick={(e) => {
              e.stopPropagation();
              onSetSwipeOpen(null);
              onEdit(trip);
            }}
            aria-label={`Edit ${trip.title}`}
          >
            <Pencil size={15} strokeWidth={2} />
            <span>Edit</span>
          </button>
          <button
            type="button"
            className="trip-swipe-btn delete"
            onClick={(e) => {
              e.stopPropagation();
              onSetSwipeOpen(null);
              onDelete(trip.id);
            }}
            aria-label={`Delete ${trip.title}`}
          >
            <Trash2 size={15} strokeWidth={2} />
            <span>Delete</span>
          </button>
        </div>

        <button
          type="button"
          className={`trip-nav-item ${isActive ? 'active' : ''}`}
          style={{
            transform: offset === 0 ? undefined : `translate3d(${offset}px, 0, 0)`,
            transition: isDragging
              ? 'none'
              : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), background 140ms ease',
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onClick={() => {
            if (swipeOpen) {
              onSetSwipeOpen(null);
              return;
            }
            onSelect(trip.id);
          }}
        >
          <span
            className="trip-accent-dot"
            style={{ background: accentColor }}
          />
          <div className="trip-nav-meta">
            <div className="trip-nav-title">{trip.title}</div>
            <div className="trip-nav-dates tabular">
              {formatDateRange(trip.startDate, trip.endDate)}
            </div>
          </div>
        </button>
      </div>

      {/* Desktop hover-only "…" menu button & popover (outside swipe clip so never cropped) */}
      <div
        className="trip-nav-menu-wrap"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className={`trip-nav-menu-btn ${menuOpen ? 'open' : ''}`.trim()}
          aria-label={`Trip actions for ${trip.title}`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          title="Trip actions"
          onClick={() => onSetMenuOpen(menuOpen ? null : trip.id)}
        >
          <MoreHorizontal size={16} strokeWidth={2} />
        </button>

        {menuOpen && (
          <div className="row-action-menu trip-action-menu" role="menu">
            {confirmDelete ? (
              <div className="trip-menu-confirm" role="alert">
                <div className="trip-menu-confirm-title">
                  Delete &ldquo;{trip.title}&rdquo;?
                </div>
                <div className="trip-menu-confirm-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '5px 10px', fontSize: 'var(--type-caption)' }}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-solid"
                    style={{ padding: '5px 10px', fontSize: 'var(--type-caption)' }}
                    onClick={() => {
                      onSetMenuOpen(null);
                      onDelete(trip.id);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="row-action-item"
                  role="menuitem"
                  onClick={() => {
                    onSetMenuOpen(null);
                    onEdit(trip);
                  }}
                >
                  <Pencil size={15} strokeWidth={2} />
                  <span>Edit Trip</span>
                </button>
                <button
                  type="button"
                  className="row-action-item"
                  role="menuitem"
                  onClick={() => {
                    onSetMenuOpen(null);
                    onDuplicate(trip);
                  }}
                >
                  <CopyPlus size={15} strokeWidth={2} />
                  <span>Duplicate Trip</span>
                </button>
                <button
                  type="button"
                  className="row-action-item"
                  role="menuitem"
                  onClick={() => {
                    onSetMenuOpen(null);
                    onShare(trip);
                  }}
                >
                  <Link2 size={15} strokeWidth={2} />
                  <span>Copy Live Link</span>
                </button>
                <button
                  type="button"
                  className="row-action-item"
                  role="menuitem"
                  onClick={() => {
                    onSetMenuOpen(null);
                    onExportIcs(trip);
                  }}
                >
                  <CalendarPlus size={15} strokeWidth={2} />
                  <span>Add to Calendar</span>
                </button>
                <div className="row-action-divider" />
                <button
                  type="button"
                  className="row-action-item danger"
                  role="menuitem"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={15} strokeWidth={2} />
                  <span>Delete Trip</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
