import { useCallback, useMemo, useState } from 'react';
import type { BookEntity } from '../../data/models';
import type { ScrubberScope } from './ReaderBottomDock';

export interface ScrubberChapterItem {
  bookId: number;
  bookName: string;
  shortName: string;
  chapter: number;
}

export function useChapterScrubber(
  books: BookEntity[],
  currentBookId: number,
  activeChapter: number,
) {
  const [scrubberScope, setScrubberScope] = useState<ScrubberScope>('ALL');
  const [scrubChapterIndex, setScrubChapterIndex] = useState<number | null>(null);

  const scrubberChapters = useMemo<ScrubberChapterItem[]>(() => {
    const list: ScrubberChapterItem[] = [];
    const targetBooks =
      scrubberScope === 'BOOK'
        ? books.filter((b) => b.id === currentBookId)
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
  }, [books, scrubberScope, currentBookId]);

  const currentScrubberIdx = useMemo(() => {
    const found = scrubberChapters.findIndex(
      (item) => item.bookId === currentBookId && item.chapter === activeChapter,
    );
    return found >= 0 ? found : 0;
  }, [scrubberChapters, currentBookId, activeChapter]);

  const displayedScrubIdx = scrubChapterIndex ?? currentScrubberIdx;
  const displayedScrubTarget = scrubberChapters[displayedScrubIdx] ?? scrubberChapters[0];

  const cycleScrubberScope = useCallback(() => {
    setScrubberScope((s) =>
      s === 'ALL' ? 'OT' : s === 'OT' ? 'NT' : s === 'NT' ? 'BOOK' : 'ALL',
    );
    setScrubChapterIndex(null);
  }, []);

  return {
    scrubberScope,
    scrubChapterIndex,
    setScrubChapterIndex,
    scrubberChapters,
    displayedScrubIdx,
    displayedScrubTarget,
    cycleScrubberScope,
  };
}
