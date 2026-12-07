export type ScrubberScope = 'ALL' | 'OT' | 'NT' | 'BOOK' | 'TOC';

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
        <span className="paginated-sheet__folio">
          {pageIndex + 1} / {pageCount}
        </span>
      )}

      {scrubberChapters.length > 1 && (
        <div className="bible-scrubber-bar">
          {scrubChapterIndex != null && displayedScrubTarget && (
            <div className="bible-scrubber-tooltip" role="status">
              {scrubberScope === 'TOC' && displayedScrubTarget.bookId === 19
                ? `Psalm ${displayedScrubTarget.chapter}`
                : `${displayedScrubTarget.bookName} ${displayedScrubTarget.chapter}`}
            </div>
          )}
          <button
            type="button"
            className={`bible-scrubber-scope ${scrubberScope === 'TOC' ? 'bible-scrubber-scope--toc' : ''}`}
            onClick={onCycleScrubberScope}
            disabled={scrubberScope === 'TOC'}
            title={
              scrubberScope === 'TOC'
                ? 'Table of Contents scrubber'
                : 'Cycle scrubber range (All Bible / Old Testament / New Testament / Current Book)'
            }
          >
            {scrubberScope}
          </button>
          <input
            type="range"
            className="bible-scrubber-range"
            aria-label={scrubberScope === 'TOC' ? 'Table of Contents scrubber' : 'Chapter scrubber'}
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
