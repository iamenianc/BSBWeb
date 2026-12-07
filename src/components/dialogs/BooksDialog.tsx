import { useEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo, matchBooks } from '../../data/bibleRepository';
import type { BookContent, BookEntity } from '../../data/models';
import { ModalDialog, useMediaMatches } from './ModalDialog';

/* ---------------- Books & Chapters Dialog (Clean Editorial Index — No 3D Books) ---------------- */

interface BooksDialogProps {
  open: boolean;
  books: BookEntity[];
  currentBookId: number;
  currentChapter: number;
  initialBookId?: number | null;
  visitedChaptersByBook: Record<number, number[]>;
  onSelectPassage: (bookId: number, chapter: number, verse?: number) => void;
  onOpenToc: (bookId?: number) => void;
  onQuickJump: (query: string) => void;
  onClose: () => void;
}

export function BooksDialog({
  open,
  books,
  currentBookId,
  currentChapter,
  initialBookId = null,
  visitedChaptersByBook,
  onSelectPassage,
  onOpenToc,
  onQuickJump,
  onClose,
}: BooksDialogProps) {
  const [jumpQuery, setJumpQuery] = useState('');
  const [parsedJump, setParsedJump] = useState<{ book: BookEntity; chapter: number; verse: number } | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<number | null>(initialBookId);
  const [paneTab, setPaneTab] = useState<'CHAPTERS' | 'SECTIONS'>('CHAPTERS');
  const [pickVerseMode, setPickVerseMode] = useState(false);
  const [verseGridChapter, setVerseGridChapter] = useState<number | null>(null);
  const [selectedBookContent, setSelectedBookContent] = useState<BookContent | null>(null);
  const [loadingBookDetails, setLoadingBookDetails] = useState(false);
  const isFinePointer = useMediaMatches('(pointer: fine)');
  const backToBooksRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedBookId(initialBookId ?? null);
      setVerseGridChapter(null);
      setPaneTab('CHAPTERS');
      setJumpQuery('');
    }
  }, [open, initialBookId]);

  useEffect(() => {
    if (!open) return;
    const trimmed = jumpQuery.trim();
    if (!trimmed) {
      setParsedJump(null);
      return;
    }
    let cancelled = false;
    bibleRepo
      .parseReference(trimmed)
      .then((res) => {
        if (!cancelled) setParsedJump(res);
      })
      .catch(() => {
        if (!cancelled) setParsedJump(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, jumpQuery]);

  useEffect(() => {
    if (!open || !selectedBookId) {
      setLoadingBookDetails(false);
      return;
    }
    let cancelled = false;
    setLoadingBookDetails(true);
    bibleRepo
      .getBookContent(selectedBookId)
      .then((bc) => {
        if (!cancelled) setSelectedBookContent(bc);
      })
      .catch(() => {
        if (!cancelled) setSelectedBookContent(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingBookDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedBookId]);

  const filteredBooks = useMemo(() => {
    const q = jumpQuery.trim();
    if (q) {
      const bookWord = q.replace(/\s+\d.*$/, '').trim();
      if (bookWord) {
        return matchBooks(bookWord, books, { mode: 'picker' });
      }
    }
    return books;
  }, [books, jumpQuery]);

  const activeBook =
    selectedBookId != null ? (books.find((b) => b.id === selectedBookId) ?? null) : null;

  const bookSections = useMemo(
    () => (selectedBookContent && selectedBookContent.book.id === activeBook?.id ? bibleRepo.getBookSections(selectedBookContent) : []),
    [selectedBookContent, activeBook?.id],
  );

  const groupedBooks = useMemo(() => {
    const groups: Array<{ label: string; items: BookEntity[] }> = [];
    for (const b of filteredBooks) {
      const label = b.testament === 'OT' ? 'OLD TESTAMENT' : 'NEW TESTAMENT';
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(b);
      else groups.push({ label, items: [b] });
    }
    return groups;
  }, [filteredBooks]);

  const verseGridMaxVerse = useMemo(() => {
    if (!verseGridChapter || !selectedBookContent || selectedBookContent.book.id !== activeBook?.id) return 0;
    return selectedBookContent.maxVerseForChapter(verseGridChapter);
  }, [verseGridChapter, selectedBookContent, activeBook?.id]);

  const openBookDetails = (bookId: number) => {
    setSelectedBookId(bookId);
    setVerseGridChapter(null);
    setPaneTab('CHAPTERS');
    requestAnimationFrame(() => backToBooksRef.current?.focus());
  };

  const returnToBooksList = () => {
    setSelectedBookId(null);
    setVerseGridChapter(null);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  return (
    <ModalDialog
      open={open}
      title={activeBook ? activeBook.name : 'Books & Passages'}
      onClose={onClose}
      wide
      className="editorial-dialog--books"
    >
      {!activeBook ? (
        <>
          <div className="picker-bar">
            <form
              className="quick-jump-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (parsedJump) {
                  onSelectPassage(parsedJump.book.id, parsedJump.chapter, parsedJump.verse);
                  setJumpQuery('');
                  onClose();
                } else if (jumpQuery.trim()) {
                  const matchedBook =
                    matchBooks(jumpQuery.trim(), filteredBooks.length > 0 ? filteredBooks : books, {
                      mode: 'picker',
                    })[0] ?? null;
                  if (matchedBook) {
                    openBookDetails(matchedBook.id);
                  } else {
                    onQuickJump(jumpQuery.trim());
                    setJumpQuery('');
                  }
                }
              }}
            >
              <input
                ref={searchInputRef}
                type="search"
                className="editorial-input"
                aria-label="Search book or quick jump to reference"
                data-autofocus={isFinePointer ? 'true' : undefined}
                autoFocus={isFinePointer}
                placeholder="Book or reference…"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
              />
              <button type="submit" className="editorial-btn editorial-btn--primary">
                Go
              </button>
            </form>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={() => {
                onClose();
                onOpenToc();
              }}
            >
              Table of Contents
            </button>
          </div>

          {parsedJump && (
            <button
              type="button"
              className="picker-quick-preview"
              onClick={() => {
                onSelectPassage(parsedJump.book.id, parsedJump.chapter, parsedJump.verse);
                setJumpQuery('');
                onClose();
              }}
            >
              <span>
                Jump to {parsedJump.book.name} {parsedJump.chapter}
                {parsedJump.verse > 1 ? `:${parsedJump.verse}` : ''}
              </span>
              <span>Go →</span>
            </button>
          )}

          <div className="picker-books-list picker-books-list--full is-two-col">
            {groupedBooks.length === 0 ? (
              <p className="empty-state" style={{ padding: '18px 14px' }}>
                No books match “{jumpQuery.trim()}”.
              </p>
            ) : (
              groupedBooks.map((group) => (
                <div key={group.label} className="picker-book-group">
                  <div className="picker-group-label">{group.label}</div>
                  <div className="picker-book-grid">
                    {group.items.map((book) => {
                      const isCurrentBook = book.id === currentBookId;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          className={`picker-book-row ${isCurrentBook ? 'is-selected' : ''}`}
                          onClick={() => openBookDetails(book.id)}
                        >
                          <span className="picker-book-row__name">{book.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="picker-chapters-pane picker-chapters-pane--full">
          <div className="picker-details-nav">
            <button
              ref={backToBooksRef}
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={returnToBooksList}
            >
              ← Books
            </button>
          </div>

          <div className="picker-chapters-pane__head">
            <h2>
              {activeBook.name}
              {verseGridChapter != null ? ` ${verseGridChapter}` : ''}
            </h2>
            <div className="picker-chapters-pane__actions">
              <button
                type="button"
                className="editorial-btn editorial-btn--compact"
                onClick={() => {
                  onClose();
                  onOpenToc(activeBook.id);
                }}
              >
                Table of Contents
              </button>
              {verseGridChapter != null ? (
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={() => setVerseGridChapter(null)}
                >
                  ← Chapters
                </button>
              ) : (
                <button
                  type="button"
                  className={`editorial-btn editorial-btn--compact ${pickVerseMode ? 'is-active' : ''}`}
                  onClick={() => setPickVerseMode((v) => !v)}
                >
                  Pick Verse
                </button>
              )}
            </div>
          </div>

          {verseGridChapter == null && (
            <div
              className="picker-pane-tabs"
              role="tablist"
              aria-label="Passage view"
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                const next = paneTab === 'CHAPTERS' ? 'SECTIONS' : 'CHAPTERS';
                setPaneTab(next);
                const tabs = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                tabs[next === 'CHAPTERS' ? 0 : 1]?.focus();
              }}
            >
              <button
                type="button"
                role="tab"
                tabIndex={paneTab === 'CHAPTERS' ? 0 : -1}
                aria-selected={paneTab === 'CHAPTERS'}
                className={`picker-pane-tab ${paneTab === 'CHAPTERS' ? 'is-active' : ''}`}
                onClick={() => setPaneTab('CHAPTERS')}
              >
                Chapters
              </button>
              <button
                type="button"
                role="tab"
                tabIndex={paneTab === 'SECTIONS' ? 0 : -1}
                aria-selected={paneTab === 'SECTIONS'}
                className={`picker-pane-tab ${paneTab === 'SECTIONS' ? 'is-active' : ''}`}
                onClick={() => setPaneTab('SECTIONS')}
              >
                Sections
              </button>
            </div>
          )}

          {verseGridChapter != null ? (
            <div className="chapter-grid">
              {Array.from({ length: Math.max(1, verseGridMaxVerse) }, (_, i) => i + 1).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="chapter-cell"
                  onClick={() => {
                    onSelectPassage(activeBook.id, verseGridChapter, v);
                    onClose();
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          ) : paneTab === 'SECTIONS' ? (
            <div className="picker-sections-list">
              {loadingBookDetails ? (
                <p className="empty-state">Loading sections…</p>
              ) : bookSections.length === 0 ? (
                <p className="empty-state">No sections</p>
              ) : (
                bookSections.map((sec) => (
                  <button
                    key={sec.blockId}
                    type="button"
                    className="picker-section-row"
                    onClick={() => {
                      onSelectPassage(activeBook.id, sec.chapterNumber, sec.verseNumber);
                      onClose();
                    }}
                  >
                    <span className="picker-section-row__ref">
                      {sec.chapterNumber}:{sec.verseNumber}
                    </span>
                    <span className="picker-section-row__title">{sec.title}</span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="chapter-grid">
              {Array.from({ length: activeBook.chapterCount }, (_, i) => i + 1).map((ch) => {
                const isCurrent = activeBook.id === currentBookId && ch === currentChapter;
                const isVisited = visitedChaptersByBook[activeBook.id]?.includes(ch) ?? false;
                return (
                  <button
                    key={ch}
                    type="button"
                    className={`chapter-cell ${isCurrent ? 'is-current' : ''} ${isVisited ? 'is-visited' : ''}`}
                    onClick={() => {
                      if (pickVerseMode) {
                        setVerseGridChapter(ch);
                      } else {
                        onSelectPassage(activeBook.id, ch, 1);
                        onClose();
                      }
                    }}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </ModalDialog>
  );
}

