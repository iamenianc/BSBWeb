import { IconChevronLeft, IconChevronRight } from '../Icons';

export type ScrubberScope = 'ALL' | 'OT' | 'NT' | 'BOOK';

export interface ScrubberChapterEntry {
  bookId: number;
  bookName: string;
  chapter: number;
}

interface ReaderBottomDockProps {
  isPaginated: boolean;
  verseSpanLabel: string;
  pageIndex: number;
  pageCount: number;
  atBibleStart: boolean;
  atBibleEnd: boolean;
  onPrevPage: () => void;
  onNextPage: () => void;
  scrubberChapters: ScrubberChapterEntry[];
  scrubberScope: ScrubberScope;
  scrubChapterIndex: number | null;
  displayedScrubIdx: number;
  displayedScrubTarget: ScrubberChapterEntry | undefined;
  onCycleScrubberScope: () => void;
  onChangeScrubIndex: (index: number | null) => void;
  onScrubToPassage: (bookId: number, chapter: number) => void;
}

export function ReaderBottomDock({
  isPaginated,
  verseSpanLabel,
  pageIndex,
  pageCount,
  atBibleStart,
  atBibleEnd,
  onPrevPage,
  onNextPage,
  scrubberChapters,
  scrubberScope,
  scrubChapterIndex,
  displayedScrubIdx,
  displayedScrubTarget,
  onCycleScrubberScope,
  onChangeScrubIndex,
  onScrubToPassage,
}: ReaderBottomDockProps) {
  const commitScrub = () => {
    if (scrubChapterIndex == null) return;
    const target = scrubberChapters[scrubChapterIndex];
    onChangeScrubIndex(null);
    if (target) onScrubToPassage(target.bookId, target.chapter);
  };

  return (
    <footer className="reader-bottom-dock" aria-label="Reading position and chapter scrubber">
      <span className="reader-bottom-dock__span">{verseSpanLabel}</span>

      {isPaginated && (
        <div className="paginated-sheet__pager reader-bottom-dock__pager">
          <button
            type="button"
            className="editorial-btn editorial-btn--compact"
            onClick={onPrevPage}
            disabled={atBibleStart}
            aria-label="Previous page"
          >
            <IconChevronLeft size={14} />
          </button>
          <span className="paginated-sheet__folio">
            {pageIndex + 1} / {pageCount}
          </span>
          <button
            type="button"
            className="editorial-btn editorial-btn--compact"
            onClick={onNextPage}
            disabled={atBibleEnd}
            aria-label="Next page"
          >
            <IconChevronRight size={14} />
          </button>
        </div>
      )}

      {scrubberChapters.length > 1 && (
        <div className="bible-scrubber-bar">
          {scrubChapterIndex != null && displayedScrubTarget && (
            <div className="bible-scrubber-tooltip" role="status">
              {displayedScrubTarget.bookName} {displayedScrubTarget.chapter}
            </div>
          )}
          <button
            type="button"
            className="bible-scrubber-scope"
            onClick={onCycleScrubberScope}
            title="Cycle scrubber range (All Bible / Old Testament / New Testament / Current Book)"
          >
            {scrubberScope}
          </button>
          <input
            type="range"
            className="bible-scrubber-range"
            aria-label="Chapter scrubber"
            min={0}
            max={Math.max(0, scrubberChapters.length - 1)}
            value={displayedScrubIdx}
            onChange={(e) => onChangeScrubIndex(Number(e.target.value))}
            onMouseUp={commitScrub}
            onTouchEnd={commitScrub}
            onKeyUp={commitScrub}
          />
        </div>
      )}
    </footer>
  );
}
