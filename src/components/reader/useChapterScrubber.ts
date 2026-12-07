import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BookEntity } from '../../data/models';
import type { ScrubberScope } from './ReaderBottomDock';

export interface ScrubberChapterItem {
  bookId: number;
  bookName: string;
  shortName: string;
  chapter: number;
}

export interface TocScrubLocation {
  bookId: number;
  chapter: number;
}

export function useChapterScrubber(
  books: BookEntity[],
  currentBookId: number,
  activeChapter: number,
  tocLocation: TocScrubLocation | null = null,
) {
  const [scrubberScope, setScrubberScope] = useState<Exclude<ScrubberScope, 'TOC'>>('ALL');
  const [scrubChapterIndex, setScrubChapterIndex] = useState<number | null>(null);
  const isTocMode = tocLocation != null;

  useEffect(() => {
    setScrubChapterIndex(null);
  }, [isTocMode]);

  const effectiveScope: ScrubberScope = isTocMode ? 'TOC' : scrubberScope;

  const scrubberChapters = useMemo<ScrubberChapterItem[]>(() => {
    const list: ScrubberChapterItem[] = [];
    if (effectiveScope === 'TOC') {
      for (const b of books) {
        list.push({ bookId: b.id, bookName: b.name, shortName: b.shortName, chapter: 1 });
      }
      return list;
    }
    const targetBooks =
      effectiveScope === 'ALL'
        ? books
        : effectiveScope === 'BOOK'
          ? books.filter((b) => b.id === currentBookId)
          : effectiveScope === 'OT'
            ? books.filter((b) => b.testament === 'OT')
            : books.filter((b) => b.testament === 'NT');
    for (const b of targetBooks) {
      for (let c = 1; c <= b.chapterCount; c++) {
        list.push({ bookId: b.id, bookName: b.name, shortName: b.shortName, chapter: c });
      }
    }
    return list;
  }, [books, effectiveScope, currentBookId]);

  const activeBookId = tocLocation ? tocLocation.bookId : currentBookId;
  const activeCh = tocLocation ? tocLocation.chapter : activeChapter;

  const currentScrubberIdx = useMemo(() => {
    const found =
      effectiveScope === 'TOC'
        ? scrubberChapters.findIndex((item) => item.bookId === activeBookId)
        : scrubberChapters.findIndex(
            (item) => item.bookId === activeBookId && item.chapter === activeCh,
          );
    return found >= 0 ? found : 0;
  }, [scrubberChapters, effectiveScope, activeBookId, activeCh]);

  const displayedScrubIdx = scrubChapterIndex ?? currentScrubberIdx;
  const displayedScrubTarget = scrubberChapters[displayedScrubIdx] ?? scrubberChapters[0];

  const cycleScrubberScope = useCallback(() => {
    if (isTocMode) return;
    setScrubberScope((s) =>
      s === 'ALL' ? 'OT' : s === 'OT' ? 'NT' : s === 'NT' ? 'BOOK' : 'ALL',
    );
    setScrubChapterIndex(null);
  }, [isTocMode]);

  return {
    scrubberScope: effectiveScope,
    scrubChapterIndex,
    setScrubChapterIndex,
    scrubberChapters,
    displayedScrubIdx,
    displayedScrubTarget,
    cycleScrubberScope,
  };
}
