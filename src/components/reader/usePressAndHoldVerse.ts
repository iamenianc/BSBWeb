import { type MutableRefObject, type RefObject, useEffect, useRef } from 'react';
import { resolveSegmentTap } from './segmentTap';
import type { WordPos } from './selectionRange';

export interface TapRecord {
  time: number;
  x: number;
  y: number;
  count: number;
}

interface UsePressAndHoldVerseOptions {
  workspaceRef: RefObject<HTMLDivElement | null>;
  lastGestureAtRef: MutableRefObject<number>;
  lastTapRef: MutableRefObject<TapRecord | null>;
  dismissedFloatingAtRef: MutableRefObject<number>;
  onSelectVerse: (bookId: number, chapter: number, verse: number) => void;
  onSelectWordRange: (bookId: number, chapter: number, a: WordPos, b: WordPos) => void;
}

/**
 * Handles press-and-hold whole-verse selection, drag-to-extend word-range selection after the
 * hold, and absorbs the trailing click / contextmenu
 * right after a press-and-hold or outside-tap floating-card dismissal.
 */
export function usePressAndHoldVerse({
  workspaceRef,
  lastGestureAtRef,
  lastTapRef,
  dismissedFloatingAtRef,
  onSelectVerse,
  onSelectWordRange,
}: UsePressAndHoldVerseOptions) {
  const holdTriggeredAtRef = useRef<number>(0);

  // Absorb the click immediately following an outside-tap dismissal or press-and-hold selection
  useEffect(() => {
    const onClickCapture = (e: MouseEvent) => {
      const now = performance.now();
      if (now - holdTriggeredAtRef.current <= 500) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (now - dismissedFloatingAtRef.current > 400) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.top-bar, .reader-bottom-dock, button, a, input, textarea, dialog')) {
        return;
      }
      e.stopPropagation();
    };
    const onContextMenuCapture = (e: MouseEvent) => {
      if (performance.now() - holdTriggeredAtRef.current <= 600) {
        e.preventDefault();
      }
    };
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('contextmenu', onContextMenuCapture, true);
    return () => {
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('contextmenu', onContextMenuCapture, true);
    };
  }, [dismissedFloatingAtRef]);

  // Press-and-hold on scripture text selects the entire verse
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;

    const HOLD_MS = 450;
    const MOVE_TOLERANCE_PX = 10;

    let timerId: number | null = null;
    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;

    // Drag-to-extend state, active after a hold fires and until the finger lifts.
    let drag: {
      pointerId: number;
      bookId: number;
      chapter: number;
      anchor: WordPos;
      rangeMode: boolean;
    } | null = null;

    const cancelHold = () => {
      if (timerId != null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      activePointerId = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) {
        cancelHold();
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          '.top-bar, .reader-bottom-dock, .floating-card, .verse-marker, .right-gutter-stack, .inline-margin-note, dialog, button, a, input, textarea',
        )
      ) {
        return;
      }

      const blockEl = target.closest<HTMLElement>('.scripture-block');
      if (!blockEl) return;

      const resolved = resolveSegmentTap(blockEl, target, e.clientX, e.clientY);
      if (!resolved) return;

      cancelHold();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      const pointerType = e.pointerType;

      timerId = window.setTimeout(() => {
        timerId = null;
        activePointerId = null;
        const now = performance.now();
        holdTriggeredAtRef.current = now;
        lastGestureAtRef.current = now;
        lastTapRef.current = null;
        window.getSelection()?.removeAllRanges();
        if (pointerType === 'touch' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(12);
          } catch {
            // ignore unsupported haptics
          }
        }
        onSelectVerse(resolved.bookId, resolved.chapter, resolved.verse);
        drag = {
          pointerId: e.pointerId,
          bookId: resolved.bookId,
          chapter: resolved.chapter,
          anchor: { verse: resolved.verse, word: resolved.wordIdx },
          rangeMode: false,
        };
      }, HOLD_MS);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointerId) {
        if (!drag.rangeMode && Math.hypot(e.clientX - startX, e.clientY - startY) <= MOVE_TOLERANCE_PX) {
          return;
        }
        const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const blockEl = el?.closest<HTMLElement>('.scripture-block');
        if (!el || !blockEl) return;
        const hit = resolveSegmentTap(blockEl, el, e.clientX, e.clientY);
        if (!hit || hit.bookId !== drag.bookId || hit.chapter !== drag.chapter) return;
        drag.rangeMode = true;
        const now = performance.now();
        holdTriggeredAtRef.current = now;
        lastGestureAtRef.current = now;
        window.getSelection()?.removeAllRanges();
        onSelectWordRange(drag.bookId, drag.chapter, drag.anchor, { verse: hit.verse, word: hit.wordIdx });
        return;
      }
      if (timerId == null || e.pointerId !== activePointerId) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_TOLERANCE_PX) {
        cancelHold();
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointerId) {
        if (drag.rangeMode) {
          const now = performance.now();
          holdTriggeredAtRef.current = now;
          lastGestureAtRef.current = now;
        }
        drag = null;
      }
      if (e.pointerId === activePointerId) {
        cancelHold();
      }
    };

    // Once a hold has fired, stop the page from scrolling while the finger drags a selection.
    const onTouchMove = (e: TouchEvent) => {
      if (drag && e.cancelable) e.preventDefault();
    };

    ws.addEventListener('touchmove', onTouchMove, { passive: false });
    ws.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    ws.addEventListener('scroll', cancelHold, { capture: true, passive: true });

    return () => {
      cancelHold();
      drag = null;
      ws.removeEventListener('touchmove', onTouchMove);
      ws.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      ws.removeEventListener('scroll', cancelHold, true);
    };
  }, [workspaceRef, lastGestureAtRef, lastTapRef, onSelectVerse, onSelectWordRange]);
}
