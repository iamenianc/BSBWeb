import type { CSSProperties } from 'react';
import { DEFAULT_SETTINGS, MAX_FONT_SIZE_SP, MIN_FONT_SIZE_SP } from '../../data/models';

const BASE_FONT_SIZE_SP = DEFAULT_SETTINGS.fontSizeSp; // 19
const MIN_UI_SCALE = 0.76;
const MAX_UI_SCALE = 1.85;
const MIN_READING_SCALE = 0.72;
const MAX_READING_SCALE = 2.35;
const MIN_READING_LINE_HEIGHT = 1.35;
const MAX_READING_LINE_HEIGHT = 2.0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export interface HomeTypographyScale {
  uiScale: number;
  readingScale: number;
  readingLineHeight: number;
}

/**
 * Maps the user's reader type size (11–64 sp, default 19) and line height
 * to balanced scale factors for the Home page so both UI chrome/index items
 * and Scripture excerpts respond consistently to typography preferences.
 */
export function computeHomeTypographyScale(
  fontSizeSp: number,
  lineHeightMultiplier: number,
): HomeTypographyScale {
  const safeSp = Number.isFinite(fontSizeSp)
    ? clamp(fontSizeSp, MIN_FONT_SIZE_SP, MAX_FONT_SIZE_SP)
    : BASE_FONT_SIZE_SP;
  const rawRatio = safeSp / BASE_FONT_SIZE_SP;

  const uiDelta = rawRatio - 1;
  const uiScale = clamp(1 + uiDelta * (uiDelta >= 0 ? 0.6 : 0.55), MIN_UI_SCALE, MAX_UI_SCALE);

  const readingDelta = rawRatio - 1;
  const readingScale = clamp(
    1 + readingDelta * 0.85,
    MIN_READING_SCALE,
    MAX_READING_SCALE,
  );

  const safeLh = Number.isFinite(lineHeightMultiplier)
    ? lineHeightMultiplier
    : DEFAULT_SETTINGS.lineHeightMultiplier;
  const readingLineHeight = clamp(safeLh, MIN_READING_LINE_HEIGHT, MAX_READING_LINE_HEIGHT);

  return {
    uiScale: round3(uiScale),
    readingScale: round3(readingScale),
    readingLineHeight: round3(readingLineHeight),
  };
}

export function buildHomeTypographyStyle(
  fontSizeSp: number,
  lineHeightMultiplier: number,
): CSSProperties {
  const { uiScale, readingScale, readingLineHeight } = computeHomeTypographyScale(
    fontSizeSp,
    lineHeightMultiplier,
  );
  return {
    '--bsb-home-scale': String(uiScale),
    '--bsb-home-reading-scale': String(readingScale),
    '--bsb-home-reading-line-height': String(readingLineHeight),
  } as CSSProperties;
}
