import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { BibleTocPayload, ReaderSettings } from '../../data/models';
import { TOC_BOOK_ID } from '../../data/tocBook';
import { isMobilePortraitViewport } from '../../utils/viewport';
import type { ReaderNavHandle } from '../ScrollReader';
import { runBookPageTurnAnimation } from './pageTurnAnimation';

const COLUMN_GAP = 56;

interface UsePaginatedReaderOptions {
  isPaginated: boolean;
  bookId: number;
  chapterNumber: number;
  targetVerse: number | null;
  targetTocBookId: number | null;
  bibleToc: BibleTocPayload | null;
  scrollNonce: number;
  landingEdge: 'restore' | 'start' | 'end';
  initialPageIndex: number;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  hasPrevBook: boolean;
  hasNextBook: boolean;
  settings: ReaderSettings;
  pagColPadLeft: number;
  pagColPadRight: number;
  notesCount: number;
  collapsedNotes: Set<string>;
  isPhonePortrait: boolean;
  isPhoneLandscape: boolean;
  navRef?: MutableRefObject<ReaderNavHandle | null>;
  sheetAnimRef: MutableRefObject<Animation | null>;
  lastGestureAtRef: MutableRefObject<number>;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onPrevBook: () => void;
  onNextBook: () => void;
  onActiveScrollChapter: (bookId: number, chapter: number, scrollRatio: number) => void;
  onPersistPosition: (pageIndex: number, scrollRatio: number) => void;
  onPageTurnAnimation: (dir: 1 | -1) => void;
  onStepFontSize: (nextSize: number, silent?: boolean) => void;
}

export function usePaginatedReader({
  isPaginated,
  bookId,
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
  notesCount,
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
}: UsePaginatedReaderOptions) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const pagStageRef = useRef<HTMLDivElement | null>(null);
  const pagViewportRef = useRef<HTMLDivElement | null>(null);
  const pagFlowRef = useRef<HTMLDivElement | null>(null);
  const pagTurnStageRef = useRef<HTMLDivElement | null>(null);
  const cancelBookTurnRef = useRef<(() => void) | null>(null);
  const pendingBackFillRef = useRef<(() => void) | null>(null);

  const fontSizeRef = useRef(settings.fontSizeSp);
  fontSizeRef.current = settings.fontSizeSp;
  const onActiveScrollChapterRef = useRef(onActiveScrollChapter);
  onActiveScrollChapterRef.current = onActiveScrollChapter;
  const landingEdgeRef = useRef(landingEdge);
  landingEdgeRef.current = landingEdge;
  const initialPageIndexRef = useRef(initialPageIndex);
  initialPageIndexRef.current = initialPageIndex;
  const bibleTocRef = useRef(bibleToc);
  bibleTocRef.current = bibleToc;

  const [pageIndex, setPageIndex] = useState(initialPageIndex);
  const [pageCount, setPageCount] = useState(1);
  const [colWidth, setColWidth] = useState(420);
  const [colGap, setColGap] = useState(COLUMN_GAP);
  const [pageStep, setPageStep] = useState(900 + COLUMN_GAP);
  const [isTwoCol, setIsTwoCol] = useState(() => !isMobilePortraitViewport());
  const [pagVerseSpan, setPagVerseSpan] = useState<string>(`${chapterNumber}:1`);
  const [pagActiveChapter, setPagActiveChapter] = useState<number>(chapterNumber);
  const [pagTocLocation, setPagTocLocation] = useState<{ bookId: number; chapter: number } | null>(
    null,
  );
  // While the TOC book is anchored to a selected book, the flow translates
  // to the exact column x of that book's start instead of a page multiple.
  const [tocAlignX, setTocAlignX] = useState<number | null>(null);

  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;
  const pageCountRef = useRef(pageCount);
  pageCountRef.current = pageCount;
  const pageStepRef = useRef(pageStep);
  pageStepRef.current = pageStep;
  const pagChapterRef = useRef(pagActiveChapter);
  pagChapterRef.current = pagActiveChapter;

  const wheelCooldownRef = useRef(0);
  const pendingLandingRef = useRef<{
    key: string;
    edge: 'restore' | 'start' | 'end';
    chapter: number;
    verse: number | null;
  } | null>(null);
  const prevIsPaginatedRef = useRef(isPaginated);
  const pagAnchorVerseRef = useRef<{ bookId: number; ch: number; v: number } | null>(null);
  const handledPaginatedKeyRef = useRef<string>('');
  const pagVerseOffsetsRef = useRef<Array<{ ch: number; v: number; x: number }>>([]);
  const pagChapterOffsetsRef = useRef<Array<{ ch: number; x: number }>>([]);
  const pagTocChapterOffsetsRef = useRef<Array<{ bookId: number; ch: number; x: number }>>([]);
  const pagTocEndPageRef = useRef(-1);
  const lastMeasuredSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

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
      let lo = 0;

      if (vOffsets.length > 0) {
        lo = 0;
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

      if (firstCh == null && lo > 0) {
        const continuing = vOffsets[lo - 1];
        if (continuing) {
          firstCh = continuing.ch;
          firstV = continuing.v;
          lastCh = continuing.ch;
          lastV = continuing.v;
        }
      }

      if (firstCh != null && firstV != null && lastCh != null && lastV != null) {
        if (recordAnchor) {
          pagAnchorVerseRef.current = { bookId, ch: firstCh, v: firstV };
        }
        setPagTocLocation(null);
        if (firstCh === lastCh) {
          setPagVerseSpan(lastV > firstV ? `${firstCh}:${firstV}–${lastV}` : `${firstCh}:${firstV}`);
        } else {
          setPagVerseSpan(`${firstCh}:${firstV}–${lastCh}:${lastV}`);
        }
        setPagActiveChapter(firstCh);
        if (firstCh !== pagChapterRef.current) {
          pagChapterRef.current = firstCh;
          onActiveScrollChapterRef.current(bookId, firstCh, 0);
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
            pagAnchorVerseRef.current = { bookId, ch: matchedCh, v: 1 };
          }
          setPagTocLocation(null);
          setPagActiveChapter(matchedCh);
          setPagVerseSpan(`${matchedCh}:1`);
        } else if (bookId === TOC_BOOK_ID && bibleTocRef.current) {
          if (recordAnchor) {
            pagAnchorVerseRef.current = null;
          }
          const tocChs = pagTocChapterOffsetsRef.current;
          let matchedToc: { bookId: number; ch: number } | null = null;
          if (tocChs.length > 0) {
            let lo = 0;
            let hi = tocChs.length;
            const minX = leftBound - 6;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              const midItem = tocChs[mid];
              if (midItem && midItem.x < minX) lo = mid + 1;
              else hi = mid;
            }
            const atOrAfter = tocChs[lo];
            if (atOrAfter && atOrAfter.x <= rightBound) {
              matchedToc = { bookId: atOrAfter.bookId, ch: atOrAfter.ch };
            } else if (lo > 0) {
              const prev = tocChs[lo - 1];
              if (prev) matchedToc = { bookId: prev.bookId, ch: prev.ch };
            }
          }
          setPagTocLocation(
            matchedToc
              ? { bookId: matchedToc.bookId, chapter: matchedToc.ch }
              : { bookId: 1, chapter: 1 },
          );
          setPagVerseSpan('Table of Contents');
        } else if (targetPageIdx === 0) {
          if (recordAnchor) {
            pagAnchorVerseRef.current = null;
          }
          setPagTocLocation(null);
          setPagActiveChapter(1);
          setPagVerseSpan('');
        }
      }
    },
    [bookId, pageStep],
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
    const baseGap = rawW < 640 ? 28 : COLUMN_GAP;
    const gap = twoCol
      ? Math.max(16, baseGap - pagColPadLeft - pagColPadRight)
      : baseGap;
    const cw = twoCol ? Math.max(120, Math.floor((rawW - gap) / 2)) : rawW;
    const spanW = twoCol ? cw * 2 + gap : cw;
    const step = spanW + gap;
    flow.style.width = `${spanW}px`;
    flow.style.columnWidth = `${cw}px`;
    flow.style.columnGap = `${gap}px`;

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

    // Measure actual rightmost rendered content so trailing margin spillover cannot create blank final pages
    let maxContentRight = 0;
    const lastSection = flow.lastElementChild as HTMLElement | null;
    const tailCandidates = lastSection
      ? Array.from(
          lastSection.querySelectorAll<HTMLElement>(
            '.scripture-block, .inline-margin-note, .section-heading, .book-masthead',
          ),
        ).slice(-6)
      : [];
    for (const el of tailCandidates) {
      const rects = el.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (r && r.width > 0.5 && r.height > 0.5) {
          maxContentRight = Math.max(maxContentRight, r.right - flowLeft);
        }
      }
    }
    const lastVerseX = vOffsets.length > 0 ? (vOffsets[vOffsets.length - 1]?.x ?? 0) : 0;
    const contentSpan = Math.max(maxContentRight, lastVerseX + 1);
    const effectiveScrollWidth =
      contentSpan > 1 ? Math.min(flow.scrollWidth, contentSpan) : flow.scrollWidth;
    const total = Math.max(1, Math.ceil((effectiveScrollWidth + gap - 2) / step));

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

    const tocEl = flow.querySelector<HTMLElement>('[data-front-matter-toc="true"]');
    if (tocEl) {
      const nextEl = tocEl.nextElementSibling as HTMLElement | null;
      const afterTocX = nextEl
        ? firstBoxLeft(nextEl)
        : chOffsets[0]
          ? chOffsets[0].x
          : 0;
      // In the discrete TOC book the TOC is the whole flow, so every page
      // belongs to the TOC region; inside a scripture book it never exists.
      pagTocEndPageRef.current =
        afterTocX > 0 ? Math.max(0, Math.floor((afterTocX - 2) / Math.max(1, step))) : total - 1;

      const tocChEls = tocEl.querySelectorAll<HTMLElement>(
        '.bible-toc__chapter[data-toc-book][data-toc-chapter]',
      );
      const tocChOffsets: Array<{ bookId: number; ch: number; x: number }> = [];
      for (const el of tocChEls) {
        const bId = Number(el.dataset.tocBook);
        const ch = Number(el.dataset.tocChapter);
        if (!Number.isFinite(bId) || !Number.isFinite(ch)) continue;
        tocChOffsets.push({ bookId: bId, ch, x: firstBoxLeft(el) });
      }
      tocChOffsets.sort((a, b) => a.x - b.x || a.bookId - b.bookId || a.ch - b.ch);
      pagTocChapterOffsetsRef.current = tocChOffsets;
    } else {
      pagTocEndPageRef.current = -1;
      pagTocChapterOffsetsRef.current = [];
    }

    lastMeasuredSizeRef.current = { w: rawW, h: vp.clientHeight };

    return { cw, gap, spanW, step, twoCol, total };
  }, [sheetAnimRef, pagColPadLeft, pagColPadRight]);

  // Exact x of a TOC book's column fragment (null before the TOC mounts)
  const measureTocBookX = useCallback((tocBookId: number): number | null => {
    const flow = pagFlowRef.current;
    if (!flow) return null;
    const targetEl = flow.querySelector<HTMLElement>(
      `.bible-toc__book[data-toc-book="${tocBookId}"]`,
    );
    if (!targetEl) return null;
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return rect.left - flow.getBoundingClientRect().left;
  }, []);

  const findPaginatedPageForToc = useCallback(
    (tocBookId: number, step: number, total: number): number => {
      if (tocBookId <= 0) return 0;
      const x = measureTocBookX(tocBookId);
      if (x == null) return 0;
      return Math.max(0, Math.min(total - 1, Math.floor((x + 2) / Math.max(1, step))));
    },
    [measureTocBookX],
  );

  const findPaginatedPageForLocation = useCallback(
    (ch: number, verse: number | null, step: number, total: number): number => {
      if (verse != null && verse >= 1) {
        const hit = pagVerseOffsetsRef.current.find((item) => item.ch === ch && item.v === verse);
        if (hit) {
          return Math.max(0, Math.min(total - 1, Math.floor((hit.x + 2) / Math.max(1, step))));
        }
      }
      if (ch >= 1) {
        const chHit = pagChapterOffsetsRef.current.find((item) => item.ch === ch);
        if (chHit) {
          return Math.max(0, Math.min(total - 1, Math.floor((chHit.x + 2) / Math.max(1, step))));
        }
      }
      return 0;
    },
    [],
  );

  const resolveLandingPage = useCallback(
    (
      edge: 'restore' | 'start' | 'end',
      ch: number,
      verse: number | null,
      step: number,
      total: number,
    ): number => {
      if (targetTocBookId != null && bookId === TOC_BOOK_ID) {
        return bibleToc ? findPaginatedPageForToc(targetTocBookId, step, total) : 0;
      }
      if (edge === 'end') {
        return Math.max(0, total - 1);
      }
      if (edge === 'restore') {
        const savedIdx = initialPageIndexRef.current;
        const hasLeadingToc = bookId === TOC_BOOK_ID && Boolean(bibleToc);
        if (!hasLeadingToc && (savedIdx > 0 || (ch <= 1 && (!verse || verse <= 1)))) {
          return Math.max(0, Math.min(total - 1, savedIdx));
        }
        if (hasLeadingToc && savedIdx > 0) {
          return Math.max(0, Math.min(total - 1, savedIdx));
        }
      }
      if (edge === 'start' && ch <= 1 && (verse == null || verse <= 1)) {
        const flow = pagFlowRef.current;
        const mastheadEl = flow?.querySelector<HTMLElement>('.book-masthead');
        if (flow && mastheadEl) {
          const flowLeft = flow.getBoundingClientRect().left;
          const x = mastheadEl.getBoundingClientRect().left - flowLeft;
          return Math.max(0, Math.min(total - 1, Math.floor((x + 2) / Math.max(1, step))));
        }
        return 0;
      }
      return findPaginatedPageForLocation(ch, verse, step, total);
    },
    [bookId, bibleToc, targetTocBookId, findPaginatedPageForToc, findPaginatedPageForLocation],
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
    const bookKey = `${bookId}:${scrollNonce}`;
    let resolvedIdx = Math.max(0, Math.min(pageIndexRef.current, metrics.total - 1));

    if (pending && pending.key.startsWith(`${bookKey}:`)) {
      resolvedIdx = resolveLandingPage(
        pending.edge,
        pending.chapter,
        pending.verse,
        metrics.step,
        metrics.total,
      );
      const flow = pagFlowRef.current;
      if (flow) flow.style.transition = 'none';
      setPageIndex(resolvedIdx);
      pageIndexRef.current = resolvedIdx;
      updatePaginatedSpan(resolvedIdx, metrics.step, true);
      if (targetTocBookId != null && bookId === TOC_BOOK_ID) {
        pagAnchorVerseRef.current = null;
      } else if (pending.verse != null && pending.verse >= 1) {
        pagAnchorVerseRef.current = {
          bookId,
          ch: pending.chapter,
          v: pending.verse,
        };
      }
      requestAnimationFrame(() => {
        if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
      });
    } else {
      const anchor = pagAnchorVerseRef.current;
      if (anchor && anchor.bookId === bookId) {
        resolvedIdx = findPaginatedPageForLocation(anchor.ch, anchor.v, metrics.step, metrics.total);
      }
      const flow = pagFlowRef.current;
      if (flow && resolvedIdx !== pageIndexRef.current) {
        flow.style.transition = 'none';
      }
      setPageIndex(resolvedIdx);
      pageIndexRef.current = resolvedIdx;
      updatePaginatedSpan(resolvedIdx, metrics.step, false);
      if (bookId !== TOC_BOOK_ID) {
        onPersistPosition(resolvedIdx, resolvedIdx / Math.max(1, metrics.total - 1));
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
    bookId,
    targetTocBookId,
    scrollNonce,
    resolveLandingPage,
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
    bookId,
    bibleToc,
    settings.fontSizeSp,
    settings.lineHeightMultiplier,
    settings.marginScale,
    settings.windowWidthPercent,
    settings.fontChoice,
    settings.showSectionHeadings,
    settings.showVerseNumbers,
    settings.justifyText,
    notesCount,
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

      const controller = runBookPageTurnAnimation({
        dir,
        viewport: vp,
        flow,
        stage,
        colWidth,
        colGap,
        isTwoCol,
        variant: settings.pageAnimationStyle,
        wordFadeSpeed: settings.wordFadeSpeed,
        terminalTypingSpeed: settings.terminalTypingSpeed,
      });
      if (!controller) return;
      const cleanup = () => {
        pendingBackFillRef.current = null;
        controller.cancel();
        if (cancelBookTurnRef.current === cleanup) {
          cancelBookTurnRef.current = null;
        }
      };
      cancelBookTurnRef.current = cleanup;
      pendingBackFillRef.current = controller.fillBackFaces;
    },
    [
      colGap,
      colWidth,
      isTwoCol,
      settings.pageTurnAnimations,
      settings.pageAnimationStyle,
      settings.wordFadeSpeed,
      settings.terminalTypingSpeed,
    ],
  );

  useLayoutEffect(() => {
    if (!pendingBackFillRef.current) return;
    const fill = pendingBackFillRef.current;
    pendingBackFillRef.current = null;
    fill();
  }, [pageIndex]);

  useEffect(() => {
    return () => {
      cancelBookTurnRef.current?.();
    };
  }, [isPaginated, bookId]);

  // Synchronously position before paint on explicit navigation or mode switch
  useLayoutEffect(() => {
    const modeSwitchedToPaginated = !prevIsPaginatedRef.current && isPaginated;
    prevIsPaginatedRef.current = isPaginated;

    if (!isPaginated) {
      handledPaginatedKeyRef.current = '';
      return;
    }

    const chapterKey = `${bookId}:${scrollNonce}:${chapterNumber}`;
    const pagNavKey = `${bookId}:${scrollNonce}`;
    if (handledPaginatedKeyRef.current === pagNavKey) {
      return;
    }
    handledPaginatedKeyRef.current = pagNavKey;
    const flow = pagFlowRef.current;
    if (flow) flow.style.transition = 'none';
    const currentLandingEdge = modeSwitchedToPaginated ? 'start' : landingEdgeRef.current;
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

    const targetPg = resolveLandingPage(currentLandingEdge, chapterNumber, targetVerse, step, total);
    setPageIndex(targetPg);
    pageIndexRef.current = targetPg;
    updatePaginatedSpan(targetPg, step, true);
    // Anchor the TOC page exactly at the selected book's column start
    if (targetTocBookId != null && targetTocBookId > 0) {
      const alignId = targetTocBookId;
      setTocAlignX(measureTocBookX(alignId));
      // Column layout can settle after the first pass; re-measure once more
      window.setTimeout(() => {
        const x = measureTocBookX(alignId);
        if (x != null) setTocAlignX(x);
      }, 350);
    } else {
      setTocAlignX(null);
    }
    if (targetTocBookId != null && bookId === TOC_BOOK_ID) {
      pagAnchorVerseRef.current = null;
    } else if (targetVerse != null && targetVerse >= 1) {
      pagAnchorVerseRef.current = {
        bookId,
        ch: chapterNumber,
        v: targetVerse,
      };
    }
    if (targetPg > 0 && bookId !== TOC_BOOK_ID) {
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
  }, [
    scrollNonce,
    isPaginated,
    targetVerse,
    targetTocBookId,
    bibleToc,
    bookId,
    chapterNumber,
    computePaginationMetrics,
    resolveLandingPage,
    pageStep,
    updatePaginatedSpan,
    onPersistPosition,
  ]);

  const isTocPage = useCallback(
    (pg: number): boolean => {
      if (bookId !== TOC_BOOK_ID || !bibleTocRef.current) return false;
      const tocEnd = pagTocEndPageRef.current;
      if (tocEnd >= 0 && pg <= tocEnd) return true;
      const firstCh = pagChapterOffsetsRef.current[0];
      if (firstCh && pg * pageStepRef.current < firstCh.x - 8) return true;
      return false;
    },
    [bookId],
  );

  // The TOC book's content arrives asynchronously; re-measure once its DOM
  // mounts so page counts and page-turn bounds reflect the real flow.
  useEffect(() => {
    if (!isPaginated || bookId !== TOC_BOOK_ID || !bibleToc) return;
    measurePagination();
    // The TOC DOM mounts after the first landing attempt; re-resolve the
    // anchored page and alignment once its column offsets exist.
    if (targetTocBookId != null && targetTocBookId > 0) {
      const metrics = computePaginationMetrics();
      if (metrics) {
        const alignX = measureTocBookX(targetTocBookId);
        const pg =
          alignX == null
            ? 0
            : Math.max(
                0,
                Math.min(metrics.total - 1, Math.floor((alignX + 2) / Math.max(1, metrics.step))),
              );
        if (pg !== pageIndexRef.current) {
          setPageIndex(pg);
          pageIndexRef.current = pg;
          updatePaginatedSpan(pg, metrics.step, true);
        }
        setTocAlignX(alignX);
      }
      const alignId = targetTocBookId;
      window.setTimeout(() => {
        const x = measureTocBookX(alignId);
        if (x != null) setTocAlignX(x);
      }, 350);
    }
  }, [
    isPaginated,
    bookId,
    bibleToc,
    targetTocBookId,
    measurePagination,
    computePaginationMetrics,
    measureTocBookX,
    updatePaginatedSpan,
  ]);

  // Book-wide Paginated navigation
  const goNextPage = useCallback(() => {
    pendingLandingRef.current = null;
    setTocAlignX(null);
    if (!isPaginated) {
      if (hasNextChapter) onNextChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur + 1 < total) {
      const next = cur + 1;
      const inToc = isTocPage(cur) || isTocPage(next);
      if (inToc) {
        cancelBookTurnRef.current?.();
      } else {
        startBookPageTurn(1);
      }
      pageIndexRef.current = next;
      setPageIndex(next);
      updatePaginatedSpan(next);
      if (!inToc) {
        if (settings.pageAnimationStyle === 'BOOK') onPageTurnAnimation(1);
      }
      if (bookId !== TOC_BOOK_ID) {
        onPersistPosition(next, next / Math.max(1, total - 1));
      }
    } else if (hasNextBook) {
      onNextBook();
    }
  }, [
    isPaginated,
    isTocPage,
    hasNextChapter,
    hasNextBook,
    onNextChapter,
    onNextBook,
    updatePaginatedSpan,
    startBookPageTurn,
    onPageTurnAnimation,
    settings.pageAnimationStyle,
    onPersistPosition,
    bookId,
  ]);

  const goPrevPage = useCallback(() => {
    pendingLandingRef.current = null;
    setTocAlignX(null);
    if (!isPaginated) {
      if (hasPrevChapter) onPrevChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur > 0) {
      const prev = cur - 1;
      const inToc = isTocPage(cur) || isTocPage(prev);
      if (inToc) {
        cancelBookTurnRef.current?.();
      } else {
        startBookPageTurn(-1);
      }
      pageIndexRef.current = prev;
      setPageIndex(prev);
      updatePaginatedSpan(prev);
      if (!inToc) {
        if (settings.pageAnimationStyle === 'BOOK') onPageTurnAnimation(-1);
      }
      if (bookId !== TOC_BOOK_ID) {
        onPersistPosition(prev, prev / Math.max(1, total - 1));
      }
    } else if (hasPrevBook) {
      onPrevBook();
    }
  }, [
    isPaginated,
    isTocPage,
    hasPrevChapter,
    hasPrevBook,
    onPrevChapter,
    onPrevBook,
    updatePaginatedSpan,
    startBookPageTurn,
    onPageTurnAnimation,
    settings.pageAnimationStyle,
    onPersistPosition,
    bookId,
  ]);

  useEffect(() => {
    if (navRef) {
      navRef.current = { nextPage: goNextPage, prevPage: goPrevPage };
    }
    return () => {
      if (navRef) navRef.current = null;
    };
  }, [navRef, goNextPage, goPrevPage]);

  // Paginated wheel and single-finger swipe gestures (2-finger pinch is handled by usePinchMenuGesture)
  useEffect(() => {
    if (!isPaginated) return;
    const el = pagStageRef.current;
    if (!el) return;

    let hadMultiTouch = false;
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

    const onTouchStart = (e: TouchEvent) => {
      const t0 = e.touches[0];
      if (e.touches.length >= 2) {
        hadMultiTouch = true;
        swipeStart = null;
      } else if (e.touches.length === 1 && !hadMultiTouch && t0) {
        swipeStart = {
          x: t0.clientX,
          y: t0.clientY,
          t: performance.now(),
        };
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        const wasMultiTouch = hadMultiTouch;
        hadMultiTouch = false;
        const prev = swipeStart;
        swipeStart = null;
        if (wasMultiTouch || !prev) return;
        const t = e.changedTouches[0];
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
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isPaginated, lastGestureAtRef, onStepFontSize, goNextPage, goPrevPage]);

  const jumpToTocChapter = useCallback(
    (tocBookId: number, tocChapter: number) => {
      if (!isPaginated) return;
      pendingLandingRef.current = null;
      const step = pageStepRef.current;
      const total = pageCountRef.current;
      const hit =
        tocChapter > 1
          ? pagTocChapterOffsetsRef.current.find(
              (item) => item.bookId === tocBookId && item.ch === tocChapter,
            )
          : undefined;
      const targetPg = hit
        ? Math.max(0, Math.min(total - 1, Math.floor((hit.x + 2) / Math.max(1, step))))
        : findPaginatedPageForToc(tocBookId, step, total);
      setTocAlignX(hit ? hit.x : measureTocBookX(tocBookId));
      cancelBookTurnRef.current?.();
      pageIndexRef.current = targetPg;
      setPageIndex(targetPg);
      updatePaginatedSpan(targetPg, step, true);
      if (bookId !== TOC_BOOK_ID) {
        onPersistPosition(targetPg, targetPg / Math.max(1, total - 1));
      }
    },
    [
      isPaginated,
      bookId,
      findPaginatedPageForToc,
      measureTocBookX,
      updatePaginatedSpan,
      onPersistPosition,
    ],
  );

  return {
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
    jumpToTocChapter,
  };
}
