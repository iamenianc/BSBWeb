import { useEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo, matchBooks } from '../../data/bibleRepository';
import type { BookContent, BookEntity, CanonOrder, TestamentFilter } from '../../data/models';
import { ModalDialog, useMediaMatches } from './ModalDialog';

/* ---------------- Books & Chapters Dialog (Clean Editorial Index — No 3D Books) ---------------- */

interface BooksDialogProps {
  open: boolean;
  books: BookEntity[];
  currentBookId: number;
  currentChapter: number;
  initialBookId?: number | null;
  canonOrder: CanonOrder;
  filterTestament: TestamentFilter;
  visitedChaptersByBook: Record<number, number[]>;
  onChangeFilterTestament: (filter: TestamentFilter) => void;
  onChangeCanonOrder: (order: CanonOrder) => void;
  onSelectPassage: (bookId: number, chapter: number, verse?: number) => void;
  onQuickJump: (query: string) => void;
  onClose: () => void;
}

const TANAKH_SECTION_LABELS: Record<string, string> = {
  Torah: 'TORAH (LAW)',
  Prophets: "NEVI'IM (PROPHETS)",
  Writings: 'KETUVIM (WRITINGS)',
  NT: 'NEW TESTAMENT',
};

export function BooksDialog({
  open,
  books,
  currentBookId,
  currentChapter,
  initialBookId = null,
  canonOrder,
  filterTestament,
  visitedChaptersByBook,
  onChangeFilterTestament,
  onChangeCanonOrder,
  onSelectPassage,
  onQuickJump,
  onClose,
}: BooksDialogProps) {
  const [jumpQuery, setJumpQuery] = useState('');
  const [parsedJump, setParsedJump] = useState<{ book: BookEntity; chapter: number; verse: number } | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<number | null>(initialBookId);
  const [tanakhFilter, setTanakhFilter] = useState<string>('ALL');
  const [twoColBooks, setTwoColBooks] = useState(false);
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

  const { filteredBooks, usedAllBooksFallback } = useMemo(() => {
    let base = books;
    if (canonOrder === 'TANAKH' && tanakhFilter !== 'ALL') {
      base = base.filter((b) =>
        tanakhFilter === 'NT' ? b.testament === 'NT' : b.tanakhSection === tanakhFilter,
      );
    } else if (canonOrder === 'PROTESTANT' && filterTestament !== 'ALL') {
      base = base.filter((b) => b.testament === filterTestament);
    }
    const q = jumpQuery.trim();
    if (q) {
      const bookWord = q.replace(/\s+\d.*$/, '').trim();
      if (bookWord) {
        const scoped = matchBooks(bookWord, base, { mode: 'picker' });
        if (scoped.length > 0 || base.length === books.length) {
          return { filteredBooks: scoped, usedAllBooksFallback: false };
        }
        return {
          filteredBooks: matchBooks(bookWord, books, { mode: 'picker' }),
          usedAllBooksFallback: true,
        };
      }
    }
    return { filteredBooks: base, usedAllBooksFallback: false };
  }, [books, canonOrder, tanakhFilter, filterTestament, jumpQuery]);

  const activeBook =
    selectedBookId != null ? (books.find((b) => b.id === selectedBookId) ?? null) : null;

  const bookSections = useMemo(
    () => (selectedBookContent && selectedBookContent.book.id === activeBook?.id ? bibleRepo.getBookSections(selectedBookContent) : []),
    [selectedBookContent, activeBook?.id],
  );

  const groupedBooks = useMemo(() => {
    const groups: Array<{ label: string; items: BookEntity[] }> = [];
    for (const b of filteredBooks) {
      const label =
        canonOrder === 'TANAKH'
          ? b.testament === 'NT'
            ? 'NEW TESTAMENT'
            : TANAKH_SECTION_LABELS[b.tanakhSection] ?? b.tanakhSection.toUpperCase()
          : b.testament === 'OT'
            ? 'OLD TESTAMENT'
            : 'NEW TESTAMENT';
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(b);
      else groups.push({ label, items: [b] });
    }
    return groups;
  }, [filteredBooks, canonOrder]);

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
    <ModalDialog open={open} title={activeBook ? activeBook.name : 'Books & Passages'} onClose={onClose} wide>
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
                placeholder="Search book or jump (e.g. Genesis, 1co 13 4, jn 3:16)…"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
              />
              <button type="submit" className="editorial-btn editorial-btn--primary">
                Go
              </button>
            </form>

            <div className="picker-bar__filters">
              {canonOrder === 'TANAKH' ? (
                <div className="segmented-group" role="group" aria-label="Tanakh section filter">
                  {(
                    [
                      ['ALL', 'All'],
                      ['Torah', 'Torah'],
                      ['Prophets', 'Prophets'],
                      ['Writings', 'Writings'],
                      ['NT', 'NT'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={tanakhFilter === key}
                      className={`editorial-btn editorial-btn--compact ${tanakhFilter === key ? 'is-active' : ''}`}
                      onClick={() => setTanakhFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="segmented-group" role="group" aria-label="Testament filter">
                  {(['ALL', 'OT', 'NT'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={filterTestament === t}
                      className={`editorial-btn editorial-btn--compact ${filterTestament === t ? 'is-active' : ''}`}
                      onClick={() => onChangeFilterTestament(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                aria-pressed={twoColBooks}
                className={`editorial-btn editorial-btn--compact ${twoColBooks ? 'is-active' : ''}`}
                onClick={() => setTwoColBooks((v) => !v)}
                title="Toggle List or 2-Column Book Grid"
              >
                {twoColBooks ? '2-Col' : 'List'}
              </button>

              <button
                type="button"
                aria-pressed={canonOrder === 'TANAKH'}
                className="editorial-btn editorial-btn--compact"
                title={
                  canonOrder === 'PROTESTANT'
                    ? 'Using Protestant 66-book order — click for Tanakh order'
                    : 'Using Jewish Tanakh order — click for Protestant order'
                }
                onClick={() =>
                  onChangeCanonOrder(canonOrder === 'PROTESTANT' ? 'TANAKH' : 'PROTESTANT')
                }
              >
                {canonOrder === 'PROTESTANT' ? 'Protestant' : 'Tanakh'}
              </button>
            </div>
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

          {usedAllBooksFallback && (
            <div className="search-meta">Showing matches across all books</div>
          )}

          <div className={`picker-books-list picker-books-list--full ${twoColBooks ? 'is-two-col' : ''}`}>
            {groupedBooks.length === 0 ? (
              <p className="empty-state" style={{ padding: '18px 14px' }}>
                No books match “{jumpQuery.trim()}”.
              </p>
            ) : (
              groupedBooks.map((group) => (
                <div key={group.label} className="picker-book-group">
                  <div className="picker-group-label">{group.label}</div>
                  <div className={twoColBooks ? 'picker-book-grid' : undefined}>
                    {group.items.map((book) => {
                      const isCurrentBook = book.id === currentBookId;
                      const visited = visitedChaptersByBook[book.id]?.length ?? 0;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          className={`picker-book-row ${isCurrentBook ? 'is-selected' : ''}`}
                          onClick={() => openBookDetails(book.id)}
                        >
                          <span className="picker-book-row__name">{book.name}</span>
                          <span className="picker-book-row__meta">
                            {visited > 0
                              ? `${visited}/${book.chapterCount}`
                              : twoColBooks
                                ? `${book.chapterCount}`
                                : `${book.chapterCount} ch`}
                          </span>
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
            <div>
              <h2>
                {activeBook.name}
                {verseGridChapter != null ? ` ${verseGridChapter}` : ''}
              </h2>
              <span>
                {activeBook.genre} · {activeBook.chapterCount}{' '}
                {activeBook.chapterCount === 1 ? 'chapter' : 'chapters'} ·{' '}
                {activeBook.verseCount.toLocaleString()} verses
              </span>
            </div>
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
                Sections ({loadingBookDetails ? '…' : bookSections.length})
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
                <p className="empty-state">No editorial section headings in {activeBook.name}.</p>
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

