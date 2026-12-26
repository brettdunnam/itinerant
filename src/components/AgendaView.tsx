import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpRight,
  Bus,
  CalendarPlus,
  Car,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  Footprints,
  GripVertical,
  MoreHorizontal,
  Navigation,
  Paperclip,
  Pencil,
  PlaneLanding,
  Plus,
  TrainFront,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_META,
  type AppSettings,
  type ItineraryItem,
  type LocationPoint,
} from '../types';
import {
  formatDayDelta,
  formatDayHeading,
  formatTime,
  formatTimezoneAwareDuration,
  getDaySpan,
  hasStartTime,
  sortDayItems,
  timeToMinutes,
  type TimezoneTimingResult,
} from '../lib/dates';
import {
  estimateTravelBetween,
  getDirectionsUrl,
  getRouteBetweenUrl,
  openDirections,
  openRouteBetween,
} from '../lib/maps';
import { resolveItemTransitTimezones } from '../data/transitHubs';
import { downloadItemIcs } from '../lib/calendar';
import { CategoryGlyph } from './GeometricMark';

interface AgendaViewProps {
  tripDates: string[];
  selectedDay: string | 'all';
  todayIso: string;
  nowTick?: Date;
  items: ItineraryItem[];
  settings: AppSettings;
  readOnly?: boolean;
  tripTitle?: string;
  onSelectDay: (day: string | 'all') => void;
  onSelectItem: (item: ItineraryItem) => void;
  onEditItem?: (item: ItineraryItem) => void;
  onDuplicateItem?: (item: ItineraryItem) => void;
  onMoveItemToDay?: (itemId: string, targetDate: string) => void;
  onReorderItem?: (itemId: string, targetDate: string, targetIndex: number) => void;
  onDeleteItem?: (itemId: string) => void;
  highlightedItemId?: string | null;
  enablePinHover?: boolean;
  onCopyCode?: (code: string) => void;
  onToast?: (msg: string) => void;
  onQuickPreviewAttachment?: (item: ItineraryItem) => void;
  onAddForDay: (date: string) => void;
}

const RIGHT_ACTION_WIDTH = 82;
const LEFT_ACTION_WIDTH = 136;
const FULL_SWIPE_MAPS = 128;

interface SwipeableAgendaRowProps {
  rowKey: string;
  isOpen: boolean;
  className: string;
  routePoint?: LocationPoint;
  mapsProvider: AppSettings['mapsProvider'];
  canEdit: boolean;
  canDrag?: boolean;
  dragItemId?: string;
  isDragActive?: boolean;
  onLongPressDragStart?: (clientY: number, rowEl: HTMLElement) => void;
  onSetOpenKey: (key: string | null) => void;
  onOpenDetail: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  children: React.ReactNode;
}

const SwipeableAgendaRow: React.FC<SwipeableAgendaRowProps> = ({
  rowKey,
  isOpen,
  className,
  routePoint,
  mapsProvider,
  canEdit,
  canDrag = false,
  dragItemId,
  isDragActive = false,
  onLongPressDragStart,
  onSetOpenKey,
  onOpenDetail,
  onEdit,
  onDelete,
  children,
}) => {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const articleRef = useRef<HTMLElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const touchStartRef = useRef<{
    x: number;
    y: number;
    baseOffset: number;
    axis: 'none' | 'h' | 'v';
    moved: boolean;
  } | null>(null);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => clearLongPress(), []);

  // Close smoothly if another row became open or a drag session started
  const effectiveOffset = isDragActive ? 0 : dragging ? offset : isOpen ? offset : 0;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isDragActive || e.touches.length !== 1) return;
    const t = e.touches[0];
    const startX = t.clientX;
    const startY = t.clientY;
    touchStartRef.current = {
      x: startX,
      y: startY,
      baseOffset: effectiveOffset,
      axis: 'none',
      moved: false,
    };

    clearLongPress();
    if (canDrag && onLongPressDragStart && Math.abs(effectiveOffset) < 4) {
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        if (!touchStartRef.current || touchStartRef.current.moved) return;
        touchStartRef.current = null;
        setDragging(false);
        setOffset(0);
        onSetOpenKey(null);
        try {
          navigator.vibrate?.(12);
        } catch {
          // Ignore unsupported haptics
        }
        if (articleRef.current) {
          onLongPressDragStart(startY, articleRef.current);
        }
      }, 340);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isDragActive) {
      clearLongPress();
      return;
    }
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (Math.hypot(dx, dy) > 8) {
      clearLongPress();
    }

    if (start.axis === 'none') {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        start.axis = 'v';
        return;
      }
      start.axis = 'h';
      setDragging(true);
    }

    if (start.axis !== 'h') return;
    start.moved = true;

    let raw = start.baseOffset + dx;

    // Limit swipe directions to available actions
    if (!routePoint && raw > 0) raw = 0;
    if (!canEdit && raw < 0) raw = 0;

    // Gentle iOS rubber-band resistance beyond action widths
    const maxRight = routePoint ? FULL_SWIPE_MAPS + 24 : 0;
    const maxLeft = canEdit ? LEFT_ACTION_WIDTH + 28 : 0;
    if (raw > RIGHT_ACTION_WIDTH) {
      raw = RIGHT_ACTION_WIDTH + (raw - RIGHT_ACTION_WIDTH) * 0.45;
      raw = Math.min(raw, maxRight);
    } else if (raw < -LEFT_ACTION_WIDTH) {
      raw = -LEFT_ACTION_WIDTH + (raw + LEFT_ACTION_WIDTH) * 0.35;
      raw = Math.max(raw, -maxLeft);
    }

    setOffset(raw);
  };

  const handleTouchEnd = () => {
    clearLongPress();
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.axis !== 'h') return;

    setDragging(false);

    // Full right-swipe directly opens Maps like Apple Mail full-swipe
    if (routePoint && offset >= FULL_SWIPE_MAPS - 12) {
      setOffset(0);
      onSetOpenKey(null);
      openDirections(routePoint, mapsProvider);
      return;
    }

    if (routePoint && offset >= RIGHT_ACTION_WIDTH * 0.5) {
      setOffset(RIGHT_ACTION_WIDTH);
      onSetOpenKey(rowKey);
      return;
    }

    if (canEdit && offset <= -LEFT_ACTION_WIDTH * 0.42) {
      setOffset(-LEFT_ACTION_WIDTH);
      onSetOpenKey(rowKey);
      return;
    }

    setOffset(0);
    if (isOpen) onSetOpenKey(null);
  };

  const handleRowClick = () => {
    if (isDragActive) return;
    if (Math.abs(effectiveOffset) > 4) {
      setOffset(0);
      onSetOpenKey(null);
      return;
    }
    onOpenDetail();
  };

  return (
    <div className="agenda-swipe-wrap" data-drag-item-id={dragItemId || undefined}>
      {routePoint && effectiveOffset > 2 && (
        <div
          className="agenda-swipe-tray agenda-swipe-tray-left"
          style={{ width: Math.max(0, effectiveOffset - 6) }}
        >
          <button
            type="button"
            className="agenda-swipe-action agenda-swipe-action-maps"
            onClick={(e) => {
              e.stopPropagation();
              setOffset(0);
              onSetOpenKey(null);
              openDirections(routePoint, mapsProvider);
            }}
          >
            <Navigation size={16} strokeWidth={2} />
            <span>Maps</span>
          </button>
        </div>
      )}

      {canEdit && effectiveOffset < -2 && (
        <div
          className="agenda-swipe-tray agenda-swipe-tray-right"
          style={{ width: Math.max(0, Math.abs(effectiveOffset) - 6) }}
        >
          {onEdit && (
            <button
              type="button"
              className="agenda-swipe-action agenda-swipe-action-edit"
              onClick={(e) => {
                e.stopPropagation();
                setOffset(0);
                onSetOpenKey(null);
                onEdit();
              }}
            >
              <Pencil size={16} strokeWidth={2} />
              <span>Edit</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="agenda-swipe-action agenda-swipe-action-delete"
              onClick={(e) => {
                e.stopPropagation();
                setOffset(0);
                onSetOpenKey(null);
                onDelete();
              }}
            >
              <Trash2 size={16} strokeWidth={2} />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}

      <article
        ref={articleRef}
        className={className}
        style={{
          transform: effectiveOffset ? `translate3d(${effectiveOffset}px, 0, 0)` : undefined,
          transition: dragging
            ? 'none'
            : 'transform 240ms cubic-bezier(0.25, 1, 0.5, 1), background 150ms ease',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={handleRowClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowClick();
          }
        }}
      >
        {children}
      </article>
    </div>
  );
};

interface AgendaDayEntry {
  key: string;
  kind: 'primary' | 'arrival' | 'checkout' | 'dropoff';
  sortMinutes: number;
  item: ItineraryItem;
  timing: TimezoneTimingResult;
}

interface ActiveStayBanner {
  item: ItineraryItem;
  nightNum: number;
  totalNights: number;
}

interface ActiveDragState {
  item: ItineraryItem;
  sourceDate: string;
  pointerY: number;
  offsetY: number;
  rowLeft: number;
  rowWidth: number;
  rowHeight: number;
  targetDate: string;
  targetIndex: number;
  indicatorTop: number | null;
  indicatorLeft: number;
  indicatorWidth: number;
  targetIsEmptyDay: boolean;
}

export const AgendaView: React.FC<AgendaViewProps> = React.memo(({
  tripDates,
  selectedDay,
  todayIso,
  nowTick,
  items,
  settings,
  readOnly = false,
  tripTitle,
  onSelectDay,
  onSelectItem,
  onEditItem,
  onDuplicateItem,
  onMoveItemToDay,
  onReorderItem,
  onDeleteItem,
  highlightedItemId,
  enablePinHover = false,
  onCopyCode,
  onToast,
  onQuickPreviewAttachment,
  onAddForDay,
}) => {
  const [openSwipeKey, setOpenSwipeKey] = useState<string | null>(null);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const agendaRootRef = useRef<HTMLDivElement | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  activeDragRef.current = activeDrag;
  const justDraggedAtRef = useRef<number>(0);
  const onReorderItemRef = useRef(onReorderItem);
  onReorderItemRef.current = onReorderItem;

  const computeDropTarget = (
    clientY: number,
    draggedId: string,
    fallbackDate: string,
    fallbackLeft: number,
    fallbackWidth: number
  ): {
    targetDate: string;
    targetIndex: number;
    indicatorTop: number | null;
    indicatorLeft: number;
    indicatorWidth: number;
    targetIsEmptyDay: boolean;
  } => {
    const root = agendaRootRef.current;
    if (!root) {
      return {
        targetDate: fallbackDate,
        targetIndex: 0,
        indicatorTop: null,
        indicatorLeft: fallbackLeft,
        indicatorWidth: fallbackWidth,
        targetIsEmptyDay: false,
      };
    }

    const dayEls = Array.from(
      root.querySelectorAll<HTMLElement>('section[data-agenda-day]')
    );
    if (dayEls.length === 0) {
      return {
        targetDate: fallbackDate,
        targetIndex: 0,
        indicatorTop: null,
        indicatorLeft: fallbackLeft,
        indicatorWidth: fallbackWidth,
        targetIsEmptyDay: false,
      };
    }

    // Find day section containing clientY, or nearest vertically if between sections
    let chosenDay = dayEls[0];
    let bestDist = Infinity;
    for (const el of dayEls) {
      const r = el.getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) {
        chosenDay = el;
        bestDist = 0;
        break;
      }
      const dist = clientY < r.top ? r.top - clientY : clientY - r.bottom;
      if (dist < bestDist) {
        bestDist = dist;
        chosenDay = el;
      }
    }

    const targetDate = chosenDay.dataset.agendaDay || fallbackDate;
    const rowEls = Array.from(
      chosenDay.querySelectorAll<HTMLElement>('[data-drag-item-id]')
    ).filter((el) => el.dataset.dragItemId !== draggedId);

    if (rowEls.length === 0) {
      return {
        targetDate,
        targetIndex: 0,
        indicatorTop: null,
        indicatorLeft: fallbackLeft,
        indicatorWidth: fallbackWidth,
        targetIsEmptyDay: true,
      };
    }

    let targetIndex = rowEls.length;
    let indicatorTop = rowEls[rowEls.length - 1].getBoundingClientRect().bottom;
    const firstRect = rowEls[0].getBoundingClientRect();

    for (let i = 0; i < rowEls.length; i++) {
      const r = rowEls[i].getBoundingClientRect();
      const midY = r.top + r.height / 2;
      if (clientY < midY) {
        targetIndex = i;
        indicatorTop = r.top;
        break;
      }
    }

    return {
      targetDate,
      targetIndex,
      indicatorTop,
      indicatorLeft: firstRect.left,
      indicatorWidth: firstRect.width,
      targetIsEmptyDay: false,
    };
  };

  const startDragSession = (
    item: ItineraryItem,
    sourceDate: string,
    rowEl: HTMLElement,
    clientY: number
  ) => {
    if (readOnly || !onReorderItemRef.current) return;
    setOpenMenuKey(null);
    setOpenSwipeKey(null);
    const rect = rowEl.getBoundingClientRect();
    const target = computeDropTarget(
      clientY,
      item.id,
      sourceDate,
      rect.left,
      rect.width
    );
    const nextState: ActiveDragState = {
      item,
      sourceDate,
      pointerY: clientY,
      offsetY: Math.max(8, Math.min(rect.height - 8, clientY - rect.top)),
      rowLeft: rect.left,
      rowWidth: rect.width,
      rowHeight: rect.height,
      ...target,
    };
    activeDragRef.current = nextState;
    setActiveDrag(nextState);
  };

  const isDraggingAny = activeDrag !== null;

  useEffect(() => {
    if (!isDraggingAny) return;
    document.body.classList.add('is-dragging-agenda');

    let scrollRaf: number | null = null;
    const scrollContainer =
      (agendaRootRef.current?.closest('.workspace-scroll') as HTMLElement | null) ||
      null;

    const updatePointer = (clientY: number) => {
      const curr = activeDragRef.current;
      if (!curr) return;
      const target = computeDropTarget(
        clientY,
        curr.item.id,
        curr.sourceDate,
        curr.rowLeft,
        curr.rowWidth
      );
      const next: ActiveDragState = {
        ...curr,
        pointerY: clientY,
        ...target,
      };
      activeDragRef.current = next;
      setActiveDrag(next);
    };

    const tickEdgeScroll = () => {
      const curr = activeDragRef.current;
      if (!curr || !scrollContainer) {
        scrollRaf = null;
        return;
      }
      const box = scrollContainer.getBoundingClientRect();
      const edge = 84;
      let delta = 0;
      if (curr.pointerY < box.top + edge) {
        const ratio = Math.min(1, (box.top + edge - curr.pointerY) / edge);
        delta = -Math.round(5 + ratio * 12);
      } else if (curr.pointerY > box.bottom - edge) {
        const ratio = Math.min(1, (curr.pointerY - (box.bottom - edge)) / edge);
        delta = Math.round(5 + ratio * 12);
      }
      if (delta !== 0) {
        scrollContainer.scrollTop += delta;
        updatePointer(curr.pointerY);
      }
      scrollRaf = window.requestAnimationFrame(tickEdgeScroll);
    };
    scrollRaf = window.requestAnimationFrame(tickEdgeScroll);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      updatePointer(e.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      e.preventDefault();
      updatePointer(e.touches[0].clientY);
    };
    const finish = (commit: boolean) => {
      const curr = activeDragRef.current;
      activeDragRef.current = null;
      setActiveDrag(null);
      justDraggedAtRef.current = Date.now();
      if (commit && curr && onReorderItemRef.current) {
        onReorderItemRef.current(curr.item.id, curr.targetDate, curr.targetIndex);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      finish(true);
    };
    const onTouchEnd = () => finish(true);
    const onCancel = () => finish(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        finish(false);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onCancel);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.classList.remove('is-dragging-agenda');
      if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onCancel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDraggingAny]);

  useEffect(() => {
    if (!openMenuKey) {
      setMoveMenuOpen(false);
      return;
    }
    const close = () => {
      setOpenMenuKey(null);
      setMoveMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        close();
      }
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuKey]);
  const visibleDates =
    selectedDay === 'all' ? tripDates : tripDates.filter((d) => d === selectedDay);
  const canIsolate = selectedDay === 'all' && tripDates.length > 1;

  // Precompute timezone-aware timings once per items change so scrolling never re-parses Intl formatters
  const timingById = useMemo(() => {
    const map = new Map<string, TimezoneTimingResult>();
    for (const item of items) {
      const isMultiDayTransit =
        item.category === 'flight' || item.category === 'train' || item.category === 'bus';
      const tzPair = isMultiDayTransit ? resolveItemTransitTimezones(item) : {};
      map.set(
        item.id,
        formatTimezoneAwareDuration(
          item.date,
          item.startTime,
          item.endTime,
          tzPair.depTz,
          tzPair.arrTz,
          item.endDate,
          isMultiDayTransit
        )
      );
    }
    return map;
  }, [items]);

  // Flighty-inspired "Up Next" glance card — ONLY shown on an Active trip when something is coming up today
  const upNextInfo = (() => {
    if (!tripDates.includes(todayIso)) return null;
    if (selectedDay !== 'all' && selectedDay !== todayIso) return null;

    const now = nowTick || new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const todaysStops = items
      .filter((i) => i.date === todayIso && Boolean(i.startTime))
      .map((item) => {
        const startM = timeToMinutes(item.startTime);
        const timing = timingById.get(item.id);
        const endM =
          item.endTime && (!timing || timing.dayDelta === 0)
            ? timeToMinutes(item.endTime)
            : startM + 60;
        return { item, startM, endM };
      })
      .sort((a, b) => a.startM - b.startM);

    const activeOrNext = todaysStops.find(
      (s) => s.startM > nowMins || (s.startM <= nowMins && s.endM > nowMins)
    );
    if (!activeOrNext) return null;

    const { item, startM } = activeOrNext;
    const diff = startM - nowMins;
    let statusText = 'Now';
    if (diff > 0) {
      const hrs = Math.floor(diff / 60);
      const mins = diff % 60;
      const dur =
        hrs === 0 ? `${mins} min` : mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
      statusText = `Up next · in ${dur}`;
    }

    const detailLine = [item.gateOrPlatform, item.subtitle]
      .filter(Boolean)
      .join(' · ');
    const routePoint = item.location?.address
      ? item.location
      : item.arrivalLocation?.address
        ? item.arrivalLocation
        : undefined;

    return { item, statusText, detailLine, routePoint };
  })();

  return (
    <div ref={agendaRootRef}>
      {upNextInfo && (
        <div
          className="up-next-card"
          role="button"
          tabIndex={0}
          onClick={() => onSelectItem(upNextInfo.item)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectItem(upNextInfo.item);
            }
          }}
        >
          <div className="up-next-top tabular">
            <span className="up-next-kicker">{upNextInfo.statusText}</span>
            <span className="up-next-time">
              {formatTime(upNextInfo.item.startTime, settings.timeFormat)}
            </span>
          </div>

          <div className="up-next-main">
            <CategoryGlyph category={upNextInfo.item.category} size={16} />
            <div className="up-next-text">
              <div className="up-next-title">{upNextInfo.item.title}</div>
              {upNextInfo.detailLine && (
                <div className="up-next-sub">{upNextInfo.detailLine}</div>
              )}
            </div>
          </div>

          {(upNextInfo.item.confirmationCode ||
            (upNextInfo.item.attachments && upNextInfo.item.attachments.length > 0) ||
            upNextInfo.routePoint) && (
            <div
              className="up-next-actions"
              onClick={(e) => e.stopPropagation()}
            >
              {upNextInfo.item.confirmationCode && onCopyCode && (
                <button
                  type="button"
                  className="inline-link tabular"
                  onClick={() => onCopyCode(upNextInfo.item.confirmationCode!)}
                >
                  <Copy size={13} strokeWidth={1.75} />
                  <span>{upNextInfo.item.confirmationCode}</span>
                </button>
              )}
              {upNextInfo.item.attachments &&
                upNextInfo.item.attachments.length > 0 && (
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() =>
                      onQuickPreviewAttachment
                        ? onQuickPreviewAttachment(upNextInfo.item)
                        : onSelectItem(upNextInfo.item)
                    }
                  >
                    <Paperclip size={13} strokeWidth={1.75} />
                    <span>
                      {upNextInfo.item.attachments.length === 1
                        ? 'Ticket'
                        : `${upNextInfo.item.attachments.length} docs`}
                    </span>
                  </button>
                )}
              {upNextInfo.routePoint && (
                <a
                  href={getDirectionsUrl(upNextInfo.routePoint, settings.mapsProvider)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-link"
                  onClick={(e) =>
                    openDirections(upNextInfo.routePoint!, settings.mapsProvider, e)
                  }
                >
                  <span>Directions</span>
                  <ArrowUpRight size={13} strokeWidth={1.75} />
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {visibleDates.map((date) => {
        const dayIndex = tripDates.indexOf(date) + 1;
        const heading = formatDayHeading(date);
        const isToday = date === todayIso;

        const primaryItemsForDay: ItineraryItem[] = [];
        const syntheticEntries: AgendaDayEntry[] = [];
        const stayingBanners: ActiveStayBanner[] = [];

        for (const item of items) {
          const timing = timingById.get(item.id)!;
          const isMultiDayStay =
            item.category === 'stay' && Boolean(item.endDate && item.endDate > item.date);
          const isMultiDayRental =
            item.category === 'car' && Boolean(item.endDate && item.endDate > item.date);

          if (item.date === date) {
            primaryItemsForDay.push(item);
            if (isMultiDayStay && item.endDate) {
              const totalNights = getDaySpan(item.date, item.endDate);
              stayingBanners.push({ item, nightNum: 1, totalNights });
            }
          } else if (isMultiDayStay && item.endDate) {
            if (date === item.endDate) {
              syntheticEntries.push({
                key: `${item.id}:checkout`,
                kind: 'checkout',
                sortMinutes: timeToMinutes(item.endTime || '11:00'),
                item,
                timing,
              });
            } else if (date > item.date && date < item.endDate) {
              const totalNights = getDaySpan(item.date, item.endDate);
              const nightNum = getDaySpan(item.date, date) + 1;
              stayingBanners.push({ item, nightNum, totalNights });
            }
          } else if (isMultiDayRental && item.endDate === date) {
            syntheticEntries.push({
              key: `${item.id}:dropoff`,
              kind: 'dropoff',
              sortMinutes: timeToMinutes(item.endTime || item.startTime || '10:00'),
              item,
              timing,
            });
          } else if (
            item.endTime &&
            (item.category === 'flight' ||
              item.category === 'train' ||
              item.category === 'bus') &&
            timing.resolvedEndDate === date &&
            timing.dayDelta !== 0
          ) {
            syntheticEntries.push({
              key: `${item.id}:arrival`,
              kind: 'arrival',
              sortMinutes: timeToMinutes(item.endTime),
              item,
              timing,
            });
          }
        }

        const orderedPrimary = sortDayItems(primaryItemsForDay);
        const dayEntries: AgendaDayEntry[] = orderedPrimary.map((item) => ({
          key: item.id,
          kind: 'primary',
          sortMinutes: timeToMinutes(item.startTime),
          item,
          timing: timingById.get(item.id)!,
        }));

        // Interleave synthetic check-out / drop-off / overnight arrival entries at their clock time
        syntheticEntries.sort((a, b) => a.sortMinutes - b.sortMinutes);
        for (const syn of syntheticEntries) {
          const insertIdx = dayEntries.findIndex(
            (e) =>
              (e.kind !== 'primary' || hasStartTime(e.item.startTime)) &&
              e.sortMinutes > syn.sortMinutes
          );
          if (insertIdx === -1) dayEntries.push(syn);
          else dayEntries.splice(insertIdx, 0, syn);
        }

        const isDropTargetEmptyDay = Boolean(
          activeDrag &&
            activeDrag.targetDate === date &&
            activeDrag.targetIsEmptyDay
        );

        return (
          <section
            key={date}
            id={`day-${date}`}
            data-agenda-day={date}
            data-day-num={dayIndex}
            className={`agenda-day-block ${isToday ? 'is-today' : ''} ${
              isDropTargetEmptyDay ? 'is-drop-day' : ''
            }`.trim()}
          >
            <div className="agenda-day-header">
              {canIsolate ? (
                <button
                  type="button"
                  className="agenda-day-title-group agenda-day-isolate-btn"
                  title={`Focus on Day ${dayIndex}`}
                  onClick={() => onSelectDay(date)}
                >
                  <div className="agenda-day-kicker tabular">
                    <span className="agenda-day-num">Day {dayIndex}</span>
                    {isToday && <span className="agenda-today-label">· Today</span>}
                  </div>
                  <h2 className="agenda-day-date">
                    <span>
                      {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                    </span>
                    <ChevronRight size={16} strokeWidth={2} className="agenda-day-chevron" />
                  </h2>
                </button>
              ) : (
                <div className="agenda-day-title-group">
                  <div className="agenda-day-kicker tabular">
                    <span className="agenda-day-num">Day {dayIndex}</span>
                    {isToday && <span className="agenda-today-label">· Today</span>}
                  </div>
                  <h2 className="agenda-day-date">
                    {heading.weekdayLong}, {heading.monthShort} {heading.dayNum}
                  </h2>
                </div>
              )}

              {!readOnly && (
                <button
                  type="button"
                  className="agenda-day-hover-add"
                  onClick={() => onAddForDay(date)}
                  aria-label={`Add to Day ${dayIndex}`}
                  title={`Add to Day ${dayIndex}`}
                >
                  <Plus size={13} strokeWidth={2} />
                  <span>Add</span>
                </button>
              )}
            </div>

            {stayingBanners.length > 0 && (
              <div className="agenda-stay-banners">
                {stayingBanners.map(({ item, nightNum, totalNights }) => (
                  <button
                    key={`${item.id}:staying:${date}`}
                    type="button"
                    className="agenda-stay-banner"
                    onClick={() => onSelectItem(item)}
                  >
                    <CategoryGlyph category="stay" size={16} />
                    <span className="agenda-stay-banner-title">
                      Staying at {item.title}
                    </span>
                    <span className="agenda-stay-banner-meta tabular">
                      {totalNights === 1
                        ? '1 night'
                        : `Night ${nightNum} of ${totalNights}`}
                    </span>
                    <ChevronRight size={13} strokeWidth={1.75} style={{ opacity: 0.5, flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            )}

            {dayEntries.length === 0 ? (
              <div className="empty-day-prompt">
                {readOnly ? (
                  <span>Nothing scheduled.</span>
                ) : (
                  <button
                    type="button"
                    className="empty-day-trigger"
                    onClick={() => onAddForDay(date)}
                  >
                    <span>Nothing scheduled.</span>
                    <span className="empty-day-trigger-hint">Add something</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="agenda-list">
                {dayEntries.map((entry, idx) => {
                  const { item, timing, kind } = entry;
                  const isArrival = kind === 'arrival';
                  const isCheckout = kind === 'checkout';
                  const isDropoff = kind === 'dropoff';
                  const isMultiDayStayPrimary =
                    kind === 'primary' &&
                    item.category === 'stay' &&
                    Boolean(item.endDate && item.endDate > item.date);
                  const isMultiDayRentalPrimary =
                    kind === 'primary' &&
                    item.category === 'car' &&
                    Boolean(item.endDate && item.endDate > item.date);
                  const meta = CATEGORY_META[item.category];
                  const hasNext = idx < dayEntries.length - 1;

                  const routePoint = isArrival
                    ? item.arrivalLocation?.address
                      ? item.arrivalLocation
                      : undefined
                    : isDropoff
                      ? item.arrivalLocation?.address
                        ? item.arrivalLocation
                        : item.location?.address
                          ? item.location
                          : undefined
                      : item.location?.address
                        ? item.location
                        : item.arrivalLocation?.address
                          ? item.arrivalLocation
                          : undefined;
                  const shortLocationLabel =
                    routePoint?.name || routePoint?.address || 'Open in Maps';
                  const attachmentCount = item.attachments?.length || 0;

                  const nextEntry = dayEntries[idx + 1];
                  const isCurrentTransit =
                    item.category === 'train' || item.category === 'bus';
                  const isNextTransit =
                    nextEntry?.item.category === 'train' ||
                    nextEntry?.item.category === 'bus';
                  const isCurrentRoute =
                    item.category === 'flight' ||
                    item.category === 'train' ||
                    item.category === 'bus';

                  // For route items (flight/train/bus), never fall back to the departure city
                  // when calculating the outgoing leg after arrival
                  const fromPoint =
                    isArrival || isDropoff
                      ? item.arrivalLocation || item.location
                      : timing.dayDelta === 0 && item.arrivalLocation
                        ? item.arrivalLocation.lat != null
                          ? item.arrivalLocation
                          : undefined
                        : isCurrentRoute && item.arrivalLocation
                          ? undefined
                          : item.location;
                  const toPoint = nextEntry
                    ? nextEntry.kind === 'arrival' || nextEntry.kind === 'dropoff'
                      ? nextEntry.item.arrivalLocation || nextEntry.item.location
                      : nextEntry.item.location
                    : undefined;

                  const dayHasCar = dayEntries.some(
                    (e) => e.item.category === 'car'
                  );

                  const formatGapMinutes = (mins: number): string => {
                    const hrs = Math.floor(mins / 60);
                    const rem = mins % 60;
                    return hrs === 0
                      ? `${rem} min`
                      : rem === 0
                        ? `${hrs}h`
                        : `${hrs}h ${rem}m`;
                  };

                  // Compute user's own scheduled gap (in minutes) between current item end and next item start
                  const prevRefMinutes = isArrival
                    ? item.endTime
                      ? timeToMinutes(item.endTime)
                      : null
                    : item.endTime && timing.dayDelta === 0
                      ? timeToMinutes(item.endTime)
                      : item.startTime
                        ? timeToMinutes(item.startTime)
                        : null;
                  const nextStartMinutes =
                    nextEntry && nextEntry.kind === 'primary' && nextEntry.item.startTime
                      ? timeToMinutes(nextEntry.item.startTime)
                      : null;
                  const scheduledGapMins =
                    prevRefMinutes !== null &&
                    nextStartMinutes !== null &&
                    nextStartMinutes > prevRefMinutes
                      ? nextStartMinutes - prevRefMinutes
                      : null;

                  // Straight-line mileage helper for deciding same-station transfers vs walks
                  const rawMilesBetween = (() => {
                    if (
                      fromPoint?.lat == null ||
                      fromPoint?.lng == null ||
                      toPoint?.lat == null ||
                      toPoint?.lng == null
                    ) {
                      return null;
                    }
                    const toRad = (deg: number) => (deg * Math.PI) / 180;
                    const dLat = toRad(toPoint.lat - fromPoint.lat);
                    const dLng = toRad(toPoint.lng - fromPoint.lng);
                    const a =
                      Math.sin(dLat / 2) ** 2 +
                      Math.cos(toRad(fromPoint.lat)) *
                        Math.cos(toRad(toPoint.lat)) *
                        Math.sin(dLng / 2) ** 2;
                    return 2 * 3958.8 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                  })();

                  const isConnectingTransitPair =
                    Boolean(nextEntry) &&
                    nextEntry.kind === 'primary' &&
                    (isCurrentTransit || (isArrival && item.category === 'flight')) &&
                    isNextTransit;

                  const sameStationTransfer =
                    isConnectingTransitPair &&
                    rawMilesBetween !== null &&
                    rawMilesBetween <= 0.25;

                  const transferLabel =
                    sameStationTransfer &&
                    scheduledGapMins !== null &&
                    scheduledGapMins >= 1 &&
                    scheduledGapMins <= 240
                      ? `${formatGapMinutes(scheduledGapMins)} transfer`
                      : null;

                  const showConnector =
                    !sameStationTransfer &&
                    Boolean(nextEntry) &&
                    nextEntry.kind === 'primary' &&
                    nextEntry.item.category !== 'flight' &&
                    nextEntry.item.category !== 'car' &&
                    !(
                      kind === 'primary' &&
                      timing.dayDelta !== 0 &&
                      item.category === 'flight'
                    ) &&
                    Boolean(fromPoint) &&
                    Boolean(toPoint);

                  const rawTravelEst =
                    showConnector && fromPoint && toPoint
                      ? estimateTravelBetween(fromPoint, toPoint)
                      : null;

                  // Never suggest driving a car between train/bus stations (or to/from a station when traveling by transit)
                  const connectorInfo: {
                    mode: 'walk' | 'drive' | 'transit';
                    icon: 'walk' | 'drive' | 'train' | 'bus';
                    label: string;
                  } | null = (() => {
                    if (!rawTravelEst) return null;

                    if (rawTravelEst.mode === 'walk') {
                      return {
                        mode: 'walk',
                        icon: 'walk',
                        label: `~${rawTravelEst.durationLabel} walk · ${rawTravelEst.distanceLabel}`,
                      };
                    }

                    const involvesRailOrBus = isCurrentTransit || isNextTransit;
                    if (involvesRailOrBus && (!dayHasCar || (isCurrentTransit && isNextTransit))) {
                      const useBusIcon =
                        (item.category === 'bus' && nextEntry?.item.category === 'bus') ||
                        (!isCurrentTransit && nextEntry?.item.category === 'bus');
                      const useScheduled =
                        isCurrentTransit &&
                        isNextTransit &&
                        scheduledGapMins !== null &&
                        scheduledGapMins >= 5 &&
                        scheduledGapMins <= 720;
                      return {
                        mode: 'transit',
                        icon: useBusIcon ? 'bus' : 'train',
                        label: useScheduled
                          ? `${formatGapMinutes(scheduledGapMins)} transit · ${rawTravelEst.distanceLabel}`
                          : `Transit · ${rawTravelEst.distanceLabel}`,
                      };
                    }

                    return {
                      mode: 'drive',
                      icon: 'drive',
                      label: `~${rawTravelEst.durationLabel} drive · ${rawTravelEst.distanceLabel}`,
                    };
                  })();

                  const depCompact = formatDayHeading(item.date).compact;
                  const staySpan =
                    item.endDate && item.endDate > item.date
                      ? getDaySpan(item.date, item.endDate)
                      : 0;

                  const glyphRoleLabel = isArrival
                    ? 'Arrives'
                    : isMultiDayStayPrimary
                      ? 'Check-in'
                      : isCheckout
                        ? 'Check-out'
                        : isMultiDayRentalPrimary
                          ? 'Pick-up'
                          : isDropoff
                            ? 'Drop-off'
                            : null;

                  const subtitleText = isArrival
                    ? [item.subtitle, `Departed ${depCompact}`]
                        .filter(Boolean)
                        .join(' · ')
                    : isMultiDayStayPrimary
                      ? [
                          staySpan > 0
                            ? `${staySpan} ${staySpan === 1 ? 'night' : 'nights'}`
                            : null,
                          item.subtitle,
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : isCheckout
                        ? [item.subtitle, `Checked in ${depCompact}`]
                            .filter(Boolean)
                            .join(' · ')
                        : isMultiDayRentalPrimary
                          ? [
                              staySpan > 0
                                ? `${staySpan} ${staySpan === 1 ? 'day' : 'days'}`
                                : null,
                              item.subtitle &&
                              item.subtitle.toLowerCase() !== item.title.toLowerCase()
                                ? item.subtitle
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : isDropoff
                            ? [
                                item.subtitle &&
                                item.subtitle.toLowerCase() !== item.title.toLowerCase()
                                  ? item.subtitle
                                  : null,
                                `Picked up ${depCompact}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : item.subtitle;

                  const menuOpen = openMenuKey === entry.key;
                  const canDragRow =
                    !readOnly && kind === 'primary' && Boolean(onReorderItem);
                  const isBeingDragged = Boolean(
                    activeDrag &&
                      kind === 'primary' &&
                      activeDrag.item.id === item.id
                  );
                  const isHighlighted = Boolean(
                    highlightedItemId && highlightedItemId === item.id && kind === 'primary'
                  );

                  return (
                    <div
                      key={entry.key}
                      data-agenda-item-id={kind === 'primary' ? item.id : undefined}
                      className={`agenda-step ${menuOpen ? 'menu-open' : ''} ${
                        isBeingDragged ? 'is-dragging-source' : ''
                      } ${isHighlighted ? 'is-pin-highlighted' : ''}`.trim()}
                      onMouseEnter={
                        enablePinHover
                          ? () =>
                              window.dispatchEvent(
                                new CustomEvent('itinerant-pin-hover', {
                                  detail: item.id,
                                })
                              )
                          : undefined
                      }
                      onMouseLeave={
                        enablePinHover
                          ? () =>
                              window.dispatchEvent(
                                new CustomEvent('itinerant-pin-hover', {
                                  detail: null,
                                })
                              )
                          : undefined
                      }
                    >
                      {hasNext && (
                        <span className="agenda-step-spine" aria-hidden="true" />
                      )}
                      {canDragRow && (
                        <button
                          type="button"
                          className="agenda-drag-handle"
                          aria-label={`Reorder ${item.title}`}
                          title="Drag to reorder or move to another day"
                          onPointerDown={(e) => {
                            if (e.button !== 0 || e.pointerType === 'touch') return;
                            e.preventDefault();
                            e.stopPropagation();
                            const stepEl = (e.currentTarget as HTMLElement).closest(
                              '.agenda-step'
                            );
                            const rowEl = stepEl?.querySelector<HTMLElement>(
                              '.agenda-row'
                            );
                            if (rowEl) {
                              startDragSession(item, date, rowEl, e.clientY);
                            }
                          }}
                        >
                          <GripVertical size={15} strokeWidth={2} />
                        </button>
                      )}
                      <div
                        className="agenda-row-menu-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className={`agenda-row-menu-btn ${menuOpen ? 'open' : ''}`.trim()}
                          aria-label={`More actions for ${item.title}`}
                          aria-expanded={menuOpen}
                          aria-haspopup="menu"
                          title="More actions"
                          onClick={() =>
                            setOpenMenuKey((curr) =>
                              curr === entry.key ? null : entry.key
                            )
                          }
                        >
                          <MoreHorizontal size={16} strokeWidth={2} />
                        </button>
                        {menuOpen && (
                          <div className="row-action-menu" role="menu">
                            {moveMenuOpen && onMoveItemToDay ? (
                              <div className="move-day-submenu">
                                <button
                                  type="button"
                                  className="row-action-item move-day-back"
                                  onClick={() => setMoveMenuOpen(false)}
                                >
                                  <ChevronLeft size={14} strokeWidth={2} />
                                  <span>Move to Day</span>
                                </button>
                                <div className="row-action-divider" />
                                <div className="move-day-list">
                                  {tripDates.map((d, dIdx) => {
                                    const isCurrent = d === item.date;
                                    const dHead = formatDayHeading(d);
                                    return (
                                      <button
                                        key={d}
                                        type="button"
                                        className={`row-action-item tabular ${
                                          isCurrent ? 'current' : ''
                                        }`}
                                        disabled={isCurrent}
                                        onClick={() => {
                                          setOpenMenuKey(null);
                                          setMoveMenuOpen(false);
                                          onMoveItemToDay(item.id, d);
                                        }}
                                      >
                                        <span>
                                          Day {dIdx + 1} · {dHead.compact}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : (
                              <>
                                {!readOnly && onEditItem && (
                                  <button
                                    type="button"
                                    className="row-action-item"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      onEditItem(item);
                                    }}
                                  >
                                    <Pencil size={15} strokeWidth={2} />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {!readOnly && onDuplicateItem && (
                                  <button
                                    type="button"
                                    className="row-action-item"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      onDuplicateItem(item);
                                    }}
                                  >
                                    <CopyPlus size={15} strokeWidth={2} />
                                    <span>Duplicate</span>
                                  </button>
                                )}
                                {!readOnly &&
                                  onMoveItemToDay &&
                                  tripDates.length > 1 && (
                                    <button
                                      type="button"
                                      className="row-action-item"
                                      role="menuitem"
                                      onClick={() => setMoveMenuOpen(true)}
                                    >
                                      <ArrowRightLeft size={15} strokeWidth={2} />
                                      <span style={{ flex: 1 }}>Move to Day</span>
                                      <ChevronRight size={13} strokeWidth={1.75} style={{ opacity: 0.6 }} />
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  className="row-action-item"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    downloadItemIcs(item, tripTitle);
                                    onToast?.('Calendar event downloaded (.ics)');
                                  }}
                                >
                                  <CalendarPlus size={15} strokeWidth={2} />
                                  <span>Add to Calendar</span>
                                </button>
                                {routePoint && (
                                  <button
                                    type="button"
                                    className="row-action-item"
                                    role="menuitem"
                                    onClick={(e) => {
                                      setOpenMenuKey(null);
                                      openDirections(routePoint, settings.mapsProvider, e);
                                    }}
                                  >
                                    <Navigation size={15} strokeWidth={2} />
                                    <span>Open in Maps</span>
                                  </button>
                                )}
                                {!readOnly && onDeleteItem && (
                                  <>
                                    <div className="row-action-divider" />
                                    <button
                                      type="button"
                                      className="row-action-item danger"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuKey(null);
                                        onDeleteItem(item.id);
                                      }}
                                    >
                                      <Trash2 size={15} strokeWidth={2} />
                                      <span>Delete</span>
                                    </button>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                      <SwipeableAgendaRow
                        rowKey={entry.key}
                        isOpen={openSwipeKey === entry.key}
                        className={`agenda-row ${
                          isArrival || isCheckout || isDropoff ? 'agenda-row-arrival' : ''
                        }`.trim()}
                        routePoint={routePoint}
                        mapsProvider={settings.mapsProvider}
                        canEdit={!readOnly && Boolean(onEditItem || onDeleteItem)}
                        canDrag={canDragRow}
                        dragItemId={kind === 'primary' ? item.id : undefined}
                        isDragActive={isDraggingAny}
                        onLongPressDragStart={
                          canDragRow
                            ? (clientY, rowEl) =>
                                startDragSession(item, date, rowEl, clientY)
                            : undefined
                        }
                        onSetOpenKey={setOpenSwipeKey}
                        onOpenDetail={() => {
                          if (Date.now() - justDraggedAtRef.current < 260) return;
                          onSelectItem(item);
                        }}
                        onEdit={onEditItem ? () => onEditItem(item) : undefined}
                        onDelete={onDeleteItem ? () => onDeleteItem(item.id) : undefined}
                      >
                        <div className="agenda-time-col tabular">
                          {isArrival ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.endTime, settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Arrives</div>
                            </>
                          ) : isCheckout ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.endTime || '11:00', settings.timeFormat)}
                              </div>
                              <div className="agenda-end-time">Check-out</div>
                            </>
                          ) : isDropoff ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(
                                  item.endTime || item.startTime || '10:00',
                                  settings.timeFormat
                                )}
                              </div>
                              <div className="agenda-end-time">Drop-off</div>
                            </>
                          ) : isMultiDayStayPrimary ? (
                            <>
                              <div className="agenda-start-time">
                                {hasStartTime(item.startTime)
                                  ? formatTime(item.startTime, settings.timeFormat)
                                  : 'Anytime'}
                              </div>
                              <div className="agenda-end-time">Check-in</div>
                            </>
                          ) : isMultiDayRentalPrimary ? (
                            <>
                              <div className="agenda-start-time">
                                {hasStartTime(item.startTime)
                                  ? formatTime(item.startTime, settings.timeFormat)
                                  : 'Anytime'}
                              </div>
                              <div className="agenda-end-time">Pick-up</div>
                            </>
                          ) : hasStartTime(item.startTime) ? (
                            <>
                              <div className="agenda-start-time">
                                {formatTime(item.startTime, settings.timeFormat)}
                              </div>
                              {item.endTime && (
                                <div className="agenda-end-time">
                                  {formatTime(item.endTime, settings.timeFormat)}
                                  {timing.dayDelta !== 0
                                    ? ` ${formatDayDelta(timing.dayDelta)}`
                                    : ''}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="agenda-anytime-label">Anytime</div>
                          )}
                        </div>

                        <div
                          className="agenda-glyph-col"
                          title={glyphRoleLabel ? `${meta.label} · ${glyphRoleLabel}` : meta.label}
                        >
                          <span className="agenda-glyph-node">
                            {isArrival && item.category === 'flight' ? (
                              <PlaneLanding
                                size={16}
                                strokeWidth={2}
                                style={{
                                  color: 'var(--accent-vermilion)',
                                  flexShrink: 0,
                                }}
                                aria-hidden="true"
                              />
                            ) : (
                              <CategoryGlyph category={item.category} size={16} />
                            )}
                          </span>
                        </div>

                        <div className="agenda-body">
                          <div className="agenda-title-line">
                            <h3 className="agenda-item-title">{item.title}</h3>
                            {kind === 'primary' && attachmentCount > 0 && (
                              <button
                                type="button"
                                className="agenda-ticket-chip"
                                title={`Preview ${attachmentCount} attached ${
                                  attachmentCount === 1 ? 'document' : 'documents'
                                }`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onQuickPreviewAttachment) {
                                    onQuickPreviewAttachment(item);
                                  } else {
                                    onSelectItem(item);
                                  }
                                }}
                              >
                                <Paperclip size={13} strokeWidth={1.75} />
                                <span>
                                  {attachmentCount === 1
                                    ? 'Ticket'
                                    : `${attachmentCount} docs`}
                                </span>
                              </button>
                            )}
                          </div>

                          {subtitleText && (
                            <div className="agenda-subtitle">{subtitleText}</div>
                          )}

                          {routePoint && (
                            <a
                              href={getDirectionsUrl(routePoint, settings.mapsProvider)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="address-link"
                              title="Open in Maps"
                              onClick={(e) =>
                                openDirections(routePoint, settings.mapsProvider, e)
                              }
                            >
                              <span className="address-text">{shortLocationLabel}</span>
                              <ArrowUpRight size={13} strokeWidth={1.75} style={{ flexShrink: 0 }} />
                            </a>
                          )}
                        </div>
                      </SwipeableAgendaRow>

                      {transferLabel && (
                        <div className="travel-connector">
                          <span className="travel-connector-static tabular">
                            {transferLabel}
                          </span>
                        </div>
                      )}

                      {connectorInfo && fromPoint && toPoint && (
                        <div className="travel-connector">
                          <a
                            href={getRouteBetweenUrl(
                              fromPoint,
                              toPoint,
                              connectorInfo.mode,
                              settings.mapsProvider
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="travel-connector-link tabular"
                            title={
                              connectorInfo.mode === 'transit'
                                ? 'Open transit directions in Maps'
                                : 'Open directions between stops'
                            }
                            onClick={(e) =>
                              openRouteBetween(
                                fromPoint,
                                toPoint,
                                connectorInfo.mode,
                                settings.mapsProvider,
                                e
                              )
                            }
                          >
                            {connectorInfo.icon === 'walk' ? (
                              <Footprints size={16} strokeWidth={2} />
                            ) : connectorInfo.icon === 'train' ? (
                              <TrainFront size={16} strokeWidth={2} />
                            ) : connectorInfo.icon === 'bus' ? (
                              <Bus size={16} strokeWidth={2} />
                            ) : (
                              <Car size={16} strokeWidth={2} />
                            )}
                            <span className="travel-connector-text">
                              {connectorInfo.label}
                            </span>
                            <ArrowUpRight size={13} strokeWidth={1.75} />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {/* Live Drop Indicator Line */}
      {activeDrag && activeDrag.indicatorTop !== null && (
        <div
          className="agenda-drop-indicator"
          style={{
            top: activeDrag.indicatorTop,
            left: activeDrag.indicatorLeft,
            width: activeDrag.indicatorWidth,
          }}
          aria-hidden="true"
        />
      )}

      {/* Elevated Floating Drag Ghost */}
      {activeDrag && (() => {
        const targetDayNum = tripDates.indexOf(activeDrag.targetDate) + 1;
        const targetHead = formatDayHeading(activeDrag.targetDate);
        const movingAcrossDays = activeDrag.targetDate !== activeDrag.sourceDate;
        return (
          <div
            className="agenda-drag-ghost"
            style={{
              left: activeDrag.rowLeft,
              width: activeDrag.rowWidth,
              top: activeDrag.pointerY - activeDrag.offsetY,
            }}
            aria-hidden="true"
          >
            <div className="agenda-drag-ghost-time tabular">
              {hasStartTime(activeDrag.item.startTime)
                ? formatTime(activeDrag.item.startTime, settings.timeFormat)
                : 'Anytime'}
            </div>
            <CategoryGlyph category={activeDrag.item.category} size={16} />
            <div className="agenda-drag-ghost-title">{activeDrag.item.title}</div>
            {movingAcrossDays && targetDayNum > 0 && (
              <span className="agenda-drag-day-badge tabular">
                → Day {targetDayNum} · {targetHead.compact}
              </span>
            )}
          </div>
        );
      })()}
    </div>
  );
});
