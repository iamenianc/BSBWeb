import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { OmittedVerseNotice } from '../components/ScrollReader';
import { bibleRepo } from '../data/bibleRepository';
import {
  type ActiveTextSelection,
  type BookContent,
  type BookEntity,
  type CrossRefReturnOrigin,
  type LastReadPosition,
  type NavigationHistoryItem,
  type ReaderSettings,
  type XrefArrivalFlash,
  verseKey,
} from '../data/models';
import { TOC_BOOK_ID, buildTocBookContent } from '../data/tocBook';
import type { ThreeStageHandle } from '../three/ThreeStage';

export type AppView = 'HOME' | 'READER';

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

interface UseBibleNavigationOptions {
  settings: ReaderSettings;
  stageRef: MutableRefObject<ThreeStageHandle | null>;
  activeSelectionRef: MutableRefObject<ActiveTextSelection | null>;
  onDismissTransientUi: (opts?: { closePicker?: boolean }) => void;
  onToast: (message: string) => void;
  pushJumpHistory: (item: NavigationHistoryItem) => void;
  recordVisit: (
    bookId: number,
    bookName: string,
    chapterNumber: number,
    verseNumber?: number,
    preservePosition?: boolean,
  ) => void;
  updateReadingPosition: (patch: Partial<LastReadPosition>) => void;
}

export function useBibleNavigation({
  settings,
  stageRef,
  activeSelectionRef,
  onDismissTransientUi,
  onToast,
  pushJumpHistory,
  recordVisit,
  updateReadingPosition,
}: UseBibleNavigationOptions) {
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
  const [targetTocBookId, setTargetTocBookId] = useState<number | null>(null);
  const [scrollNonce, setScrollNonce] = useState(1);
  const [landingEdge, setLandingEdge] = useState<'restore' | 'start' | 'end'>('restore');
  const [chapterEnterDir, setChapterEnterDir] = useState<1 | -1 | 0>(0);
  const [chapterAnimNonce, setChapterAnimNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startupRetryNonce, setStartupRetryNonce] = useState(0);
  const [omittedNotice, setOmittedNotice] = useState<OmittedVerseNotice | null>(null);
  const [xrefReturnOrigin, setXrefReturnOrigin] = useState<CrossRefReturnOrigin | null>(null);
  const [arrivalFlash, setArrivalFlash] = useState<XrefArrivalFlash | null>(null);

  const navReqIdRef = useRef(0);
  const loadingBookIdsRef = useRef<Set<number>>(new Set());
  const loadedBooksRef = useRef<BookContent[]>([]);
  loadedBooksRef.current = loadedBooks;
  const bookContentRef = useRef<BookContent | null>(null);
  bookContentRef.current = bookContent;

  // The TOC is its own book: opening it swaps in the discrete TOC book
  // content rather than piggybacking on Genesis 1.
  const openTocView = useCallback(
    (bookId?: number) => {
      onDismissTransientUi();
      setOmittedNotice(null);
      setArrivalFlash(null);
      setXrefReturnOrigin(null);
      const tocContent = buildTocBookContent();
      setBookContent(tocContent);
      setLoadedBooks([tocContent]);
      setCurrentChapter(1);
      setTargetVerse(null);
      setTargetTocBookId(bookId ?? 0);
      setLandingEdge('start');
      setChapterEnterDir(0);
      setScrollNonce((n) => n + 1);
      setActiveView('READER');
      if (window.location.hash !== '#TOC') {
        window.history.pushState(null, '', '#TOC');
      }
    },
    [onDismissTransientUi],
  );

  useEffect(() => {
    if (!arrivalFlash) return;
    const t = window.setTimeout(() => {
      setArrivalFlash((cur) => (cur?.nonce === arrivalFlash.nonce ? null : cur));
    }, 2400);
    return () => window.clearTimeout(t);
  }, [arrivalFlash]);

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

        if (window.location.hash.replace(/^#/, '').trim().toLowerCase() === 'toc') {
          openTocView();
          return;
        }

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
          setLoadError(err instanceof Error ? err.message : "Unable to load Student's Bible.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [startupRetryNonce, openTocView]);

  // Sync document title & URL hash
  useEffect(() => {
    if (activeView === 'HOME') {
      document.title = "Student's Bible — Free Online Bible Reader";
      return;
    }
    if (!bookContent) return;
    if (bookContent.book.id === TOC_BOOK_ID) {
      document.title = "Table of Contents | Student's Bible";
      if (window.location.hash !== '#TOC') {
        window.history.replaceState(null, '', '#TOC');
      }
      return;
    }
    document.title = `${bookContent.book.name} ${currentChapter} | Student's Bible`;
    const nextHash = `#${bookContent.book.code}/${currentChapter}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [activeView, bookContent, currentChapter]);

  const openHome = useCallback(
    (pushHistory = true) => {
      onDismissTransientUi();
      setXrefReturnOrigin(null);
      setArrivalFlash(null);
      setActiveView('HOME');
      if (pushHistory && window.location.hash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    },
    [onDismissTransientUi],
  );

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
      const curSelection = activeSelectionRef.current;
      const departVerse =
        curSelection?.startVerse ?? (targetVerse && targetVerse > 1 ? targetVerse : 1);
      if (
        !comingFromHome &&
        recordHistory &&
        bookContent &&
        bookContent.book.id !== TOC_BOOK_ID &&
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

      onDismissTransientUi({ closePicker: true });

      let loaded: BookContent;
      try {
        loaded =
          loadedBooksRef.current.find((b) => b.book.id === bookId) ??
          (bookContent?.book.id === bookId ? bookContent : await bibleRepo.getBookContent(bookId));
      } catch {
        if (reqId === navReqIdRef.current) {
          onToast('Could not load passage offline');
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
      setTargetTocBookId(null);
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
    [
      bookContent,
      books,
      currentChapter,
      targetVerse,
      activeSelectionRef,
      stageRef,
      onDismissTransientUi,
      onToast,
      pushJumpHistory,
      recordVisit,
      updateReadingPosition,
    ],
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
      if (lower === 'toc') {
        openTocView();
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
  }, [books, navigateTo, openHome, openTocView]);

  const isTocBook = bookContent?.book.id === TOC_BOOK_ID;
  const curBookIdx = bookContent ? books.findIndex((b) => b.id === bookContent.book.id) : -1;
  const hasPrevBook = !isTocBook && curBookIdx > 0;
  const hasNextBook = isTocBook || (curBookIdx >= 0 && curBookIdx + 1 < books.length);
  const hasPrevChapter = !isTocBook && Boolean(bookContent && (currentChapter > 1 || hasPrevBook));
  const hasNextChapter =
    isTocBook ||
    Boolean(
      bookContent && (currentChapter < bookContent.book.chapterCount || hasNextBook),
    );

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
      if (bookContentRef.current?.book.id === TOC_BOOK_ID) return;
      const targetBook = loadedBooksRef.current.find((b) => b.book.id === bId);
      const curBook = bookContentRef.current;
      if (targetBook && curBook?.book.id !== bId) {
        setBookContent(targetBook);
      }
      setCurrentChapter(ch);
      setTargetVerse(null);
      setTargetTocBookId(null);
      setLandingEdge('start');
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
      if (bookContent.book.id === TOC_BOOK_ID) {
        if (delta > 0) void navigateTo(1, 1, undefined, false, 'start', 1);
        return;
      }
      const idx = books.findIndex((b) => b.id === bookContent.book.id);
      const nextBook = delta > 0 ? books[idx + 1] : books[idx - 1];
      if (delta > 0 && idx >= 0 && nextBook) {
        void navigateTo(nextBook.id, 1, undefined, false, edge ?? 'start', 1);
      } else if (delta < 0 && idx > 0 && nextBook) {
        void navigateTo(nextBook.id, nextBook.chapterCount, undefined, false, edge ?? 'end', -1);
      }
    },
    [bookContent, books, navigateTo],
  );

  const stepChapter = useCallback(
    (delta: 1 | -1, edge?: 'start' | 'end') => {
      if (!bookContent) return;
      if (bookContent.book.id === TOC_BOOK_ID) {
        if (delta > 0) void navigateTo(1, 1, undefined, false, 'start', 1);
        return;
      }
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

  const handleClearOmittedNotice = useCallback(() => setOmittedNotice(null), []);
  const handlePrevChapter = useCallback(() => stepChapter(-1), [stepChapter]);
  const handleNextChapter = useCallback(() => stepChapter(1), [stepChapter]);
  const handlePrevBook = useCallback(() => stepBook(-1, 'end'), [stepBook]);
  const handleNextBook = useCallback(() => stepBook(1, 'start'), [stepBook]);

  const handleScrubToPassage = useCallback(
    (bId: number, ch: number) => {
      const curBook = bookContentRef.current;
      const navigatedAway =
        curBook != null && (curBook.book.id !== bId || currentChapter !== ch);
      if (navigatedAway) {
        const originVerse =
          settings.lastRead.bookId === curBook.book.id &&
          settings.lastRead.chapterNumber === currentChapter &&
          settings.lastRead.verseNumber > 1
            ? settings.lastRead.verseNumber
            : 1;
        const label =
          originVerse > 1
            ? `${curBook.book.shortName} ${currentChapter}:${originVerse}`
            : `${curBook.book.shortName} ${currentChapter}`;
        setXrefReturnOrigin((cur) => {
          if (cur && cur.bookId === bId && cur.chapterNumber === ch) return null;
          return (
            cur ?? {
              bookId: curBook.book.id,
              bookShortName: curBook.book.shortName,
              chapterNumber: currentChapter,
              verseNumber: originVerse,
              label,
            }
          );
        });
      }
      return navigateTo(bId, ch, undefined, true, 'start', 0, false, navigatedAway);
    },
    [currentChapter, navigateTo, settings.lastRead],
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

  const retryStartup = useCallback(() => setStartupRetryNonce((n) => n + 1), []);

  return {
    activeView,
    books,
    bookContent,
    bookContentRef,
    loadedBooks,
    loadedBooksRef,
    currentChapter,
    targetVerse,
    targetTocBookId,
    scrollNonce,
    landingEdge,
    chapterEnterDir,
    chapterAnimNonce,
    loading,
    loadError,
    omittedNotice,
    xrefReturnOrigin,
    setXrefReturnOrigin,
    arrivalFlash,
    hasPrevBook,
    hasNextBook,
    hasPrevChapter,
    hasNextChapter,
    openHome,
    navigateTo,
    ensureNextBook,
    ensurePrevBook,
    handleActiveScrollChapter,
    stepChapter,
    handlePrevChapter,
    handleNextChapter,
    handlePrevBook,
    handleNextBook,
    handlePersistPosition,
    handleClearOmittedNotice,
    handleScrubToPassage,
    handleJumpTo,
    handleOpenToc: openTocView,
    handleResumeReading,
    retryStartup,
  };
}
