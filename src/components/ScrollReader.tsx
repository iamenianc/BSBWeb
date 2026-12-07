import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo } from '../data/bibleRepository';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type BookEntity,
  type CopyFormat,
  type CrossRefReturnOrigin,
  type FootnoteEntity,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type OmittedVerseEntity,
  type ReaderSettings,
  type SectionSummary,
  type WebUserArchive,
  type XrefArrivalFlash,
  verseIdOf,
  verseKey,
} from '../data/models';
import type { BsbPalette } from '../theme/palettes';
import { isMobilePortraitViewport, useViewportFlags } from '../utils/viewport';
import { ChapterSection, resolveSegmentTap } from './ChapterBlocks';
import { IconChevronLeft, IconChevronRight } from './Icons';
import { ReaderBottomDock, type ScrubberScope } from './reader/ReaderBottomDock';
import { ReferenceSheet, type ReferenceSheetState } from './reader/ReferenceSheet';
import { SelectionToolbar } from './reader/SelectionToolbar';
import { VersePeekBar, type VersePeekState } from './reader/VersePeekBar';
import {
  SectionSummaryBar,
  type ActiveSectionSummary,
} from './reader/SectionSummaryBar';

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
}

const COLUMN_GAP = 56;
const HISTORICAL_PREFIX_CODES = new Set(['1SA', '2SA', '1KI', '2KI', '1CH', '2CH']);
const EYEBROW_IS_TITLE_CODES = new Set(['ACT', 'REV']);

const EMPTY_HIGHLIGHTS: HighlightItem[] = [];

function resolveBookTitleHeader(book: BookEntity): { eyebrow: string | null; mainTitle: string } {
  const code = book.code.toUpperCase();
  if (HISTORICAL_PREFIX_CODES.has(code)) {
    return { eyebrow: null, mainTitle: book.name };
  }
  if (EYEBROW_IS_TITLE_CODES.has(code)) {
    return { eyebrow: null, mainTitle: book.mt2 || book.name };
  }
  const mt1 = book.mt1?.trim() || book.name;
  const mt2 = book.mt2?.trim() || null;
  if (mt2 && mt2.toLowerCase() !== mt1.toLowerCase()) {
    return { eyebrow: mt2, mainTitle: mt1 };
  }
  return { eyebrow: null, mainTitle: mt1 };
}

export function ScrollReader({
  books,
  bookContent,
  loadedBooks,
  chapterNumber,
  targetVerse,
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
}: ScrollReaderProps) {
  const isPaginated = settings.readingMode === 'PAGINATED';
  const { isPhonePortrait, isPhoneLandscape } = useViewportFlags();
  const effectiveLoadedBooks = useMemo(
    () => (loadedBooks.length > 0 ? loadedBooks : [bookContent]),
    [loadedBooks, bookContent],
  );

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollColRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const pagStageRef = useRef<HTMLDivElement | null>(null);
  const pagViewportRef = useRef<HTMLDivElement | null>(null);
  const pagFlowRef = useRef<HTMLDivElement | null>(null);
  const pagTurnStageRef = useRef<HTMLDivElement | null>(null);
  const sheetAnimRef = useRef<Animation | null>(null);
  const cancelBookTurnRef = useRef<(() => void) | null>(null);
  const pendingBackFillRef = useRef<(() => void) | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  const fontSizeRef = useRef(settings.fontSizeSp);
  fontSizeRef.current = settings.fontSizeSp;
  const onEnsureNextBookRef = useRef(onEnsureNextBook);
  onEnsureNextBookRef.current = onEnsureNextBook;
  const onEnsurePrevBookRef = useRef(onEnsurePrevBook);
  onEnsurePrevBookRef.current = onEnsurePrevBook;
  const onActiveScrollChapterRef = useRef(onActiveScrollChapter);
  onActiveScrollChapterRef.current = onActiveScrollChapter;

  // Interactive reader overlays & editing states
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [copyFormatOpen, setCopyFormatOpen] = useState(false);
  const [inlineEditingKey, setInlineEditingKey] = useState<string | null>(null);
  const [inlineNoteDraft, setInlineNoteDraft] = useState('');
  const [collapsedNotes, setCollapsedNotes] = useState<Set<string>>(() => new Set());
  const [versePeek, setVersePeek] = useState<VersePeekState | null>(null);
  const [referenceSheet, setReferenceSheet] = useState<ReferenceSheetState | null>(null);
  const [sectionSummaries, setSectionSummaries] = useState<Record<string, SectionSummary> | null>(
    null,
  );
  const [activeSectionSummary, setActiveSectionSummary] = useState<ActiveSectionSummary | null>(
    null,
  );
  const [showAllXrefs, setShowAllXrefs] = useState(false);
  const [highlightStyle, setHighlightStyle] = useState<HighlightStyleKey>(settings.lastHighlightStyle);

  // Scrubber state
  const [scrubberScope, setScrubberScope] = useState<ScrubberScope>('ALL');
  const [scrubChapterIndex, setScrubChapterIndex] = useState<number | null>(null);

  // Paginated layout state (whole book across 1..chapterCount)
  const [pageIndex, setPageIndex] = useState(initialPageIndex);
  const [pageCount, setPageCount] = useState(1);
  const [colWidth, setColWidth] = useState(420);
  const [colGap, setColGap] = useState(COLUMN_GAP);
  const [pageStep, setPageStep] = useState(900 + COLUMN_GAP);
  const [isTwoCol, setIsTwoCol] = useState(() => !isMobilePortraitViewport());
  const [pagVerseSpan, setPagVerseSpan] = useState<string>(`${chapterNumber}:1`);
  const [pagActiveChapter, setPagActiveChapter] = useState<number>(chapterNumber);
  const [scrollVerseSpan, setScrollVerseSpan] = useState<string>(`${chapterNumber}:1`);

  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;
  const pageCountRef = useRef(pageCount);
  pageCountRef.current = pageCount;
  const pagChapterRef = useRef(pagActiveChapter);
  pagChapterRef.current = pagActiveChapter;

  const wheelCooldownRef = useRef(0);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const restoredScrollKeyRef = useRef('');
  const pendingLandingRef = useRef<{
    key: string;
    edge: 'restore' | 'start' | 'end';
    chapter: number;
    verse: number | null;
  } | null>(null);
  const pagAnchorVerseRef = useRef<{ bookId: number; ch: number; v: number } | null>(null);
  const scrollAnchorRef = useRef<{
    bookId: number;
    ch: number;
    v: number;
    offsetY: number;
  } | null>(null);
  const scrollReflowGuardRef = useRef(false);
  const prevSectionOffsetsRef = useRef<Map<number, number>>(new Map());
  const handledScrollNonceRef = useRef<number>(-1);
  const handledPaginatedKeyRef = useRef<string>('');
  const lastReportedChapterRef = useRef<{ bookId: number; chapter: number }>({
    bookId: bookContent.book.id,
    chapter: chapterNumber,
  });
  const pendingOpenNoteRef = useRef(false);
  const pagVerseOffsetsRef = useRef<Array<{ ch: number; v: number; x: number }>>([]);
  const pagChapterOffsetsRef = useRef<Array<{ ch: number; x: number }>>([]);
  const scrollChaptersRef = useRef<HTMLElement[]>([]);
  const lastMeasuredSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastGestureAtRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; x: number; y: number; count: number } | null>(null);
  const dismissedFloatingAtRef = useRef<number>(0);
  const holdTriggeredAtRef = useRef<number>(0);
  const workspaceRef = useRef<HTMLDivElement | null>(null);

  const refSheetReqIdRef = useRef(0);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const landingEdgeRef = useRef(landingEdge);
  landingEdgeRef.current = landingEdge;
  const initialPageIndexRef = useRef(initialPageIndex);
  initialPageIndexRef.current = initialPageIndex;
  const initialScrollRatioRef = useRef(initialScrollRatio);
  initialScrollRatioRef.current = initialScrollRatio;
  const effectiveLoadedBooksRef = useRef(effectiveLoadedBooks);
  effectiveLoadedBooksRef.current = effectiveLoadedBooks;

  useEffect(() => {
    setHighlightStyle(settings.lastHighlightStyle);
  }, [settings.lastHighlightStyle]);

  useEffect(() => {
    if (!settings.showSectionHeadings) {
      setActiveSectionSummary(null);
      return;
    }
    if (sectionSummaries !== null) return;
    let cancelled = false;
    void bibleRepo.getSectionSummaries().then((data) => {
      if (!cancelled) setSectionSummaries(data);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.showSectionHeadings, sectionSummaries]);

  useEffect(() => {
    if (activeSelection) {
      setVersePeek(null);
      setActiveSectionSummary(null);
      setCopyFormatOpen(false);
    }
  }, [activeSelection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (copyFormatOpen) setCopyFormatOpen(false);
      else if (referenceSheet) setReferenceSheet(null);
      else if (activeSectionSummary) setActiveSectionSummary(null);
      else if (versePeek) setVersePeek(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copyFormatOpen, referenceSheet, activeSectionSummary, versePeek]);

  // Absorb the click immediately following an outside-tap dismissal or press-and-hold selection
  useEffect(() => {
    const onClickCapture = (e: MouseEvent) => {
      const now = performance.now();
      if (now - holdTriggeredAtRef.current <= 500) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (now - dismissedFloatingAtRef.current > 400) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.top-bar, .reader-bottom-dock, button, a, input, textarea, dialog')) {
        return;
      }
      e.stopPropagation();
    };
    const onContextMenuCapture = (e: MouseEvent) => {
      if (performance.now() - holdTriggeredAtRef.current <= 600) {
        e.preventDefault();
      }
    };
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('contextmenu', onContextMenuCapture, true);
    return () => {
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('contextmenu', onContextMenuCapture, true);
    };
  }, []);

  // Press-and-hold on scripture text selects the entire verse
  useEffect(() => {
    const ws = workspaceRef.current;
    if (!ws) return;

    const HOLD_MS = 450;
    const MOVE_TOLERANCE_PX = 10;

    let timerId: number | null = null;
    let activePointerId: number | null = null;
    let startX = 0;
    let startY = 0;

    const cancelHold = () => {
      if (timerId != null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      activePointerId = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!e.isPrimary) {
        cancelHold();
        return;
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          '.top-bar, .reader-bottom-dock, .floating-card, .verse-marker, .right-gutter-stack, .inline-margin-note, dialog, button, a, input, textarea',
        )
      ) {
        return;
      }

      const blockEl = target.closest<HTMLElement>('.scripture-block');
      if (!blockEl) return;

      const resolved = resolveSegmentTap(blockEl, target, e.clientX, e.clientY);
      if (!resolved) return;

      cancelHold();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      const pointerType = e.pointerType;

      timerId = window.setTimeout(() => {
        timerId = null;
        activePointerId = null;
        const now = performance.now();
        holdTriggeredAtRef.current = now;
        lastGestureAtRef.current = now;
        lastTapRef.current = null;
        window.getSelection()?.removeAllRanges();
        if (pointerType === 'touch' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(12);
          } catch {
            // ignore unsupported haptics
          }
        }
        onSelectVerse(resolved.bookId, resolved.chapter, resolved.verse);
      }, HOLD_MS);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (timerId == null || e.pointerId !== activePointerId) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_TOLERANCE_PX) {
        cancelHold();
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId === activePointerId) {
        cancelHold();
      }
    };

    ws.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    ws.addEventListener('scroll', cancelHold, { capture: true, passive: true });

    return () => {
      cancelHold();
      ws.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      ws.removeEventListener('scroll', cancelHold, true);
    };
  }, [onSelectVerse]);

  // Dismiss floating notes/cards on outside tap/click
  useEffect(() => {
    if (!activeSectionSummary && !referenceSheet && !versePeek) return;

    const isInsideInteractiveTarget = (target: HTMLElement | null): boolean =>
      Boolean(
        target?.closest(
          '.floating-card, .scripture-section-heading__btn, .verse-marker, .right-gutter-stack, dialog',
        ),
      );

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (isInsideInteractiveTarget(target)) return;
      dismissedFloatingAtRef.current = performance.now();
      setActiveSectionSummary(null);
      setReferenceSheet(null);
      setVersePeek(null);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [activeSectionSummary, referenceSheet, versePeek]);

  // Dismiss transient floating cards when turning pages or switching books
  useEffect(() => {
    setActiveSectionSummary(null);
    setVersePeek(null);
  }, [pageIndex, bookContent.book.id]);

  const handleToggleSectionSummary = useCallback(
    (block: BlockEntity, bookName: string) => {
      const entry = sectionSummaries?.[String(block.id)];
      if (!entry) return;
      setVersePeek(null);
      setReferenceSheet(null);
      setActiveSectionSummary((cur) =>
        cur && cur.blockId === block.id
          ? null
          : {
              blockId: block.id,
              bookName,
              heading: block.text,
              range: entry.range,
              summary: entry.summary,
            },
      );
    },
    [sectionSummaries],
  );

  // Open Notes & References card for a block or single verse (guarded against stale async responses)
  const openReferencesFor = useCallback(
    async (
      bc: BookContent,
      ch: number,
      verses: number[],
      omittedBanner?: { requestedVerse: number; omitted: OmittedVerseEntity },
    ) => {
      const reqId = ++refSheetReqIdRef.current;
      const uniqueVerses = Array.from(new Set(verses)).sort((a, b) => a - b);
      const footnotes: FootnoteEntity[] = [];
      const seenFn = new Set<number>();
      const rawXrefs = [];
      const seenXref = new Set<number>();

      for (const v of uniqueVerses) {
        const key = verseKey(ch, v);
        for (const fn of bc.footnotesByVerse.get(key) ?? []) {
          if (!seenFn.has(fn.id)) {
            seenFn.add(fn.id);
            footnotes.push(fn);
          }
        }
        for (const xr of bc.crossRefsByVerse.get(key) ?? []) {
          if (!seenXref.has(xr.id)) {
            seenXref.add(xr.id);
            rawXrefs.push(xr);
          }
        }
      }

      const firstV = uniqueVerses[0] ?? 1;
      const lastV = uniqueVerses[uniqueVerses.length - 1] ?? firstV;
      const title =
        uniqueVerses.length > 1
          ? `${bc.book.shortName} ${ch}:${firstV}–${lastV}`
          : `${bc.book.shortName} ${ch}:${firstV}`;

      setShowAllXrefs(false);
      setActiveSectionSummary(null);
      setReferenceSheet({
        bookId: bc.book.id,
        bookName: bc.book.name,
        bookShortName: bc.book.shortName,
        chapterNumber: ch,
        verseNumbers: uniqueVerses,
        title,
        footnotes,
        xrefs: [],
        totalXrefs: rawXrefs.length,
        omittedBanner,
      });

      if (rawXrefs.length > 0) {
        const previews = await bibleRepo.getCrossRefPreviews(rawXrefs.slice(0, 24), 4);
        if (refSheetReqIdRef.current !== reqId) return;
        setReferenceSheet((cur) =>
          cur && cur.bookId === bc.book.id && cur.chapterNumber === ch
            ? { ...cur, xrefs: previews }
            : cur,
        );
      }
    },
    [],
  );

  // Trigger manuscript note sheet when jumping to an omitted verse (e.g. Acts 8:37)
  useEffect(() => {
    if (!omittedNotice) return;
    const bc =
      effectiveLoadedBooks.find((b) => b.book.id === omittedNotice.bookId) ?? bookContent;
    if (bc.book.id !== omittedNotice.bookId) return;
    void openReferencesFor(bc, omittedNotice.chapterNumber, [omittedNotice.anchorVerse], {
      requestedVerse: omittedNotice.requestedVerse,
      omitted: omittedNotice.omitted,
    });
    onClearOmittedNotice();
  }, [omittedNotice, effectiveLoadedBooks, bookContent, openReferencesFor, onClearOmittedNotice]);

  // Indexed maps from user archive (grouped per book:chapter so ChapterSection stays memoized)
  const highlightsByBookChapter = useMemo(() => {
    const map = new Map<string, HighlightItem[]>();
    for (const h of archive.highlights) {
      const key = `${h.bookId}:${h.chapterNumber}`;
      const list = map.get(key);
      if (list) list.push(h);
      else map.set(key, [h]);
    }
    return map;
  }, [archive.highlights]);

  const notesByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of archive.notes) {
      map.set(`${n.bookId}:${n.chapterNumber}:${n.verseNumber}`, n.body);
    }
    return map;
  }, [archive.notes]);

  const notesByBookChapter = useMemo(() => {
    const map = new Map<string, Map<number, string>>();
    for (const n of archive.notes) {
      const chKey = `${n.bookId}:${n.chapterNumber}`;
      let chMap = map.get(chKey);
      if (!chMap) {
        chMap = new Map<number, string>();
        map.set(chKey, chMap);
      }
      chMap.set(n.verseNumber, n.body);
    }
    return map;
  }, [archive.notes]);

  const bookmarksByBookChapter = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const b of archive.bookmarks) {
      const chKey = `${b.bookId}:${b.chapterNumber}`;
      let chSet = map.get(chKey);
      if (!chSet) {
        chSet = new Set<number>();
        map.set(chKey, chSet);
      }
      chSet.add(b.verseNumber);
    }
    return map;
  }, [archive.bookmarks]);

  const collapsedByBookChapter = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const k of collapsedNotes) {
      const parts = k.split(':');
      if (parts.length !== 3) continue;
      const chKey = `${parts[0]}:${parts[1]}`;
      const v = Number(parts[2]);
      if (!Number.isFinite(v)) continue;
      let chSet = map.get(chKey);
      if (!chSet) {
        chSet = new Set<number>();
        map.set(chKey, chSet);
      }
      chSet.add(v);
    }
    return map;
  }, [collapsedNotes]);

  const handlePeekVerse = useCallback(
    (
      bookId: number,
      bookName: string,
      bookShortName: string,
      chapterNum: number,
      verseNumber: number,
    ) => {
      onClearSelection();
      setActiveSectionSummary(null);
      setVersePeek((cur) =>
        cur &&
        cur.bookId === bookId &&
        cur.chapterNumber === chapterNum &&
        cur.verseNumber === verseNumber
          ? null
          : {
              bookId,
              bookName,
              bookShortName,
              chapterNumber: chapterNum,
              verseNumber,
            },
      );
    },
    [onClearSelection],
  );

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
  // Precompute inline apparatus per block for any BookContent
  const getBookApparatus = useCallback((bc: BookContent) => {
    const gutterNotesByBlock = new Map<number, number[]>();
    const gutterHasCrossRefsByBlock = new Set<number>();
    const endNotesVersesByBlock = new Map<number, Array<{ chapter: number; verse: number }>>();

    const addGutter = (blockId: number, verse: number) => {
      const list = gutterNotesByBlock.get(blockId);
      if (list) {
        if (!list.includes(verse)) list.push(verse);
      } else {
        gutterNotesByBlock.set(blockId, [verse]);
      }
    };

    for (const [vKeyStr, fns] of bc.footnotesByVerse.entries()) {
      if (fns.length === 0) continue;
      const bId = bc.firstContentBlockIdByVerse.get(vKeyStr) ?? fns[0]?.blockId;
      const [, vStr] = vKeyStr.split(':');
      const vNum = Number(vStr);
      if (bId && Number.isFinite(vNum)) addGutter(bId, vNum);
    }
    for (const [vKeyStr, xrs] of bc.crossRefsByVerse.entries()) {
      if (xrs.length === 0) continue;
      const bId = bc.firstContentBlockIdByVerse.get(vKeyStr);
      const [, vStr] = vKeyStr.split(':');
      const vNum = Number(vStr);
      if (bId && Number.isFinite(vNum)) {
        addGutter(bId, vNum);
        gutterHasCrossRefsByBlock.add(bId);
      }
    }
    for (const [vKeyStr, bId] of bc.lastContentBlockIdByVerse.entries()) {
      const [chStr, vStr] = vKeyStr.split(':');
      const ch = Number(chStr);
      const v = Number(vStr);
      if (!Number.isFinite(ch) || !Number.isFinite(v)) continue;
      const list = endNotesVersesByBlock.get(bId);
      const entry = { chapter: ch, verse: v };
      if (list) list.push(entry);
      else endNotesVersesByBlock.set(bId, [entry]);
    }
    return { gutterNotesByBlock, gutterHasCrossRefsByBlock, endNotesVersesByBlock };
  }, []);

  const apparatusByBookId = useMemo(() => {
    const map = new Map<number, ReturnType<typeof getBookApparatus>>();
    if (isPaginated) {
      map.set(bookContent.book.id, getBookApparatus(bookContent));
    } else {
      for (const bc of effectiveLoadedBooks) {
        map.set(bc.book.id, getBookApparatus(bc));
      }
    }
    return map;
  }, [isPaginated, bookContent, effectiveLoadedBooks, getBookApparatus]);

  const checkInfiniteBounds = useCallback((el: HTMLElement) => {
    const nearBottom = el.scrollHeight - (el.scrollTop + el.clientHeight) < Math.max(700, el.clientHeight * 1.5);
    const nearTop = el.scrollTop < Math.max(600, el.clientHeight * 1.3);
    if (nearBottom) onEnsureNextBookRef.current();
    if (nearTop) onEnsurePrevBookRef.current();
  }, []);

  // Compute live visible verse span inside Paginated view using cached O(log N) binary search
  const updatePaginatedSpan = useCallback(
    (targetPageIdx: number, stepOverride?: number, recordAnchor = true) => {
      const step = stepOverride ?? pageStep;
      const leftBound = targetPageIdx * step;
      const rightBound = leftBound + step - 8;
      const vOffsets = pagVerseOffsetsRef.current;

      let firstCh: number | null = null;
      let firstV: number | null = null;
      let lastCh: number | null = null;
      let lastV: number | null = null;

      if (vOffsets.length > 0) {
        let lo = 0;
        let hi = vOffsets.length;
        const minX = leftBound - 6;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          const midItem = vOffsets[mid];
          if (midItem && midItem.x < minX) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo; i < vOffsets.length; i++) {
          const item = vOffsets[i];
          if (!item) continue;
          if (item.x > rightBound) break;
          if (firstCh == null) {
            firstCh = item.ch;
            firstV = item.v;
          }
          lastCh = item.ch;
          lastV = item.v;
        }
      }

      if (firstCh != null && firstV != null && lastCh != null && lastV != null) {
        if (recordAnchor) {
          pagAnchorVerseRef.current = { bookId: bookContent.book.id, ch: firstCh, v: firstV };
        }
        if (firstCh === lastCh) {
          setPagVerseSpan(lastV > firstV ? `${firstCh}:${firstV}–${lastV}` : `${firstCh}:${firstV}`);
        } else {
          setPagVerseSpan(`${firstCh}:${firstV}–${lastCh}:${lastV}`);
        }
        setPagActiveChapter(firstCh);
        if (firstCh !== pagChapterRef.current) {
          pagChapterRef.current = firstCh;
          onActiveScrollChapterRef.current(bookContent.book.id, firstCh, 0);
        }
      } else {
        const chOffsets = pagChapterOffsetsRef.current;
        let matchedCh: number | null = null;
        for (let i = 0; i < chOffsets.length; i++) {
          const chOffset = chOffsets[i];
          if (!chOffset) continue;
          if (chOffset.x <= rightBound) matchedCh = chOffset.ch;
          else break;
        }
        if (matchedCh != null) {
          if (recordAnchor) {
            pagAnchorVerseRef.current = { bookId: bookContent.book.id, ch: matchedCh, v: 1 };
          }
          setPagActiveChapter(matchedCh);
          setPagVerseSpan(`${matchedCh}:1`);
        } else if (targetPageIdx === 0) {
          if (recordAnchor) {
            pagAnchorVerseRef.current = null;
          }
          setPagActiveChapter(1);
          setPagVerseSpan('');
        }
      }
    },
    [bookContent.book.id, pageStep],
  );

  // Compute pagination column geometry & cache verse/chapter x-offsets ONCE per layout
  const computePaginationMetrics = useCallback(() => {
    const vp = pagViewportRef.current;
    const flow = pagFlowRef.current;
    if (!vp || !flow) return null;
    const rawW = vp.clientWidth;
    if (rawW <= 0) return null;
    sheetAnimRef.current?.cancel();
    const twoCol = !isMobilePortraitViewport();
    const gap = rawW < 640 ? 28 : COLUMN_GAP;
    const cw = twoCol ? Math.max(120, Math.floor((rawW - gap) / 2)) : rawW;
    const spanW = twoCol ? cw * 2 + gap : cw;
    const step = spanW + gap;
    flow.style.width = `${spanW}px`;
    flow.style.columnWidth = `${cw}px`;
    flow.style.columnGap = `${gap}px`;
    const total = Math.max(1, Math.ceil((flow.scrollWidth + gap - 2) / step));

    const flowLeft = flow.getBoundingClientRect().left;
    const firstBoxLeft = (el: HTMLElement): number => {
      const rects = el.getClientRects();
      const firstRect = rects.length > 0 ? rects[0] : null;
      return (firstRect ? firstRect.left : el.getBoundingClientRect().left) - flowLeft;
    };
    const vEls = flow.querySelectorAll<HTMLElement>('[data-pag-verse]');
    const vOffsets: Array<{ ch: number; v: number; x: number }> = [];
    for (const vel of vEls) {
      const ch = Number(vel.dataset.pagChapter);
      const v = Number(vel.dataset.pagVerse);
      if (!Number.isFinite(ch) || !Number.isFinite(v)) continue;
      const nextSib = vel.nextElementSibling as HTMLElement | null;
      const anchor =
        nextSib &&
        nextSib.classList.contains('scripture-seg') &&
        Number(nextSib.dataset.segCh) === ch &&
        Number(nextSib.dataset.segV) === v
          ? nextSib
          : vel;
      vOffsets.push({ ch, v, x: firstBoxLeft(anchor) });
    }
    vOffsets.sort((a, b) => a.x - b.x || a.ch - b.ch || a.v - b.v);
    pagVerseOffsetsRef.current = vOffsets;

    const chEls = flow.querySelectorAll<HTMLElement>('[data-pag-chapter-start]');
    const chOffsets: Array<{ ch: number; x: number }> = [];
    for (const cel of chEls) {
      const ch = Number(cel.dataset.pagChapterStart);
      if (!Number.isFinite(ch)) continue;
      const anchor =
        cel.querySelector<HTMLElement>('.scripture-seg') ??
        cel.querySelector<HTMLElement>('[data-pag-verse]') ??
        cel;
      chOffsets.push({ ch, x: firstBoxLeft(anchor) });
    }
    chOffsets.sort((a, b) => a.x - b.x || a.ch - b.ch);
    pagChapterOffsetsRef.current = chOffsets;
    lastMeasuredSizeRef.current = { w: rawW, h: vp.clientHeight };

    return { cw, gap, spanW, step, twoCol, total };
  }, []);

  const findPaginatedPageForLocation = useCallback(
    (ch: number, verse: number | null, step: number, total: number): number => {
      if (verse != null && verse >= 1) {
        const hit = pagVerseOffsetsRef.current.find((item) => item.ch === ch && item.v === verse);
        if (hit) {
          return Math.max(0, Math.min(total - 1, Math.floor((hit.x + 2) / Math.max(1, step))));
        }
      }
      if (ch > 1 || (ch === 1 && verse != null && verse >= 1)) {
        const chHit = pagChapterOffsetsRef.current.find((item) => item.ch === ch);
        if (chHit) {
          return Math.max(0, Math.min(total - 1, Math.floor((chHit.x + 2) / Math.max(1, step))));
        }
      }
      return 0;
    },
    [],
  );

  const measurePagination = useCallback(() => {
    if (!isPaginated) return;
    const metrics = computePaginationMetrics();
    if (!metrics) return;
    setIsTwoCol(metrics.twoCol);
    setColWidth(metrics.cw);
    setColGap(metrics.gap);
    setPageStep(metrics.step);
    setPageCount(metrics.total);
    pageCountRef.current = metrics.total;

    const pending = pendingLandingRef.current;
    const bookKey = `${bookContent.book.id}:${scrollNonce}`;
    let resolvedIdx = Math.max(0, Math.min(pageIndexRef.current, metrics.total - 1));

    if (pending && pending.key.startsWith(`${bookKey}:`)) {
      if (pending.edge === 'end') {
        resolvedIdx = Math.max(0, metrics.total - 1);
      } else if (pending.edge === 'restore') {
        const savedIdx = initialPageIndexRef.current;
        if (savedIdx > 0 || (pending.chapter <= 1 && (!pending.verse || pending.verse <= 1))) {
          resolvedIdx = Math.max(0, Math.min(metrics.total - 1, savedIdx));
        } else {
          resolvedIdx = findPaginatedPageForLocation(
            pending.chapter,
            pending.verse,
            metrics.step,
            metrics.total,
          );
        }
      } else {
        resolvedIdx = findPaginatedPageForLocation(
          pending.chapter,
          pending.verse,
          metrics.step,
          metrics.total,
        );
      }
      const flow = pagFlowRef.current;
      if (flow) flow.style.transition = 'none';
      setPageIndex(resolvedIdx);
      pageIndexRef.current = resolvedIdx;
      updatePaginatedSpan(resolvedIdx, metrics.step, true);
      if (pending.verse != null && pending.verse >= 1) {
        pagAnchorVerseRef.current = {
          bookId: bookContent.book.id,
          ch: pending.chapter,
          v: pending.verse,
        };
      }
      requestAnimationFrame(() => {
        if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
      });
    } else {
      const anchor = pagAnchorVerseRef.current;
      if (anchor && anchor.bookId === bookContent.book.id) {
        resolvedIdx = findPaginatedPageForLocation(anchor.ch, anchor.v, metrics.step, metrics.total);
      }
      const flow = pagFlowRef.current;
      if (flow && resolvedIdx !== pageIndexRef.current) {
        flow.style.transition = 'none';
      }
      setPageIndex(resolvedIdx);
      pageIndexRef.current = resolvedIdx;
      updatePaginatedSpan(resolvedIdx, metrics.step, false);
      if (resolvedIdx > 0) {
        onPersistPosition(resolvedIdx, 0);
      }
      if (flow) {
        requestAnimationFrame(() => {
          if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
        });
      }
    }
  }, [
    isPaginated,
    computePaginationMetrics,
    bookContent.book.id,
    scrollNonce,
    findPaginatedPageForLocation,
    updatePaginatedSpan,
    onPersistPosition,
  ]);

  useEffect(() => {
    if (!isPaginated) return;
    const vp = pagViewportRef.current;
    if (!vp) return;
    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (
        vp.clientWidth === lastMeasuredSizeRef.current.w &&
        vp.clientHeight === lastMeasuredSizeRef.current.h
      ) {
        return;
      }
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        cancelBookTurnRef.current?.();
        measurePagination();
      });
    });
    ro.observe(vp);
    const raf = requestAnimationFrame(measurePagination);
    let fontsRaf = 0;
    let disposed = false;
    document.fonts.ready.then(() => {
      if (disposed) return;
      fontsRaf = requestAnimationFrame(() => {
        measurePagination();
        pendingLandingRef.current = null;
      });
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (fontsRaf) cancelAnimationFrame(fontsRaf);
      ro.disconnect();
    };
  }, [
    isPaginated,
    measurePagination,
    bookContent.book.id,
    settings.fontSizeSp,
    settings.lineHeightMultiplier,
    settings.marginScale,
    settings.windowWidthPercent,
    settings.fontChoice,
    settings.showSectionHeadings,
    settings.showVerseNumbers,
    settings.justifyText,
    settings.chapterNumeralStyle,
    archive.notes.length,
    collapsedNotes,
    isPhonePortrait,
    isPhoneLandscape,
  ]);

  const startBookPageTurn = useCallback(
    (dir: 1 | -1) => {
      cancelBookTurnRef.current?.();
      pendingBackFillRef.current = null;
      if (!settings.pageTurnAnimations) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const vp = pagViewportRef.current;
      const flow = pagFlowRef.current;
      const stage = pagTurnStageRef.current;
      if (!vp || !flow || !stage) return;

      const W = vp.clientWidth;
      const H = vp.clientHeight;
      if (W <= 0 || H <= 0) return;

      const cw = Math.max(120, colWidth);
      const gap = Math.max(0, colGap);

      // Extract ONLY blocks currently intersecting vpRect (~1ms even on 150-chapter Psalms)
      const extractVisibleSnapshot = (): HTMLDivElement => {
        const vpRect = vp.getBoundingClientRect();
        const root = document.createElement('div');
        root.className = 'paginated-turn-snapshot';
        root.style.cssText = `width:${W}px;height:${H}px;font-size:${flow.style.fontSize};line-height:${flow.style.lineHeight};`;

        for (let chNode = flow.firstElementChild; chNode; chNode = chNode.nextElementSibling) {
          const secEl = chNode as HTMLElement;
          const r = secEl.getBoundingClientRect();
          if (r.right < vpRect.left - 4 || r.left > vpRect.right + 4) continue;

          if (!secEl.classList.contains('paginated-chapter-section')) {
            const fr = secEl.getClientRects()[0] || r;
            const w = document.createElement('div');
            w.style.cssText = `position:absolute;left:${fr.left - vpRect.left}px;top:${fr.top - vpRect.top}px;width:${fr.width}px;height:${fr.height}px;`;
            const clone = secEl.cloneNode(true) as HTMLElement;
            clone.style.marginTop = '0';
            clone.style.marginBottom = '0';
            w.appendChild(clone);
            root.appendChild(w);
            continue;
          }

          const sb = secEl.querySelector('.scripture-blocks') as HTMLElement | null;
          if (!sb) continue;

          for (let bNode = sb.firstElementChild; bNode; bNode = bNode.nextElementSibling) {
            const bEl = bNode as HTMLElement;
            const rects = bEl.getClientRects();
            let visible = false;
            for (let ri = 0; ri < rects.length; ri++) {
              const fr = rects[ri];
              if (fr && fr.right >= vpRect.left - 2 && fr.left <= vpRect.right + 2) {
                visible = true;
                break;
              }
            }
            if (!visible) continue;
            const first = rects[0];
            if (!first) continue;

            const bc = bEl.cloneNode(true) as HTMLElement;
            bc.style.marginTop = '0';
            bc.style.marginBottom = '0';
            bc.style.marginLeft = '0';

            const w = document.createElement('div');
            w.className = sb.className;
            if (rects.length === 1) {
              w.style.cssText = `position:absolute;left:${first.left - vpRect.left}px;top:${first.top - vpRect.top}px;width:${first.width}px;padding:0;box-sizing:border-box;`;
              w.appendChild(bc);
            } else {
              const colInnerW = Math.max(80, first.width);
              const splitGap = Math.max(gap, cw + gap - colInnerW);
              const totalW = rects.length * colInnerW + (rects.length - 1) * splitGap;
              w.style.cssText = `position:absolute;left:${first.left - vpRect.left}px;top:0px;width:${totalW}px;height:${H}px;padding:0;column-width:${colInnerW}px;column-gap:${splitGap}px;column-count:${rects.length};column-fill:auto;box-sizing:border-box;`;
              const spacer = document.createElement('div');
              spacer.style.height = `${Math.max(0, first.top - vpRect.top)}px`;
              w.append(spacer, bc);
            }
            root.appendChild(w);
          }
        }
        return root;
      };

      const oldSnapshot = extractVisibleSnapshot();

      stage.style.left = `${vp.offsetLeft}px`;
      stage.style.top = `${vp.offsetTop}px`;
      stage.style.width = `${W}px`;
      stage.style.height = `${H}px`;
      stage.replaceChildren();

      const activeAnims: Animation[] = [];
      let timerId: number | null = null;
      let cancelled = false;

      const cleanup = () => {
        if (cancelled) return;
        cancelled = true;
        pendingBackFillRef.current = null;
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        for (const a of activeAnims) a.cancel();
        stage.replaceChildren();
        if (cancelBookTurnRef.current === cleanup) {
          cancelBookTurnRef.current = null;
        }
      };
      cancelBookTurnRef.current = cleanup;

      const trackAnim = (anim: Animation) => {
        activeAnims.push(anim);
        return anim;
      };

      const STRIP_COUNT = 14;
      const FRAMES = 15;
      const smoothstep = (t: number) => {
        const c = Math.max(0, Math.min(1, t));
        return c * c * (3 - 2 * c);
      };

      if (isTwoCol) {
        const halfW = Math.round(W / 2);
        const rightW = W - halfW;
        const pageW = dir > 0 ? rightW : halfW;
        const stripW = pageW / STRIP_COUNT;
        const turnMs = 620;

        // Stationary underlay on the half that stays covered until the curling leaf lands on it
        const underlay = document.createElement('div');
        underlay.className = 'paginated-turn-half';
        if (dir > 0) {
          underlay.style.left = '0px';
          underlay.style.width = `${halfW}px`;
          underlay.appendChild(oldSnapshot.cloneNode(true));
        } else {
          underlay.style.left = `${halfW}px`;
          underlay.style.width = `${rightW}px`;
          const shiftWrap = document.createElement('div');
          shiftWrap.style.cssText = `margin-left:-${halfW}px;width:${W}px;height:${H}px;`;
          shiftWrap.appendChild(oldSnapshot.cloneNode(true));
          underlay.appendChild(shiftWrap);
        }

        const underlayShade = document.createElement('div');
        underlayShade.className = 'paginated-turn-shade';
        underlayShade.style.opacity = '0';
        underlayShade.style.background =
          dir > 0
            ? 'linear-gradient(270deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 50%, transparent 100%)'
            : 'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 50%, transparent 100%)';
        underlay.appendChild(underlayShade);

        // Cast shadow receding across the newly uncovered half underneath
        const revealCast = document.createElement('div');
        revealCast.className = 'paginated-turn-cast';
        if (dir > 0) {
          revealCast.style.left = `${halfW}px`;
          revealCast.style.width = `${rightW}px`;
          revealCast.style.background =
            'linear-gradient(90deg, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.08) 55%, transparent 100%)';
        } else {
          revealCast.style.left = '0px';
          revealCast.style.width = `${halfW}px`;
          revealCast.style.background =
            'linear-gradient(270deg, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.08) 55%, transparent 100%)';
        }

        const spineLine = document.createElement('div');
        spineLine.className = 'paginated-turn-spine-line';
        stage.append(underlay, revealCast, spineLine);

        // Build nested 3D strip chain for smooth supple paper curvature
        const strips: HTMLDivElement[] = [];
        const backHosts: HTMLDivElement[] = [];
        const frontShades: HTMLDivElement[] = [];
        const backShades: HTMLDivElement[] = [];
        let parentEl: HTMLElement = stage;

        for (let i = 0; i < STRIP_COUNT; i++) {
          const strip = document.createElement('div');
          strip.className = 'paginated-turn-strip';
          strip.style.width = `${stripW}px`;
          if (dir > 0) {
            strip.style.left = i === 0 ? `${halfW}px` : `${stripW}px`;
            strip.style.transformOrigin = '0% 50%';
          } else {
            strip.style.left = i === 0 ? `${halfW - stripW}px` : `-${stripW}px`;
            strip.style.transformOrigin = '100% 50%';
          }

          const sliceW = i === STRIP_COUNT - 1 ? stripW : stripW + 0.9;
          const front = document.createElement('div');
          front.className = 'paginated-turn-face';
          front.style.width = `${sliceW}px`;
          if (i === STRIP_COUNT - 1) {
            if (dir > 0) front.style.borderRight = '1px solid var(--bsb-hairline)';
            else front.style.borderLeft = '1px solid var(--bsb-hairline)';
          }

          const frontOffset =
            dir > 0 ? halfW + i * stripW : halfW - (i + 1) * stripW;
          const frontShift = document.createElement('div');
          frontShift.style.cssText = `margin-left:-${frontOffset}px;width:${W}px;height:${H}px;`;
          frontShift.appendChild(oldSnapshot.cloneNode(true));
          front.appendChild(frontShift);

          const fShade = document.createElement('div');
          fShade.className = 'paginated-turn-shade';
          fShade.style.background = 'rgba(0,0,0,1)';
          fShade.style.opacity = '0';
          front.appendChild(fShade);

          const back = document.createElement('div');
          back.className = 'paginated-turn-back';
          back.style.width = `${sliceW}px`;
          if (i === STRIP_COUNT - 1) {
            if (dir > 0) back.style.borderLeft = '1px solid var(--bsb-hairline)';
            else back.style.borderRight = '1px solid var(--bsb-hairline)';
          }

          const backHost = document.createElement('div');
          backHost.style.cssText = `width:${W}px;height:${H}px;`;
          back.appendChild(backHost);

          const bShade = document.createElement('div');
          bShade.className = 'paginated-turn-shade';
          bShade.style.background = 'rgba(0,0,0,1)';
          bShade.style.opacity = '0';
          back.appendChild(bShade);

          strip.append(front, back);
          parentEl.appendChild(strip);
          strips.push(strip);
          backHosts.push(backHost);
          frontShades.push(fShade);
          backShades.push(bShade);
          parentEl = strip;
        }

        // After React commits pageIndex=next in useLayoutEffect (before first paint), fill back faces with NEW page
        pendingBackFillRef.current = () => {
          if (cancelled) return;
          const newSnapshot = extractVisibleSnapshot();
          for (let i = 0; i < STRIP_COUNT; i++) {
            const bh = backHosts[i];
            if (!bh) continue;
            const backOffset =
              dir > 0 ? halfW - (i + 1) * stripW : halfW + i * stripW;
            bh.style.marginLeft = `-${backOffset}px`;
            bh.replaceChildren(newSnapshot.cloneNode(true));
          }
        };

        // Outer edge curls upward and rolls across the spine first (supple Bible paper wave)
        const lag = 0.54;
        const computeWorldAngle = (i: number, p: number): number => {
          const u = i / (STRIP_COUNT - 1);
          const localP = (p - (1 - u) * lag) / (1 - lag);
          const base = -180 * smoothstep(localP);
          const sCurve = 12 * Math.sin(Math.PI * p) * Math.pow(u, 2.2);
          return Math.max(-180, Math.min(0, base + sCurve)) * dir;
        };

        if (typeof strips[0]?.animate === 'function') {
          trackAnim(
            revealCast.animate(
              [{ opacity: 1 }, { opacity: 0.45, offset: 0.42 }, { opacity: 0 }],
              { duration: turnMs * 0.78, easing: 'ease-out', fill: 'forwards' },
            ),
          );
          trackAnim(
            underlayShade.animate(
              [{ opacity: 0 }, { opacity: 0.85, offset: 0.72 }, { opacity: 0 }],
              { duration: turnMs, easing: 'ease-in-out', fill: 'forwards' },
            ),
          );

          for (let i = 0; i < STRIP_COUNT; i++) {
            const stripEl = strips[i];
            const fShade = frontShades[i];
            const bShade = backShades[i];
            if (!stripEl || !fShade || !bShade) continue;

            const kfs: Keyframe[] = [];
            const fShadeKfs: Keyframe[] = [];
            const bShadeKfs: Keyframe[] = [];

            for (let k = 0; k < FRAMES; k++) {
              const p = k / (FRAMES - 1);
              const wCur = computeWorldAngle(i, p);
              const wPrev = i > 0 ? computeWorldAngle(i - 1, p) : 0;
              const localAngle = i === 0 ? wCur : wCur - wPrev;
              kfs.push({ transform: `rotateY(${localAngle.toFixed(2)}deg)` });

              const absW = Math.abs(wCur);
              const fDark = absW < 92 ? Math.sin((absW / 92) * Math.PI * 0.5) * 0.11 : 0.11;
              const bDark = absW > 88 ? Math.sin(((180 - absW) / 92) * Math.PI * 0.5) * 0.12 : 0.12;
              fShadeKfs.push({ opacity: +fDark.toFixed(3) });
              bShadeKfs.push({ opacity: +Math.max(0, bDark).toFixed(3) });
            }

            const anim = trackAnim(
              stripEl.animate(kfs, {
                duration: turnMs,
                easing: 'linear',
                fill: 'forwards',
              }),
            );
            trackAnim(
              fShade.animate(fShadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
            );
            trackAnim(
              bShade.animate(bShadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
            );

            if (i === 0) anim.onfinish = cleanup;
          }
        } else {
          cleanup();
        }
        timerId = window.setTimeout(cleanup, turnMs + 140);
      } else {
        // Single-column page turn: supple 8-strip curved paper hinged along the left spine
        const stripW = W / STRIP_COUNT;
        const turnMs = 560;

        const cast = document.createElement('div');
        cast.className = 'paginated-turn-cast';
        cast.style.left = '0px';
        cast.style.width = `${W}px`;
        cast.style.background =
          'linear-gradient(90deg, rgba(0,0,0,0.24) 0%, rgba(0,0,0,0.10) 48%, transparent 100%)';

        if (dir > 0) {
          stage.appendChild(cast);
        } else {
          const underlay = document.createElement('div');
          underlay.className = 'paginated-turn-half';
          underlay.style.left = '0px';
          underlay.style.width = `${W}px`;
          underlay.appendChild(oldSnapshot.cloneNode(true));
          cast.style.opacity = '0';
          underlay.appendChild(cast);
          stage.appendChild(underlay);
        }

        const leafGroup = document.createElement('div');
        leafGroup.style.cssText =
          'position:absolute;inset:0;perspective:3200px;perspective-origin:50% 50%;pointer-events:none;';
        stage.appendChild(leafGroup);

        const strips: HTMLDivElement[] = [];
        const frontHosts: HTMLDivElement[] = [];
        const frontShades: HTMLDivElement[] = [];
        let parentEl: HTMLElement = leafGroup;

        for (let i = 0; i < STRIP_COUNT; i++) {
          const strip = document.createElement('div');
          strip.className = 'paginated-turn-strip';
          strip.style.width = `${stripW}px`;
          strip.style.left = i === 0 ? '0px' : `${stripW}px`;
          strip.style.transformOrigin = '0% 50%';

          const sliceW = i === STRIP_COUNT - 1 ? stripW : stripW + 0.9;
          const front = document.createElement('div');
          front.className = 'paginated-turn-face';
          front.style.width = `${sliceW}px`;
          if (i === STRIP_COUNT - 1) front.style.borderRight = '1px solid var(--bsb-hairline)';

          const frontHost = document.createElement('div');
          frontHost.style.cssText = `margin-left:-${i * stripW}px;width:${W}px;height:${H}px;`;
          if (dir > 0) frontHost.appendChild(oldSnapshot.cloneNode(true));
          front.appendChild(frontHost);

          const fShade = document.createElement('div');
          fShade.className = 'paginated-turn-shade';
          fShade.style.background = 'rgba(0,0,0,1)';
          fShade.style.opacity = '0';
          front.appendChild(fShade);

          const back = document.createElement('div');
          back.className = 'paginated-turn-back paginated-turn-back--blank';
          back.style.width = `${sliceW}px`;
          if (i === STRIP_COUNT - 1) back.style.borderLeft = '1px solid var(--bsb-hairline)';

          const bShade = document.createElement('div');
          bShade.className = 'paginated-turn-shade';
          bShade.style.background = 'rgba(0,0,0,1)';
          bShade.style.opacity = '0.06';
          back.appendChild(bShade);

          strip.append(front, back);
          parentEl.appendChild(strip);
          strips.push(strip);
          frontHosts.push(frontHost);
          frontShades.push(fShade);
          parentEl = strip;
        }

        if (dir < 0) {
          pendingBackFillRef.current = () => {
            if (cancelled) return;
            const newSnapshot = extractVisibleSnapshot();
            for (let i = 0; i < STRIP_COUNT; i++) {
              frontHosts[i]?.replaceChildren(newSnapshot.cloneNode(true));
            }
          };
        }

        const lag = 0.48;
        const computeSingleWorldAngle = (i: number, p: number): number => {
          const t = dir > 0 ? p : 1 - p;
          const u = i / (STRIP_COUNT - 1);
          const localP = (t - (1 - u) * lag) / (1 - lag);
          const base = -126 * smoothstep(localP);
          const sCurve = 12 * Math.sin(Math.PI * t) * Math.pow(u, 2.2);
          return Math.max(-126, Math.min(0, base + sCurve));
        };

        if (typeof strips[0]?.animate === 'function') {
          if (dir > 0) {
            trackAnim(
              cast.animate([{ opacity: 1 }, { opacity: 0 }], {
                duration: turnMs * 0.78,
                easing: 'ease-out',
                fill: 'forwards',
              }),
            );
          } else {
            trackAnim(
              cast.animate([{ opacity: 0 }, { opacity: 0.9 }], {
                duration: turnMs,
                easing: 'ease-in',
                fill: 'forwards',
              }),
            );
          }

          for (let i = 0; i < STRIP_COUNT; i++) {
            const stripEl = strips[i];
            const fShade = frontShades[i];
            if (!stripEl || !fShade) continue;

            const kfs: Keyframe[] = [];
            const shadeKfs: Keyframe[] = [];
            for (let k = 0; k < FRAMES; k++) {
              const p = k / (FRAMES - 1);
              const wCur = computeSingleWorldAngle(i, p);
              const wPrev = i > 0 ? computeSingleWorldAngle(i - 1, p) : 0;
              const localAngle = i === 0 ? wCur : wCur - wPrev;

              const kf: Keyframe = { transform: `rotateY(${localAngle.toFixed(2)}deg)` };
              kfs.push(kf);

              const absW = Math.abs(wCur);
              const dark = Math.min(0.14, Math.sin(Math.min(1, absW / 95) * Math.PI * 0.5) * 0.14);
              shadeKfs.push({ opacity: +dark.toFixed(3) });
            }

            const anim = trackAnim(
              stripEl.animate(kfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
            );
            trackAnim(
              fShade.animate(shadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
            );
            if (i === 0) {
              trackAnim(
                leafGroup.animate(
                  dir > 0
                    ? [{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }]
                    : [{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1 }],
                  { duration: turnMs, easing: 'linear', fill: 'forwards' },
                ),
              );
              anim.onfinish = cleanup;
            }
          }
        } else {
          cleanup();
        }
        timerId = window.setTimeout(cleanup, turnMs + 140);
      }
    },
    [colGap, colWidth, isTwoCol, settings.pageTurnAnimations],
  );

  useLayoutEffect(() => {
    if (!pendingBackFillRef.current) return;
    const fill = pendingBackFillRef.current;
    pendingBackFillRef.current = null;
    fill();
  }, [pageIndex]);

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
    [isPaginated, settings.pageTurnAnimations],
  );

  useLayoutEffect(() => {
    if (chapterAnimNonce === 0 || chapterEnterDir === 0) return;
    triggerChapterTurn(chapterEnterDir);
  }, [chapterAnimNonce, chapterEnterDir, triggerChapterTurn]);

  useEffect(() => {
    return () => {
      cancelBookTurnRef.current?.();
    };
  }, [isPaginated, bookContent.book.id]);

  const updateVisibleScrollSpan = useCallback((el: HTMLElement, visibleChapters?: HTMLElement[]) => {
    const elRect = el.getBoundingClientRect();
    const vTop = elRect.top + 8;
    const vBot = elRect.bottom - 36;
    const scopeNodes = visibleChapters && visibleChapters.length > 0 ? visibleChapters : [el];
    let firstV: { bookId: number; ch: number; v: number; top: number } | null = null;
    let lastV: { ch: number; v: number } | null = null;
    for (const scopeEl of scopeNodes) {
      const vEls = scopeEl.querySelectorAll<HTMLElement>('.scripture-seg[data-seg-book][data-seg-ch][data-seg-v]');
      for (const vel of vEls) {
        const r = vel.getBoundingClientRect();
        if (r.bottom >= vTop && r.top <= vBot) {
          const bId = Number(vel.dataset.segBook);
          const ch = Number(vel.dataset.segCh);
          const v = Number(vel.dataset.segV);
          if (!Number.isFinite(bId) || !Number.isFinite(ch) || !Number.isFinite(v)) continue;
          if (!firstV) firstV = { bookId: bId, ch, v, top: r.top };
          lastV = { ch, v };
        }
      }
    }
    if (firstV && lastV) {
      if (!scrollReflowGuardRef.current) {
        scrollAnchorRef.current = {
          bookId: firstV.bookId,
          ch: firstV.ch,
          v: firstV.v,
          offsetY: Math.max(0, Math.min(el.clientHeight - 40, firstV.top - elRect.top)),
        };
      }
      if (firstV.ch === lastV.ch) {
        setScrollVerseSpan(
          lastV.v > firstV.v ? `${firstV.ch}:${firstV.v}–${lastV.v}` : `${firstV.ch}:${firstV.v}`,
        );
      } else {
        setScrollVerseSpan(`${firstV.ch}:${firstV.v}–${lastV.ch}:${lastV.v}`);
      }
    }
  }, []);

  // Synchronously position before paint on explicit navigation or mode switch
  useLayoutEffect(() => {
    const chapterKey = `${bookContent.book.id}:${scrollNonce}:${chapterNumber}`;

    if (isPaginated) {
      handledScrollNonceRef.current = -1;
      const pagNavKey = `${bookContent.book.id}:${scrollNonce}`;
      if (handledPaginatedKeyRef.current === pagNavKey) {
        return;
      }
      handledPaginatedKeyRef.current = pagNavKey;
      const flow = pagFlowRef.current;
      if (flow) flow.style.transition = 'none';
      const currentLandingEdge = landingEdgeRef.current;
      pendingLandingRef.current = {
        key: chapterKey,
        edge: currentLandingEdge,
        chapter: chapterNumber,
        verse: targetVerse,
      };

      const metrics = computePaginationMetrics();
      const total = metrics?.total ?? pageCountRef.current;
      const step = metrics?.step ?? pageStep;
      if (metrics) {
        setIsTwoCol(metrics.twoCol);
        setColWidth(metrics.cw);
        setColGap(metrics.gap);
        setPageStep(metrics.step);
        setPageCount(total);
        pageCountRef.current = total;
      }

      let targetPg = 0;
      if (currentLandingEdge === 'end') {
        targetPg = Math.max(0, total - 1);
      } else if (currentLandingEdge === 'restore') {
        const savedIdx = initialPageIndexRef.current;
        if (savedIdx > 0 || (chapterNumber <= 1 && (!targetVerse || targetVerse <= 1))) {
          targetPg = Math.max(0, Math.min(total - 1, savedIdx));
        } else {
          targetPg = findPaginatedPageForLocation(chapterNumber, targetVerse, step, total);
        }
      } else {
        targetPg = findPaginatedPageForLocation(chapterNumber, targetVerse, step, total);
      }
      setPageIndex(targetPg);
      pageIndexRef.current = targetPg;
      updatePaginatedSpan(targetPg, step, true);
      if (targetVerse != null && targetVerse >= 1) {
        pagAnchorVerseRef.current = {
          bookId: bookContent.book.id,
          ch: chapterNumber,
          v: targetVerse,
        };
      }
      if (targetPg > 0) {
        onPersistPosition(targetPg, 0);
      }

      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => {
          if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
        });
      });
      return () => {
        cancelAnimationFrame(r1);
        if (r2) cancelAnimationFrame(r2);
      };
    }

    // Continuous scroll mode: jump only on explicit scrollNonce or initial entry
    handledPaginatedKeyRef.current = '';
    const el = scrollerRef.current;
    if (!el) return;
    if (handledScrollNonceRef.current === scrollNonce && restoredScrollKeyRef.current !== '') {
      return;
    }

    const chSel = `[data-scroll-chapter="${bookContent.book.id}:${chapterNumber}"]`;
    const chEl = el.querySelector(chSel) as HTMLElement | null;
    if (!chEl) {
      // Wait for target chapter DOM to mount before marking this scrollNonce handled
      return;
    }

    handledScrollNonceRef.current = scrollNonce;
    lastReportedChapterRef.current = { bookId: bookContent.book.id, chapter: chapterNumber };

    if (targetVerse != null && targetVerse >= 1) {
      const findTargetEl = () =>
        chEl.querySelector<HTMLElement>(
          `.scripture-seg[data-seg-ch="${chapterNumber}"][data-seg-v="${targetVerse}"]`,
        ) ?? chEl.querySelector<HTMLElement>(`[data-verse="${targetVerse}"]`);

      const getFirstLineTop = (node: HTMLElement) => {
        const rects = node.getClientRects();
        return rects.length > 0 && rects[0] ? rects[0].top : node.getBoundingClientRect().top;
      };

      // Force target chapter layout even when off-screen under content-visibility: auto
      const prevContentVisibility = chEl.style.contentVisibility;
      chEl.style.contentVisibility = 'visible';

      const alignTarget = (node: HTMLElement): number => {
        const elRect = el.getBoundingClientRect();
        const targetOffsetY = Math.round(el.clientHeight / 3);
        const nodeTop = getFirstLineTop(node);
        const currentOffsetY = nodeTop - elRect.top;
        const delta = currentOffsetY - targetOffsetY;
        const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
        const destTop = Math.max(0, Math.min(maxScrollTop, el.scrollTop + delta));
        if (Math.abs(destTop - el.scrollTop) > 0.5) {
          el.scrollTop = destTop;
        }
        scrollAnchorRef.current = {
          bookId: bookContent.book.id,
          ch: chapterNumber,
          v: targetVerse,
          offsetY: targetOffsetY,
        };
        return Math.abs(getFirstLineTop(node) - elRect.top - targetOffsetY);
      };

      const targetEl = findTargetEl();
      if (targetEl) {
        alignTarget(targetEl);
        restoredScrollKeyRef.current = chapterKey;
        checkInfiniteBounds(el);

        // Converge across layout shifts from content-visibility: auto chapters,
        // async book prepends, and font loads; cancel immediately on user input.
        let cancelled = false;
        let rafId = 0;
        let stableFrames = 0;
        const startedAt = performance.now();
        const MAX_SETTLE_MS = 450;

        const stop = () => {
          if (cancelled) return;
          cancelled = true;
          if (rafId) cancelAnimationFrame(rafId);
          ro?.disconnect();
          window.clearTimeout(timeoutId);
          el.removeEventListener('wheel', stop);
          el.removeEventListener('touchstart', stop);
          el.removeEventListener('pointerdown', stop);
          window.removeEventListener('keydown', stop);
          chEl.style.contentVisibility = prevContentVisibility;
          updateVisibleScrollSpan(el);
        };

        const tick = () => {
          if (cancelled) return;
          const settled = findTargetEl();
          if (settled) {
            const err = alignTarget(settled);
            if (err <= 1.5) {
              stableFrames += 1;
            } else {
              stableFrames = 0;
            }
          }
          if (stableFrames >= 4 || performance.now() - startedAt >= MAX_SETTLE_MS) {
            rafId = 0;
            return;
          }
          rafId = requestAnimationFrame(tick);
        };

        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => {
            if (cancelled) return;
            const settled = findTargetEl();
            if (settled) alignTarget(settled);
          });
          if (el.firstElementChild) ro.observe(el.firstElementChild);
          ro.observe(chEl);
        }

        el.addEventListener('wheel', stop, { passive: true, once: true });
        el.addEventListener('touchstart', stop, { passive: true, once: true });
        el.addEventListener('pointerdown', stop, { passive: true, once: true });
        window.addEventListener('keydown', stop, { passive: true, once: true });

        rafId = requestAnimationFrame(tick);
        const timeoutId = window.setTimeout(stop, MAX_SETTLE_MS);
        return stop;
      }
      chEl.style.contentVisibility = prevContentVisibility;
    }

    if (chEl) {
      const elRect = el.getBoundingClientRect();
      const chTop = chEl.getBoundingClientRect().top - elRect.top + el.scrollTop;
      const curScrollRatio = initialScrollRatioRef.current;
      if (
        landingEdgeRef.current === 'restore' &&
        restoredScrollKeyRef.current !== chapterKey &&
        curScrollRatio > 0.01
      ) {
        el.scrollTo({ top: chTop + chEl.offsetHeight * curScrollRatio, behavior: 'auto' });
      } else if (
        chapterNumber === 1 &&
        bookContent.book.id === effectiveLoadedBooksRef.current[0]?.book.id
      ) {
        el.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        el.scrollTo({ top: Math.max(0, chTop - 20), behavior: 'auto' });
      }
    } else {
      el.scrollTo({ top: 0, behavior: 'auto' });
    }
    restoredScrollKeyRef.current = chapterKey;
    checkInfiniteBounds(el);
    requestAnimationFrame(() => updateVisibleScrollSpan(el));
  }, [
    scrollNonce,
    isPaginated,
    targetVerse,
    bookContent.book.id,
    chapterNumber,
    computePaginationMetrics,
    findPaginatedPageForLocation,
    pageStep,
    updatePaginatedSpan,
    checkInfiniteBounds,
    updateVisibleScrollSpan,
  ]);

  // Preserve exact verse reading position in Scroll mode across font-size / layout reflows
  useLayoutEffect(() => {
    if (isPaginated) return;
    const el = scrollerRef.current;
    const anchor = scrollAnchorRef.current;
    if (!el || !anchor) return;
    if (restoredScrollKeyRef.current === '') return;

    const findAnchor = () =>
      el.querySelector<HTMLElement>(
        `.scripture-seg[data-seg-book="${anchor.bookId}"][data-seg-ch="${anchor.ch}"][data-seg-v="${anchor.v}"]`,
      );

    const align = () => {
      const node = findAnchor();
      if (!node) return;
      const elRect = el.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const destTop = Math.max(0, nodeRect.top - elRect.top + el.scrollTop - anchor.offsetY);
      el.scrollTo({ top: destTop, behavior: 'auto' });
    };

    scrollReflowGuardRef.current = true;
    align();
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      align();
      r2 = requestAnimationFrame(() => {
        align();
        scrollReflowGuardRef.current = false;
        updateVisibleScrollSpan(el);
      });
    });
    return () => {
      cancelAnimationFrame(r1);
      if (r2) cancelAnimationFrame(r2);
      scrollReflowGuardRef.current = false;
    };
  }, [
    isPaginated,
    settings.fontSizeSp,
    settings.lineHeightMultiplier,
    settings.marginScale,
    settings.windowWidthPercent,
    settings.fontChoice,
    settings.showSectionHeadings,
    settings.showVerseNumbers,
    settings.justifyText,
    settings.chapterNumeralStyle,
    isPhonePortrait,
    isPhoneLandscape,
    updateVisibleScrollSpan,
  ]);

  // Preserve exact scrollTop when books prepend or evict above the viewport & cache scroll chapters
  useLayoutEffect(() => {
    if (isPaginated) {
      prevSectionOffsetsRef.current.clear();
      scrollChaptersRef.current = [];
      return;
    }
    const el = scrollerRef.current;
    if (!el) return;
    const sections = el.querySelectorAll<HTMLElement>('.scroll-book-section[data-book-id]');
    const prevOffsets = prevSectionOffsetsRef.current;
    if (prevOffsets.size > 0) {
      for (const sec of sections) {
        const bId = Number(sec.dataset.bookId);
        const oldTop = prevOffsets.get(bId);
        if (oldTop != null && sec.offsetTop !== oldTop) {
          el.scrollTop += sec.offsetTop - oldTop;
          break;
        }
      }
    }
    const nextOffsets = new Map<number, number>();
    for (const sec of sections) {
      nextOffsets.set(Number(sec.dataset.bookId), sec.offsetTop);
    }
    prevSectionOffsetsRef.current = nextOffsets;
    scrollChaptersRef.current = Array.from(
      el.querySelectorAll<HTMLElement>('.scroll-chapter-section'),
    );
    checkInfiniteBounds(el);
  }, [effectiveLoadedBooks, isPaginated, checkInfiniteBounds]);

  // Book-wide Paginated navigation
  const goNextPage = useCallback(() => {
    pendingLandingRef.current = null;
    if (!isPaginated) {
      if (hasNextChapter) onNextChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur + 1 < total) {
      const next = cur + 1;
      startBookPageTurn(1);
      pageIndexRef.current = next;
      setPageIndex(next);
      updatePaginatedSpan(next);
      onPageTurnAnimation(1);
      onPersistPosition(next, next / Math.max(1, total - 1));
    } else if (hasNextBook) {
      onNextBook();
    }
  }, [
    isPaginated,
    hasNextChapter,
    hasNextBook,
    onNextChapter,
    onNextBook,
    updatePaginatedSpan,
    startBookPageTurn,
    onPageTurnAnimation,
    onPersistPosition,
  ]);

  const goPrevPage = useCallback(() => {
    pendingLandingRef.current = null;
    if (!isPaginated) {
      if (hasPrevChapter) onPrevChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur > 0) {
      const prev = cur - 1;
      startBookPageTurn(-1);
      pageIndexRef.current = prev;
      setPageIndex(prev);
      updatePaginatedSpan(prev);
      onPageTurnAnimation(-1);
      onPersistPosition(prev, prev / Math.max(1, total - 1));
    } else if (hasPrevBook) {
      onPrevBook();
    }
  }, [
    isPaginated,
    hasPrevChapter,
    hasPrevBook,
    onPrevChapter,
    onPrevBook,
    updatePaginatedSpan,
    startBookPageTurn,
    onPageTurnAnimation,
    onPersistPosition,
  ]);

  useEffect(() => {
    if (navRef) {
      navRef.current = { nextPage: goNextPage, prevPage: goPrevPage };
    }
    return () => {
      if (navRef) navRef.current = null;
    };
  }, [navRef, goNextPage, goPrevPage]);

  // Chapter-end wheel deceleration in Scroll mode (gentle weight near chapter endings, never blocks)
  useEffect(() => {
    if (isPaginated) return;
    const el = scrollerRef.current;
    if (!el) return;

    const onScrollWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        onStepFontSize(fontSizeRef.current + delta);
        return;
      }
      if (e.deltaY <= 0) return;

      const elRect = el.getBoundingClientRect();
      const chSections = el.querySelectorAll<HTMLElement>('.scroll-chapter-section');
      const anchorY = elRect.top + el.clientHeight * 0.48;
      let nearChapterEnd = false;
      for (const sec of chSections) {
        const rect = sec.getBoundingClientRect();
        const distToEnd = rect.bottom - anchorY;
        if (distToEnd > 0 && distToEnd < 110) {
          nearChapterEnd = true;
          break;
        }
      }
      if (!nearChapterEnd) return;

      e.preventDefault();
      const damped = Math.max(2.5, e.deltaY * 0.42);
      el.scrollTop += damped;
    };

    el.addEventListener('wheel', onScrollWheel, { passive: false });
    return () => el.removeEventListener('wheel', onScrollWheel);
  }, [isPaginated, onStepFontSize]);

  // Paginated wheel/swipe/pinch gestures (attach non-passive touchmove ONLY during active 2-finger pinch)
  useEffect(() => {
    if (!isPaginated) return;
    const el = pagStageRef.current;
    if (!el) return;

    let pinchStartDist: number | null = null;
    let pinchStartFont = fontSizeRef.current;
    let lastPinchFont = fontSizeRef.current;
    let lastPinchAppliedAt = 0;
    let pinchMoveAttached = false;
    let swipeStart: { x: number; y: number; t: number } | null = null;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        onStepFontSize(fontSizeRef.current + delta);
        return;
      }
      const mag = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(mag) < 16) return;
      e.preventDefault();
      const now = performance.now();
      if (now - wheelCooldownRef.current < 340) return;
      wheelCooldownRef.current = now;
      if (mag > 0) goNextPage();
      else goPrevPage();
    };

    const onPinchTouchMove = (e: TouchEvent) => {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (e.touches.length === 2 && pinchStartDist != null && t0 && t1) {
        e.preventDefault();
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const ratio = dist / Math.max(10, pinchStartDist);
        const nextFont = Math.max(11, Math.min(38, Math.round(pinchStartFont * ratio)));
        const now = performance.now();
        if (nextFont !== lastPinchFont && now - lastPinchAppliedAt >= 90) {
          lastPinchFont = nextFont;
          lastPinchAppliedAt = now;
          onStepFontSize(nextFont, true);
        }
      }
    };

    const detachPinchMove = () => {
      if (pinchMoveAttached) {
        el.removeEventListener('touchmove', onPinchTouchMove);
        pinchMoveAttached = false;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      if (e.touches.length === 2 && t0 && t1) {
        pinchStartDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        pinchStartFont = fontSizeRef.current;
        lastPinchFont = pinchStartFont;
        lastPinchAppliedAt = 0;
        swipeStart = null;
        if (!pinchMoveAttached) {
          el.addEventListener('touchmove', onPinchTouchMove, { passive: false });
          pinchMoveAttached = true;
        }
      } else if (e.touches.length === 1 && t0) {
        pinchStartDist = null;
        detachPinchMove();
        swipeStart = {
          x: t0.clientX,
          y: t0.clientY,
          t: performance.now(),
        };
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (pinchStartDist != null && lastPinchFont !== pinchStartFont) {
          lastGestureAtRef.current = performance.now();
          onStepFontSize(lastPinchFont, false);
        }
        pinchStartDist = null;
        detachPinchMove();
      }
      if (e.touches.length === 0 && swipeStart) {
        const t = e.changedTouches[0];
        const prev = swipeStart;
        swipeStart = null;
        if (!t) return;
        const dx = t.clientX - prev.x;
        const dy = t.clientY - prev.y;
        const dt = performance.now() - prev.t;
        const isFlick = dt < 280 && Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 1.15;
        const isSwipe = Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2;
        if (isFlick || isSwipe) {
          lastGestureAtRef.current = performance.now();
          if (dx < 0) goNextPage();
          else goPrevPage();
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      detachPinchMove();
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isPaginated, onStepFontSize, goNextPage, goPrevPage]);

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

  useEffect(() => {
    return () => {
      if (scrollRafRef.current != null) cancelAnimationFrame(scrollRafRef.current);
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
    };
  }, []);

  const handleScroll = () => {
    if (scrollRafRef.current != null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollerRef.current;
      if (!el) return;
      checkInfiniteBounds(el);

      const elRect = el.getBoundingClientRect();
      const vTop = elRect.top + 8;
      const vBot = elRect.bottom - 36;
      const anchorY = elRect.top + Math.min(110, el.clientHeight * 0.22);
      const chapters =
        scrollChaptersRef.current.length > 0
          ? scrollChaptersRef.current
          : Array.from(el.querySelectorAll<HTMLElement>('.scroll-chapter-section'));

      // Binary search for the first chapter overlapping or just above anchorY
      let activeIdx = 0;
      let lo = 0;
      let hi = chapters.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const midEl = chapters[mid];
        if (!midEl) break;
        const rect = midEl.getBoundingClientRect();
        if (rect.top <= anchorY) {
          activeIdx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      const activeChEl: HTMLElement | null = chapters[activeIdx] ?? null;

      // Collect only the 1-3 chapters intersecting the visible viewport for verse span calculation
      const visibleChapters: HTMLElement[] = [];
      let scanStart = activeIdx;
      while (scanStart > 0) {
        const prevChEl = chapters[scanStart - 1];
        if (!prevChEl || prevChEl.getBoundingClientRect().bottom < vTop) break;
        scanStart--;
      }
      for (let i = scanStart; i < chapters.length; i++) {
        const chEl = chapters[i];
        if (!chEl) continue;
        const r = chEl.getBoundingClientRect();
        if (r.top > vBot) break;
        if (r.bottom >= vTop) visibleChapters.push(chEl);
      }

      updateVisibleScrollSpan(el, visibleChapters);

      let ratio = 0;
      if (activeChEl) {
        const chRect = activeChEl.getBoundingClientRect();
        ratio = Math.max(0, Math.min(1, (anchorY - chRect.top) / Math.max(1, chRect.height)));
        const bId = Number(activeChEl.dataset.bookId);
        const chNum = Number(activeChEl.dataset.chapter);
        if (
          Number.isFinite(bId) &&
          Number.isFinite(chNum) &&
          (lastReportedChapterRef.current.bookId !== bId ||
            lastReportedChapterRef.current.chapter !== chNum)
        ) {
          lastReportedChapterRef.current = { bookId: bId, chapter: chNum };
          onActiveScrollChapterRef.current(bId, chNum, Number(ratio.toFixed(4)));
        }
      } else {
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        ratio = Math.max(0, Math.min(1, el.scrollTop / max));
      }

      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = window.setTimeout(() => {
        onPersistPosition(0, Number(ratio.toFixed(4)));
      }, 300);
    });
  };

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
        chapterNumeralStyle={settings.chapterNumeralStyle}
        highlightPalette={palette.highlights}
        arrivalFlashRange={
          arrivalFlash &&
          arrivalFlash.bookId === bc.book.id &&
          arrivalFlash.chapterNumber === chapterNum
            ? arrivalFlash
            : null
        }
        disableSingleTapWordSelect={isPhonePortrait || isPhoneLandscape}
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

  // Integrated 1,189-chapter Scrubber list
  const scrubberChapters = useMemo(() => {
    const list: Array<{ bookId: number; bookName: string; shortName: string; chapter: number }> = [];
    const targetBooks =
      scrubberScope === 'BOOK'
        ? books.filter((b) => b.id === bookContent.book.id)
        : scrubberScope === 'OT'
          ? books.filter((b) => b.testament === 'OT')
          : scrubberScope === 'NT'
            ? books.filter((b) => b.testament === 'NT')
            : books;
    for (const b of targetBooks) {
      for (let c = 1; c <= b.chapterCount; c++) {
        list.push({ bookId: b.id, bookName: b.name, shortName: b.shortName, chapter: c });
      }
    }
    return list;
  }, [books, scrubberScope, bookContent.book.id]);

  const activeScrubCh = isPaginated ? pagActiveChapter : chapterNumber;
  const currentScrubberIdx = useMemo(() => {
    const found = scrubberChapters.findIndex(
      (item) => item.bookId === bookContent.book.id && item.chapter === activeScrubCh,
    );
    return found >= 0 ? found : 0;
  }, [scrubberChapters, bookContent.book.id, activeScrubCh]);

  const displayedScrubIdx = scrubChapterIndex ?? currentScrubberIdx;
  const displayedScrubTarget = scrubberChapters[displayedScrubIdx] ?? scrubberChapters[0];

  const cycleScrubberScope = () => {
    setScrubberScope((s) =>
      s === 'ALL' ? 'OT' : s === 'OT' ? 'NT' : s === 'NT' ? 'BOOK' : 'ALL',
    );
    setScrubChapterIndex(null);
  };

  const handleWorkspaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPhonePortrait && !isPhoneLandscape) return;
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
  const pagPadX = Math.round(settings.marginScale * (isPhonePortrait ? 10 : 48));
  const scrollPadX = Math.max(
    isPhonePortrait ? 26 : 36,
    Math.round(settings.marginScale * (isPhonePortrait ? 26 : 48)),
  );
  const padY = Math.round(
    settings.marginScale * (isPhonePortrait ? 34 : isPhoneLandscape ? 4 : 18),
  );
  const pagPadTop = isPhonePortrait
    ? `calc(env(safe-area-inset-top) + ${padY}px)`
    : `max(${(isPhoneLandscape ? 2 : 6) + padY}px, env(safe-area-inset-top))`;
  const pagPadBottom = isPhonePortrait
    ? `calc(env(safe-area-inset-bottom) + ${padY}px)`
    : `max(${(isPhoneLandscape ? 2 : 6) + padY}px, env(safe-area-inset-bottom))`;
  const scrollPadTop = (isPhonePortrait ? 12 : isPhoneLandscape ? 2 : 8) + padY;
  const scrollPadBottom = (isPhonePortrait ? 20 : isPhoneLandscape ? 6 : 18) + padY;
  const isSelBookmarked = activeSelection
    ? archive.bookmarks.some(
        (b) =>
          b.verseId ===
          verseIdOf(activeSelection.bookId, activeSelection.chapterNumber, activeSelection.startVerse),
      )
    : false;

  const translateX = pageIndex * pageStep;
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
            style={{
              maxWidth: isTwoCol ? `min(100%, ${widthPct}vw)` : `min(100%, ${Math.max(55, widthPct)}vw)`,
              paddingTop: pagPadTop,
              paddingBottom: pagPadBottom,
              paddingLeft: `${pagPadX}px`,
              paddingRight: `${pagPadX}px`,
            }}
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
                {renderBookMasthead(bookContent)}
                {Array.from({ length: bookContent.book.chapterCount }, (_, idx) => idx + 1).map(
                  (ch) => (
                    <section
                      key={`${bookContent.book.id}:${ch}`}
                      data-pag-chapter-start={ch}
                      className="paginated-chapter-section"
                    >
                      {renderChapter(bookContent, ch)}
                    </section>
                  ),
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
              paddingLeft: `${scrollPadX}px`,
              paddingRight: `${scrollPadX}px`,
              fontSize: `${settings.fontSizeSp}px`,
              lineHeight: settings.lineHeightMultiplier,
            }}
          >
            {effectiveLoadedBooks.map((bc) => (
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
            ))}
          </article>
        </div>
      )}

      {/* Minimal Bottom Dock: Live Verse Span + Scrubber */}
      <ReaderBottomDock
        isPaginated={isPaginated}
        verseSpanLabel={isPaginated ? `${bookContent.book.shortName} ${pagVerseSpan}` : scrollVerseSpan}
        pageIndex={pageIndex}
        pageCount={pageCount}
        scrubberChapters={scrubberChapters}
        scrubberScope={scrubberScope}
        scrubChapterIndex={scrubChapterIndex}
        displayedScrubIdx={displayedScrubIdx}
        displayedScrubTarget={displayedScrubTarget}
        onCycleScrubberScope={cycleScrubberScope}
        onChangeScrubIndex={setScrubChapterIndex}
        onScrubToPassage={onScrubToPassage}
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
