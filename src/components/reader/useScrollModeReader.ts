import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BibleTocPayload, BookContent, ReaderSettings } from '../../data/models';
import { TOC_BOOK_ID } from '../../data/tocBook';

interface UseScrollModeReaderOptions {
  isPaginated: boolean;
  bookContent: BookContent;
  effectiveLoadedBooks: BookContent[];
  chapterNumber: number;
  targetVerse: number | null;
  targetTocBookId: number | null;
  bibleToc: BibleTocPayload | null;
  scrollNonce: number;
  landingEdge: 'restore' | 'start' | 'end';
  initialScrollRatio: number;
  settings: ReaderSettings;
  isPhonePortrait: boolean;
  isPhoneLandscape: boolean;
  onEnsureNextBook: () => void;
  onEnsurePrevBook: () => void;
  onActiveScrollChapter: (bookId: number, chapter: number, scrollRatio: number) => void;
  onPersistPosition: (pageIndex: number, scrollRatio: number) => void;
  onStepFontSize: (nextSize: number, silent?: boolean) => void;
}

export function useScrollModeReader({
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
}: UseScrollModeReaderOptions) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollColRef = useRef<HTMLElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);

  const fontSizeRef = useRef(settings.fontSizeSp);
  fontSizeRef.current = settings.fontSizeSp;
  const onEnsureNextBookRef = useRef(onEnsureNextBook);
  onEnsureNextBookRef.current = onEnsureNextBook;
  const onEnsurePrevBookRef = useRef(onEnsurePrevBook);
  onEnsurePrevBookRef.current = onEnsurePrevBook;
  const onActiveScrollChapterRef = useRef(onActiveScrollChapter);
  onActiveScrollChapterRef.current = onActiveScrollChapter;
  const landingEdgeRef = useRef(landingEdge);
  landingEdgeRef.current = landingEdge;
  const initialScrollRatioRef = useRef(initialScrollRatio);
  initialScrollRatioRef.current = initialScrollRatio;
  const effectiveLoadedBooksRef = useRef(effectiveLoadedBooks);
  effectiveLoadedBooksRef.current = effectiveLoadedBooks;
  const bookNameRef = useRef(bookContent.book.name);
  bookNameRef.current = bookContent.book.name;
  const tocViewRef = useRef(bookContent.book.id === TOC_BOOK_ID);
  tocViewRef.current = bookContent.book.id === TOC_BOOK_ID;

  const [scrollVerseSpan, setScrollVerseSpan] = useState<string>(`${chapterNumber}:1`);
  const [scrollTocLocation, setScrollTocLocation] = useState<{
    bookId: number;
    chapter: number;
  } | null>(null);

  const restoredScrollKeyRef = useRef('');
  const scrollAnchorRef = useRef<{
    bookId: number;
    ch: number;
    v: number;
    offsetY: number;
  } | null>(null);
  const scrollReflowGuardRef = useRef(false);
  const prevSectionOffsetsRef = useRef<Map<number, number>>(new Map());
  const handledScrollNonceRef = useRef<number>(-1);
  const lastReportedChapterRef = useRef<{ bookId: number; chapter: number }>({
    bookId: bookContent.book.id,
    chapter: chapterNumber,
  });
  const scrollChaptersRef = useRef<HTMLElement[]>([]);

  const checkInfiniteBounds = useCallback((el: HTMLElement) => {
    const nearBottom =
      el.scrollHeight - (el.scrollTop + el.clientHeight) < Math.max(700, el.clientHeight * 1.5);
    const nearTop = el.scrollTop < Math.max(600, el.clientHeight * 1.3);
    if (nearBottom) onEnsureNextBookRef.current();
    if (nearTop) onEnsurePrevBookRef.current();
  }, []);

  const updateVisibleScrollSpan = useCallback((el: HTMLElement, visibleChapters?: HTMLElement[]) => {
    const elRect = el.getBoundingClientRect();
    const vTop = elRect.top + 8;
    const vBot = elRect.bottom - 36;
    const scopeNodes = visibleChapters && visibleChapters.length > 0 ? visibleChapters : [el];
    let firstV: { bookId: number; ch: number; v: number; top: number } | null = null;
    let lastV: { ch: number; v: number } | null = null;
    for (const scopeEl of scopeNodes) {
      const vEls = scopeEl.querySelectorAll<HTMLElement>(
        '.scripture-seg[data-seg-book][data-seg-ch][data-seg-v]',
      );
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
      setScrollTocLocation(null);
      if (!scrollReflowGuardRef.current) {
        scrollAnchorRef.current = {
          bookId: firstV.bookId,
          ch: firstV.ch,
          v: firstV.v,
          offsetY: Math.max(0, Math.min(el.clientHeight - 40, firstV.top - elRect.top)),
        };
      }
      const activeBookName =
        effectiveLoadedBooksRef.current.find((b) => b.book.id === firstV.bookId)?.book.name ??
        bookNameRef.current;
      if (firstV.ch === lastV.ch) {
        setScrollVerseSpan(
          lastV.v > firstV.v
            ? `${activeBookName} ${firstV.ch}:${firstV.v}–${lastV.v}`
            : `${activeBookName} ${firstV.ch}:${firstV.v}`,
        );
      } else {
        setScrollVerseSpan(`${activeBookName} ${firstV.ch}:${firstV.v}–${lastV.ch}:${lastV.v}`);
      }
    } else {
      const tocEl = el.querySelector<HTMLElement>('[data-front-matter-toc="true"]');
      if (tocEl && tocEl.getBoundingClientRect().bottom >= vTop) {
        setScrollVerseSpan('Table of Contents');
        let matchedBookId = 1;
        let matchedChapter = 1;
        const tocBooks = tocEl.querySelectorAll<HTMLElement>('.bible-toc__book[data-toc-book]');
        for (const bEl of tocBooks) {
          const bRect = bEl.getBoundingClientRect();
          if (bRect.bottom < vTop) continue;
          const bId = Number(bEl.dataset.tocBook);
          if (Number.isFinite(bId)) matchedBookId = bId;
          const chEls = bEl.querySelectorAll<HTMLElement>('.bible-toc__chapter[data-toc-chapter]');
          for (const cEl of chEls) {
            if (cEl.getBoundingClientRect().bottom >= vTop) {
              const ch = Number(cEl.dataset.tocChapter);
              if (Number.isFinite(ch)) matchedChapter = ch;
              break;
            }
          }
          break;
        }
        setScrollTocLocation({ bookId: matchedBookId, chapter: matchedChapter });
      }
    }
  }, []);

  // Synchronously position before paint on explicit navigation or mode switch
  useLayoutEffect(() => {
    if (isPaginated) {
      handledScrollNonceRef.current = -1;
      return;
    }

    const chapterKey = `${bookContent.book.id}:${scrollNonce}:${chapterNumber}`;
    const el = scrollerRef.current;
    if (!el) return;
    if (handledScrollNonceRef.current === scrollNonce && restoredScrollKeyRef.current !== '') {
      return;
    }

    // The TOC is a discrete book: position inside it before any chapter DOM
    // is expected (there is none).
    if (bookContent.book.id === TOC_BOOK_ID) {
      if (!bibleToc) return;
      handledScrollNonceRef.current = scrollNonce;
      restoredScrollKeyRef.current = chapterKey;
      if (targetTocBookId == null || targetTocBookId <= 0) {
        el.scrollTo({ top: 0, behavior: 'auto' });
        setScrollVerseSpan('Table of Contents');
        setScrollTocLocation(null);
        return;
      }
      setScrollVerseSpan('Table of Contents');
      setScrollTocLocation({ bookId: targetTocBookId, chapter: 1 });
      const tocBookEl = el.querySelector<HTMLElement>(
        `.bible-toc__book[data-toc-book="${targetTocBookId}"]`,
      );
      if (!tocBookEl) {
        el.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }
      const prevCv = tocBookEl.style.contentVisibility;
      tocBookEl.style.contentVisibility = 'visible';
      const alignToc = () => {
        const elRect = el.getBoundingClientRect();
        const bRect = tocBookEl.getBoundingClientRect();
        const destTop = Math.max(0, bRect.top - elRect.top + el.scrollTop - 18);
        el.scrollTop = destTop;
      };
      alignToc();
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        alignToc();
        r2 = requestAnimationFrame(() => {
          alignToc();
          tocBookEl.style.contentVisibility = prevCv;
          updateVisibleScrollSpan(el);
        });
      });
      return () => {
        cancelAnimationFrame(r1);
        if (r2) cancelAnimationFrame(r2);
        tocBookEl.style.contentVisibility = prevCv;
      };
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
      const bookSec = el.querySelector<HTMLElement>(
        `.scroll-book-section[data-book-id="${bookContent.book.id}"]`,
      );
      const destTop =
        chapterNumber === 1 && bookSec
          ? Math.max(0, bookSec.getBoundingClientRect().top - elRect.top + el.scrollTop - 12)
          : Math.max(0, chTop - 20);
      el.scrollTo({ top: destTop, behavior: 'auto' });
    }
    restoredScrollKeyRef.current = chapterKey;
    checkInfiniteBounds(el);
    requestAnimationFrame(() => updateVisibleScrollSpan(el));
  }, [
    scrollNonce,
    isPaginated,
    targetVerse,
    targetTocBookId,
    bibleToc,
    bookContent.book.id,
    chapterNumber,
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

  useEffect(() => {
    return () => {
      if (scrollRafRef.current != null) cancelAnimationFrame(scrollRafRef.current);
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
    };
  }, []);

  const handleScroll = useCallback(() => {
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
      if (!tocViewRef.current) {
        scrollSaveTimerRef.current = window.setTimeout(() => {
          onPersistPosition(0, Number(ratio.toFixed(4)));
        }, 300);
      }
    });
  }, [checkInfiniteBounds, updateVisibleScrollSpan, onPersistPosition]);

  const jumpToTocChapter = useCallback(
    (tocBookId: number, tocChapter: number) => {
      if (isPaginated) return;
      const el = scrollerRef.current;
      if (!el) return;
      const bookEl = el.querySelector<HTMLElement>(`.bible-toc__book[data-toc-book="${tocBookId}"]`);
      const chEl =
        tocChapter > 1
          ? (bookEl?.querySelector<HTMLElement>(
              `.bible-toc__chapter[data-toc-chapter="${tocChapter}"]`,
            ) ?? bookEl)
          : bookEl;
      if (!chEl) return;
      const prevCv = bookEl ? bookEl.style.contentVisibility : '';
      if (bookEl) bookEl.style.contentVisibility = 'visible';
      const align = () => {
        const elRect = el.getBoundingClientRect();
        const tRect = chEl.getBoundingClientRect();
        el.scrollTop = Math.max(0, tRect.top - elRect.top + el.scrollTop - 18);
      };
      align();
      requestAnimationFrame(() => {
        align();
        requestAnimationFrame(() => {
          align();
          if (bookEl) bookEl.style.contentVisibility = prevCv;
          updateVisibleScrollSpan(el);
        });
      });
    },
    [isPaginated, updateVisibleScrollSpan],
  );

  return {
    scrollerRef,
    scrollColRef,
    scrollVerseSpan,
    scrollTocLocation,
    handleScroll,
    jumpToTocChapter,
  };
}
