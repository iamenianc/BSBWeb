import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconArchive,
  IconBooks,
  IconChevronDown,
  IconCodex,
  IconHistory,
  IconHome,
  IconMenu,
  IconScroll,
  IconSearch,
  IconType,
} from './components/Icons';
import { HomePage } from './components/HomePage';
import {
  ArchiveDialog,
  BooksDialog,
  DisplaySettingsDialog,
  InstallAppDialog,
  SearchDialog,
} from './components/dialogs';
import { type ReaderNavHandle, ScrollReader } from './components/ScrollReader';
import { bibleRepo } from './data/bibleRepository';
import {
  type ActiveTextSelection,
  type CrossRefReturnOrigin,
  type XrefArrivalFlash,
  type ArchiveTab,
  type BookContent,
  type BookEntity,
  type BookmarkItem,
  type CopyFormat,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type MarginNoteItem,
  type OmittedVerseEntity,
  verseKey,
} from './data/models';
import { useUserArchive } from './data/userStore';
import { FONTS, PALETTES, applyPaletteToDocument } from './theme/palettes';
import { ThreeStage, type ThreeStageHandle } from './three/ThreeStage';
import { startBuildFreshnessMonitor } from './utils/buildFreshness';
import { usePwaInstall } from './utils/usePwaInstall';
import { useViewportFlags } from './utils/viewport';

type AppView = 'HOME' | 'READER';

type UndoAction =
  | { kind: 'highlight'; label: string; item: HighlightItem }
  | { kind: 'note'; label: string; item: MarginNoteItem }
  | { kind: 'bookmark'; label: string; item: BookmarkItem };

const NON_PASSAGE_HASHES = new Set(['', 'home', 'books-index', 'main-content']);

function isLikelyPassageHash(rawHash: string): boolean {
  const clean = rawHash.replace(/^#/, '').trim().toLowerCase();
  return !NON_PASSAGE_HASHES.has(clean);
}

function parsePassageHash(
  rawHash: string,
  allBooks: BookEntity[],
): { book: BookEntity; chapter: number; verse: number | null } | null {
  const hash = rawHash.replace(/^#/, '').trim();
  if (!hash || NON_PASSAGE_HASHES.has(hash.toLowerCase())) return null;
  const parts = hash.split('/').filter(Boolean);
  const codeOrName = parts[0]?.toLowerCase();
  const matched = allBooks.find(
    (b) =>
      b.code.toLowerCase() === codeOrName ||
      b.name.toLowerCase().replace(/\s+/g, '') === codeOrName?.replace(/\s+/g, '') ||
      b.shortName.toLowerCase().replace(/\s+/g, '') === codeOrName?.replace(/\s+/g, ''),
  );
  if (!matched) return null;
  return {
    book: matched,
    chapter: Math.max(1, Math.min(Number(parts[1]) || 1, matched.chapterCount)),
    verse: parts[2] ? Number(parts[2]) || null : null,
  };
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const {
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
  } = useUserArchive();

  const settings = archive.settings;
  const stageRef = useRef<ThreeStageHandle | null>(null);
  const readerNavRef = useRef<ReaderNavHandle | null>(null);

  // System dark mode tracking (with change listener per Modern Web Guidance)
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const effectiveTheme = settings.followSystemTheme
    ? systemDark
      ? settings.preferredDarkTheme
      : settings.preferredLightTheme
    : settings.theme;
  const palette = PALETTES[effectiveTheme] ?? PALETTES.WARM_CREAM;
  const font = FONTS[settings.fontChoice] ?? FONTS.LITERATA;

  useEffect(() => {
    applyPaletteToDocument(palette, font);
  }, [palette, font]);

  // Core view & navigation state
  const [activeView, setActiveView] = useState<AppView>(() =>
    isLikelyPassageHash(window.location.hash) ? 'READER' : 'HOME',
  );
  const activeViewRef = useRef<AppView>(activeView);
  activeViewRef.current = activeView;
  const [books, setBooks] = useState<BookEntity[]>([]);
  const [bookContent, setBookContent] = useState<BookContent | null>(null);
  const [loadedBooks, setLoadedBooks] = useState<BookContent[]>([]);
  const [currentChapter, setCurrentChapter] = useState(settings.lastRead.chapterNumber);
  const [targetVerse, setTargetVerse] = useState<number | null>(settings.lastRead.verseNumber);
  const [scrollNonce, setScrollNonce] = useState(1);
  const [landingEdge, setLandingEdge] = useState<'restore' | 'start' | 'end'>('restore');
  const [chapterEnterDir, setChapterEnterDir] = useState<1 | -1 | 0>(0);
  const [chapterAnimNonce, setChapterAnimNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startupRetryNonce, setStartupRetryNonce] = useState(0);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const historyWrapRef = useRef<HTMLDivElement | null>(null);
  const [omittedNotice, setOmittedNotice] = useState<{
    key: string;
    bookId: number;
    chapterNumber: number;
    anchorVerse: number;
    requestedVerse: number;
    omitted: OmittedVerseEntity;
  } | null>(null);
  const navReqIdRef = useRef(0);
  const loadingBookIdsRef = useRef<Set<number>>(new Set());
  const loadedBooksRef = useRef<BookContent[]>([]);
  loadedBooksRef.current = loadedBooks;

  // Native dialogs
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerInitialBookId, setPickerInitialBookId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState<string | undefined>(undefined);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  // Reader interaction state
  const [activeSelection, setActiveSelection] = useState<ActiveTextSelection | null>(null);
  const [xrefReturnOrigin, setXrefReturnOrigin] = useState<CrossRefReturnOrigin | null>(null);
  const [arrivalFlash, setArrivalFlash] = useState<XrefArrivalFlash | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingUndo, setPendingUndo] = useState<UndoAction | null>(null);
  const [toastPaused, setToastPaused] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<{ apply: () => void } | null>(null);

  const canAutoReloadRef = useRef(true);
  canAutoReloadRef.current =
    !pickerOpen &&
    !searchOpen &&
    !archiveOpen &&
    !settingsOpen &&
    !installGuideOpen &&
    !activeSelection;

  const pwaInstall = usePwaInstall(() => {
    setInstallGuideOpen(false);
    setToast('Berean Standard Bible added to your device');
  });

  const handleInstallApp = useCallback(() => {
    if (pwaInstall.installing) return;
    void pwaInstall.promptInstall().then((outcome) => {
      if (outcome === 'installed') {
        setToast('Berean Standard Bible added to your device');
      } else if (outcome === 'dismissed') {
        setToast('App installation canceled');
      } else if (outcome === 'manual') {
        setInstallGuideOpen(true);
      } else {
        setInstallGuideOpen(true);
      }
    });
  }, [pwaInstall]);

  useEffect(() => {
    return startBuildFreshnessMonitor({
      canAutoReload: () => canAutoReloadRef.current,
      onUpdateAvailable: (_buildId, apply) => {
        setPendingUpdate({ apply });
      },
    });
  }, []);

  const { isPhoneLandscape } = useViewportFlags();
  const [chromeRevealed, setChromeRevealed] = useState<boolean>(false);
  const chromeDismissedAtRef = useRef<number>(0);

  // Prevent browser edge-swipe back/forward navigation (e.g. iOS Safari left/right edge swipe)
  useEffect(() => {
    const EDGE_ZONE_PX = 32;
    const onEdgeTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (!touch) return;
      const x = touch.clientX;
      if (x > EDGE_ZONE_PX && x < window.innerWidth - EDGE_ZONE_PX) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, select, [role="slider"]')) return;
      e.preventDefault();
    };
    window.addEventListener('touchstart', onEdgeTouchStart, { passive: false });
    return () => window.removeEventListener('touchstart', onEdgeTouchStart);
  }, []);

  // Auto-hide revealed nav/command bars when clicking or touching outside them
  useEffect(() => {
    if (!chromeRevealed) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.top-bar, .reader-bottom-dock, .fullscreen-menu-reveal, dialog')) {
        return;
      }
      chromeDismissedAtRef.current = performance.now();
      setChromeRevealed(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [chromeRevealed]);

  const handleRevealChrome = useCallback(() => {
    if (performance.now() - chromeDismissedAtRef.current < 400) return;
    setChromeRevealed(true);
  }, []);

  // Hide nav/command bars when any modal dialog opens
  useEffect(() => {
    if (pickerOpen || searchOpen || archiveOpen || settingsOpen) {
      setChromeRevealed(false);
    }
  }, [pickerOpen, searchOpen, archiveOpen, settingsOpen]);

  useEffect(() => {
    if ((!toast && !pendingUndo) || toastPaused) return;
    const t = window.setTimeout(() => {
      setToast(null);
      setPendingUndo(null);
    }, 3600);
    return () => window.clearTimeout(t);
  }, [toast, pendingUndo, toastPaused]);

  useEffect(() => {
    if (!arrivalFlash) return;
    const t = window.setTimeout(() => {
      setArrivalFlash((cur) => (cur?.nonce === arrivalFlash.nonce ? null : cur));
    }, 2400);
    return () => window.clearTimeout(t);
  }, [arrivalFlash]);

  const handleStepFontSize = useCallback(
    (nextSize: number, _silent = false) => {
      const clamped = Math.max(11, Math.min(38, Math.round(nextSize)));
      updateSettings((s) => (s.fontSizeSp === clamped ? s : { ...s, fontSizeSp: clamped }));
    },
    [updateSettings],
  );

  // Initial startup (load books index; open reader immediately only for deep-link hashes like #JHN/3/16)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const allBooks = await bibleRepo.getBooks();
        if (cancelled) return;
        setBooks(allBooks);

        const hashMatch = parsePassageHash(window.location.hash, allBooks);
        if (!hashMatch) {
          setActiveView('HOME');
          return;
        }

        const loaded = await bibleRepo.getBookContent(hashMatch.book.id);
        if (cancelled) return;
        const clampedCh = Math.max(1, Math.min(hashMatch.chapter, loaded.book.chapterCount));
        let resolvedVerse = hashMatch.verse;
        if (resolvedVerse != null) {
          const omitted = loaded.omittedByVerse.get(verseKey(clampedCh, resolvedVerse));
          if (omitted) {
            setOmittedNotice({
              key: `${loaded.book.id}:${clampedCh}:${resolvedVerse}:${Date.now()}`,
              bookId: loaded.book.id,
              chapterNumber: clampedCh,
              anchorVerse: omitted.anchorVerse,
              requestedVerse: resolvedVerse,
              omitted,
            });
            resolvedVerse = omitted.anchorVerse;
          }
        }
        setBookContent(loaded);
        setLoadedBooks([loaded]);
        setCurrentChapter(clampedCh);
        setTargetVerse(resolvedVerse);
        setLandingEdge('start');
        setActiveView('READER');
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load Berean Standard Bible.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [startupRetryNonce]);

  // Sync document title & URL hash
  useEffect(() => {
    if (activeView === 'HOME') {
      document.title = 'Berean Standard Bible — BSB';
      return;
    }
    if (!bookContent) return;
    document.title = `${bookContent.book.name} ${currentChapter} — BSB`;
    const nextHash = `#${bookContent.book.code}/${currentChapter}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [activeView, bookContent, currentChapter]);

  const openHome = useCallback((pushHistory = true) => {
    setActiveSelection(null);
    setXrefReturnOrigin(null);
    setArrivalFlash(null);
    setHistoryMenuOpen(false);
    setChromeRevealed(false);
    setActiveView('HOME');
    if (pushHistory && window.location.hash) {
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }, []);

  const navigateTo = useCallback(
    async (
      bookId: number,
      chapter: number,
      verse?: number,
      recordHistory = true,
      edge: 'restore' | 'start' | 'end' = 'start',
      animDir: 1 | -1 | 0 = 0,
      pushHashEntry = false,
      preserveXrefReturn = false,
    ) => {
      if (!preserveXrefReturn) {
        if (recordHistory) {
          setXrefReturnOrigin(null);
        } else {
          setXrefReturnOrigin((cur) =>
            cur && cur.bookId === bookId && cur.chapterNumber === chapter ? null : cur,
          );
        }
      }
      const reqId = ++navReqIdRef.current;
      const comingFromHome = activeViewRef.current === 'HOME';
      const bookChanged = bookContent != null && bookContent.book.id !== bookId;
      const departVerse = activeSelection?.startVerse ?? (targetVerse && targetVerse > 1 ? targetVerse : 1);
      if (
        !comingFromHome &&
        recordHistory &&
        bookContent &&
        (bookChanged || currentChapter !== chapter || (verse != null && verse !== departVerse))
      ) {
        pushJumpHistory({
          bookId: bookContent.book.id,
          bookShortName: bookContent.book.shortName,
          chapterNumber: currentChapter,
          verseNumber: departVerse,
          label: `${bookContent.book.shortName} ${currentChapter}:${departVerse}`,
        });
      }

      setActiveSelection(null);
      setPickerOpen(false);
      setHistoryMenuOpen(false);
      setChromeRevealed(false);

      let loaded: BookContent;
      try {
        loaded =
          loadedBooksRef.current.find((b) => b.book.id === bookId) ??
          (bookContent?.book.id === bookId ? bookContent : await bibleRepo.getBookContent(bookId));
      } catch {
        if (reqId === navReqIdRef.current) {
          setToast('Could not load passage offline');
        }
        return;
      }
      if (reqId !== navReqIdRef.current) return;

      const clampedCh = Math.max(1, Math.min(chapter, loaded.book.chapterCount));
      let resolvedVerse = verse ?? null;

      if (resolvedVerse != null) {
        const reqVerse = resolvedVerse;
        const omitted = loaded.omittedByVerse.get(verseKey(clampedCh, reqVerse));
        if (omitted) {
          setOmittedNotice({
            key: `${loaded.book.id}:${clampedCh}:${reqVerse}:${Date.now()}`,
            bookId: loaded.book.id,
            chapterNumber: clampedCh,
            anchorVerse: omitted.anchorVerse,
            requestedVerse: reqVerse,
            omitted,
          });
          resolvedVerse = omitted.anchorVerse;
        } else {
          setOmittedNotice(null);
        }
      } else {
        setOmittedNotice(null);
      }

      let dir: 1 | -1 | 0 = comingFromHome ? 0 : animDir;
      if (!comingFromHome && dir === 0 && bookContent) {
        if (bookChanged) {
          const curIdx = books.findIndex((b) => b.id === bookContent.book.id);
          const nextIdx = books.findIndex((b) => b.id === bookId);
          if (curIdx >= 0 && nextIdx >= 0 && curIdx !== nextIdx) {
            dir = nextIdx > curIdx ? 1 : -1;
          } else {
            dir = bookId > bookContent.book.id ? 1 : -1;
          }
        } else if (clampedCh !== currentChapter) {
          dir = clampedCh > currentChapter ? 1 : -1;
        }
      }

      if (dir !== 0) {
        stageRef.current?.triggerPageSweep(dir);
      }

      if (comingFromHome || pushHashEntry) {
        const nextHash = `#${loaded.book.code}/${clampedCh}`;
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, '', nextHash);
        }
      }

      setLandingEdge(
        edge === 'restore' ? 'restore' : resolvedVerse && resolvedVerse > 1 ? 'start' : edge,
      );
      setChapterEnterDir(dir);
      if (dir !== 0) {
        setChapterAnimNonce((n) => n + 1);
      }
      setBookContent(loaded);
      setLoadedBooks((prev) => (prev.some((b) => b.book.id === loaded.book.id) ? prev : [loaded]));
      setCurrentChapter(clampedCh);
      setTargetVerse(resolvedVerse);
      setScrollNonce((n) => n + 1);
      setActiveView('READER');
      recordVisit(loaded.book.id, loaded.book.name, clampedCh, resolvedVerse ?? 1, edge === 'restore');
      if (edge !== 'restore') {
        updateReadingPosition({
          bookId: loaded.book.id,
          bookName: loaded.book.name,
          chapterNumber: clampedCh,
          verseNumber: resolvedVerse ?? 1,
          spreadIndex: 0,
          scrollRatio: 0,
        });
      }
    },
    [bookContent, books, currentChapter, targetVerse, activeSelection, pushJumpHistory, recordVisit, updateReadingPosition],
  );

  // Respond to manual URL hash navigation & browser back/forward (#PSA/23, #ACT/8/37, or empty/home)
  useEffect(() => {
    const syncFromUrl = () => {
      const rawHash = window.location.hash.replace(/^#/, '').trim();
      const lower = rawHash.toLowerCase();
      if (lower === 'books-index' || lower === 'main-content') return;
      if (!rawHash || lower === 'home') {
        if (activeViewRef.current !== 'HOME') {
          openHome(false);
        }
        return;
      }
      if (books.length === 0) return;
      const matched = parsePassageHash(window.location.hash, books);
      if (!matched) return;
      void navigateTo(matched.book.id, matched.chapter, matched.verse ?? undefined, false, 'start');
    };
    window.addEventListener('hashchange', syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => {
      window.removeEventListener('hashchange', syncFromUrl);
      window.removeEventListener('popstate', syncFromUrl);
    };
  }, [books, navigateTo, openHome]);

  const curBookIdx = bookContent ? books.findIndex((b) => b.id === bookContent.book.id) : -1;
  const hasPrevBook = curBookIdx > 0;
  const hasNextBook = curBookIdx >= 0 && curBookIdx + 1 < books.length;
  const hasPrevChapter = Boolean(
    bookContent && (currentChapter > 1 || hasPrevBook),
  );
  const hasNextChapter = Boolean(
    bookContent && (currentChapter < bookContent.book.chapterCount || hasNextBook),
  );

  const bookContentRef = useRef<BookContent | null>(null);
  bookContentRef.current = bookContent;

  const ensureNextBook = useCallback(() => {
    if (books.length === 0) return;
    const currentList = loadedBooksRef.current;
    const tail = currentList[currentList.length - 1] ?? bookContentRef.current;
    if (!tail) return;
    const tailIdx = books.findIndex((b) => b.id === tail.book.id);
    if (tailIdx < 0 || tailIdx + 1 >= books.length) return;
    const nextMeta = books[tailIdx + 1];
    if (
      !nextMeta ||
      currentList.some((b) => b.book.id === nextMeta.id) ||
      loadingBookIdsRef.current.has(nextMeta.id)
    ) {
      return;
    }
    loadingBookIdsRef.current.add(nextMeta.id);
    bibleRepo
      .getBookContent(nextMeta.id)
      .then((nextContent) => {
        setLoadedBooks((prev) => {
          if (prev.some((b) => b.book.id === nextContent.book.id)) return prev;
          const appended = [...prev, nextContent];
          return appended.length > 3 ? appended.slice(appended.length - 3) : appended;
        });
      })
      .catch(() => {
        // Ignore offline prefetch failures
      })
      .finally(() => {
        loadingBookIdsRef.current.delete(nextMeta.id);
      });
  }, [books]);

  const ensurePrevBook = useCallback(() => {
    if (books.length === 0) return;
    const currentList = loadedBooksRef.current;
    const head = currentList[0] ?? bookContentRef.current;
    if (!head) return;
    const headIdx = books.findIndex((b) => b.id === head.book.id);
    if (headIdx <= 0) return;
    const prevMeta = books[headIdx - 1];
    if (
      !prevMeta ||
      currentList.some((b) => b.book.id === prevMeta.id) ||
      loadingBookIdsRef.current.has(prevMeta.id)
    ) {
      return;
    }
    loadingBookIdsRef.current.add(prevMeta.id);
    bibleRepo
      .getBookContent(prevMeta.id)
      .then((prevContent) => {
        setLoadedBooks((prev) => {
          if (prev.some((b) => b.book.id === prevContent.book.id)) return prev;
          const prepended = [prevContent, ...prev];
          return prepended.length > 3 ? prepended.slice(0, 3) : prepended;
        });
      })
      .catch(() => {
        // Ignore offline prefetch failures
      })
      .finally(() => {
        loadingBookIdsRef.current.delete(prevMeta.id);
      });
  }, [books]);

  const handleActiveScrollChapter = useCallback(
    (bId: number, ch: number, ratio: number) => {
      const targetBook = loadedBooksRef.current.find((b) => b.book.id === bId);
      const curBook = bookContentRef.current;
      if (targetBook && curBook?.book.id !== bId) {
        setBookContent(targetBook);
      }
      setCurrentChapter(ch);
      setTargetVerse(null);
      const bName = targetBook?.book.name ?? curBook?.book.name ?? '';
      if (bName) {
        recordVisit(bId, bName, ch, 1, true);
      }
      updateReadingPosition({
        bookId: bId,
        ...(bName ? { bookName: bName } : {}),
        chapterNumber: ch,
        scrollRatio: ratio,
      });
    },
    [recordVisit, updateReadingPosition],
  );

  const stepBook = useCallback(
    (delta: 1 | -1, edge?: 'start' | 'end') => {
      if (!bookContent) return;
      const idx = books.findIndex((b) => b.id === bookContent.book.id);
      const nextBook = delta > 0 ? books[idx + 1] : books[idx - 1];
      if (delta > 0 && idx >= 0 && nextBook) {
        void navigateTo(nextBook.id, 1, undefined, false, edge ?? 'start', 1);
      } else if (delta < 0 && idx > 0 && nextBook) {
        void navigateTo(nextBook.id, 1, undefined, false, edge ?? 'end', -1);
      }
    },
    [bookContent, books, navigateTo],
  );

  const stepChapter = useCallback(
    (delta: 1 | -1, edge?: 'start' | 'end') => {
      if (!bookContent) return;
      const targetEdge = edge ?? (delta < 0 && settings.readingMode === 'PAGINATED' ? 'end' : 'start');
      const nextCh = currentChapter + delta;
      if (nextCh >= 1 && nextCh <= bookContent.book.chapterCount) {
        void navigateTo(bookContent.book.id, nextCh, undefined, false, targetEdge, delta);
        return;
      }
      const idx = books.findIndex((b) => b.id === bookContent.book.id);
      const nextBook = delta > 0 ? books[idx + 1] : books[idx - 1];
      if (delta > 0 && idx >= 0 && nextBook) {
        void navigateTo(nextBook.id, 1, undefined, false, 'start', 1);
      } else if (delta < 0 && idx > 0 && nextBook) {
        void navigateTo(nextBook.id, nextBook.chapterCount, undefined, false, targetEdge, -1);
      }
    },
    [bookContent, currentChapter, books, settings.readingMode, navigateTo],
  );

  const handlePersistPosition = useCallback(
    (pageIndex: number, scrollRatio: number) => {
      updateReadingPosition({ spreadIndex: pageIndex, scrollRatio });
    },
    [updateReadingPosition],
  );

  // Comprehensive desktop keyboard navigation & shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPickerOpen(false);
        setArchiveOpen(false);
        setSettingsOpen(false);
        setInstallGuideOpen(false);
        setSearchInitialQuery(undefined);
        setSearchOpen(true);
        return;
      }

      if (e.isComposing) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) return;
      if (pickerOpen || searchOpen || archiveOpen || settingsOpen || installGuideOpen) return;

      const k = e.key;
      const lower = k.toLowerCase();

      if (k === 'Escape') {
        if (activeSelection) setActiveSelection(null);
        else if (historyMenuOpen) setHistoryMenuOpen(false);
        else if (chromeRevealed) setChromeRevealed(false);
      } else if (k === '/') {
        e.preventDefault();
        setSearchInitialQuery(undefined);
        setSearchOpen(true);
      } else if (lower === 'b' || lower === 'g') {
        e.preventDefault();
        setPickerInitialBookId(null);
        setPickerOpen(true);
      } else if (lower === 't') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (lower === 'a') {
        e.preventDefault();
        setArchiveOpen(true);
      } else if (activeView === 'HOME') {
        return;
      } else if (lower === 'h') {
        e.preventDefault();
        openHome(true);
      } else if (lower === 'm') {
        e.preventDefault();
        updateSettings((s) => ({
          ...s,
          readingMode: s.readingMode === 'PAGINATED' ? 'SCROLL' : 'PAGINATED',
        }));
      } else if (k === '[') {
        e.preventDefault();
        stepChapter(-1, 'start');
      } else if (k === ']') {
        e.preventDefault();
        stepChapter(1, 'start');
      } else if (k === '+' || k === '=') {
        e.preventDefault();
        handleStepFontSize(settings.fontSizeSp + 1);
      } else if (k === '-') {
        e.preventDefault();
        handleStepFontSize(settings.fontSizeSp - 1);
      } else if (k === '0') {
        e.preventDefault();
        handleStepFontSize(19);
      } else if (
        settings.readingMode === 'PAGINATED' &&
        (k === 'ArrowRight' ||
          k === 'PageDown' ||
          (k === ' ' &&
            !e.shiftKey &&
            tag !== 'BUTTON' &&
            tag !== 'A' &&
            targetEl?.getAttribute('role') !== 'tab'))
      ) {
        e.preventDefault();
        readerNavRef.current?.nextPage();
      } else if (
        settings.readingMode === 'PAGINATED' &&
        (k === 'ArrowLeft' ||
          k === 'PageUp' ||
          (k === ' ' &&
            e.shiftKey &&
            tag !== 'BUTTON' &&
            tag !== 'A' &&
            targetEl?.getAttribute('role') !== 'tab'))
      ) {
        e.preventDefault();
        readerNavRef.current?.prevPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    pickerOpen,
    searchOpen,
    archiveOpen,
    settingsOpen,
    installGuideOpen,
    activeSelection,
    historyMenuOpen,
    chromeRevealed,
    settings.readingMode,
    settings.fontSizeSp,
    updateSettings,
    handleStepFontSize,
    stepChapter,
    openHome,
  ]);

  const activeSelectionRef = useRef<ActiveTextSelection | null>(null);
  activeSelectionRef.current = activeSelection;
  const highlightsRef = useRef(archive.highlights);
  highlightsRef.current = archive.highlights;

  // Word selection
  const handleSelectVerseWord = useCallback(
    (targetBookId: number, targetChapter: number, verse: number, wordIdx: number) => {
      const targetBook =
        loadedBooksRef.current.find((b) => b.book.id === targetBookId) ??
        (bookContentRef.current?.book.id === targetBookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const curSel = activeSelectionRef.current;
      if (
        curSel &&
        curSel.bookId === targetBook.book.id &&
        curSel.chapterNumber === targetChapter &&
        curSel.startVerse === verse &&
        curSel.endVerse === verse &&
        curSel.startWordIdx === wordIdx &&
        curSel.endWordIdx === wordIdx
      ) {
        setActiveSelection(null);
        return;
      }

      const existingHl = highlightsRef.current.find(
        (h) =>
          h.bookId === targetBook.book.id &&
          h.chapterNumber === targetChapter &&
          verse >= h.verseNumber &&
          verse <= Math.max(h.verseNumber, h.endVerse) &&
          wordIdx >= (verse === h.verseNumber ? h.startWordIdx : 0) &&
          wordIdx <= (verse === Math.max(h.verseNumber, h.endVerse) ? h.endWordIdx : 100_000),
      );

      const sv = existingHl ? existingHl.verseNumber : verse;
      const ev = existingHl ? Math.max(existingHl.verseNumber, existingHl.endVerse) : verse;
      const sw = existingHl ? existingHl.startWordIdx : wordIdx;
      const ew = existingHl
        ? Math.min(existingHl.endWordIdx, Math.max(0, targetBook.wordCountForVerse(targetChapter, ev) - 1))
        : wordIdx;

      const exactQuote = targetBook.extractWordRangeQuote(targetChapter, sv, sw, ev, ew);
      setActiveSelection({
        bookId: targetBook.book.id,
        bookName: targetBook.book.name,
        bookShortName: targetBook.book.shortName,
        chapterNumber: targetChapter,
        startVerse: sv,
        endVerse: ev,
        startWordIdx: sw,
        endWordIdx: ew,
        exactQuote,
        referenceLabel:
          ev > sv
            ? `${targetBook.book.shortName} ${targetChapter}:${sv}–${ev}`
            : `${targetBook.book.shortName} ${targetChapter}:${sv}`,
        existingHighlightId: existingHl?.id,
      });
    },
    [],
  );

  const handleSelectVerse = useCallback(
    (targetBookId: number, targetChapter: number, verse: number) => {
      const targetBook =
        loadedBooksRef.current.find((b) => b.book.id === targetBookId) ??
        (bookContentRef.current?.book.id === targetBookId ? bookContentRef.current : null);
      if (!targetBook) return;
      const lastWord = Math.max(0, targetBook.wordCountForVerse(targetChapter, verse) - 1);
      const exactQuote = targetBook.extractWordRangeQuote(targetChapter, verse, 0, verse, lastWord);
      const existingHl = highlightsRef.current.find(
        (h) =>
          h.bookId === targetBook.book.id &&
          h.chapterNumber === targetChapter &&
          verse >= h.verseNumber &&
          verse <= Math.max(h.verseNumber, h.endVerse),
      );
      setActiveSelection({
        bookId: targetBook.book.id,
        bookName: targetBook.book.name,
        bookShortName: targetBook.book.shortName,
        chapterNumber: targetChapter,
        startVerse: verse,
        endVerse: verse,
        startWordIdx: 0,
        endWordIdx: lastWord,
        exactQuote,
        referenceLabel: `${targetBook.book.shortName} ${targetChapter}:${verse}`,
        existingHighlightId: existingHl?.id,
      });
    },
    [],
  );

  const handleSelectWholeVerse = useCallback(() => {
    if (!activeSelection) return;
    const targetBook =
      loadedBooksRef.current.find((b) => b.book.id === activeSelection.bookId) ?? bookContent;
    if (!targetBook) return;
    const lastWord = Math.max(
      0,
      targetBook.wordCountForVerse(activeSelection.chapterNumber, activeSelection.endVerse) - 1,
    );
    const exactQuote = targetBook.extractWordRangeQuote(
      activeSelection.chapterNumber,
      activeSelection.startVerse,
      0,
      activeSelection.endVerse,
      lastWord,
    );
    setActiveSelection({
      ...activeSelection,
      startWordIdx: 0,
      endWordIdx: lastWord,
      exactQuote,
    });
  }, [bookContent, activeSelection]);

  const handleApplyHighlight = useCallback(
    (color: HighlightColorKey, style: HighlightStyleKey) => {
      if (!activeSelection) return;
      updateSettings((s) => ({ ...s, lastHighlightStyle: style }));
      const removed = upsertHighlight({
        bookId: activeSelection.bookId,
        bookName: activeSelection.bookName,
        chapterNumber: activeSelection.chapterNumber,
        startVerse: activeSelection.startVerse,
        endVerse: activeSelection.endVerse,
        startWordIdx: activeSelection.startWordIdx,
        endWordIdx: activeSelection.endWordIdx,
        colorKey: color,
        styleKey: style,
        exactQuote: activeSelection.exactQuote,
        existingHighlightId: activeSelection.existingHighlightId,
      });
      setActiveSelection(null);
      if (removed) {
        setPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
      } else {
        setToast(`Highlighted ${activeSelection.referenceLabel}`);
      }
    },
    [activeSelection, updateSettings, upsertHighlight],
  );

  const handleCopySelection = useCallback(() => {
    if (!activeSelection) return;
    const formatted =
      settings.copyFormat === 'WITH_CITATION'
        ? `"${activeSelection.exactQuote}" — ${activeSelection.referenceLabel} (BSB)`
        : settings.copyFormat === 'WITH_VERSE_NUMBERS'
          ? `${activeSelection.startVerse} ${activeSelection.exactQuote}`
          : activeSelection.exactQuote;
    navigator.clipboard?.writeText(formatted).catch(() => {});
    setToast(`Copied ${activeSelection.referenceLabel}`);
  }, [activeSelection, settings.copyFormat]);

  const handleClearOmittedNotice = useCallback(() => setOmittedNotice(null), []);
  const handleClearSelection = useCallback(() => setActiveSelection(null), []);
  const handleRemoveHighlightFromReader = useCallback(
    (id: number) => {
      const removed = removeHighlight(id);
      setActiveSelection(null);
      if (removed) setPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
    },
    [removeHighlight],
  );
  const handleSaveNoteFromSelection = useCallback(
    (body: string) => {
      const sel = activeSelectionRef.current;
      if (!sel) return;
      const removed = saveNote(sel.bookId, sel.bookName, sel.chapterNumber, sel.startVerse, body);
      if (removed) setPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
      else setToast(`Saved note on ${sel.referenceLabel}`);
    },
    [saveNote],
  );
  const handleSaveNoteForVerse = useCallback(
    (bId: number, bName: string, ch: number, v: number, body: string) => {
      const removed = saveNote(bId, bName, ch, v, body);
      if (removed) setPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
      else setToast(`Saved note on ${bName} ${ch}:${v}`);
    },
    [saveNote],
  );
  const handleToggleBookmarkFromSelection = useCallback(() => {
    const sel = activeSelectionRef.current;
    if (!sel) return;
    const wasBookmarked = archive.bookmarks.some(
      (b) =>
        b.bookId === sel.bookId &&
        b.chapterNumber === sel.chapterNumber &&
        b.verseNumber === sel.startVerse,
    );
    toggleBookmark(sel.bookId, sel.bookName, sel.chapterNumber, sel.startVerse);
    setToast(
      wasBookmarked ? `Removed bookmark ${sel.referenceLabel}` : `Bookmarked ${sel.referenceLabel}`,
    );
  }, [archive.bookmarks, toggleBookmark]);
  const handleUpdateCopyFormat = useCallback(
    (fmt: CopyFormat) => updateSettings((s) => ({ ...s, copyFormat: fmt })),
    [updateSettings],
  );
  const handlePrevChapter = useCallback(() => stepChapter(-1), [stepChapter]);
  const handleNextChapter = useCallback(() => stepChapter(1), [stepChapter]);
  const handlePrevBook = useCallback(() => stepBook(-1, 'end'), [stepBook]);
  const handleNextBook = useCallback(() => stepBook(1, 'start'), [stepBook]);
  useEffect(() => {
    if (!historyMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (historyWrapRef.current && !historyWrapRef.current.contains(e.target as Node)) {
        setHistoryMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [historyMenuOpen]);

  const handleScrubToPassage = useCallback(
    (bId: number, ch: number) => navigateTo(bId, ch, undefined, true, 'start'),
    [navigateTo],
  );
  const handleJumpTo = useCallback(
    (bId: number, ch: number, v?: number, endV?: number, origin?: CrossRefReturnOrigin) => {
      if (origin) {
        setXrefReturnOrigin((cur) => cur ?? origin);
      }
      const startV = v ?? 1;
      setArrivalFlash({
        bookId: bId,
        chapterNumber: ch,
        startVerse: startV,
        endVerse: Math.max(startV, endV ?? startV),
        nonce: Date.now(),
      });
      return navigateTo(bId, ch, startV, true, 'start', 0, false, Boolean(origin));
    },
    [navigateTo],
  );
  const handlePageTurnAnimation = useCallback(
    (dir: 1 | -1) => stageRef.current?.triggerPageSweep(dir),
    [],
  );

  const handleResumeReading = useCallback(() => {
    const lr = settings.lastRead;
    void navigateTo(
      lr.bookId,
      lr.chapterNumber,
      lr.verseNumber > 1 ? lr.verseNumber : undefined,
      false,
      'restore',
      0,
      true,
    );
  }, [settings.lastRead, navigateTo]);

  const handleOpenSearchFromHome = useCallback(
    (initialQuery?: string) => {
      if (initialQuery && settings.searchScope === 'CURRENT_BOOK') {
        updateSettings((s) => ({ ...s, searchScope: 'ALL' }));
      }
      setSearchInitialQuery(initialQuery);
      setSearchOpen(true);
    },
    [settings.searchScope, updateSettings],
  );

  const handleOpenArchiveFromHome = useCallback(
    (tab?: ArchiveTab) => {
      if (tab) {
        updateSettings((s) => ({ ...s, archiveTab: tab }));
      }
      setArchiveOpen(true);
    },
    [updateSettings],
  );

  const handleCopyQuote = useCallback((text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setToast(`Copied ${label}`);
  }, []);

  return (
    <div
      className={`app-shell${chromeRevealed && activeView === 'READER' ? ' app-shell--chrome-revealed' : ''}${isPhoneLandscape ? ' app-shell--phone-landscape' : ''}`}
    >
      {/* Pure Three.js Atmospheric Light & 3D Transition Animation Stage (Zero 3D books/pages) */}
      <ThreeStage
        palette={palette}
        atmosphereEnabled={settings.ambientAtmosphere}
        animationsEnabled={settings.pageTurnAnimations}
        stageRef={stageRef}
      />

      <a href="#main-content" className="skip-link visually-hidden">
        Skip to content
      </a>

      {activeView === 'READER' && !chromeRevealed && (
        <button
          type="button"
          className="fullscreen-menu-reveal"
          aria-label="Show menus"
          title="Show menus"
          onClick={() => setChromeRevealed(true)}
        >
          <IconMenu size={16} />
        </button>
      )}

      {/* Minimal Architectural Header (Reader Mode) */}
      {activeView === 'READER' && (
        <header className="top-bar">
          <div className="top-bar__left">
            <button
              type="button"
              className="icon-btn"
              aria-label="Home and Index"
              title="Home & Index (H)"
              onClick={() => openHome(true)}
            >
              <IconHome size={17} />
            </button>

            <button
              type="button"
              className="passage-trigger"
              onClick={() => {
                setPickerInitialBookId(null);
                setPickerOpen(true);
              }}
              title="Books & Chapters (B)"
            >
              <IconBooks size={16} />
              <span className="passage-trigger__book">
                {bookContent?.book.name ?? 'Berean Standard Bible'}
              </span>
              {bookContent && <span className="passage-trigger__chapter">{currentChapter}</span>}
            </button>

            {(() => {
              const jumpHistory = archive.jumpHistory;
              const triggerEntry =
                jumpHistory.find(
                  (h) => !(h.bookId === bookContent?.book.id && h.chapterNumber === currentChapter),
                ) ?? jumpHistory[0];
              if (!triggerEntry) return null;
              return (
                <div className="history-wrap" ref={historyWrapRef}>
                  <button
                    type="button"
                    className="editorial-btn editorial-btn--compact history-trigger"
                    title={`History (${jumpHistory.length})`}
                    aria-label={`History (${jumpHistory.length})`}
                    aria-expanded={historyMenuOpen}
                    onClick={() => setHistoryMenuOpen((v) => !v)}
                  >
                    <IconHistory size={14} />
                    <span>{triggerEntry.label}</span>
                    {jumpHistory.length > 1 && (
                      <span className="history-count">{jumpHistory.length}</span>
                    )}
                    <IconChevronDown size={12} />
                  </button>

                  {historyMenuOpen && (
                    <div className="history-menu" role="menu" aria-label="Reading history">
                      <div className="history-menu__head">
                        <span>History</span>
                        <button
                          type="button"
                          className="text-action"
                          onClick={() => {
                            clearJumpHistory();
                            setHistoryMenuOpen(false);
                          }}
                        >
                          Clear
                        </button>
                      </div>
                      {jumpHistory.map((pt, idx) => {
                        const isCurrent =
                          bookContent?.book.id === pt.bookId && currentChapter === pt.chapterNumber;
                        return (
                          <button
                            key={`${pt.bookId}:${pt.chapterNumber}:${pt.verseNumber}:${idx}`}
                            type="button"
                            role="menuitem"
                            className={`history-menu__item ${isCurrent ? 'is-current' : ''}`}
                            onClick={() => {
                              setHistoryMenuOpen(false);
                              void navigateTo(pt.bookId, pt.chapterNumber, pt.verseNumber, true);
                            }}
                          >
                            <IconHistory size={13} />
                            <span>{pt.label}</span>
                            {isCurrent && <span className="history-menu__badge">Current</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="top-bar__right">
            <div className="segmented-group" role="group" aria-label="Reading mode">
              <button
                type="button"
                aria-pressed={settings.readingMode === 'PAGINATED'}
                className={`editorial-btn editorial-btn--compact ${settings.readingMode === 'PAGINATED' ? 'is-active' : ''}`}
                onClick={() => updateSettings((s) => ({ ...s, readingMode: 'PAGINATED' }))}
                title="Paginated Pages (M)"
              >
                <IconCodex size={15} />
                <span>Pages</span>
              </button>
              <button
                type="button"
                aria-pressed={settings.readingMode === 'SCROLL'}
                className={`editorial-btn editorial-btn--compact ${settings.readingMode === 'SCROLL' ? 'is-active' : ''}`}
                onClick={() => updateSettings((s) => ({ ...s, readingMode: 'SCROLL' }))}
                title="Continuous Scroll (M)"
              >
                <IconScroll size={15} />
                <span>Scroll</span>
              </button>
            </div>

            <button
              type="button"
              className="icon-btn"
              aria-label="Search Scripture"
              title="Search (/ or Ctrl+K)"
              onClick={() => {
                setSearchInitialQuery(undefined);
                setSearchOpen(true);
              }}
            >
              <IconSearch size={18} />
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label="Study Archive"
              title="Study Archive (A)"
              onClick={() => setArchiveOpen(true)}
            >
              <IconArchive size={18} />
            </button>

            <button
              type="button"
              className="icon-btn"
              aria-label="Typography and Settings"
              title="Typography & Settings (T)"
              onClick={() => setSettingsOpen(true)}
            >
              <IconType size={18} />
            </button>
          </div>
        </header>
      )}

      {/* Main Workspace: Home/Index or Crisp Editorial Reader */}
      <main id="main-content" className="stage-main" tabIndex={-1}>
        {activeView === 'HOME' ? (
          <HomePage
            books={books}
            archive={archive}
            settings={settings}
            loading={loading}
            loadError={loadError}
            pwaInstalled={pwaInstall.isInstalled}
            pwaInstalling={pwaInstall.installing}
            onInstallApp={handleInstallApp}
            onRetryLoad={() => setStartupRetryNonce((n) => n + 1)}
            onResumeReading={handleResumeReading}
            onOpenPassage={(bId, ch, v) => void navigateTo(bId, ch, v, true, 'start', 0, true)}
            onOpenSearch={handleOpenSearchFromHome}
            onOpenArchive={handleOpenArchiveFromHome}
            onOpenSettings={() => setSettingsOpen(true)}
            onCopyQuote={handleCopyQuote}
          />
        ) : (
          <>
            {loading && <div className="loading-banner">Opening Berean Standard Bible…</div>}

            {!loading && loadError && !bookContent && (
              <div className="loading-banner" role="alert">
                <div style={{ textAlign: 'center', maxWidth: 420, padding: '0 20px' }}>
                  <p style={{ margin: '0 0 12px', textTransform: 'none', letterSpacing: '0.02em' }}>
                    Could not open Berean Standard Bible.
                  </p>
                  <p
                    style={{
                      margin: '0 0 16px',
                      fontSize: 12,
                      opacity: 0.75,
                      textTransform: 'none',
                      letterSpacing: 'normal',
                    }}
                  >
                    {loadError}
                  </p>
                  <button
                    type="button"
                    className="editorial-btn editorial-btn--primary"
                    onClick={() => setStartupRetryNonce((n) => n + 1)}
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {!loading && bookContent && (
              <ScrollReader
                books={books}
                bookContent={bookContent}
                loadedBooks={loadedBooks}
                chapterNumber={currentChapter}
                targetVerse={targetVerse}
                arrivalFlash={arrivalFlash}
                scrollNonce={scrollNonce}
                landingEdge={landingEdge}
                chapterEnterDir={chapterEnterDir}
                chapterAnimNonce={chapterAnimNonce}
                hasPrevChapter={hasPrevChapter}
                hasNextChapter={hasNextChapter}
                hasPrevBook={hasPrevBook}
                hasNextBook={hasNextBook}
                omittedNotice={omittedNotice}
                initialPageIndex={settings.lastRead.spreadIndex ?? 0}
                initialScrollRatio={settings.lastRead.scrollRatio ?? 0}
                settings={settings}
                palette={palette}
                archive={archive}
                activeSelection={activeSelection}
                navRef={readerNavRef}
                onClearOmittedNotice={handleClearOmittedNotice}
                onSelectVerseWord={handleSelectVerseWord}
                onSelectVerse={handleSelectVerse}
                onSelectWholeVerse={handleSelectWholeVerse}
                onRevealChrome={handleRevealChrome}
                onClearSelection={handleClearSelection}
                onApplyHighlight={handleApplyHighlight}
                onRemoveHighlight={handleRemoveHighlightFromReader}
                onSaveNote={handleSaveNoteFromSelection}
                onSaveNoteForVerse={handleSaveNoteForVerse}
                onToggleBookmark={handleToggleBookmarkFromSelection}
                onCopySelection={handleCopySelection}
                onUpdateCopyFormat={handleUpdateCopyFormat}
                onPrevChapter={handlePrevChapter}
                onNextChapter={handleNextChapter}
                onPrevBook={handlePrevBook}
                onNextBook={handleNextBook}
                onEnsureNextBook={ensureNextBook}
                onEnsurePrevBook={ensurePrevBook}
                onActiveScrollChapter={handleActiveScrollChapter}
                onScrubToPassage={handleScrubToPassage}
                onJumpTo={handleJumpTo}
                onPersistPosition={handlePersistPosition}
                onPageTurnAnimation={handlePageTurnAnimation}
                onStepFontSize={handleStepFontSize}
              />
            )}
          </>
        )}
      </main>

      {/* Native <dialog> Modals */}
      <BooksDialog
        open={pickerOpen}
        books={books}
        currentBookId={bookContent?.book.id ?? 1}
        currentChapter={currentChapter}
        initialBookId={pickerInitialBookId}
        filterTestament={settings.pickerTestamentFilter}
        visitedChaptersByBook={archive.visitedChaptersByBook}
        onChangeFilterTestament={(filter) =>
          updateSettings((s) => ({ ...s, pickerTestamentFilter: filter }))
        }
        onSelectPassage={(bId, ch, v) => navigateTo(bId, ch, v, true)}
        onQuickJump={async (q) => {
          try {
            const parsed = await bibleRepo.parseReference(q);
            if (parsed) {
              void navigateTo(parsed.book.id, parsed.chapter, parsed.verse, true);
            } else {
              setToast(`Could not parse reference “${q}”`);
            }
          } catch {
            setToast(`Could not parse reference “${q}”`);
          }
        }}
        onClose={() => {
          setPickerOpen(false);
          setPickerInitialBookId(null);
        }}
      />

      <SearchDialog
        open={searchOpen}
        initialQuery={searchInitialQuery}
        currentBookId={bookContent?.book.id ?? settings.lastRead.bookId ?? 1}
        currentBookShortName={bookContent?.book.shortName ?? settings.lastRead.bookName ?? 'Book'}
        scope={settings.searchScope}
        onChangeScope={(scope) => updateSettings((s) => ({ ...s, searchScope: scope }))}
        onOpenResult={(bId, ch, v) => navigateTo(bId, ch, v, true)}
        onOpenBookDetails={(bId) => {
          setSearchOpen(false);
          setPickerInitialBookId(bId);
          setPickerOpen(true);
        }}
        onClose={() => {
          setSearchOpen(false);
          setSearchInitialQuery(undefined);
        }}
      />

      <ArchiveDialog
        open={archiveOpen}
        archive={archive}
        tab={settings.archiveTab}
        onChangeTab={(tab) => updateSettings((s) => ({ ...s, archiveTab: tab }))}
        onJumpTo={(bId, ch, v) => navigateTo(bId, ch, v, true)}
        onRemoveHighlight={(id) => {
          const removed = removeHighlight(id);
          if (removed) setPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
        }}
        onRemoveNote={(vid) => {
          const removed = removeNote(vid);
          if (removed) setPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
        }}
        onRemoveBookmark={(vid) => {
          const removed = removeBookmark(vid);
          if (removed) setPendingUndo({ kind: 'bookmark', label: 'Removed bookmark', item: removed });
        }}
        onClose={() => setArchiveOpen(false)}
      />

      <DisplaySettingsDialog
        open={settingsOpen}
        settings={settings}
        onUpdate={updateSettings}
        onExportJson={() => {
          downloadTextFile('bsbapp-archive.json', exportJson(), 'application/json');
          setToast('Exported JSON study archive');
        }}
        onExportMarkdown={() => {
          downloadTextFile('bsbapp-notes.md', exportMarkdown(), 'text/markdown');
          setToast('Exported Markdown study archive');
        }}
        onImportJson={(raw) => {
          const ok = importJson(raw);
          setToast(ok ? 'Restored study archive' : 'Invalid backup JSON file');
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <InstallAppDialog
        open={installGuideOpen}
        platformHint={pwaInstall.platformHint}
        onClose={() => setInstallGuideOpen(false)}
      />

      {/* Persistent Return Bar after Cross-Reference Jump */}
      {activeView === 'READER' && xrefReturnOrigin && (
        <div className="xref-return-bar" role="region" aria-label="Return to previous passage">
          <button
            type="button"
            className="xref-return-bar__btn"
            onClick={() => {
              const origin = xrefReturnOrigin;
              setXrefReturnOrigin(null);
              void navigateTo(origin.bookId, origin.chapterNumber, origin.verseNumber, false);
            }}
          >
            <span className="xref-return-bar__arrow" aria-hidden="true">
              ←
            </span>
            <span>Back to {xrefReturnOrigin.label}</span>
          </button>
          <button
            type="button"
            className="xref-return-bar__close"
            aria-label="Dismiss return bar"
            title="Dismiss"
            onClick={() => setXrefReturnOrigin(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* Toast, Undo & Build Update Notification */}
      {(pendingUndo || toast || pendingUpdate) && (
        <div
          className="toast-bar"
          role="status"
          aria-live="polite"
          onMouseEnter={() => setToastPaused(true)}
          onMouseLeave={() => setToastPaused(false)}
          onFocus={() => setToastPaused(true)}
          onBlur={() => setToastPaused(false)}
        >
          <span>
            {pendingUndo
              ? pendingUndo.label
              : toast
                ? toast
                : 'New version available'}
          </span>
          {pendingUndo ? (
            <button
              type="button"
              className="toast-bar__undo"
              onClick={() => {
                if (pendingUndo.kind === 'highlight') restoreHighlight(pendingUndo.item);
                else if (pendingUndo.kind === 'note') restoreNote(pendingUndo.item);
                else restoreBookmark(pendingUndo.item);
                setPendingUndo(null);
              }}
            >
              Undo
            </button>
          ) : (
            !toast &&
            pendingUpdate && (
              <button
                type="button"
                className="toast-bar__undo"
                onClick={() => pendingUpdate.apply()}
              >
                Refresh
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
