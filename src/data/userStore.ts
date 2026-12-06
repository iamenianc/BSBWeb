import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type BookmarkItem,
  type CanonOrder,
  type ChapterNumeralStyle,
  type CopyFormat,
  DEFAULT_ARCHIVE,
  DEFAULT_SETTINGS,
  type FontChoice,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type LastReadPosition,
  type MarginNoteItem,
  type NavigationHistoryItem,
  type ReaderSettings,
  type ReadingHistoryItem,
  type ReadingTheme,
  type WebUserArchive,
  verseIdOf,
} from './models';

import {
  readArchiveFromIdb,
  requestPersistentStorage,
  writeArchiveToIdb,
} from './idbArchive';
import { ARCHIVE_STORAGE_KEY, POSITION_STORAGE_KEY } from './storageKeys';

const STORAGE_KEY = ARCHIVE_STORAGE_KEY;

const VALID_THEMES = new Set<ReadingTheme>([
  'WARM_CREAM',
  'MUTED_STONE',
  'SAGE_GREEN',
  'SOFT_CHARCOAL',
  'DARK_BLUE',
  'AMOLED_DARK',
  'HIGH_CONTRAST_LIGHT',
  'HIGH_CONTRAST_DARK',
]);

const VALID_FONTS = new Set<FontChoice>([
  'LITERATA',
  'EB_GARAMOND',
  'SOURCE_SERIF_4',
  'SPECTRAL',
  'ALEGREYA',
  'ATKINSON_HYPERLEGIBLE',
]);

const VALID_CANONS = new Set<CanonOrder>(['PROTESTANT', 'TANAKH']);
const VALID_COPY_FORMATS = new Set<CopyFormat>([
  'WITH_CITATION',
  'PLAIN_PROSE',
  'WITH_VERSE_NUMBERS',
]);
const VALID_CHAPTER_STYLES = new Set<ChapterNumeralStyle>(['MARGIN', 'DROP']);
const VALID_HL_COLORS = new Set<HighlightColorKey>(['OCHRE', 'SAGE', 'SLATE', 'ROSE']);
const VALID_HL_STYLES = new Set<HighlightStyleKey>(['WASH', 'UNDERLINE', 'LEFT_BAR']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number, decimals = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return decimals > 0 ? Number(clamped.toFixed(decimals)) : Math.round(clamped);
}

function asPositiveInt(value: unknown, fallback = 1): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.floor(value)
    : fallback;
}

function pickEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
  return typeof value === 'string' && allowed.has(value as T) ? (value as T) : fallback;
}

function sanitizeHighlights(raw: unknown): HighlightItem[] {
  if (!Array.isArray(raw)) return [];
  const out: HighlightItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bookId = asPositiveInt(item.bookId, 0);
    const chapterNumber = asPositiveInt(item.chapterNumber, 0);
    const verseNumber = asPositiveInt(item.verseNumber, 0);
    if (!bookId || !chapterNumber || !verseNumber || typeof item.bookName !== 'string') continue;
    const endVerse = Math.max(verseNumber, asPositiveInt(item.endVerse, verseNumber));
    const startWordIdx = clampNumber(item.startWordIdx, 0, 100_000, 0);
    const endWordIdx = clampNumber(item.endWordIdx, startWordIdx, 100_000, startWordIdx);
    out.push({
      id: typeof item.id === 'number' && Number.isFinite(item.id) ? item.id : Date.now() + out.length,
      verseId:
        typeof item.verseId === 'number' && Number.isFinite(item.verseId)
          ? item.verseId
          : verseIdOf(bookId, chapterNumber, verseNumber),
      bookId,
      bookName: item.bookName,
      chapterNumber,
      verseNumber,
      endVerse,
      startWordIdx,
      endWordIdx,
      colorKey: pickEnum(item.colorKey, VALID_HL_COLORS, 'OCHRE'),
      styleKey: pickEnum(item.styleKey, VALID_HL_STYLES, 'WASH'),
      snippet: typeof item.snippet === 'string' ? item.snippet.slice(0, 260) : '',
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeNotes(raw: unknown): MarginNoteItem[] {
  if (!Array.isArray(raw)) return [];
  const out: MarginNoteItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bookId = asPositiveInt(item.bookId, 0);
    const chapterNumber = asPositiveInt(item.chapterNumber, 0);
    const verseNumber = asPositiveInt(item.verseNumber, 0);
    if (
      !bookId ||
      !chapterNumber ||
      !verseNumber ||
      typeof item.bookName !== 'string' ||
      typeof item.body !== 'string' ||
      !item.body.trim()
    ) {
      continue;
    }
    out.push({
      verseId:
        typeof item.verseId === 'number' && Number.isFinite(item.verseId)
          ? item.verseId
          : verseIdOf(bookId, chapterNumber, verseNumber),
      bookId,
      bookName: item.bookName,
      chapterNumber,
      verseNumber,
      body: item.body.trim(),
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeBookmarks(raw: unknown): BookmarkItem[] {
  if (!Array.isArray(raw)) return [];
  const out: BookmarkItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bookId = asPositiveInt(item.bookId, 0);
    const chapterNumber = asPositiveInt(item.chapterNumber, 0);
    const verseNumber = asPositiveInt(item.verseNumber, 0);
    if (!bookId || !chapterNumber || !verseNumber || typeof item.bookName !== 'string') continue;
    out.push({
      verseId:
        typeof item.verseId === 'number' && Number.isFinite(item.verseId)
          ? item.verseId
          : verseIdOf(bookId, chapterNumber, verseNumber),
      bookId,
      bookName: item.bookName,
      chapterNumber,
      verseNumber,
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label
          : `${item.bookName} ${chapterNumber}:${verseNumber}`,
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeHistory(raw: unknown): ReadingHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ReadingHistoryItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bookId = asPositiveInt(item.bookId, 0);
    const chapterNumber = asPositiveInt(item.chapterNumber, 0);
    if (!bookId || !chapterNumber || typeof item.bookName !== 'string') continue;
    out.push({
      bookId,
      bookName: item.bookName,
      chapterNumber,
      verseNumber: asPositiveInt(item.verseNumber, 1),
      visitedAt:
        typeof item.visitedAt === 'number' && Number.isFinite(item.visitedAt)
          ? item.visitedAt
          : Date.now(),
    });
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizeJumpHistory(raw: unknown): NavigationHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: NavigationHistoryItem[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bookId = asPositiveInt(item.bookId, 0);
    const chapterNumber = asPositiveInt(item.chapterNumber, 0);
    const verseNumber = asPositiveInt(item.verseNumber, 1);
    if (
      !bookId ||
      !chapterNumber ||
      typeof item.bookShortName !== 'string' ||
      typeof item.label !== 'string' ||
      !item.label.trim()
    ) {
      continue;
    }
    out.push({
      bookId,
      bookShortName: item.bookShortName,
      chapterNumber,
      verseNumber,
      label: item.label.trim(),
    });
    if (out.length >= 25) break;
  }
  return out;
}

function sanitizeVisitedMap(raw: unknown): Record<number, number[]> {
  if (!isRecord(raw)) return {};
  const out: Record<number, number[]> = {};
  for (const [k, v] of Object.entries(raw)) {
    const bookId = Number(k);
    if (!Number.isInteger(bookId) || bookId < 1 || !Array.isArray(v)) continue;
    const chapters = Array.from(
      new Set(v.filter((ch): ch is number => typeof ch === 'number' && Number.isInteger(ch) && ch >= 1)),
    );
    if (chapters.length > 0) out[bookId] = chapters;
  }
  return out;
}

export function normalizeArchive(raw: unknown): WebUserArchive {
  if (!isRecord(raw)) return DEFAULT_ARCHIVE;
  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const rawLastRead = isRecord(rawSettings.lastRead) ? rawSettings.lastRead : {};

  // Map legacy CODEX mode seamlessly to crisp native PAGINATED mode
  const readingMode =
    rawSettings.readingMode === 'SCROLL'
      ? 'SCROLL'
      : rawSettings.readingMode === 'PAGINATED' || rawSettings.readingMode === 'CODEX'
        ? 'PAGINATED'
        : DEFAULT_SETTINGS.readingMode;

  return {
    version: 3,
    settings: {
      theme: pickEnum(rawSettings.theme, VALID_THEMES, DEFAULT_SETTINGS.theme),
      followSystemTheme:
        typeof rawSettings.followSystemTheme === 'boolean'
          ? rawSettings.followSystemTheme
          : DEFAULT_SETTINGS.followSystemTheme,
      preferredLightTheme: pickEnum(
        rawSettings.preferredLightTheme,
        VALID_THEMES,
        DEFAULT_SETTINGS.preferredLightTheme,
      ),
      preferredDarkTheme: pickEnum(
        rawSettings.preferredDarkTheme,
        VALID_THEMES,
        DEFAULT_SETTINGS.preferredDarkTheme,
      ),
      fontChoice: pickEnum(rawSettings.fontChoice, VALID_FONTS, DEFAULT_SETTINGS.fontChoice),
      fontSizeSp: clampNumber(rawSettings.fontSizeSp, 11, 38, DEFAULT_SETTINGS.fontSizeSp),
      lineHeightMultiplier: clampNumber(
        rawSettings.lineHeightMultiplier,
        1.15,
        2.25,
        DEFAULT_SETTINGS.lineHeightMultiplier,
        2,
      ),
      marginScale: clampNumber(rawSettings.marginScale, 0, 2.25, DEFAULT_SETTINGS.marginScale, 2),
      windowWidthPercent: clampNumber(
        rawSettings.windowWidthPercent,
        40,
        100,
        DEFAULT_SETTINGS.windowWidthPercent,
      ),
      readingMode,
      redLetterEnabled:
        typeof rawSettings.redLetterEnabled === 'boolean'
          ? rawSettings.redLetterEnabled
          : DEFAULT_SETTINGS.redLetterEnabled,
      justifyText:
        typeof rawSettings.justifyText === 'boolean'
          ? rawSettings.justifyText
          : DEFAULT_SETTINGS.justifyText,
      showVerseNumbers:
        typeof rawSettings.showVerseNumbers === 'boolean'
          ? rawSettings.showVerseNumbers
          : DEFAULT_SETTINGS.showVerseNumbers,
      showSectionHeadings:
        typeof rawSettings.showSectionHeadings === 'boolean'
          ? rawSettings.showSectionHeadings
          : DEFAULT_SETTINGS.showSectionHeadings,
      lastHighlightStyle: pickEnum(
        rawSettings.lastHighlightStyle,
        VALID_HL_STYLES,
        DEFAULT_SETTINGS.lastHighlightStyle,
      ),
      canonOrder: pickEnum(rawSettings.canonOrder, VALID_CANONS, DEFAULT_SETTINGS.canonOrder),
      copyFormat: pickEnum(rawSettings.copyFormat, VALID_COPY_FORMATS, DEFAULT_SETTINGS.copyFormat),
      chapterNumeralStyle: pickEnum(
        rawSettings.chapterNumeralStyle,
        VALID_CHAPTER_STYLES,
        DEFAULT_SETTINGS.chapterNumeralStyle,
      ),
      codexZoom: clampNumber(rawSettings.codexZoom, 0.85, 1.85, DEFAULT_SETTINGS.codexZoom, 2),
      ambientAtmosphere:
        typeof rawSettings.ambientAtmosphere === 'boolean'
          ? rawSettings.ambientAtmosphere
          : DEFAULT_SETTINGS.ambientAtmosphere,
      pageTurnAnimations:
        typeof rawSettings.pageTurnAnimations === 'boolean'
          ? rawSettings.pageTurnAnimations
          : DEFAULT_SETTINGS.pageTurnAnimations,
      pickerTestamentFilter:
        rawSettings.pickerTestamentFilter === 'OT' || rawSettings.pickerTestamentFilter === 'NT'
          ? rawSettings.pickerTestamentFilter
          : 'ALL',
      searchScope:
        rawSettings.searchScope === 'OT' ||
        rawSettings.searchScope === 'NT' ||
        rawSettings.searchScope === 'CURRENT_BOOK'
          ? rawSettings.searchScope
          : 'ALL',
      archiveTab:
        rawSettings.archiveTab === 'NOTES' ||
        rawSettings.archiveTab === 'BOOKMARKS' ||
        rawSettings.archiveTab === 'HISTORY'
          ? rawSettings.archiveTab
          : 'HIGHLIGHTS',
      lastRead: {
        bookId: asPositiveInt(rawLastRead.bookId, DEFAULT_SETTINGS.lastRead.bookId),
        bookName:
          typeof rawLastRead.bookName === 'string' && rawLastRead.bookName.trim()
            ? rawLastRead.bookName
            : DEFAULT_SETTINGS.lastRead.bookName,
        chapterNumber: asPositiveInt(
          rawLastRead.chapterNumber,
          DEFAULT_SETTINGS.lastRead.chapterNumber,
        ),
        verseNumber: asPositiveInt(rawLastRead.verseNumber, DEFAULT_SETTINGS.lastRead.verseNumber),
        spreadIndex: clampNumber(rawLastRead.spreadIndex, 0, 50_000, 0),
        portraitSide: rawLastRead.portraitSide === 'right' ? 'right' : 'left',
        scrollRatio: clampNumber(rawLastRead.scrollRatio, 0, 1, 0, 4),
      },
    },
    highlights: sanitizeHighlights(raw.highlights),
    notes: sanitizeNotes(raw.notes),
    bookmarks: sanitizeBookmarks(raw.bookmarks),
    history: sanitizeHistory(raw.history),
    jumpHistory: sanitizeJumpHistory(raw.jumpHistory),
    visitedChaptersByBook: sanitizeVisitedMap(raw.visitedChaptersByBook),
  };
}

function isLikelyArchivePayload(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  return (
    typeof raw.version === 'number' ||
    isRecord(raw.settings) ||
    Array.isArray(raw.highlights) ||
    Array.isArray(raw.notes) ||
    Array.isArray(raw.bookmarks)
  );
}

function sanitizeLastRead(raw: unknown): LastReadPosition {
  const rawLastRead = isRecord(raw) ? raw : {};
  return {
    bookId: asPositiveInt(rawLastRead.bookId, DEFAULT_SETTINGS.lastRead.bookId),
    bookName:
      typeof rawLastRead.bookName === 'string' && rawLastRead.bookName.trim()
        ? rawLastRead.bookName
        : DEFAULT_SETTINGS.lastRead.bookName,
    chapterNumber: asPositiveInt(
      rawLastRead.chapterNumber,
      DEFAULT_SETTINGS.lastRead.chapterNumber,
    ),
    verseNumber: asPositiveInt(rawLastRead.verseNumber, DEFAULT_SETTINGS.lastRead.verseNumber),
    spreadIndex: clampNumber(rawLastRead.spreadIndex, 0, 50_000, 0),
    portraitSide: rawLastRead.portraitSide === 'right' ? 'right' : 'left',
    scrollRatio: clampNumber(rawLastRead.scrollRatio, 0, 1, 0, 4),
  };
}

function loadSavedPosition(): LastReadPosition | null {
  try {
    const raw = localStorage.getItem(POSITION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    return sanitizeLastRead(parsed);
  } catch {
    return null;
  }
}

function savePositionOnly(pos: LastReadPosition): void {
  try {
    localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // ignore quota errors
  }
}

function loadArchive(): { archive: WebUserArchive; hadLocalStorage: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const savedPos = loadSavedPosition();
    if (!raw) {
      return {
        archive: savedPos
          ? { ...DEFAULT_ARCHIVE, settings: { ...DEFAULT_ARCHIVE.settings, lastRead: savedPos } }
          : DEFAULT_ARCHIVE,
        hadLocalStorage: false,
      };
    }
    const normalized = normalizeArchive(JSON.parse(raw));
    if (savedPos) {
      normalized.settings = { ...normalized.settings, lastRead: savedPos };
    }
    return { archive: normalized, hadLocalStorage: true };
  } catch {
    return { archive: DEFAULT_ARCHIVE, hadLocalStorage: false };
  }
}

function saveArchive(archive: WebUserArchive): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(archive));
  } catch {
    // If localStorage hits its ~5 MB quota, IndexedDB mirror still persists the full archive
  }
  savePositionOnly(archive.settings.lastRead);
  void writeArchiveToIdb(archive);
}

export function useUserArchive() {
  const initialLoadRef = useRef<{ archive: WebUserArchive; hadLocalStorage: boolean } | null>(null);
  if (!initialLoadRef.current) {
    initialLoadRef.current = loadArchive();
  }
  const [archive, setArchive] = useState<WebUserArchive>(() => initialLoadRef.current!.archive);
  const archiveRef = useRef<WebUserArchive>(archive);
  archiveRef.current = archive;
  const lastReadRef = useRef<LastReadPosition>(archive.settings.lastRead);
  const saveTimerRef = useRef<number | null>(null);
  const posSaveTimerRef = useRef<number | null>(null);
  const skipNextSaveRef = useRef(false);
  const idCounterRef = useRef(0);

  const buildSnapshot = useCallback((): WebUserArchive => {
    const cur = archiveRef.current;
    return {
      ...cur,
      settings: {
        ...cur.settings,
        lastRead: lastReadRef.current,
      },
    };
  }, []);

  const flushSave = useCallback(() => {
    if (posSaveTimerRef.current != null) {
      window.clearTimeout(posSaveTimerRef.current);
      posSaveTimerRef.current = null;
    }
    if (saveTimerRef.current != null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      saveArchive(buildSnapshot());
    } else {
      savePositionOnly(lastReadRef.current);
    }
  }, [buildSnapshot]);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current != null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveArchive(buildSnapshot());
    }, 650);
  }, [buildSnapshot]);

  const schedulePositionSave = useCallback(() => {
    if (posSaveTimerRef.current != null) {
      window.clearTimeout(posSaveTimerRef.current);
    }
    posSaveTimerRef.current = window.setTimeout(() => {
      posSaveTimerRef.current = null;
      savePositionOnly(lastReadRef.current);
    }, 350);
  }, []);

  // Request durable storage & recover from IndexedDB if localStorage was evicted/empty
  useEffect(() => {
    requestPersistentStorage();
    let cancelled = false;
    void readArchiveFromIdb().then((raw) => {
      if (cancelled || !raw || !isLikelyArchivePayload(raw)) return;
      const cur = archiveRef.current;
      const hadLocal = initialLoadRef.current?.hadLocalStorage ?? false;
      const curItemCount = cur.highlights.length + cur.notes.length + cur.bookmarks.length;
      const recovered = normalizeArchive(raw);
      const idbItemCount =
        recovered.highlights.length + recovered.notes.length + recovered.bookmarks.length;
      if (!hadLocal || (curItemCount === 0 && idbItemCount > 0)) {
        const savedPos = loadSavedPosition();
        if (savedPos) {
          recovered.settings = { ...recovered.settings, lastRead: savedPos };
        }
        skipNextSaveRef.current = true;
        archiveRef.current = recovered;
        lastReadRef.current = recovered.settings.lastRead;
        setArchive(recovered);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    lastReadRef.current = archive.settings.lastRead;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    scheduleSave();
  }, [archive, scheduleSave]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushSave();
    };
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onVisibility);
      flushSave();
    };
  }, [flushSave]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const next = normalizeArchive(JSON.parse(e.newValue));
        if (saveTimerRef.current != null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        skipNextSaveRef.current = true;
        archiveRef.current = next;
        lastReadRef.current = next.settings.lastRead;
        setArchive(next);
      } catch {
        // ignore malformed storage sync
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const commitArchive = useCallback((updater: (cur: WebUserArchive) => WebUserArchive) => {
    const next = updater(archiveRef.current);
    archiveRef.current = next;
    setArchive(next);
  }, []);

  const updateSettings = useCallback(
    (updater: (prev: ReaderSettings) => ReaderSettings) => {
      commitArchive((cur) => {
        const nextSettings = updater({ ...cur.settings, lastRead: lastReadRef.current });
        lastReadRef.current = nextSettings.lastRead;
        return {
          ...cur,
          settings: nextSettings,
        };
      });
    },
    [commitArchive],
  );

  const recordVisit = useCallback(
    (
      bookId: number,
      bookName: string,
      chapterNumber: number,
      verseNumber = 1,
      preservePosition = false,
    ) => {
      const prevPos = lastReadRef.current;
      const nextLastRead: LastReadPosition = {
        bookId,
        bookName,
        chapterNumber,
        verseNumber,
        spreadIndex: preservePosition ? (prevPos.spreadIndex ?? 0) : 0,
        portraitSide: preservePosition ? (prevPos.portraitSide ?? 'left') : 'left',
        scrollRatio: preservePosition ? (prevPos.scrollRatio ?? 0) : 0,
      };
      lastReadRef.current = nextLastRead;
      commitArchive((cur) => {
        const existing = cur.visitedChaptersByBook[bookId] ?? [];
        const nextVisited = existing.includes(chapterNumber)
          ? existing
          : [...existing, chapterNumber];
        const nextHistory = [
          {
            bookId,
            bookName,
            chapterNumber,
            verseNumber,
            visitedAt: Date.now(),
          },
          ...cur.history.filter((h) => !(h.bookId === bookId && h.chapterNumber === chapterNumber)),
        ].slice(0, 40);

        return {
          ...cur,
          settings: {
            ...cur.settings,
            lastRead: nextLastRead,
          },
          history: nextHistory,
          visitedChaptersByBook: {
            ...cur.visitedChaptersByBook,
            [bookId]: nextVisited,
          },
        };
      });
    },
    [commitArchive],
  );

  const pushJumpHistory = useCallback(
    (item: NavigationHistoryItem) => {
      commitArchive((cur) => {
        const filtered = cur.jumpHistory.filter(
          (h) =>
            !(
              h.bookId === item.bookId &&
              h.chapterNumber === item.chapterNumber &&
              h.verseNumber === item.verseNumber
            ),
        );
        return {
          ...cur,
          jumpHistory: [item, ...filtered].slice(0, 25),
        };
      });
    },
    [commitArchive],
  );

  const clearJumpHistory = useCallback(() => {
    commitArchive((cur) => (cur.jumpHistory.length === 0 ? cur : { ...cur, jumpHistory: [] }));
  }, [commitArchive]);

  const updateReadingPosition = useCallback(
    (patch: Partial<LastReadPosition>) => {
      lastReadRef.current = {
        ...lastReadRef.current,
        ...patch,
      };
      schedulePositionSave();
    },
    [schedulePositionSave],
  );

  const upsertHighlight = useCallback(
    (params: {
      bookId: number;
      bookName: string;
      chapterNumber: number;
      startVerse: number;
      endVerse: number;
      startWordIdx: number;
      endWordIdx: number;
      colorKey: HighlightColorKey;
      styleKey: HighlightStyleKey;
      exactQuote: string;
      existingHighlightId?: number;
    }): HighlightItem | null => {
      const cur = archiveRef.current;
      const existing =
        (params.existingHighlightId != null
          ? cur.highlights.find((h) => h.id === params.existingHighlightId)
          : undefined) ??
        cur.highlights.find(
          (h) =>
            h.bookId === params.bookId &&
            h.chapterNumber === params.chapterNumber &&
            h.verseNumber === params.startVerse &&
            h.endVerse === params.endVerse &&
            h.startWordIdx === params.startWordIdx &&
            h.endWordIdx === params.endWordIdx,
        );

      if (existing && existing.colorKey === params.colorKey && existing.styleKey === params.styleKey) {
        commitArchive((prev) => ({
          ...prev,
          highlights: prev.highlights.filter((h) => h.id !== existing.id),
        }));
        return existing;
      }

      const uniqueId = Date.now() * 1000 + (++idCounterRef.current % 1000);
      const next: HighlightItem = {
        id: existing?.id ?? uniqueId,
        verseId: verseIdOf(params.bookId, params.chapterNumber, params.startVerse),
        bookId: params.bookId,
        bookName: params.bookName,
        chapterNumber: params.chapterNumber,
        verseNumber: params.startVerse,
        endVerse: params.endVerse,
        startWordIdx: params.startWordIdx,
        endWordIdx: params.endWordIdx,
        colorKey: params.colorKey,
        styleKey: params.styleKey,
        snippet: params.exactQuote.slice(0, 260),
        createdAt: existing?.createdAt ?? Date.now(),
      };

      commitArchive((prev) => {
        const remaining = existing
          ? prev.highlights.filter((h) => h.id !== existing.id)
          : prev.highlights;
        return { ...prev, highlights: [...remaining, next] };
      });
      return null;
    },
    [commitArchive],
  );

  const removeHighlight = useCallback(
    (id: number): HighlightItem | null => {
      const removed = archiveRef.current.highlights.find((h) => h.id === id) ?? null;
      if (!removed) return null;
      commitArchive((cur) => ({
        ...cur,
        highlights: cur.highlights.filter((h) => h.id !== id),
      }));
      return removed;
    },
    [commitArchive],
  );

  const restoreHighlight = useCallback(
    (item: HighlightItem) => {
      commitArchive((cur) => ({
        ...cur,
        highlights: [...cur.highlights.filter((h) => h.id !== item.id), item],
      }));
    },
    [commitArchive],
  );

  const saveNote = useCallback(
    (
      bookId: number,
      bookName: string,
      chapterNumber: number,
      verseNumber: number,
      body: string,
    ): MarginNoteItem | null => {
      const vid = verseIdOf(bookId, chapterNumber, verseNumber);
      const trimmed = body.trim();
      const existing = archiveRef.current.notes.find((n) => n.verseId === vid) ?? null;
      if (!trimmed) {
        if (existing) {
          commitArchive((cur) => ({
            ...cur,
            notes: cur.notes.filter((n) => n.verseId !== vid),
          }));
        }
        return existing;
      }
      const next: MarginNoteItem = {
        verseId: vid,
        bookId,
        bookName,
        chapterNumber,
        verseNumber,
        body: trimmed,
        updatedAt: Date.now(),
      };
      commitArchive((cur) => ({
        ...cur,
        notes: [...cur.notes.filter((n) => n.verseId !== vid), next],
      }));
      return null;
    },
    [commitArchive],
  );

  const removeNote = useCallback(
    (verseId: number): MarginNoteItem | null => {
      const removed = archiveRef.current.notes.find((n) => n.verseId === verseId) ?? null;
      if (!removed) return null;
      commitArchive((cur) => ({
        ...cur,
        notes: cur.notes.filter((n) => n.verseId !== verseId),
      }));
      return removed;
    },
    [commitArchive],
  );

  const restoreNote = useCallback(
    (item: MarginNoteItem) => {
      commitArchive((cur) => ({
        ...cur,
        notes: [...cur.notes.filter((n) => n.verseId !== item.verseId), item],
      }));
    },
    [commitArchive],
  );

  const toggleBookmark = useCallback(
    (bookId: number, bookName: string, chapterNumber: number, verseNumber: number) => {
      const vid = verseIdOf(bookId, chapterNumber, verseNumber);
      commitArchive((cur) => {
        const exists = cur.bookmarks.some((b) => b.verseId === vid);
        if (exists) {
          return { ...cur, bookmarks: cur.bookmarks.filter((b) => b.verseId !== vid) };
        }
        return {
          ...cur,
          bookmarks: [
            ...cur.bookmarks,
            {
              verseId: vid,
              bookId,
              bookName,
              chapterNumber,
              verseNumber,
              label: `${bookName} ${chapterNumber}:${verseNumber}`,
              createdAt: Date.now(),
            },
          ],
        };
      });
    },
    [commitArchive],
  );

  const removeBookmark = useCallback(
    (verseId: number): BookmarkItem | null => {
      const removed = archiveRef.current.bookmarks.find((b) => b.verseId === verseId) ?? null;
      if (!removed) return null;
      commitArchive((cur) => ({
        ...cur,
        bookmarks: cur.bookmarks.filter((b) => b.verseId !== verseId),
      }));
      return removed;
    },
    [commitArchive],
  );

  const restoreBookmark = useCallback(
    (item: BookmarkItem) => {
      commitArchive((cur) => ({
        ...cur,
        bookmarks: [...cur.bookmarks.filter((b) => b.verseId !== item.verseId), item],
      }));
    },
    [commitArchive],
  );

  const exportJson = useCallback(() => JSON.stringify(buildSnapshot(), null, 2), [buildSnapshot]);

  const importJson = useCallback(
    (raw: string): boolean => {
      try {
        const rawParsed: unknown = JSON.parse(raw);
        if (!isLikelyArchivePayload(rawParsed)) return false;
        const parsed = normalizeArchive(rawParsed);
        archiveRef.current = parsed;
        lastReadRef.current = parsed.settings.lastRead;
        setArchive(parsed);
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const exportMarkdown = useCallback(() => {
    const lines: string[] = ['# BSBApp Study Archive', ''];
    if (archive.notes.length > 0) {
      lines.push('## Margin Notes');
      for (const n of archive.notes) {
        lines.push(`- **${n.bookName} ${n.chapterNumber}:${n.verseNumber}** — ${n.body}`);
      }
      lines.push('');
    }
    if (archive.highlights.length > 0) {
      lines.push('## Highlights');
      for (const h of archive.highlights) {
        const range = h.endVerse > h.verseNumber ? `${h.verseNumber}–${h.endVerse}` : `${h.verseNumber}`;
        lines.push(`- **${h.bookName} ${h.chapterNumber}:${range}** [${h.colorKey}] — ${h.snippet}`);
      }
      lines.push('');
    }
    if (archive.bookmarks.length > 0) {
      lines.push('## Bookmarks');
      for (const b of archive.bookmarks) {
        lines.push(`- ${b.label}`);
      }
    }
    return lines.join('\n');
  }, [archive]);

  return {
    archive,
    updateSettings,
    recordVisit,
    pushJumpHistory,
    clearJumpHistory,
    updateReadingPosition,
    upsertHighlight,
    removeHighlight,
    restoreHighlight,
    saveNote,
    removeNote,
    restoreNote,
    toggleBookmark,
    removeBookmark,
    restoreBookmark,
    exportJson,
    importJson,
    exportMarkdown,
  };
}
