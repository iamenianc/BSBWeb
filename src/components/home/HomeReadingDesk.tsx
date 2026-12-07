import { useEffect, useMemo, useState } from 'react';
import { bibleRepo } from '../../data/bibleRepository';
import {
  DAILY_PASSAGES,
  QUICK_START_PASSAGES,
  getDayOfYearIndex,
} from '../../data/homePassages';
import type { ReaderSettings, WebUserArchive } from '../../data/models';
import { IconArrowRight, IconBooks, IconCopy, IconShuffle } from '../Icons';

interface HomeReadingDeskProps {
  archive: WebUserArchive;
  settings: ReaderSettings;
  hasReadingHistory: boolean;
  onResumeReading: () => void;
  onOpenPassage: (bookId: number, chapter: number, verse?: number) => void;
  onCopyQuote: (text: string, label: string) => void;
}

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

export function HomeReadingDesk({
  archive,
  settings,
  hasReadingHistory,
  onResumeReading,
  onOpenPassage,
  onCopyQuote,
}: HomeReadingDeskProps) {
  const [dailyIdx, setDailyIdx] = useState<number>(() => getDayOfYearIndex());
  const [dailyText, setDailyText] = useState<string | null>(null);
  const [dailyLoading, setDailyLoading] = useState(true);

  const [resumeExcerpt, setResumeExcerpt] = useState<string | null>(null);
  const [recentSnippets, setRecentSnippets] = useState<Record<string, string>>({});

  const lastRead = settings.lastRead;
  const todayLabel = useMemo(() => formatTodayLabel(), []);
  const dailyRef = DAILY_PASSAGES[dailyIdx] ?? DAILY_PASSAGES[0]!;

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
      if (list.length >= 7) break;
    }
    return list;
  }, [archive.history, hasReadingHistory, lastRead.bookId, lastRead.chapterNumber]);

  useEffect(() => {
    if (recentChapters.length === 0) {
      setRecentSnippets({});
      return;
    }
    let cancelled = false;
    Promise.all(
      recentChapters.map(async (item) => {
        const key = `${item.bookId}:${item.chapterNumber}:${item.verseNumber}`;
        try {
          const content = await bibleRepo.getBookContent(item.bookId);
          const maxV = content.maxVerseForChapter(item.chapterNumber);
          const startV = Math.min(Math.max(1, item.verseNumber || 1), maxV);
          const text = cleanVerseText(content.verseText(item.chapterNumber, startV));
          return [key, text] as const;
        } catch {
          return [key, ''] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [k, v] of entries) {
        if (v) next[k] = v;
      }
      setRecentSnippets(next);
    });
    return () => {
      cancelled = true;
    };
  }, [recentChapters]);

  return (
    <section className="home-desk" aria-label="Reading desk">
      {/* Top Panel: Passage for Today */}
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
            onClick={() => onOpenPassage(dailyRef.bookId, dailyRef.chapter, dailyRef.startVerse)}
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

      {/* Bottom Panel: Resume or Begin Reading */}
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
            onClick={() => (hasReadingHistory ? onResumeReading() : onOpenPassage(1, 1, 1))}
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
              <ul className="home-quick-links home-quick-links--recent" role="list">
                {recentChapters.map((item) => {
                  const snippetKey = `${item.bookId}:${item.chapterNumber}:${item.verseNumber}`;
                  const snippet = recentSnippets[snippetKey];
                  return (
                    <li key={`${item.bookId}:${item.chapterNumber}`}>
                      <button
                        type="button"
                        className="home-quick-link home-quick-link--recent"
                        onClick={() =>
                          onOpenPassage(item.bookId, item.chapterNumber, item.verseNumber)
                        }
                      >
                        <span className="home-quick-link__ref">
                          {item.bookName} {item.chapterNumber}
                          {item.verseNumber > 1 ? `:${item.verseNumber}` : ''}
                        </span>
                        {snippet && <span className="home-quick-link__snippet">{snippet}</span>}
                      </button>
                    </li>
                  );
                })}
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
    </section>
  );
}
