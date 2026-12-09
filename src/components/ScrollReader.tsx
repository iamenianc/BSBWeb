import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo } from '../data/bibleRepository';
import { TOC_BOOK_ID } from '../data/tocBook';
import {
  type ActiveTextSelection,
  type BibleTocPayload,
  type BookContent,
  type BookEntity,
  type CopyFormat,
  type CrossRefReturnOrigin,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type OmittedVerseEntity,
  type ReaderSettings,
  type WebUserArchive,
  type XrefArrivalFlash,
  verseIdOf,
  verseKey,
  highlightWordRangeForVerse,
} from '../data/models';
import type { BsbPalette } from '../theme/palettes';
import { useViewportFlags } from '../utils/viewport';
import { type BookApparatus, ChapterSection } from './ChapterBlocks';
import { IconChevronLeft, IconChevronRight } from './Icons';
import { BibleFrontMatterToc } from './reader/BibleFrontMatterToc';
import { ReaderBottomDock } from './reader/ReaderBottomDock';
import { useChapterScrubber } from './reader/useChapterScrubber';
import { usePinchMenuGesture } from './reader/usePinchMenuGesture';
import { ReferenceSheet } from './reader/ReferenceSheet';
import { SectionSummaryBar } from './reader/SectionSummaryBar';
import { SelectionToolbar } from './reader/SelectionToolbar';
import { SelectionHandles } from './reader/SelectionHandles';
import type { WordPos } from './reader/selectionRange';
import { VersePeekBar } from './reader/VersePeekBar';
import {
  computeBookApparatus,
  resolveBookTitleHeader,
  useReaderArchiveMaps,
} from './reader/readerApparatus';
import { resolveSegmentTap } from './reader/segmentTap';
import { usePaginatedReader } from './reader/usePaginatedReader';
import { type TapRecord, usePressAndHoldVerse } from './reader/usePressAndHoldVerse';
import { useReaderOverlays } from './reader/useReaderOverlays';
import { useScrollModeReader } from './reader/useScrollModeReader';

export interface ReaderNavHandle {
  nextPage: () => void;
  prevPage: () => void;
}

export interface OmittedVerseNotice {
  key: string;
  bookId: number;
  chapterNumber: number;
  anchorVerse: number;
  requestedVerse: number;
  omitted: OmittedVerseEntity;
}

interface ScrollReaderProps {
  books: BookEntity[];
  bookContent: BookContent;
  loadedBooks: BookContent[];
  chapterNumber: number;
  targetVerse: number | null;
  targetTocBookId?: number | null;
  arrivalFlash?: XrefArrivalFlash | null;
  scrollNonce: number;
  landingEdge: 'restore' | 'start' | 'end';
  chapterEnterDir: 1 | -1 | 0;
  chapterAnimNonce: number;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  hasPrevBook: boolean;
  hasNextBook: boolean;
  omittedNotice: OmittedVerseNotice | null;
  initialPageIndex: number;
  initialScrollRatio: number;
  settings: ReaderSettings;
  palette: BsbPalette;
  archive: WebUserArchive;
  activeSelection: ActiveTextSelection | null;
  navRef?: React.MutableRefObject<ReaderNavHandle | null>;
  onClearOmittedNotice: () => void;
  onSelectVerseWord: (bookId: number, chapter: number, verse: number, wordIdx: number) => void;
  onSelectVerse: (bookId: number, chapter: number, verse: number) => void;
  onSelectWholeVerse: () => void;
  onSelectWordRange: (bookId: number, chapter: number, a: WordPos, b: WordPos) => void;
  onRevealChrome?: () => void;
  onClearSelection: () => void;
  onApplyHighlight: (color: HighlightColorKey, style: HighlightStyleKey) => void;
  onRemoveHighlight: (id: number) => void;
  onSaveNote: (body: string) => void;
  onSaveNoteForVerse: (
    bookId: number,
    bookName: string,
    chapter: number,
    verse: number,
    body: string,
  ) => void;
  onToggleBookmark: () => void;
  onCopySelection: () => void;
  onUpdateCopyFormat: (fmt: CopyFormat) => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onPrevBook: () => void;
  onNextBook: () => void;
  onEnsureNextBook: () => void;
  onEnsurePrevBook: () => void;
  onActiveScrollChapter: (bookId: number, chapter: number, scrollRatio: number) => void;
  onScrubToPassage: (bookId: number, chapter: number) => void;
  onJumpTo: (
    bookId: number,
    chapter: number,
    verse?: number,
    endVerse?: number,
    origin?: CrossRefReturnOrigin,
  ) => void;
  onPersistPosition: (pageIndex: number, scrollRatio: number) => void;
  onPageTurnAnimation: (dir: 1 | -1) => void;
  onStepFontSize: (nextSize: number, silent?: boolean) => void;
  onOpenBooks: () => void;
  onOpenSettings: () => void;
}

const EMPTY_HIGHLIGHTS: HighlightItem[] = [];

export function ScrollReader({
  books,
  bookContent,
  loadedBooks,
  chapterNumber,
  targetVerse,
  targetTocBookId = null,
  arrivalFlash = null,
  scrollNonce,
  landingEdge,
  chapterEnterDir,
  chapterAnimNonce,
  hasPrevChapter,
  hasNextChapter,
  hasPrevBook,
  hasNextBook,
  omittedNotice,
  initialPageIndex,
  initialScrollRatio,
  settings,
  palette,
  archive,
  activeSelection,
  navRef,
  onClearOmittedNotice,
  onSelectVerseWord,
  onSelectVerse,
  onSelectWholeVerse,
  onSelectWordRange,
  onRevealChrome,
  onClearSelection,
  onApplyHighlight,
  onRemoveHighlight,
  onSaveNote,
  onSaveNoteForVerse,
  onToggleBookmark,
  onCopySelection,
  onUpdateCopyFormat,
  onPrevChapter,
  onNextChapter,
  onPrevBook,
  onNextBook,
  onEnsureNextBook,
  onEnsurePrevBook,
  onActiveScrollChapter,
  onScrubToPassage,
  onJumpTo,
  onPersistPosition,
  onPageTurnAnimation,
  onStepFontSize,
  onOpenBooks,
  onOpenSettings,
}: ScrollReaderProps) {
  // The Table of Contents is a discrete book (id 0): it renders as this book's
  // content, never as front matter prepended to Genesis — and it always reads
  // as continuous scroll, whatever the global reading mode is.
  const isTocView = bookContent.book.id === TOC_BOOK_ID;
  const isPaginated = settings.readingMode === 'PAGINATED' && !isTocView;
  const { isPhonePortrait, isPhoneLandscape } = useViewportFlags();
  const isPhone = isPhonePortrait || isPhoneLandscape;
  // Reserve per-column insets for left highlight bars and right reference/note gutter buttons
  // so they are never clipped by `.paginated-viewport` (`overflow: hidden`).
  const pagColPadLeft = 16;
  const pagColPadRight = isPhonePortrait ? 24 : 28;
  const effectiveLoadedBooks = useMemo(
    () => (loadedBooks.length > 0 ? loadedBooks : [bookContent]),
    [loadedBooks, bookContent],
  );

  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const sheetAnimRef = useRef<Animation | null>(null);
  const lastGestureAtRef = useRef<number>(0);

  usePinchMenuGesture({
    targetRef: workspaceRef,
    enabled: isPhone,
    lastGestureAtRef,
    onOpenBooks,
    onOpenDisplay: onOpenSettings,
  });
  const lastTapRef = useRef<TapRecord | null>(null);
  const dismissedFloatingAtRef = useRef<number>(0);
  const pendingOpenNoteRef = useRef(false);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Interactive reader editing & toc states
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [copyFormatOpen, setCopyFormatOpen] = useState(false);
  const [inlineEditingKey, setInlineEditingKey] = useState<string | null>(null);
  const [inlineNoteDraft, setInlineNoteDraft] = useState('');
  const [collapsedNotes, setCollapsedNotes] = useState<Set<string>>(() => new Set());
  const [bibleToc, setBibleToc] = useState<BibleTocPayload | null>(null);
  const [highlightStyle, setHighlightStyle] = useState<HighlightStyleKey>(settings.lastHighlightStyle);

  const {
    sheetRef,
    pagStageRef,
    pagViewportRef,
    pagFlowRef,
    pagTurnStageRef,
    pageIndex,
    pageCount,
    colWidth,
    colGap,
    pageStep,
    isTwoCol,
    pagVerseSpan,
    pagActiveChapter,
    pagTocLocation,
    tocAlignX,
    goNextPage,
    goPrevPage,
    jumpToTocChapter: jumpPaginatedTocChapter,
  } = usePaginatedReader({
    isPaginated,
    bookId: bookContent.book.id,
    chapterNumber,
    targetVerse,
    targetTocBookId,
    bibleToc,
    scrollNonce,
    landingEdge,
    initialPageIndex,
    hasPrevChapter,
    hasNextChapter,
    hasPrevBook,
    hasNextBook,
    settings,
    pagColPadLeft,
    pagColPadRight,
    notesCount: archive.notes.length,
    collapsedNotes,
    isPhonePortrait,
    isPhoneLandscape,
    navRef,
    sheetAnimRef,
    lastGestureAtRef,
    onPrevChapter,
    onNextChapter,
    onPrevBook,
    onNextBook,
    onActiveScrollChapter,
    onPersistPosition,
    onPageTurnAnimation,
    onStepFontSize,
  });

  const {
    scrollerRef,
    scrollColRef,
    scrollVerseSpan,
    scrollTocLocation,
    handleScroll,
    jumpToTocChapter: jumpScrollTocChapter,
  } = useScrollModeReader({
    isPaginated,
    bookContent,
    effectiveLoadedBooks,
    chapterNumber,
    targetVerse,
    targetTocBookId,
    bibleToc,
    scrollNonce,
    landingEdge,
    initialScrollRatio,
    settings,
    isPhonePortrait,
    isPhoneLandscape,
    onEnsureNextBook,
    onEnsurePrevBook,
    onActiveScrollChapter,
    onPersistPosition,
    onStepFontSize,
  });

  usePressAndHoldVerse({
    workspaceRef,
    lastGestureAtRef,
    lastTapRef,
    dismissedFloatingAtRef,
    onSelectVerse,
    onSelectWordRange,
  });

  useEffect(() => {
    setHighlightStyle(settings.lastHighlightStyle);
  }, [settings.lastHighlightStyle]);

  useEffect(() => {
    if (!isTocView || bibleToc !== null) return;
    let cancelled = false;
    void bibleRepo.getBibleToc().then((data) => {
      if (!cancelled && data) setBibleToc(data);
    });
    return () => {
      cancelled = true;
    };
  }, [isTocView, bibleToc]);

  const handleCloseCopyFormat = useCallback(() => setCopyFormatOpen(false), []);

  const {
    versePeek,
    setVersePeek,
    referenceSheet,
    setReferenceSheet,
    sectionSummaries,
    activeSectionSummary,
    setActiveSectionSummary,
    showAllXrefs,
    setShowAllXrefs,
    dismissAllOverlays,
    handleOpenSectionSummary,
    handleToggleSectionSummary,
    openReferencesFor,
    handlePeekVerse,
  } = useReaderOverlays({
    bookContent,
    effectiveLoadedBooks,
    pageIndex,
    showSectionHeadings: settings.showSectionHeadings,
    activeSelection,
    omittedNotice,
    copyFormatOpen,
    dismissedFloatingAtRef,
    onCloseCopyFormat: handleCloseCopyFormat,
    onClearSelection,
    onClearOmittedNotice,
  });

  const handleTocNavigate = useCallback(
    (bId: number, ch: number, v?: number) => {
      dismissAllOverlays();
      onJumpTo(bId, ch, v);
    },
    [dismissAllOverlays, onJumpTo],
  );

  // Selecting a book title inside the TOC anchors the TOC page at that
  // book's start instead of navigating away.
  const handleTocAnchorBook = useCallback(
    (bookId: number) => {
      (isPaginated ? jumpPaginatedTocChapter : jumpScrollTocChapter)(bookId, 1);
    },
    [isPaginated, jumpPaginatedTocChapter, jumpScrollTocChapter],
  );

  const {
    highlightsByBookChapter,
    notesByKey,
    notesByBookChapter,
    bookmarksByBookChapter,
    collapsedByBookChapter,
  } = useReaderArchiveMaps(archive, collapsedNotes);

  const handleToggleCollapseNote = useCallback((key: string) => {
    setCollapsedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleCollapseNote = useCallback((key: string) => {
    setCollapsedNotes((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const handleStartEditNote = useCallback((key: string, body: string) => {
    setInlineEditingKey(key);
    setInlineNoteDraft(body);
  }, []);

  const handleCancelEditNote = useCallback(() => {
    setInlineEditingKey(null);
  }, []);

  const apparatusByBookId = useMemo(() => {
    const map = new Map<number, BookApparatus>();
    if (isPaginated) {
      map.set(bookContent.book.id, computeBookApparatus(bookContent));
    } else {
      for (const bc of effectiveLoadedBooks) {
        map.set(bc.book.id, computeBookApparatus(bc));
      }
    }
    return map;
  }, [isPaginated, bookContent, effectiveLoadedBooks]);

  const triggerChapterTurn = useCallback(
    (dir: 1 | -1) => {
      if (!settings.pageTurnAnimations) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const target = isPaginated ? sheetRef.current : scrollColRef.current;
      if (target && typeof target.animate === 'function') {
        sheetAnimRef.current?.cancel();
        const startX = dir * 36;
        const anim = target.animate(
          [
            {
              opacity: 0.7,
              transform: `translate3d(${startX}px, 0, 0)`,
            },
            {
              opacity: 1,
              transform: 'translate3d(0, 0, 0)',
            },
          ],
          {
            duration: 460,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        sheetAnimRef.current = anim;
        anim.onfinish = () => {
          if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
        };
        anim.oncancel = () => {
          if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
        };
      }
    },
    [isPaginated, settings.pageTurnAnimations, sheetRef, scrollColRef],
  );

  useLayoutEffect(() => {
    if (chapterAnimNonce === 0 || chapterEnterDir === 0) return;
    triggerChapterTurn(chapterEnterDir);
  }, [chapterAnimNonce, chapterEnterDir, triggerChapterTurn]);

  // Keep noteDraft synced with activeSelection
  useEffect(() => {
    const shouldOpenNote = Boolean(activeSelection && pendingOpenNoteRef.current);
    pendingOpenNoteRef.current = false;
    setNoteOpen(shouldOpenNote);
    if (!activeSelection) return;
    setNoteDraft(
      notesByKey.get(
        `${activeSelection.bookId}:${activeSelection.chapterNumber}:${activeSelection.startVerse}`,
      ) ?? '',
    );
    if (shouldOpenNote) {
      requestAnimationFrame(() => noteTextareaRef.current?.focus());
    }
  }, [activeSelection, notesByKey]);

  const renderChapter = (bc: BookContent, chapterNum: number) => {
    const chKey = `${bc.book.id}:${chapterNum}`;
    const chHighlights = highlightsByBookChapter.get(chKey) ?? EMPTY_HIGHLIGHTS;
    const selForChapter =
      activeSelection &&
      activeSelection.bookId === bc.book.id &&
      activeSelection.chapterNumber === chapterNum
        ? activeSelection
        : null;
    const peekVerseForChapter =
      versePeek && versePeek.bookId === bc.book.id && versePeek.chapterNumber === chapterNum
        ? versePeek.verseNumber
        : null;

    let inlineEditingVerse: number | null = null;
    if (inlineEditingKey) {
      const prefix = `${chKey}:`;
      if (inlineEditingKey.startsWith(prefix)) {
        const v = Number(inlineEditingKey.slice(prefix.length));
        if (Number.isFinite(v)) inlineEditingVerse = v;
      }
    }

    return (
      <ChapterSection
        bc={bc}
        chapterNum={chapterNum}
        apparatus={apparatusByBookId.get(bc.book.id)}
        chHighlights={chHighlights}
        activeSelection={selForChapter}
        versePeekVerse={peekVerseForChapter}
        chapterNotes={notesByBookChapter.get(chKey) ?? null}
        chapterBookmarks={bookmarksByBookChapter.get(chKey) ?? null}
        chapterCollapsedNotes={collapsedByBookChapter.get(chKey) ?? null}
        inlineEditingVerse={inlineEditingVerse}
        inlineNoteDraft={inlineEditingVerse != null ? inlineNoteDraft : ''}
        redLetterEnabled={settings.redLetterEnabled}
        justifyText={settings.justifyText}
        showVerseNumbers={settings.showVerseNumbers}
        showSectionHeadings={settings.showSectionHeadings}
        sectionSummaries={sectionSummaries}
        activeSectionSummaryId={activeSectionSummary?.blockId ?? null}
        onToggleSectionSummary={handleToggleSectionSummary}
        onOpenSectionSummary={handleOpenSectionSummary}
        highlightPalette={palette.highlights}
        arrivalFlashRange={
          arrivalFlash &&
          arrivalFlash.bookId === bc.book.id &&
          arrivalFlash.chapterNumber === chapterNum
            ? arrivalFlash
            : null
        }
        disableSingleTapWordSelect={true}
        onSelectVerseWord={onSelectVerseWord}
        onPeekVerse={handlePeekVerse}
        onOpenReferences={openReferencesFor}
        onToggleCollapseNote={handleToggleCollapseNote}
        onCollapseNote={handleCollapseNote}
        onStartEditNote={handleStartEditNote}
        onCancelEditNote={handleCancelEditNote}
        onChangeInlineNoteDraft={setInlineNoteDraft}
        onSaveNoteForVerse={onSaveNoteForVerse}
      />
    );
  };

  const renderBookMasthead = (bc: BookContent) => {
    const header = resolveBookTitleHeader(bc.book);
    return (
      <header className="book-masthead">
        {header.eyebrow && <p className="book-masthead__eyebrow">{header.eyebrow}</p>}
        <h1 className="book-masthead__title">{header.mainTitle}</h1>
        <div className="book-masthead__rule" aria-hidden="true">
          <span className="book-masthead__line" />
          <span className="book-masthead__star">✦</span>
          <span className="book-masthead__line" />
        </div>
      </header>
    );
  };

  const activeTocLocation = isPaginated ? pagTocLocation : scrollTocLocation;

  const {
    scrubberScope,
    scrubChapterIndex,
    setScrubChapterIndex,
    scrubberChapters,
    displayedScrubIdx,
    displayedScrubTarget,
    cycleScrubberScope,
  } = useChapterScrubber(
    books,
    bookContent.book.id,
    isPaginated ? pagActiveChapter : chapterNumber,
    activeTocLocation,
  );

  const handleWorkspaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (performance.now() - lastGestureAtRef.current < 350) return;

    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        '.top-bar, .reader-bottom-dock, .floating-card, .verse-peek, .reference-sheet, .verse-marker, .right-gutter-stack, .inline-margin-note, dialog, button, a, input, textarea',
      )
    ) {
      return;
    }

    const now = performance.now();
    const prev = lastTapRef.current;
    const withinWindow =
      prev != null &&
      now - prev.time <= 280 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 36;
    const nextCount = withinWindow ? Math.min(3, prev.count + 1) : 1;

    if (nextCount === 1) {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
        lastTapRef.current = null;
        return;
      }
      // A single tap on text covered by an existing highlight jumps straight to
      // the whole marked range so it can be reviewed/edited immediately.
      const blockEl = target.closest<HTMLElement>('.scripture-block');
      const resolved = blockEl ? resolveSegmentTap(blockEl, target, e.clientX, e.clientY) : null;
      if (resolved) {
        const insideHighlight = archive.highlights.some((h) => {
          if (h.bookId !== resolved.bookId || h.chapterNumber !== resolved.chapter) return false;
          const range = highlightWordRangeForVerse(h, resolved.verse);
          return range != null && resolved.wordIdx >= range[0] && resolved.wordIdx <= range[1];
        });
        if (insideHighlight) {
          lastTapRef.current = null;
          window.getSelection()?.removeAllRanges();
          onSelectVerseWord(resolved.bookId, resolved.chapter, resolved.verse, resolved.wordIdx);
          return;
        }
      }
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY, count: 1 };
      onRevealChrome?.();
      return;
    }

    window.getSelection()?.removeAllRanges();
    const blockEl = target.closest<HTMLElement>('.scripture-block');
    const resolved = blockEl ? resolveSegmentTap(blockEl, target, e.clientX, e.clientY) : null;

    if (nextCount === 2) {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY, count: 2 };
      if (resolved) {
        onSelectVerseWord(resolved.bookId, resolved.chapter, resolved.verse, resolved.wordIdx);
      }
      return;
    }

    // Triple tap: select entire verse
    lastTapRef.current = null;
    if (resolved) {
      onSelectVerse(resolved.bookId, resolved.chapter, resolved.verse);
    }
  };

  const widthPct =
    isPhonePortrait || isPhoneLandscape
      ? 100
      : Math.max(40, Math.min(100, settings.windowWidthPercent ?? 70));
  const pagPadX = Math.round(settings.marginScale * (isPhonePortrait ? 30 : 48));
  const scrollPadX = Math.max(
    isPhonePortrait ? 26 : 36,
    Math.round(settings.marginScale * (isPhonePortrait ? 26 : 48)),
  );
  const scrollPadLeft = scrollPadX;
  // Extra right-hand band on phones keeps the per-verse gutter sigla fully
  // on-screen, clear of both the text edge and the bezel.
  const scrollPadRight = scrollPadX + (isPhonePortrait ? 10 : 0);
  const pagPadLeft = Math.max(0, pagPadX - pagColPadLeft);
  const pagPadRight = Math.max(0, pagPadX - pagColPadRight);
  const padY = Math.round(
    settings.marginScale * (isPhonePortrait ? 34 : isPhoneLandscape ? 3 : 44),
  );
  const pagPadTop = isPhonePortrait
    ? `calc(env(safe-area-inset-top) + ${padY}px)`
    : `max(${(isPhoneLandscape ? 2 : 24) + padY}px, env(safe-area-inset-top))`;
  const pagPadBottom = isPhonePortrait
    ? `calc(env(safe-area-inset-bottom) + ${padY}px)`
    : `max(${(isPhoneLandscape ? 2 : 24) + padY}px, env(safe-area-inset-bottom))`;
  const scrollPadTop = (isPhonePortrait ? 12 : isPhoneLandscape ? 2 : 8) + padY;
  const scrollPadBottom = (isPhonePortrait ? 20 : isPhoneLandscape ? 4 : 18) + padY;
  const isSelBookmarked = activeSelection
    ? archive.bookmarks.some(
        (b) =>
          b.verseId ===
          verseIdOf(activeSelection.bookId, activeSelection.chapterNumber, activeSelection.startVerse),
      )
    : false;

  // In the TOC book, an anchored selection translates to the exact column
  // start of the chosen book instead of a page multiple.
  const translateX = isTocView && tocAlignX != null ? tocAlignX : pageIndex * pageStep;
  const atBibleStart = pageIndex === 0 && !hasPrevBook;
  const atBibleEnd = pageIndex >= pageCount - 1 && !hasNextBook;

  // Peek data
  const peekBookContent = versePeek
    ? effectiveLoadedBooks.find((b) => b.book.id === versePeek.bookId) ?? bookContent
    : null;
  const peekCrossRefCount =
    versePeek && peekBookContent
      ? peekBookContent.crossRefsByVerse.get(verseKey(versePeek.chapterNumber, versePeek.verseNumber))
          ?.length ?? 0
      : 0;
  const peekDaggerCount =
    versePeek && peekBookContent
      ? (peekBookContent.footnotesByVerse.get(verseKey(versePeek.chapterNumber, versePeek.verseNumber))
          ?.length ?? 0) + peekCrossRefCount
      : 0;
  const peekHasNote = versePeek
    ? notesByKey.has(`${versePeek.bookId}:${versePeek.chapterNumber}:${versePeek.verseNumber}`)
    : false;

  return (
    <div ref={workspaceRef} className="reader-workspace" onClick={handleWorkspaceClick}>
      {isPaginated ? (
        <div ref={pagStageRef} className="paginated-stage">
          <button
            type="button"
            className="page-edge page-edge--left"
            aria-label="Previous page"
            disabled={atBibleStart}
            onClick={goPrevPage}
          >
            <span className="page-edge__hint">
              <IconChevronLeft size={20} />
            </span>
          </button>

          <div
            ref={sheetRef}
            className="paginated-sheet"
            style={
              {
                maxWidth: isTwoCol
                  ? `min(100%, ${widthPct}vw)`
                  : `min(100%, ${Math.max(55, widthPct)}vw)`,
                paddingTop: pagPadTop,
                paddingBottom: pagPadBottom,
                paddingLeft: `${pagPadLeft}px`,
                paddingRight: `${pagPadRight}px`,
                '--pag-col-pad-left': `${pagColPadLeft}px`,
                '--pag-col-pad-right': `${pagColPadRight}px`,
              } as React.CSSProperties
            }
          >
            <div ref={pagViewportRef} className="paginated-viewport">
              <div
                ref={pagFlowRef}
                className={`paginated-flow ${!settings.pageTurnAnimations ? 'is-instant' : ''}`}
                style={{
                  fontSize: `${settings.fontSizeSp}px`,
                  lineHeight: settings.lineHeightMultiplier,
                  width: `${isTwoCol ? colWidth * 2 + colGap : colWidth}px`,
                  columnWidth: `${colWidth}px`,
                  columnGap: `${colGap}px`,
                  transform: `translate3d(-${translateX}px, 0, 0)`,
                }}
              >
                {isTocView ? (
                  bibleToc && (
                    <BibleFrontMatterToc
                      toc={bibleToc}
                      onNavigate={handleTocNavigate}
                      onAnchorBook={handleTocAnchorBook}
                    />
                  )
                ) : (
                  <>
                    {renderBookMasthead(bookContent)}
                    {Array.from(
                      { length: bookContent.book.chapterCount },
                      (_, idx) => idx + 1,
                    ).map((ch) => (
                      <section
                        key={`${bookContent.book.id}:${ch}`}
                        data-pag-chapter-start={ch}
                        className="paginated-chapter-section"
                      >
                        {renderChapter(bookContent, ch)}
                      </section>
                    ))}
                  </>
                )}
              </div>
              {isTwoCol && <div className="paginated-center-rule" aria-hidden="true" />}
            </div>
            <div ref={pagTurnStageRef} className="paginated-turn-stage" aria-hidden="true" />
          </div>

          <button
            type="button"
            className="page-edge page-edge--right"
            aria-label="Next page"
            disabled={atBibleEnd}
            onClick={goNextPage}
          >
            <span className="page-edge__hint">
              <IconChevronRight size={20} />
            </span>
          </button>
        </div>
      ) : (
        <div ref={scrollerRef} className="scroll-reader scroll-reader--edgeless" onScroll={handleScroll}>
          <article
            ref={scrollColRef}
            className="scroll-reader__column"
            style={{
              maxWidth: `min(100%, ${widthPct}vw)`,
              paddingTop: `${scrollPadTop}px`,
              paddingBottom: `${scrollPadBottom}px`,
              paddingLeft: `${scrollPadLeft}px`,
              paddingRight: `${scrollPadRight}px`,
              fontSize: `${settings.fontSizeSp}px`,
              lineHeight: settings.lineHeightMultiplier,
            }}
          >
            {isTocView ? (
              bibleToc && (
                <BibleFrontMatterToc
                  toc={bibleToc}
                  onNavigate={handleTocNavigate}
                  onAnchorBook={handleTocAnchorBook}
                />
              )
            ) : (
              effectiveLoadedBooks.map((bc) => (
              <section
                key={bc.book.id}
                data-book-id={bc.book.id}
                className="scroll-book-section"
              >
                {renderBookMasthead(bc)}
                {Array.from({ length: bc.book.chapterCount }, (_, idx) => idx + 1).map((ch) => (
                  <div
                    key={`${bc.book.id}:${ch}`}
                    data-scroll-chapter={`${bc.book.id}:${ch}`}
                    data-book-id={bc.book.id}
                    data-chapter={ch}
                    className="scroll-chapter-section"
                  >
                    {renderChapter(bc, ch)}
                  </div>
                ))}
                <div className="book-end-ornament" aria-hidden="true">
                  <span className="book-end-ornament__rule" />
                  <span className="book-end-ornament__glyph">❦</span>
                  <span className="book-end-ornament__rule" />
                </div>
              </section>
              ))
            )}
          </article>
        </div>
      )}

      {/* Minimal Bottom Dock: Live Verse Span + Scrubber */}
      <ReaderBottomDock
        isPaginated={isPaginated}
        verseSpanLabel={
          isPaginated
            ? pagVerseSpan === 'Table of Contents'
              ? 'Table of Contents'
              : `${bookContent.book.name} ${pagVerseSpan}`
            : scrollVerseSpan.includes(' ')
              ? scrollVerseSpan
              : `${bookContent.book.name} ${scrollVerseSpan}`
        }
        pageIndex={pageIndex}
        pageCount={pageCount}
        scrubberChapters={scrubberChapters}
        scrubberScope={scrubberScope}
        scrubChapterIndex={scrubChapterIndex}
        displayedScrubIdx={displayedScrubIdx}
        displayedScrubTarget={displayedScrubTarget}
        onCycleScrubberScope={cycleScrubberScope}
        onChangeScrubIndex={setScrubChapterIndex}
        onScrubToPassage={
          activeTocLocation
            ? isPaginated
              ? jumpPaginatedTocChapter
              : jumpScrollTocChapter
            : onScrubToPassage
        }
      />

      {/* Section Summary Card on Editorial Heading Click */}
      {activeSectionSummary && !activeSelection && !referenceSheet && (
        <SectionSummaryBar
          sectionSummary={activeSectionSummary}
          onClose={() => setActiveSectionSummary(null)}
        />
      )}

      {/* Verse Peek Action Strip on Verse Number Tap */}
      {versePeek && !activeSelection && (
        <VersePeekBar
          versePeek={versePeek}
          daggerCount={peekBookContent ? peekDaggerCount : 0}
          hasCrossRefs={peekCrossRefCount > 0}
          hasNote={peekHasNote}
          onSelectVerse={() => {
            const vp = versePeek;
            setVersePeek(null);
            onSelectVerseWord(vp.bookId, vp.chapterNumber, vp.verseNumber, 0);
          }}
          onOpenReferences={() => {
            if (!peekBookContent) return;
            const vp = versePeek;
            const bc = peekBookContent;
            setVersePeek(null);
            openReferencesFor(bc, vp.chapterNumber, [vp.verseNumber]);
          }}
          onEditNote={() => {
            const vp = versePeek;
            setVersePeek(null);
            pendingOpenNoteRef.current = true;
            onSelectVerseWord(vp.bookId, vp.chapterNumber, vp.verseNumber, 0);
          }}
          onClose={() => setVersePeek(null)}
        />
      )}

      {/* Notes & References Card (Right-Gutter † / Omitted Verse Sheet) */}
      {referenceSheet && (
        <ReferenceSheet
          sheet={referenceSheet}
          showAllXrefs={showAllXrefs}
          onShowAllXrefs={() => setShowAllXrefs(true)}
          onJumpTo={(bId, ch, v, endV) => {
            const originVerse = referenceSheet.verseNumbers[0] ?? 1;
            onJumpTo(bId, ch, v, endV, {
              bookId: referenceSheet.bookId,
              bookShortName: referenceSheet.bookShortName,
              chapterNumber: referenceSheet.chapterNumber,
              verseNumber: originVerse,
              label: `${referenceSheet.bookShortName} ${referenceSheet.chapterNumber}:${originVerse}`,
            });
          }}
          onClose={() => setReferenceSheet(null)}
        />
      )}

      {activeSelection && (
        <SelectionHandles
          activeSelection={activeSelection}
          workspaceRef={workspaceRef}
          onSelectWordRange={onSelectWordRange}
        />
      )}

      {/* Selection / Annotation action bar */}
      {activeSelection && (
        <SelectionToolbar
          activeSelection={activeSelection}
          palette={palette}
          highlightStyle={highlightStyle}
          isBookmarked={isSelBookmarked}
          copyFormat={settings.copyFormat}
          copyFormatOpen={copyFormatOpen}
          noteOpen={noteOpen}
          noteDraft={noteDraft}
          noteTextareaRef={noteTextareaRef}
          onSelectWholeVerse={onSelectWholeVerse}
          onClearSelection={onClearSelection}
          onChangeHighlightStyle={setHighlightStyle}
          onApplyHighlight={onApplyHighlight}
          onRemoveHighlight={onRemoveHighlight}
          onToggleNote={() => setNoteOpen((v) => !v)}
          onChangeNoteDraft={setNoteDraft}
          onSaveNote={() => {
            onSaveNote(noteDraft);
            setNoteOpen(false);
          }}
          onToggleBookmark={onToggleBookmark}
          onCopySelection={onCopySelection}
          onToggleCopyFormatMenu={() => setCopyFormatOpen((v) => !v)}
          onSelectCopyFormat={(fmt) => {
            onUpdateCopyFormat(fmt);
            setCopyFormatOpen(false);
          }}
        />
      )}
    </div>
  );
}
