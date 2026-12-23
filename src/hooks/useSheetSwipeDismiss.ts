import { useRef, useState } from 'react';
import type React from 'react';

interface SwipeState {
  startY: number;
  startX: number;
  startTime: number;
  locked: 'none' | 'drag' | 'ignore';
  fromBody: boolean;
}

/**
 * Native iOS finger-tracking swipe-down-to-dismiss hook for bottom sheets.
 * Attach `handleTouchProps` to the sheet grabber/header and `bodyTouchProps`
 * to `.sheet-body` (only engages when `.sheet-body` is scrolled to the top).
 */
export function useSheetSwipeDismiss(onClose: () => void) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const swipeRef = useRef<SwipeState | null>(null);

  const isInteractiveInput = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  };

  const beginTouch = (e: React.TouchEvent, fromBody: boolean) => {
    if (e.touches.length !== 1) return;
    if (isInteractiveInput(e.target)) return;
    if (fromBody) {
      const el = e.currentTarget as HTMLElement;
      if (el.scrollTop > 2) return;
    }
    const t = e.touches[0];
    swipeRef.current = {
      startY: t.clientY,
      startX: t.clientX,
      startTime: Date.now(),
      locked: 'none',
      fromBody,
    };
  };

  const moveTouch = (e: React.TouchEvent) => {
    const s = swipeRef.current;
    if (!s || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dy = t.clientY - s.startY;
    const dx = t.clientX - s.startX;

    if (s.locked === 'none') {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      // Only engage downward vertical drags
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
        s.locked = 'ignore';
        return;
      }
      if (s.fromBody && (e.currentTarget as HTMLElement).scrollTop > 2) {
        s.locked = 'ignore';
        return;
      }
      s.locked = 'drag';
      setDragging(true);
    }

    if (s.locked !== 'drag') return;
    setDragY(Math.max(0, dy));
  };

  const endTouch = () => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s || s.locked !== 'drag') return;

    const elapsed = Math.max(1, Date.now() - s.startTime);
    const velocity = dragY / elapsed; // px per ms

    setDragging(false);
    if (dragY > 96 || (dragY > 34 && velocity > 0.45)) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  const handleTouchProps = {
    onTouchStart: (e: React.TouchEvent) => beginTouch(e, false),
    onTouchMove: moveTouch,
    onTouchEnd: endTouch,
    onTouchCancel: endTouch,
  };

  const bodyTouchProps = {
    onTouchStart: (e: React.TouchEvent) => beginTouch(e, true),
    onTouchMove: moveTouch,
    onTouchEnd: endTouch,
    onTouchCancel: endTouch,
  };

  const panelStyle: React.CSSProperties | undefined =
    dragY > 0 || dragging
      ? {
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: dragging ? 'none' : 'transform 240ms cubic-bezier(0.25, 1, 0.5, 1)',
        }
      : undefined;

  const backdropStyle: React.CSSProperties | undefined =
    dragY > 0
      ? {
          backgroundColor: `rgba(12, 12, 11, ${Math.max(0.08, 0.42 * (1 - dragY / 360)).toFixed(3)})`,
        }
      : undefined;

  return {
    handleTouchProps,
    bodyTouchProps,
    panelStyle,
    backdropStyle,
    isDragging: dragging,
  };
}
