import { IconChevronDown, IconClose, IconNote } from '../Icons';

export interface VersePeekState {
  bookId: number;
  bookName: string;
  bookShortName: string;
  chapterNumber: number;
  verseNumber: number;
}

interface VersePeekBarProps {
  versePeek: VersePeekState;
  daggerCount: number;
  hasCrossRefs?: boolean;
  hasNote: boolean;
  onSelectVerse: () => void;
  onOpenReferences: () => void;
  onEditNote: () => void;
  onClose: () => void;
}

export function VersePeekBar({
  versePeek,
  daggerCount,
  hasCrossRefs = true,
  hasNote,
  onSelectVerse,
  onOpenReferences,
  onEditNote,
  onClose,
}: VersePeekBarProps) {
  return (
    <aside className="floating-card verse-peek-bar" aria-label="Verse actions">
      <button type="button" className="editorial-btn editorial-btn--compact" onClick={onSelectVerse}>
        <strong>
          {versePeek.bookShortName} {versePeek.chapterNumber}:{versePeek.verseNumber}
        </strong>
        <IconChevronDown size={12} />
      </button>

      {daggerCount > 0 && (
        <button
          type="button"
          className="editorial-btn editorial-btn--compact"
          onClick={onOpenReferences}
        >
          <span>
            {daggerCount} {hasCrossRefs ? '†' : '*'}
          </span>
        </button>
      )}

      <button type="button" className="editorial-btn editorial-btn--compact" onClick={onEditNote}>
        <IconNote size={13} />
        <span>{hasNote ? 'Edit Note' : '+ Note'}</span>
      </button>

      <button
        type="button"
        className="icon-btn"
        aria-label="Close verse peek"
        onClick={onClose}
      >
        <IconClose size={15} />
      </button>
    </aside>
  );
}
