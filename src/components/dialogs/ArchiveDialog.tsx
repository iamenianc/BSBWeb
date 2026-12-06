import type { ArchiveTab, WebUserArchive } from '../../data/models';
import { ModalDialog, useMediaMatches } from './ModalDialog';

/* ---------------- Study Archive Dialog ---------------- */

interface ArchiveDialogProps {
  open: boolean;
  archive: WebUserArchive;
  tab: ArchiveTab;
  onChangeTab: (tab: ArchiveTab) => void;
  onJumpTo: (bookId: number, chapter: number, verse?: number) => void;
  onRemoveHighlight: (id: number) => void;
  onRemoveNote: (verseId: number) => void;
  onRemoveBookmark: (verseId: number) => void;
  onClose: () => void;
}

export function ArchiveDialog({
  open,
  archive,
  tab,
  onChangeTab,
  onJumpTo,
  onRemoveHighlight,
  onRemoveNote,
  onRemoveBookmark,
  onClose,
}: ArchiveDialogProps) {
  const isTouch = useMediaMatches('(pointer: coarse)');
  const selectWordVerb = isTouch ? 'Tap' : 'Click';

  return (
    <ModalDialog open={open} title="Study Archive" onClose={onClose} wide>
      <div
        className="segmented-group archive-tabs"
        role="tablist"
        aria-label="Study archive sections"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const order: ArchiveTab[] = ['HIGHLIGHTS', 'NOTES', 'BOOKMARKS', 'HISTORY'];
          const idx = order.indexOf(tab);
          const next =
            order[(idx + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length];
          if (!next) return;
          e.preventDefault();
          onChangeTab(next);
          const btns = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
          btns[order.indexOf(next)]?.focus();
        }}
      >
        {(
          [
            ['HIGHLIGHTS', `Highlights (${archive.highlights.length})`],
            ['NOTES', `Notes (${archive.notes.length})`],
            ['BOOKMARKS', `Bookmarks (${archive.bookmarks.length})`],
            ['HISTORY', `Recent (${archive.history.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            tabIndex={tab === key ? 0 : -1}
            aria-selected={tab === key}
            className={`editorial-btn editorial-btn--compact ${tab === key ? 'is-active' : ''}`}
            onClick={() => onChangeTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="archive-list">
        {tab === 'HIGHLIGHTS' &&
          (archive.highlights.length === 0 ? (
            <p className="empty-state">
              No highlights yet. {selectWordVerb} any word while reading to highlight.
            </p>
          ) : (
            [...archive.highlights].reverse().map((hl) => (
              <div key={hl.id} className="archive-row">
                <button
                  type="button"
                  className="archive-row__main"
                  onClick={() => {
                    onJumpTo(hl.bookId, hl.chapterNumber, hl.verseNumber);
                    onClose();
                  }}
                >
                  <span className="archive-row__ref">
                    {hl.bookName} {hl.chapterNumber}:{hl.verseNumber}
                    {hl.endVerse > hl.verseNumber ? `–${hl.endVerse}` : ''} · {hl.colorKey}
                  </span>
                  <span className="archive-row__snippet">“{hl.snippet}”</span>
                </button>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={() => onRemoveHighlight(hl.id)}
                >
                  Remove
                </button>
              </div>
            ))
          ))}

        {tab === 'NOTES' &&
          (archive.notes.length === 0 ? (
            <p className="empty-state">
              No margin notes yet. {selectWordVerb} any word and choose Note to write one.
            </p>
          ) : (
            [...archive.notes].reverse().map((n) => (
              <div key={n.verseId} className="archive-row">
                <button
                  type="button"
                  className="archive-row__main"
                  onClick={() => {
                    onJumpTo(n.bookId, n.chapterNumber, n.verseNumber);
                    onClose();
                  }}
                >
                  <span className="archive-row__ref">
                    {n.bookName} {n.chapterNumber}:{n.verseNumber}
                  </span>
                  <span className="archive-row__snippet">{n.body}</span>
                </button>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={() => onRemoveNote(n.verseId)}
                >
                  Remove
                </button>
              </div>
            ))
          ))}

        {tab === 'BOOKMARKS' &&
          (archive.bookmarks.length === 0 ? (
            <p className="empty-state">
              No bookmarks saved yet. {selectWordVerb} any word and choose Bookmark to save a verse.
            </p>
          ) : (
            [...archive.bookmarks].reverse().map((b) => (
              <div key={b.verseId} className="archive-row">
                <button
                  type="button"
                  className="archive-row__main"
                  onClick={() => {
                    onJumpTo(b.bookId, b.chapterNumber, b.verseNumber);
                    onClose();
                  }}
                >
                  <span className="archive-row__ref">{b.label}</span>
                </button>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={() => onRemoveBookmark(b.verseId)}
                >
                  Remove
                </button>
              </div>
            ))
          ))}

        {tab === 'HISTORY' &&
          (archive.history.length === 0 ? (
            <p className="empty-state">Your reading history will appear here.</p>
          ) : (
            archive.history.map((h) => (
              <div key={`${h.bookId}-${h.chapterNumber}-${h.visitedAt}`} className="archive-row">
                <button
                  type="button"
                  className="archive-row__main"
                  onClick={() => {
                    onJumpTo(h.bookId, h.chapterNumber, h.verseNumber);
                    onClose();
                  }}
                >
                  <span className="archive-row__ref">
                    {h.bookName} {h.chapterNumber}:{h.verseNumber}
                  </span>
                </button>
              </div>
            ))
          ))}
      </div>
    </ModalDialog>
  );
}

