import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, themePresetOverrides, type ReadingTheme } from './models';

const ALL_THEMES: ReadingTheme[] = [
  'WARM_CREAM',
  'MUTED_STONE',
  'SAGE_GREEN',
  'SOFT_CHARCOAL',
  'DARK_BLUE',
  'AMOLED_DARK',
  'HIGH_CONTRAST_LIGHT',
  'HIGH_CONTRAST_DARK',
  'TERMINAL_GREEN',
];

describe('DEFAULT_SETTINGS', () => {
  it('defaults to continuous scroll with verse numbers on and animations off', () => {
    expect(DEFAULT_SETTINGS.readingMode).toBe('SCROLL');
    expect(DEFAULT_SETTINGS.showVerseNumbers).toBe(true);
    expect(DEFAULT_SETTINGS.pageTurnAnimations).toBe(false);
  });
});

describe('themePresetOverrides', () => {
  it.each(ALL_THEMES.filter((t) => t !== 'TERMINAL_GREEN'))(
    '%s applies the standard reading bundle',
    (theme) => {
      expect(themePresetOverrides(theme)).toEqual({
        readingMode: 'SCROLL',
        showVerseNumbers: true,
        pageTurnAnimations: false,
      });
    },
  );

  it('terminal theme switches to paginated typewriter without verse numbers', () => {
    expect(themePresetOverrides('TERMINAL_GREEN')).toEqual({
      readingMode: 'PAGINATED',
      showVerseNumbers: false,
      pageTurnAnimations: true,
      pageAnimationStyle: 'TERMINAL',
    });
  });

  it('returns a fresh object each call so callers can spread safely', () => {
    const a = themePresetOverrides('DARK_BLUE');
    const b = themePresetOverrides('DARK_BLUE');
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });
});