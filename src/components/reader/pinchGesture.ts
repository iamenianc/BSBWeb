export type PinchMenuAction = 'BOOKS' | 'DISPLAY';

const MIN_START_DIST_PX = 16;
const MIN_DELTA_PX = 28;
const STRONG_DELTA_PX = 48;
const ZOOM_OUT_RATIO = 0.8;
const ZOOM_IN_RATIO = 1.24;
const SAFARI_ZOOM_OUT_SCALE = 0.84;
const SAFARI_ZOOM_IN_SCALE = 1.18;

/**
 * Classifies a two-finger touch pinch from its starting and current finger separation.
 * - Zoom-out motion (fingers moving closer together) -> 'BOOKS'
 * - Zoom-in motion (fingers spreading apart) -> 'DISPLAY'
 */
export function classifyPinchDistance(
  startDist: number,
  currentDist: number,
): PinchMenuAction | null {
  if (!Number.isFinite(startDist) || !Number.isFinite(currentDist)) return null;
  if (startDist < MIN_START_DIST_PX || currentDist < 0) return null;

  const delta = currentDist - startDist;
  const ratio = currentDist / startDist;

  if (delta <= -STRONG_DELTA_PX || (delta <= -MIN_DELTA_PX && ratio <= ZOOM_OUT_RATIO)) {
    return 'BOOKS';
  }
  if (delta >= STRONG_DELTA_PX || (delta >= MIN_DELTA_PX && ratio >= ZOOM_IN_RATIO)) {
    return 'DISPLAY';
  }
  return null;
}

/**
 * Classifies an iOS Safari GestureEvent scale value as a fallback signal.
 * - scale < 1 (zoom-out motion) -> 'BOOKS'
 * - scale > 1 (zoom-in motion) -> 'DISPLAY'
 */
export function classifyGestureScale(scale: number): PinchMenuAction | null {
  if (!Number.isFinite(scale) || scale <= 0) return null;
  if (scale <= SAFARI_ZOOM_OUT_SCALE) return 'BOOKS';
  if (scale >= SAFARI_ZOOM_IN_SCALE) return 'DISPLAY';
  return null;
}
