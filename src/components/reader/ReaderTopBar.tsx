import { useEffect, useRef } from 'react';
import type { BookContent, NavigationHistoryItem, ReadingMode } from '../../data/models';
import {
  IconArchive,
  IconBooks,
  IconChevronDown,
  IconCodex,
  IconHistory,
  IconHome,
  IconScroll,
  IconSearch,
  IconType,
} from '../Icons';

interface ReaderTopBarProps {
  bookContent: BookContent | null;
  currentChapter: number;
  jumpHistory: NavigationHistoryItem[];
  historyMenuOpen: boolean;
  readingMode: ReadingMode;
  /** Hide paginated switching when the current view forces one mode (TOC scroll). */
  modeLocked?: boolean;
  onSetHistoryMenuOpen: (next: boolean | ((prev: boolean) => boolean)) => void;
  onClearJumpHistory: () => void;
  onNavigateJumpHistory: (item: NavigationHistoryItem) => void;
  onOpenHome: () => void;
  onOpenBooks: () => void;
  onChangeReadingMode: (mode: ReadingMode) => void;
  onOpenSearch: () => void;
  onOpenArchive: () => void;
  onOpenSettings: () => void;
}

export function ReaderTopBar({
  bookContent,
  currentChapter,
  jumpHistory,
  historyMenuOpen,
  readingMode,
  modeLocked = false,
  onSetHistoryMenuOpen,
  onClearJumpHistory,
  onNavigateJumpHistory,
  onOpenHome,
  onOpenBooks,
  onChangeReadingMode,
  onOpenSearch,
  onOpenArchive,
  onOpenSettings,
}: ReaderTopBarProps) {
  const historyWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!historyMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (historyWrapRef.current && !historyWrapRef.current.contains(e.target as Node)) {
        onSetHistoryMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [historyMenuOpen, onSetHistoryMenuOpen]);

  const triggerEntry =
    jumpHistory.find(
      (h) => !(h.bookId === bookContent?.book.id && h.chapterNumber === currentChapter),
    ) ?? jumpHistory[0];

  return (
    <header className="top-bar">
      <div className="top-bar__left">
        <button
          type="button"
          className="icon-btn"
          aria-label="Home and Index"
          title="Home & Index (H)"
          onClick={onOpenHome}
        >
          <IconHome size={17} />
        </button>

        <button
          type="button"
          className="passage-trigger"
          onClick={onOpenBooks}
          title="Books & Chapters (B)"
        >
          <IconBooks size={16} />
          <span className="passage-trigger__book">
            {bookContent?.book.name ?? 'Student’s Bible'}
          </span>
          {bookContent && <span className="passage-trigger__chapter">{currentChapter}</span>}
        </button>

        {triggerEntry && (
          <div className="history-wrap" ref={historyWrapRef}>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact history-trigger"
              title={`History (${jumpHistory.length})`}
              aria-label={`History (${jumpHistory.length})`}
              aria-expanded={historyMenuOpen}
              onClick={() => onSetHistoryMenuOpen((v) => !v)}
            >
              <IconHistory size={14} />
              <span>{triggerEntry.label}</span>
              {jumpHistory.length > 1 && <span className="history-count">{jumpHistory.length}</span>}
              <IconChevronDown size={12} />
            </button>

            {historyMenuOpen && (
              <div className="history-menu" role="menu" aria-label="Reading history">
                <div className="history-menu__head">
                  <span>History</span>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      onClearJumpHistory();
                      onSetHistoryMenuOpen(false);
                    }}
                  >
                    Clear
                  </button>
                </div>
                {jumpHistory.map((pt, idx) => {
                  const isCurrent =
                    bookContent?.book.id === pt.bookId && currentChapter === pt.chapterNumber;
                  return (
                    <button
                      key={`${pt.bookId}:${pt.chapterNumber}:${pt.verseNumber}:${idx}`}
                      type="button"
                      role="menuitem"
                      className={`history-menu__item ${isCurrent ? 'is-current' : ''}`}
                      onClick={() => {
                        onSetHistoryMenuOpen(false);
                        onNavigateJumpHistory(pt);
                      }}
                    >
                      <IconHistory size={13} />
                      <span>{pt.label}</span>
                      {isCurrent && <span className="history-menu__badge">Current</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="top-bar__right">
        <div className="segmented-group" role="group" aria-label="Reading mode">
          <button
            type="button"
            aria-pressed={readingMode === 'PAGINATED'}
            className={`editorial-btn editorial-btn--compact ${readingMode === 'PAGINATED' ? 'is-active' : ''}`}
            onClick={() => onChangeReadingMode('PAGINATED')}
            disabled={modeLocked}
            title={modeLocked ? 'The Table of Contents always reads in scroll mode' : 'Paginated Pages (M)'}
          >
            <IconCodex size={15} />
            <span>Pages</span>
          </button>
          <button
            type="button"
            aria-pressed={readingMode === 'SCROLL'}
            className={`editorial-btn editorial-btn--compact ${readingMode === 'SCROLL' ? 'is-active' : ''}`}
            onClick={() => onChangeReadingMode('SCROLL')}
            title="Continuous Scroll (M)"
          >
            <IconScroll size={15} />
            <span>Scroll</span>
          </button>
        </div>

        <button
          type="button"
          className="icon-btn"
          aria-label="Search Scripture"
          title="Search (/ or Ctrl+K)"
          onClick={onOpenSearch}
        >
          <IconSearch size={18} />
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label="Study Archive"
          title="Study Archive (A)"
          onClick={onOpenArchive}
        >
          <IconArchive size={18} />
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label="Typography and Settings"
          title="Typography & Settings (T)"
          onClick={onOpenSettings}
        >
          <IconType size={18} />
        </button>
      </div>
    </header>
  );
}
