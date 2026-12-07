import { type MutableRefObject, type RefObject, useEffect, useRef } from 'react';
import {
  type PinchMenuAction,
  classifyGestureScale,
  classifyPinchDistance,
} from './pinchGesture';

interface SafariGestureEvent extends Event {
  scale: number;
}

interface UsePinchMenuGestureOptions {
  targetRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  lastGestureAtRef: MutableRefObject<number>;
  onOpenBooks: () => void;
  onOpenDisplay: () => void;
}

const PINCH_COOLDOWN_MS = 450;

function touchDistance(t0: Touch, t1: Touch): number {
  return Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
}

/**
 * Reliable two-finger pinch gesture recognizer for phones (both Paginated and Scroll modes):
 * - Zoom-out motion (fingers moving closer together) -> opens Books selection menu
 * - Zoom-in motion (fingers spreading apart) -> opens Display settings
 *
 * Keeps a persistent non-passive touch listener on the reader container (preventing default
 * ONLY when 2+ fingers are down) plus iOS Safari GestureEvent guards so mobile browsers
 * do not hijack the pinch before it registers.
 */
export function usePinchMenuGesture({
  targetRef,
  enabled,
  lastGestureAtRef,
  onOpenBooks,
  onOpenDisplay,
}: UsePinchMenuGestureOptions): void {
  const onOpenBooksRef = useRef(onOpenBooks);
  const onOpenDisplayRef = useRef(onOpenDisplay);
  onOpenBooksRef.current = onOpenBooks;
  onOpenDisplayRef.current = onOpenDisplay;

  useEffect(() => {
    if (!enabled) return;
    const el = targetRef.current;
    if (!el) return;

    let startDist: number | null = null;
    let hadTwoFingers = false;
    let firedThisGesture = false;
    let lastFiredAt = 0;

    const hasOpenModal = () => Boolean(document.querySelector('dialog[open]'));

    const fireAction = (action: PinchMenuAction) => {
      if (firedThisGesture || hasOpenModal()) return;
      const now = performance.now();
      if (now - lastFiredAt < PINCH_COOLDOWN_MS) return;
      firedThisGesture = true;
      lastFiredAt = now;
      lastGestureAtRef.current = now;
      if (action === 'BOOKS') {
        onOpenBooksRef.current();
      } else {
        onOpenDisplayRef.current();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (hasOpenModal()) return;
      if (e.touches.length === 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        if (!t0 || !t1) return;
        if (e.cancelable) e.preventDefault();
        startDist = touchDistance(t0, t1);
        hadTwoFingers = true;
        firedThisGesture = false;
        lastGestureAtRef.current = performance.now();
      } else if (e.touches.length > 2) {
        startDist = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length < 2) return;
      if (hasOpenModal()) return;
      if (e.cancelable) e.preventDefault();
      if (e.touches.length !== 2) return;

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (!t0 || !t1) return;

      const dist = touchDistance(t0, t1);
      if (startDist == null) {
        startDist = dist;
        hadTwoFingers = true;
        firedThisGesture = false;
        return;
      }
      if (firedThisGesture) return;

      const action = classifyPinchDistance(startDist, dist);
      if (action) {
        fireAction(action);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (hadTwoFingers && e.touches.length < 2) {
        lastGestureAtRef.current = performance.now();
        startDist = null;
      }
      if (e.touches.length === 0) {
        startDist = null;
        hadTwoFingers = false;
        firedThisGesture = false;
      }
    };

    const onGestureStart = (e: Event) => {
      if (hasOpenModal()) return;
      if (e.cancelable) e.preventDefault();
      hadTwoFingers = true;
      firedThisGesture = false;
      lastGestureAtRef.current = performance.now();
    };

    const onGestureChange = (e: Event) => {
      if (hasOpenModal()) return;
      if (e.cancelable) e.preventDefault();
      if (firedThisGesture) return;
      const scale = (e as SafariGestureEvent).scale;
      const action = classifyGestureScale(scale);
      if (action) {
        fireAction(action);
      }
    };

    const onGestureEnd = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      if (hadTwoFingers) {
        lastGestureAtRef.current = performance.now();
      }
      startDist = null;
      hadTwoFingers = false;
      firedThisGesture = false;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [enabled, targetRef, lastGestureAtRef]);
}
