import { describe, expect, it } from 'vitest';
import {
  formatArchiveAsMarkdown,
  isLikelyArchivePayload,
  normalizeArchive,
  sanitizeLastRead,
} from './archiveNormalizer';
import { DEFAULT_ARCHIVE, DEFAULT_SETTINGS } from './models';

describe('archiveNormalizer', () => {
  it('returns safe defaults for null or corrupted archive payloads', () => {
    const normalized = normalizeArchive(null);
    expect(normalized.version).toBe(DEFAULT_ARCHIVE.version);
    expect(normalized.settings).toEqual(DEFAULT_SETTINGS);
    expect(normalized.highlights).toEqual([]);
    expect(normalized.notes).toEqual([]);
    expect(normalized.bookmarks).toEqual([]);
  });

  it('clamps numeric settings and sanitizes invalid enums', () => {
    const normalized = normalizeArchive({
      settings: {
        fontSizeSp: 999,
        lineHeightMultiplier: 0.2,
        theme: 'NON_EXISTENT_THEME',
        readingMode: 'INVALID_MODE',
        lastRead: {
          bookId: -5,
          chapterNumber: -3,
          verseNumber: 0,
          scrollRatio: 4.5,
        },
      },
    });
    expect(normalized.settings.fontSizeSp).toBe(64);
    expect(normalized.settings.lineHeightMultiplier).toBe(1.15);
    expect(normalized.settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(normalized.settings.readingMode).toBe(DEFAULT_SETTINGS.readingMode);
    expect(normalized.settings.lastRead.bookId).toBe(1);
    expect(normalized.settings.lastRead.chapterNumber).toBe(1);
    expect(normalized.settings.lastRead.verseNumber).toBe(1);
    expect(normalized.settings.lastRead.scrollRatio).toBe(1);
  });

  it('preserves valid serif and sans-serif font choices and falls back on unknown fonts', () => {
    expect(
      normalizeArchive({ settings: { fontChoice: 'SYSTEM_SANS' } }).settings.fontChoice,
    ).toBe('SYSTEM_SANS');
    expect(
      normalizeArchive({ settings: { fontChoice: 'HUMANIST_SANS' } }).settings.fontChoice,
    ).toBe('HUMANIST_SANS');
    expect(
      normalizeArchive({ settings: { fontChoice: 'GEOMETRIC_SANS' } }).settings.fontChoice,
    ).toBe('GEOMETRIC_SANS');
    expect(
      normalizeArchive({
        settings: {
          fontChoice: 'TERMINAL_MONO',
          theme: 'TERMINAL_GREEN',
          terminalTypingSpeed: 25,
        },
      }).settings,
    ).toMatchObject({
      fontChoice: 'TERMINAL_MONO',
      theme: 'TERMINAL_GREEN',
      terminalTypingSpeed: 25,
    });
    expect(
      normalizeArchive({ settings: { terminalTypingSpeed: 999 } }).settings.terminalTypingSpeed,
    ).toBe(100);
    expect(
      normalizeArchive({ settings: { terminalTypingSpeed: -5 } }).settings.terminalTypingSpeed,
    ).toBe(1);
    expect(
      normalizeArchive({ settings: { pageAnimationStyle: 'BOOK', wordFadeSpeed: 40 } }).settings,
    ).toMatchObject({
      pageAnimationStyle: 'BOOK',
      wordFadeSpeed: 40,
    });
    expect(
      normalizeArchive({ settings: { pageAnimationStyle: 'UNKNOWN' } }).settings.pageAnimationStyle,
    ).toBe('WORD_FADE');
    expect(
      normalizeArchive({ settings: { wordFadeSpeed: 200 } }).settings.wordFadeSpeed,
    ).toBe(100);
    expect(
      normalizeArchive({ settings: { wordFadeSpeed: 0 } }).settings.wordFadeSpeed,
    ).toBe(1);
    expect(
      normalizeArchive({ settings: { fontChoice: 'UNKNOWN_FONT' } }).settings.fontChoice,
    ).toBe(DEFAULT_SETTINGS.fontChoice);
  });

  it('sanitizes standalone lastRead positions', () => {
    const pos = sanitizeLastRead({
      bookId: 43,
      chapterNumber: 3,
      verseNumber: 16,
      spreadIndex: -2,
      scrollRatio: 0.42,
    });
    expect(pos.bookId).toBe(43);
    expect(pos.chapterNumber).toBe(3);
    expect(pos.verseNumber).toBe(16);
    expect(pos.spreadIndex).toBe(0);
    expect(pos.scrollRatio).toBeCloseTo(0.42);
  });

  it('detects likely archive payloads accurately', () => {
    expect(isLikelyArchivePayload(DEFAULT_ARCHIVE)).toBe(true);
    expect(isLikelyArchivePayload({ highlights: [] })).toBe(true);
    expect(isLikelyArchivePayload({ unrelated: 123 })).toBe(false);
    expect(isLikelyArchivePayload('string')).toBe(false);
  });

  it('exports notes and highlights to Markdown cleanly', () => {
    const md = formatArchiveAsMarkdown({
      ...DEFAULT_ARCHIVE,
      highlights: [
        {
          id: 1,
          verseId: 43003016,
          bookId: 43,
          bookName: 'John',
          chapterNumber: 3,
          verseNumber: 16,
          endVerse: 16,
          startWordIdx: 0,
          endWordIdx: 4,
          colorKey: 'OCHRE',
          styleKey: 'WASH',
          snippet: 'For God so loved the',
          createdAt: 1700000000000,
        },
      ],
      notes: [
        {
          verseId: 43003016,
          bookId: 43,
          bookName: 'John',
          chapterNumber: 3,
          verseNumber: 16,
          body: 'Core gospel summary.',
          updatedAt: 1700000000000,
        },
      ],
    });
    expect(md).toContain('John 3:16');
    expect(md).toContain('Core gospel summary.');
    expect(md).toContain('For God so loved the');
  });
});
