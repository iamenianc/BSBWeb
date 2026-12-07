import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { bibleRepo } from '../../data/bibleRepository';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type FootnoteEntity,
  type OmittedVerseEntity,
  type SectionSummary,
  verseKey,
} from '../../data/models';
import type { OmittedVerseNotice } from '../ScrollReader';
import type { ReferenceSheetState } from './ReferenceSheet';
import type { ActiveSectionSummary } from './SectionSummaryBar';
import type { VersePeekState } from './VersePeekBar';

interface UseReaderOverlaysOptions {
  bookContent: BookContent;
  effectiveLoadedBooks: BookContent[];
  pageIndex: number;
  showSectionHeadings: boolean;
  activeSelection: ActiveTextSelection | null;
  omittedNotice: OmittedVerseNotice | null;
  copyFormatOpen: boolean;
  dismissedFloatingAtRef: MutableRefObject<number>;
  onCloseCopyFormat: () => void;
  onClearSelection: () => void;
  onClearOmittedNotice: () => void;
}

export function useReaderOverlays({
  bookContent,
  effectiveLoadedBooks,
  pageIndex,
  showSectionHeadings,
  activeSelection,
  omittedNotice,
  copyFormatOpen,
  dismissedFloatingAtRef,
  onCloseCopyFormat,
  onClearSelection,
  onClearOmittedNotice,
}: UseReaderOverlaysOptions) {
  const refSheetReqIdRef = useRef(0);

  const [versePeek, setVersePeek] = useState<VersePeekState | null>(null);
  const [referenceSheet, setReferenceSheet] = useState<ReferenceSheetState | null>(null);
  const [sectionSummaries, setSectionSummaries] = useState<Record<string, SectionSummary> | null>(
    null,
  );
  const [activeSectionSummary, setActiveSectionSummary] = useState<ActiveSectionSummary | null>(
    null,
  );
  const [showAllXrefs, setShowAllXrefs] = useState(false);

  const dismissAllOverlays = useCallback(() => {
    setActiveSectionSummary(null);
    setVersePeek(null);
    setReferenceSheet(null);
  }, []);

  useEffect(() => {
    if (!showSectionHeadings) {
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
  }, [showSectionHeadings, sectionSummaries]);

  useEffect(() => {
    if (activeSelection) {
      setVersePeek(null);
      setActiveSectionSummary(null);
      onCloseCopyFormat();
    }
  }, [activeSelection, onCloseCopyFormat]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (copyFormatOpen) onCloseCopyFormat();
      else if (referenceSheet) setReferenceSheet(null);
      else if (activeSectionSummary) setActiveSectionSummary(null);
      else if (versePeek) setVersePeek(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copyFormatOpen, referenceSheet, activeSectionSummary, versePeek, onCloseCopyFormat]);

  // Dismiss floating notes/cards on outside tap/click or wheel scroll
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

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.anchored-ref-card, dialog')) return;
      setActiveSectionSummary(null);
      setReferenceSheet(null);
      setVersePeek(null);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('wheel', onWheel, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('wheel', onWheel, true);
    };
  }, [activeSectionSummary, referenceSheet, versePeek, dismissedFloatingAtRef]);

  // Dismiss transient floating cards when turning pages or switching books
  useEffect(() => {
    setActiveSectionSummary(null);
    setVersePeek(null);
  }, [pageIndex, bookContent.book.id]);

  const handleOpenSectionSummary = useCallback(
    (block: BlockEntity, bookName: string, anchor: { left: number; top: number; bottom: number }) => {
      const entry = sectionSummaries?.[String(block.id)];
      if (!entry) return;
      setVersePeek(null);
      setReferenceSheet(null);
      setActiveSectionSummary({
        blockId: block.id,
        bookName,
        heading: block.text,
        range: entry.range,
        summary: entry.summary,
        anchor,
      });
    },
    [sectionSummaries],
  );

  const handleToggleSectionSummary = useCallback(
    (block: BlockEntity, bookName: string, anchor: { left: number; top: number; bottom: number }) => {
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
              anchor,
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

  return {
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
  };
}
