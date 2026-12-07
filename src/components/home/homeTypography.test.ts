import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/models';
import { buildHomeTypographyStyle, computeHomeTypographyScale } from './homeTypography';

describe('computeHomeTypographyScale', () => {
  it('returns 1.0 scales at the default 19 sp type size', () => {
    const scale = computeHomeTypographyScale(
      DEFAULT_SETTINGS.fontSizeSp,
      DEFAULT_SETTINGS.lineHeightMultiplier,
    );
    expect(scale.uiScale).toBe(1);
    expect(scale.readingScale).toBe(1);
    expect(scale.readingLineHeight).toBe(DEFAULT_SETTINGS.lineHeightMultiplier);
  });

  it('scales down gracefully at the minimum 11 sp type size', () => {
    const scale = computeHomeTypographyScale(11, 1.2);
    expect(scale.uiScale).toBeGreaterThanOrEqual(0.76);
    expect(scale.uiScale).toBeLessThan(0.85);
    expect(scale.readingScale).toBeGreaterThanOrEqual(0.72);
    expect(scale.readingScale).toBeLessThan(0.8);
    expect(scale.readingLineHeight).toBe(1.35);
  });

  it('scales up significantly at large-print and maximum 64 sp type sizes', () => {
    const largePrint = computeHomeTypographyScale(24, 1.7);
    const maxPrint = computeHomeTypographyScale(64, 2.25);

    expect(largePrint.uiScale).toBeGreaterThan(1.1);
    expect(largePrint.readingScale).toBeGreaterThan(1.2);

    expect(maxPrint.uiScale).toBe(1.85);
    expect(maxPrint.readingScale).toBe(2.35);
    expect(maxPrint.readingLineHeight).toBe(2);
  });

  it('is strictly monotonic across the supported 11..64 sp range', () => {
    let prev = computeHomeTypographyScale(11, 1.62);
    for (let sp = 12; sp <= 64; sp++) {
      const next = computeHomeTypographyScale(sp, 1.62);
      expect(next.uiScale).toBeGreaterThanOrEqual(prev.uiScale);
      expect(next.readingScale).toBeGreaterThanOrEqual(prev.readingScale);
      prev = next;
    }
  });

  it('produces CSS custom properties for inline style application', () => {
    const style = buildHomeTypographyStyle(24, 1.75) as Record<string, string>;
    expect(style['--bsb-home-scale']).toBeDefined();
    expect(style['--bsb-home-reading-scale']).toBeDefined();
    expect(style['--bsb-home-reading-line-height']).toBe('1.75');
  });
});
