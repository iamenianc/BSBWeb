import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { bibleRepo, matchBooks } from '../data/bibleRepository';
import {
  CANON_GENRE_ORDER,
  DAILY_PASSAGES,
  QUICK_START_PASSAGES,
  getDayOfYearIndex,
} from '../data/homePassages';
import type {
  ArchiveTab,
  BookContent,
  BookEntity,
  ReaderSettings,
  TestamentFilter,
  WebUserArchive,
} from '../data/models';
import {
  IconArchive,
  IconArrowRight,
  IconBooks,
  IconClose,
  IconCopy,
  IconInstallApp,
  IconSearch,
  IconShuffle,
  IconType,
} from './Icons';

interface HomePageProps {
  books: BookEntity[];
  archive: WebUserArchive;
  settings: ReaderSettings;
  loading: boolean;
  loadError: string | null;
  pwaInstalled: boolean;
  pwaInstalling: boolean;
  onInstallApp: () => void;
  onRetryLoad: () => void;
  onResumeReading: () => void;
  onOpenPassage: (bookId: number, chapter: number, verse?: number) => void;
  onOpenSearch: (initialQuery?: string) => void;
  onOpenArchive: (tab?: ArchiveTab) => void;
  onOpenSettings: () => void;
  onCopyQuote: (text: string, label: string) => void;
}

const TOTAL_BIBLE_CHAPTERS = 1189;

function formatTodayLabel(): string {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(new Date());
  } catch {
    return 'Today';
  }
}

function cleanVerseText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function HomePage({
  books,
  archive,
  settings,
  loading,
  loadError,
  pwaInstalled,
  pwaInstalling,
  onInstallApp,
  onRetryLoad,
  onResumeReading,
  onOpenPassage,
  onOpenSearch,
  onOpenArchive,
  onOpenSettings,
  onCopyQuote,
}: HomePageProps) {
  const jumpInputId = useId();
  const [jumpQuery, setJumpQuery] = useState('');
  const [parsedJump, setParsedJump] = useState<{
    book: BookEntity;
    chapter: number;
    verse: number;
  } | null>(null);

  // Daily passage state
  const [dailyIdx, setDailyIdx] = useState<number>(() => getDayOfYearIndex());
  const [dailyText, setDailyText] = useState<string | null>(null);
  const [dailyLoading, setDailyLoading] = useState(true);

  // Last-read excerpt state
  const [resumeExcerpt, setResumeExcerpt] = useState<string | null>(null);

  // Index controls & inline chapter drawer state
  const [testamentFilter, setTestamentFilter] = useState<TestamentFilter>('ALL');
  const [indexLayout, setIndexLayout] = useState<'DIVISIONS' | 'COMPACT'>('DIVISIONS');
  const [expandedBookId, setExpandedBookId] = useState<number | null>(null);
  const [drawerTab, setDrawerTab] = useState<'CHAPTERS' | 'SECTIONS'>('CHAPTERS');
  const [expandedBookContent, setExpandedBookContent] = useState<BookContent | null>(null);
  const [loadingDrawerSections, setLoadingDrawerSections] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const lastRead = settings.lastRead;

  const totalVisitedChapters = useMemo(() => {
    let total = 0;
    for (const chapters of Object.values(archive.visitedChaptersByBook)) {
      total += chapters.length;
    }
    return Math.min(total, TOTAL_BIBLE_CHAPTERS);
  }, [archive.visitedChaptersByBook]);

  const booksStartedCount = useMemo(
    () => Object.values(archive.visitedChaptersByBook).filter((chs) => chs.length > 0).length,
    [archive.visitedChaptersByBook],
  );

  const hasReadingHistory =
    archive.history.length > 0 ||
    totalVisitedChapters > 0 ||
    lastRead.bookId !== 1 ||
    lastRead.chapterNumber !== 1 ||
    (lastRead.verseNumber ?? 1) > 1 ||
    (lastRead.spreadIndex ?? 0) > 0 ||
    (lastRead.scrollRatio ?? 0) > 0;

  const studyItemsCount =
    archive.highlights.length + archive.notes.length + archive.bookmarks.length;

  const todayLabel = useMemo(() => formatTodayLabel(), []);
  const dailyRef = DAILY_PASSAGES[dailyIdx] ?? DAILY_PASSAGES[0]!;

  // Parse live jump reference
  useEffect(() => {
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
  }, [jumpQuery]);

  const matchedBooks = useMemo(() => {
    const trimmed = jumpQuery.trim();
    if (!trimmed || parsedJump || books.length === 0) return [];
    return matchBooks(trimmed, books, { mode: 'picker' }).slice(0, 5);
  }, [jumpQuery, parsedJump, books]);

  // Fetch authentic BSB text for daily passage
  useEffect(() => {
    let cancelled = false;
    setDailyLoading(true);
    bibleRepo
      .getBookContent(dailyRef.bookId)
      .then((content) => {
        if (cancelled) return;
        const pieces: string[] = [];
        for (let v = dailyRef.startVerse; v <= dailyRef.endVerse; v++) {
          const t = cleanVerseText(content.verseText(dailyRef.chapter, v));
          if (t) pieces.push(t);
        }
        setDailyText(pieces.join(' '));
      })
      .catch(() => {
        if (!cancelled) setDailyText(null);
      })
      .finally(() => {
        if (!cancelled) setDailyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dailyRef]);

  // Fetch authentic BSB opening excerpt for last-read (or Genesis 1 for first-time visitors)
  useEffect(() => {
    const targetBookId = hasReadingHistory ? lastRead.bookId : 1;
    const targetChapter = hasReadingHistory ? lastRead.chapterNumber : 1;
    const targetStartVerse = hasReadingHistory ? Math.max(1, lastRead.verseNumber || 1) : 1;
    let cancelled = false;
    bibleRepo
      .getBookContent(targetBookId)
      .then((content) => {
        if (cancelled) return;
        const maxV = content.maxVerseForChapter(targetChapter);
        const startV = Math.min(targetStartVerse, maxV);
        const endV = Math.min(startV + 2, maxV);
        const pieces: string[] = [];
        for (let v = startV; v <= endV; v++) {
          const t = cleanVerseText(content.verseText(targetChapter, v));
          if (t) pieces.push(t);
        }
        setResumeExcerpt(pieces.join(' ') || null);
      })
      .catch(() => {
        if (!cancelled) setResumeExcerpt(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hasReadingHistory, lastRead.bookId, lastRead.chapterNumber, lastRead.verseNumber]);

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

  const recentChapters = useMemo(() => {
    if (!hasReadingHistory) return [];
    const seen = new Set<string>([`${lastRead.bookId}:${lastRead.chapterNumber}`]);
    const list: Array<{ bookId: number; bookName: string; chapterNumber: number; verseNumber: number }> = [];
    for (const item of archive.history) {
      const k = `${item.bookId}:${item.chapterNumber}`;
      if (seen.has(k)) continue;
      seen.add(k);
      list.push({
        bookId: item.bookId,
        bookName: item.bookName,
        chapterNumber: item.chapterNumber,
        verseNumber: item.verseNumber,
      });
      if (list.length >= 4) break;
    }
    return list;
  }, [archive.history, hasReadingHistory, lastRead.bookId, lastRead.chapterNumber]);

  const recentStudyMarks = useMemo(() => {
    const marks: Array<{
      key: string;
      kind: 'Bookmark' | 'Note' | 'Highlight';
      bookId: number;
      chapter: number;
      verse: number;
      refLabel: string;
      preview: string;
      timestamp: number;
    }> = [];

    for (const bm of archive.bookmarks) {
      marks.push({
        key: `bm-${bm.verseId}`,
        kind: 'Bookmark',
        bookId: bm.bookId,
        chapter: bm.chapterNumber,
        verse: bm.verseNumber,
        refLabel: `${bm.bookName} ${bm.chapterNumber}:${bm.verseNumber}`,
        preview: bm.label !== `${bm.bookName} ${bm.chapterNumber}:${bm.verseNumber}` ? bm.label : 'Saved verse bookmark',
        timestamp: bm.createdAt,
      });
    }
    for (const note of archive.notes) {
      marks.push({
        key: `note-${note.verseId}`,
        kind: 'Note',
        bookId: note.bookId,
        chapter: note.chapterNumber,
        verse: note.verseNumber,
        refLabel: `${note.bookName} ${note.chapterNumber}:${note.verseNumber}`,
        preview: note.body,
        timestamp: note.updatedAt,
      });
    }
    for (const hl of archive.highlights) {
      marks.push({
        key: `hl-${hl.id}`,
        kind: 'Highlight',
        bookId: hl.bookId,
        chapter: hl.chapterNumber,
        verse: hl.verseNumber,
        refLabel: `${hl.bookName} ${hl.chapterNumber}:${hl.verseNumber}`,
        preview: hl.snippet ? `“${hl.snippet}”` : 'Highlighted passage',
        timestamp: hl.createdAt,
      });
    }

    marks.sort((a, b) => b.timestamp - a.timestamp);
    return marks.slice(0, 3);
  }, [archive.bookmarks, archive.highlights, archive.notes]);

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

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = jumpQuery.trim();
    if (!trimmed) {
      onOpenSearch();
      return;
    }
    if (parsedJump) {
      onOpenPassage(parsedJump.book.id, parsedJump.chapter, parsedJump.verse);
      setJumpQuery('');
      return;
    }
    if (matchedBooks.length === 1 && matchedBooks[0]) {
      const single = matchedBooks[0];
      if (single.chapterCount <= 1) {
        onOpenPassage(single.id, 1, 1);
      } else {
        setTestamentFilter('ALL');
        setExpandedBookId(single.id);
        setDrawerTab('CHAPTERS');
        requestAnimationFrame(() => {
          drawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
      setJumpQuery('');
      return;
    }
    onOpenSearch(trimmed);
  };

  const progressPct = ((totalVisitedChapters / TOTAL_BIBLE_CHAPTERS) * 100).toFixed(
    totalVisitedChapters > 0 && totalVisitedChapters < 12 ? 1 : 0,
  );

  const renderChapterDrawer = (book: BookEntity) => {
    const visited = new Set(archive.visitedChaptersByBook[book.id] ?? []);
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
            <p className="home-chapter-drawer__meta">
              {book.genre} · {book.chapterCount} chapters · {book.verseCount.toLocaleString()} verses
              {visited.size > 0 ? ` · ${visited.size} read` : ''}
            </p>
          </div>
          <div className="home-chapter-drawer__actions">
            <button
              type="button"
              className="editorial-btn editorial-btn--primary editorial-btn--compact"
              onClick={() => onOpenPassage(book.id, 1, 1)}
            >
              <span>Read Chapter 1</span>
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
            Chapters ({book.chapterCount})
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
              <p className="home-muted-note">Loading section headings…</p>
            ) : expandedSections.length === 0 ? (
              <p className="home-muted-note">No section headings recorded for this book.</p>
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
    const visitedCount = archive.visitedChaptersByBook[book.id]?.length ?? 0;
    const isExpanded = expandedBookId === book.id;
    const isLastReadBook = hasReadingHistory && lastRead.bookId === book.id;
    const progressRatio = book.chapterCount > 0 ? Math.min(1, visitedCount / book.chapterCount) : 0;

    return (
      <li key={book.id} className="home-book-item">
        <button
          type="button"
          className={`home-book-btn ${isExpanded ? 'is-expanded' : ''} ${isLastReadBook ? 'is-current' : ''}`}
          aria-expanded={book.chapterCount > 1 ? isExpanded : undefined}
          onClick={() => handleBookClick(book)}
        >
          <span className="home-book-btn__name">{book.name}</span>
          <span className="home-book-btn__meta">
            {visitedCount > 0
              ? `${visitedCount}/${book.chapterCount}`
              : book.chapterCount === 1
                ? '1 ch.'
                : `${book.chapterCount}`}
          </span>
          {progressRatio > 0 && (
            <span
              className="home-book-btn__progress"
              aria-hidden="true"
              style={{ width: `${Math.round(progressRatio * 100)}%` }}
            />
          )}
        </button>
      </li>
    );
  };

  return (
    <div className="home-page">
      <div className="home-sheet">
        {/* Top Utility Masthead */}
        <header className="home-topbar">
          <div className="home-brand">
            <span className="home-brand__monogram" aria-hidden="true">
              B
            </span>
            <span className="home-brand__label">Berean Standard Bible</span>
          </div>

          <nav className="home-topbar__nav" aria-label="Utility">
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={() => onOpenSearch()}
              title="Search Scripture (/ or Ctrl+K)"
            >
              <IconSearch size={15} />
              <span>Search</span>
            </button>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={() => onOpenArchive()}
              title="Study Archive (A)"
            >
              <IconArchive size={15} />
              <span>Archive</span>
              {studyItemsCount > 0 && (
                <span className="home-topbar__count" aria-hidden="true">
                  {studyItemsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={onOpenSettings}
              title="Display & Typography (T)"
            >
              <IconType size={15} />
              <span>Display</span>
            </button>
            {!pwaInstalled && (
              <button
                type="button"
                className="editorial-btn editorial-btn--compact home-install-btn"
                aria-disabled={pwaInstalling ? 'true' : undefined}
                onClick={onInstallApp}
                title="Add Berean Standard Bible to your device as an app"
              >
                <IconInstallApp size={14} />
                <span>{pwaInstalling ? 'Installing…' : 'Install App'}</span>
              </button>
            )}
          </nav>
        </header>

        {/* Frontispiece Hero & Unified Jump / Search */}
        <section className="home-hero" aria-labelledby="home-heading">
          <p className="home-hero__eyebrow">The Holy Bible · Berean Standard Translation</p>
          <h1 id="home-heading" className="home-hero__title" tabIndex={-1}>
            Berean Standard Bible
          </h1>
          <div className="book-masthead__rule home-hero__rule" aria-hidden="true">
            <span className="book-masthead__line" />
            <span className="book-masthead__star">✦</span>
            <span className="book-masthead__line" />
          </div>
          <p className="home-hero__subtitle">
            An unhurried, offline-ready study edition of the public domain Berean Standard Bible.
          </p>

          <form
            className="home-jump-form"
            role="search"
            aria-label="Passage jump and Scripture search"
            onSubmit={handleJumpSubmit}
          >
            <label htmlFor={jumpInputId} className="visually-hidden">
              Jump to a book or passage, or search Scripture
            </label>
            <div className="home-jump-form__field">
              <IconSearch size={16} className="home-jump-form__icon" />
              <input
                id={jumpInputId}
                type="search"
                className="editorial-input home-jump-form__input"
                placeholder="Reference (e.g. John 3:16, Ps 23) or search…"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" className="editorial-btn editorial-btn--primary home-jump-form__submit">
                {parsedJump ? 'Open' : 'Search'}
              </button>
            </div>

            {(parsedJump || matchedBooks.length > 0 || jumpQuery.trim().length >= 2) && (
              <div className="home-jump-suggestions" role="region" aria-label="Quick matches">
                {parsedJump && (
                  <button
                    type="button"
                    className="home-jump-direct"
                    onClick={() => {
                      onOpenPassage(parsedJump.book.id, parsedJump.chapter, parsedJump.verse);
                      setJumpQuery('');
                    }}
                  >
                    <span>
                      Open{' '}
                      <strong>
                        {parsedJump.book.name} {parsedJump.chapter}
                        {parsedJump.verse > 1 ? `:${parsedJump.verse}` : ''}
                      </strong>
                    </span>
                    <IconArrowRight size={14} />
                  </button>
                )}

                {!parsedJump && matchedBooks.length > 0 && (
                  <div className="home-jump-books">
                    <span className="home-jump-books__label">Books:</span>
                    {matchedBooks.map((book) => (
                      <button
                        key={book.id}
                        type="button"
                        className="editorial-btn editorial-btn--compact"
                        onClick={() => {
                          setJumpQuery('');
                          handleBookClick(book);
                        }}
                      >
                        {book.name}
                      </button>
                    ))}
                  </div>
                )}

                {!parsedJump && jumpQuery.trim().length >= 2 && (
                  <button
                    type="button"
                    className="home-jump-search-link"
                    onClick={() => onOpenSearch(jumpQuery.trim())}
                  >
                    <span>Search full Bible text for “{jumpQuery.trim()}”</span>
                    <IconArrowRight size={14} />
                  </button>
                )}
              </div>
            )}
          </form>
        </section>

        {/* Two-Column Editorial Reading Desk */}
        <section className="home-desk" aria-label="Reading desk">
          {/* Left Panel: Resume or Begin Reading */}
          <article className="home-panel home-panel--resume">
            <div className="home-panel__eyebrow-row">
              <span className="home-panel__eyebrow">
                {hasReadingHistory ? 'Continue Reading' : 'Begin Reading'}
              </span>
              <span className="home-panel__tag">
                {settings.readingMode === 'PAGINATED' ? 'Paginated' : 'Scroll'}
              </span>
            </div>

            <h2 className="home-panel__heading">
              {hasReadingHistory
                ? `${lastRead.bookName} ${lastRead.chapterNumber}${lastRead.verseNumber > 1 ? `:${lastRead.verseNumber}` : ''}`
                : 'Genesis 1'}
            </h2>

            <p className="home-panel__excerpt">
              {resumeExcerpt ??
                'In the beginning God created the heavens and the earth. Now the earth was formless and void, and darkness was over the surface of the deep.'}
            </p>

            <div className="home-panel__actions">
              <button
                type="button"
                className="editorial-btn editorial-btn--primary"
                onClick={() =>
                  hasReadingHistory ? onResumeReading() : onOpenPassage(1, 1, 1)
                }
              >
                <span>{hasReadingHistory ? 'Resume Reading' : 'Start Reading Genesis'}</span>
                <IconArrowRight size={15} />
              </button>
              <a
                href="#books-index"
                className="editorial-btn home-anchor-btn"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('books-index')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                <IconBooks size={15} />
                <span>Browse Index</span>
              </a>
            </div>

            <div className="home-panel__footer-list">
              {recentChapters.length > 0 ? (
                <>
                  <h3 className="home-sublabel">Recently Read</h3>
                  <ul className="home-quick-links" role="list">
                    {recentChapters.map((item) => (
                      <li key={`${item.bookId}:${item.chapterNumber}`}>
                        <button
                          type="button"
                          className="home-quick-link"
                          onClick={() =>
                            onOpenPassage(item.bookId, item.chapterNumber, item.verseNumber)
                          }
                        >
                          <span className="home-quick-link__ref">
                            {item.bookName} {item.chapterNumber}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <h3 className="home-sublabel">Well-Known Passages</h3>
                  <ul className="home-quick-links" role="list">
                    {QUICK_START_PASSAGES.map((item) => (
                      <li key={item.label}>
                        <button
                          type="button"
                          className="home-quick-link"
                          onClick={() => onOpenPassage(item.bookId, item.chapter, item.verse ?? 1)}
                        >
                          <span className="home-quick-link__ref">{item.label}</span>
                          <span className="home-quick-link__sub">{item.subtitle}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </article>

          {/* Right Panel: Passage for Today */}
          <article className="home-panel home-panel--daily">
            <div className="home-panel__eyebrow-row">
              <span className="home-panel__eyebrow">Passage for Today</span>
              <span className="home-panel__tag">{todayLabel}</span>
            </div>

            <h2 className="home-panel__heading home-panel__heading--daily">{dailyRef.theme}</h2>

            <blockquote className="home-daily-quote">
              <p className="home-daily-quote__text">
                {dailyLoading ? 'Loading passage…' : (dailyText ?? '')}
              </p>
            </blockquote>

            <div className="home-daily-footer">
              <button
                type="button"
                className="home-daily-ref-btn"
                onClick={() =>
                  onOpenPassage(dailyRef.bookId, dailyRef.chapter, dailyRef.startVerse)
                }
              >
                <span>{dailyRef.label}</span>
                <IconArrowRight size={14} />
              </button>

              <div className="home-daily-tools">
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  disabled={!dailyText}
                  aria-label={`Copy ${dailyRef.label}`}
                  onClick={() => {
                    if (!dailyText) return;
                    onCopyQuote(`“${dailyText}” — ${dailyRef.label} (BSB)`, dailyRef.label);
                  }}
                >
                  <IconCopy size={13} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  aria-label="Show another passage"
                  onClick={() => setDailyIdx((idx) => (idx + 1) % DAILY_PASSAGES.length)}
                >
                  <IconShuffle size={13} />
                  <span>Another</span>
                </button>
              </div>
            </div>
          </article>
        </section>

        {/* Reading Progress & Study Ledger */}
        <section className="home-ledger" aria-label="Study overview">
          <div className="home-ledger__progress">
            <div className="home-ledger__progress-head">
              <span className="home-sublabel">Reading Progress</span>
              <span className="home-ledger__progress-val">
                {totalVisitedChapters.toLocaleString()} / {TOTAL_BIBLE_CHAPTERS.toLocaleString()}{' '}
                chapters · {booksStartedCount} / 66 books ({progressPct}%)
              </span>
            </div>
            <div
              className="home-progress-track"
              role="progressbar"
              aria-label="Chapters read"
              aria-valuenow={totalVisitedChapters}
              aria-valuemin={0}
              aria-valuemax={TOTAL_BIBLE_CHAPTERS}
            >
              <div
                className="home-progress-track__fill"
                style={{
                  width: `${Math.min(100, (totalVisitedChapters / TOTAL_BIBLE_CHAPTERS) * 100)}%`,
                }}
              />
            </div>
          </div>

          <div className="home-ledger__stats">
            {(
              [
                ['HIGHLIGHTS', 'Highlights', archive.highlights.length],
                ['NOTES', 'Notes', archive.notes.length],
                ['BOOKMARKS', 'Bookmarks', archive.bookmarks.length],
                ['HISTORY', 'Recent', archive.history.length],
              ] as Array<[ArchiveTab, string, number]>
            ).map(([tabKey, label, count]) => (
              <button
                key={tabKey}
                type="button"
                className="home-stat-cell"
                onClick={() => onOpenArchive(tabKey)}
              >
                <span className="home-stat-cell__value">{count}</span>
                <span className="home-stat-cell__label">{label}</span>
              </button>
            ))}
          </div>

          {recentStudyMarks.length > 0 && (
            <div className="home-study-marks">
              <div className="home-study-marks__head">
                <h3 className="home-sublabel">Recent Study Marks</h3>
                <button
                  type="button"
                  className="text-action"
                  onClick={() => onOpenArchive()}
                >
                  View all →
                </button>
              </div>
              <ul className="home-study-marks__list" role="list">
                {recentStudyMarks.map((mark) => (
                  <li key={mark.key}>
                    <button
                      type="button"
                      className="home-study-mark"
                      onClick={() => onOpenPassage(mark.bookId, mark.chapter, mark.verse)}
                    >
                      <span className="home-study-mark__head">
                        <span className="home-study-mark__ref">{mark.refLabel}</span>
                        <span className="home-study-mark__kind">{mark.kind}</span>
                      </span>
                      <span className="home-study-mark__preview">{mark.preview}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Complete Index of the 66 Books */}
        <section id="books-index" className="home-index" aria-labelledby="books-index-heading">
          <div className="home-index__header">
            <div>
              <h2 id="books-index-heading" className="home-index__title">
                Index of Books
              </h2>
              <p className="home-index__meta">
                66 Books · 1,189 Chapters · Select any book to choose a chapter or section
              </p>
            </div>

            <div className="home-index__controls">
              <div className="segmented-group" role="group" aria-label="Filter by testament">
                {(
                  [
                    ['ALL', 'All (66)'],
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
            <p className="home-muted-note">Loading Berean Standard Bible index…</p>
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
                      <span className="home-testament__meta">
                        {section.bookCount} books · {section.chapterCount} chapters
                      </span>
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
                                <span className="home-division__sub">{div.subtitle}</span>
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

        {/* Dedicated App Install Callout (hidden when running as installed PWA) */}
        {!pwaInstalled && (
          <section className="home-install-banner" aria-label="Install app">
            <div className="home-install-banner__copy">
              <p className="home-install-banner__title">Add to Your Device as an App</p>
              <p className="home-install-banner__desc">
                Install Berean Standard Bible on your home screen or desktop for full-screen,
                distraction-free reading anytime.
              </p>
            </div>
            <button
              type="button"
              className="editorial-btn home-install-banner__btn"
              aria-disabled={pwaInstalling ? 'true' : undefined}
              onClick={onInstallApp}
            >
              <IconInstallApp size={15} />
              <span>{pwaInstalling ? 'Installing…' : 'Install App'}</span>
            </button>
          </section>
        )}

        {/* Quiet Editorial Colophon */}
        <footer className="home-colophon">
          <div className="home-colophon__copy">
            <p className="home-colophon__primary">
              Berean Standard Bible (BSB) · Public Domain Translation
            </p>
            <p className="home-colophon__secondary">
              Study highlights, margin notes, bookmarks, and reading progress are stored privately
              on this device and can be exported anytime under Display &amp; Settings.
            </p>
          </div>
          <p className="home-colophon__shortcuts" aria-label="Keyboard shortcuts">
            <code>/</code> Search · <code>B</code> Books · <code>A</code> Archive · <code>T</code>{' '}
            Display · <code>H</code> Home
          </p>
        </footer>
      </div>
    </div>
  );
}
