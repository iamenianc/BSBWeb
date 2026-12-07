import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatArchiveAsMarkdown,
  isLikelyArchivePayload,
  isRecord,
  normalizeArchive,
  sanitizeLastRead,
} from './archiveNormalizer';
import {
  type BookmarkItem,
  DEFAULT_ARCHIVE,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type LastReadPosition,
  type MarginNoteItem,
  type NavigationHistoryItem,
  type ReaderSettings,
  type WebUserArchive,
  verseIdOf,
} from './models';

import {
  readArchiveFromIdb,
  requestPersistentStorage,
  writeArchiveToIdb,
} from './idbArchive';
import { ARCHIVE_STORAGE_KEY, POSITION_STORAGE_KEY } from './storageKeys';

export { normalizeArchive };

const STORAGE_KEY = ARCHIVE_STORAGE_KEY;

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

  const exportMarkdown = useCallback(() => formatArchiveAsMarkdown(archive), [archive]);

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
