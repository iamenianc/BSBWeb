import { useEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo } from '../../data/bibleRepository';
import { CANON_GENRE_ORDER } from '../../data/homePassages';
import type {
  BookContent,
  BookEntity,
  LastReadPosition,
  TestamentFilter,
} from '../../data/models';
import { IconArrowRight, IconClose } from '../Icons';

interface HomeBooksIndexProps {
  books: BookEntity[];
  visitedChaptersByBook: Record<number, number[]>;
  lastRead: LastReadPosition;
  hasReadingHistory: boolean;
  loading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onOpenPassage: (bookId: number, chapter: number, verse?: number) => void;
  onOpenToc: (bookId?: number) => void;
}

export function HomeBooksIndex({
  books,
  visitedChaptersByBook,
  lastRead,
  hasReadingHistory,
  loading,
  loadError,
  onRetryLoad,
  onOpenPassage,
  onOpenToc,
}: HomeBooksIndexProps) {
  const [testamentFilter, setTestamentFilter] = useState<TestamentFilter>('ALL');
  const [indexLayout, setIndexLayout] = useState<'DIVISIONS' | 'COMPACT'>('DIVISIONS');
  const [expandedBookId, setExpandedBookId] = useState<number | null>(null);
  const [drawerTab, setDrawerTab] = useState<'CHAPTERS' | 'SECTIONS'>('CHAPTERS');
  const [expandedBookContent, setExpandedBookContent] = useState<BookContent | null>(null);
  const [loadingDrawerSections, setLoadingDrawerSections] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  // Fetch book content lazily when Sections tab is viewed in the inline chapter drawer
  useEffect(() => {
    if (!expandedBookId || drawerTab !== 'SECTIONS') {
      setLoadingDrawerSections(false);
      return;
    }
    if (expandedBookContent?.book.id === expandedBookId) return;
    let cancelled = false;
    setLoadingDrawerSections(true);
    bibleRepo
      .getBookContent(expandedBookId)
      .then((content) => {
        if (!cancelled) setExpandedBookContent(content);
      })
      .catch(() => {
        if (!cancelled) setExpandedBookContent(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDrawerSections(false);
      });
    return () => {
      cancelled = true;
    };
  }, [expandedBookId, drawerTab, expandedBookContent?.book.id]);

  const expandedBook = useMemo(
    () => (expandedBookId != null ? (books.find((b) => b.id === expandedBookId) ?? null) : null),
    [books, expandedBookId],
  );

  const expandedSections = useMemo(() => {
    if (!expandedBookContent || expandedBookContent.book.id !== expandedBookId) return [];
    return bibleRepo.getBookSections(expandedBookContent);
  }, [expandedBookContent, expandedBookId]);

  const groupedByTestament = useMemo(() => {
    const testaments: Array<'OT' | 'NT'> =
      testamentFilter === 'ALL' ? ['OT', 'NT'] : [testamentFilter];

    return testaments.map((testament) => {
      const tBooks = books.filter((b) => b.testament === testament);
      const divisions = CANON_GENRE_ORDER.filter((d) => d.testament === testament)
        .map((d) => ({
          ...d,
          books: tBooks.filter((b) => b.genre === d.genre),
        }))
        .filter((d) => d.books.length > 0);
      return {
        testament,
        title: testament === 'OT' ? 'Old Testament' : 'New Testament',
        bookCount: tBooks.length,
        chapterCount: tBooks.reduce((sum, b) => sum + b.chapterCount, 0),
        books: tBooks,
        divisions,
      };
    });
  }, [books, testamentFilter]);

  const handleBookClick = (book: BookEntity) => {
    if (book.chapterCount <= 1) {
      onOpenPassage(book.id, 1, 1);
      return;
    }
    if (expandedBookId === book.id) {
      setExpandedBookId(null);
      return;
    }
    setExpandedBookId(book.id);
    setDrawerTab('CHAPTERS');
    requestAnimationFrame(() => {
      drawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const renderChapterDrawer = (book: BookEntity) => {
    const visited = new Set(visitedChaptersByBook[book.id] ?? []);
    const isLastReadBook = hasReadingHistory && lastRead.bookId === book.id;

    return (
      <div
        ref={drawerRef}
        className="home-chapter-drawer"
        aria-label={`${book.name} chapters`}
      >
        <div className="home-chapter-drawer__head">
          <div className="home-chapter-drawer__title-group">
            <h4 className="home-chapter-drawer__title">
              {book.toc1 && book.toc1.length > book.name.length ? book.toc1 : book.name}
            </h4>
          </div>
          <div className="home-chapter-drawer__actions">
            <button
              type="button"
              className="editorial-btn editorial-btn--primary editorial-btn--compact"
              onClick={() => onOpenToc(book.id)}
            >
              <span>Table of Contents</span>
              <IconArrowRight size={13} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Close ${book.name} chapters`}
              onClick={() => setExpandedBookId(null)}
            >
              <IconClose size={16} />
            </button>
          </div>
        </div>

        <div
          className="picker-pane-tabs home-chapter-drawer__tabs"
          role="tablist"
          aria-label={`${book.name} navigation`}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = drawerTab === 'CHAPTERS' ? 'SECTIONS' : 'CHAPTERS';
            setDrawerTab(next);
            const tabs = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
            tabs[next === 'CHAPTERS' ? 0 : 1]?.focus();
          }}
        >
          <button
            type="button"
            role="tab"
            tabIndex={drawerTab === 'CHAPTERS' ? 0 : -1}
            aria-selected={drawerTab === 'CHAPTERS'}
            className={`picker-pane-tab ${drawerTab === 'CHAPTERS' ? 'is-active' : ''}`}
            onClick={() => setDrawerTab('CHAPTERS')}
          >
            Chapters
          </button>
          <button
            type="button"
            role="tab"
            tabIndex={drawerTab === 'SECTIONS' ? 0 : -1}
            aria-selected={drawerTab === 'SECTIONS'}
            className={`picker-pane-tab ${drawerTab === 'SECTIONS' ? 'is-active' : ''}`}
            onClick={() => setDrawerTab('SECTIONS')}
          >
            Sections
          </button>
        </div>

        {drawerTab === 'CHAPTERS' ? (
          <div className="home-chapter-grid">
            {Array.from({ length: book.chapterCount }, (_, i) => i + 1).map((ch) => {
              const isLastRead = isLastReadBook && lastRead.chapterNumber === ch;
              const isVisited = visited.has(ch);
              return (
                <button
                  key={ch}
                  type="button"
                  className={`home-chapter-cell ${isLastRead ? 'is-current' : ''} ${isVisited ? 'is-visited' : ''}`}
                  aria-label={`Open ${book.name} chapter ${ch}`}
                  onClick={() => onOpenPassage(book.id, ch, 1)}
                >
                  {ch}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="home-sections-list">
            {loadingDrawerSections ? (
              <p className="home-muted-note">Loading…</p>
            ) : expandedSections.length === 0 ? (
              <p className="home-muted-note">No sections</p>
            ) : (
              expandedSections.map((sec) => (
                <button
                  key={sec.blockId}
                  type="button"
                  className="picker-section-row"
                  onClick={() => onOpenPassage(book.id, sec.chapterNumber, sec.verseNumber)}
                >
                  <span className="picker-section-row__ref">
                    {sec.chapterNumber}:{sec.verseNumber}
                  </span>
                  <span className="picker-section-row__title">{sec.title}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  const renderBookCard = (book: BookEntity) => {
    const isExpanded = expandedBookId === book.id;
    const isLastReadBook = hasReadingHistory && lastRead.bookId === book.id;

    return (
      <li key={book.id} className="home-book-item">
        <button
          type="button"
          className={`home-book-btn ${isExpanded ? 'is-expanded' : ''} ${isLastReadBook ? 'is-current' : ''}`}
          aria-expanded={book.chapterCount > 1 ? isExpanded : undefined}
          onClick={() => handleBookClick(book)}
        >
          <span className="home-book-btn__name">{book.name}</span>
        </button>
      </li>
    );
  };

  return (
    <section id="books-index" className="home-index" aria-labelledby="books-index-heading">
      <div className="home-index__header">
        <h2 id="books-index-heading" className="home-index__title">
          Index of Books
        </h2>

        <div className="home-index__controls">
          <button
            type="button"
            className="editorial-btn editorial-btn--compact"
            onClick={() => onOpenToc()}
          >
            Table of Contents
          </button>
          <div className="segmented-group" role="group" aria-label="Filter by testament">
            {(
              [
                ['ALL', 'All'],
                ['OT', 'Old Testament'],
                ['NT', 'New Testament'],
              ] as Array<[TestamentFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={testamentFilter === key}
                className={`editorial-btn editorial-btn--compact ${testamentFilter === key ? 'is-active' : ''}`}
                onClick={() => setTestamentFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="segmented-group" role="group" aria-label="Index arrangement">
            <button
              type="button"
              aria-pressed={indexLayout === 'DIVISIONS'}
              className={`editorial-btn editorial-btn--compact ${indexLayout === 'DIVISIONS' ? 'is-active' : ''}`}
              onClick={() => setIndexLayout('DIVISIONS')}
            >
              By Division
            </button>
            <button
              type="button"
              aria-pressed={indexLayout === 'COMPACT'}
              className={`editorial-btn editorial-btn--compact ${indexLayout === 'COMPACT' ? 'is-active' : ''}`}
              onClick={() => setIndexLayout('COMPACT')}
            >
              Compact
            </button>
          </div>
        </div>
      </div>

      {loading && books.length === 0 ? (
        <p className="home-muted-note">Loading…</p>
      ) : loadError && books.length === 0 ? (
        <div className="home-error-box" role="alert">
          <p>Could not load the Bible index: {loadError}</p>
          <button
            type="button"
            className="editorial-btn editorial-btn--primary"
            onClick={onRetryLoad}
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="home-testaments">
          {groupedByTestament.map((section) => {
            const expandedInTestament =
              expandedBook && section.books.some((b) => b.id === expandedBook.id)
                ? expandedBook
                : null;

            return (
              <div key={section.testament} className="home-testament">
                <div className="home-testament__head">
                  <h3 className="home-testament__title">{section.title}</h3>
                </div>

                {indexLayout === 'DIVISIONS' ? (
                  <div className="home-divisions">
                    {section.divisions.map((div) => {
                      const expandedInDivision =
                        expandedBook && div.books.some((b) => b.id === expandedBook.id)
                          ? expandedBook
                          : null;

                      return (
                        <div key={div.genre} className="home-division">
                          <div className="home-division__head">
                            <span className="home-division__name">{div.genre}</span>
                          </div>
                          <ul className="home-book-grid" role="list">
                            {div.books.map(renderBookCard)}
                          </ul>
                          {expandedInDivision && renderChapterDrawer(expandedInDivision)}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <ul className="home-book-grid home-book-grid--compact" role="list">
                      {section.books.map(renderBookCard)}
                    </ul>
                    {expandedInTestament && renderChapterDrawer(expandedInTestament)}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
