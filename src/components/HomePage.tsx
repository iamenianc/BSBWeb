import { useMemo, type RefObject } from 'react';
import type {
  ArchiveTab,
  BookEntity,
  ReaderSettings,
  ReadingTheme,
  SearchScopeFilter,
  WebUserArchive,
} from '../data/models';
import { FONTS, PALETTES } from '../theme/palettes';
import type { FontChoice } from '../data/models';
import {
  IconArchive,
  IconInstallApp,
  IconType,
} from './Icons';
import { ScriptureSearchPanel } from './ScriptureSearchPanel';
import { HomeBooksIndex } from './home/HomeBooksIndex';
import { HomeReadingDesk } from './home/HomeReadingDesk';
import { buildHomeTypographyStyle } from './home/homeTypography';
import { useOfflineBootstrap } from '../hooks/useOfflineBootstrap';

/** Surfaces installed-PWA offline sync progress; renders nothing in browser tabs. */
function HomeOfflineSyncStrip() {
  const bootstrap = useOfflineBootstrap();
  if (bootstrap.status === 'syncing') {
    return (
      <p className="home-offline-sync" role="status">
        Syncing Bible for offline use… {bootstrap.done}/{bootstrap.total}
      </p>
    );
  }
  if (bootstrap.status === 'deferred') {
    return <p className="home-offline-sync">Offline sync paused while save-data mode is on.</p>;
  }
  return null;
}

interface HomePageProps {
  books: BookEntity[];
  archive: WebUserArchive;
  settings: ReaderSettings;
  loading: boolean;
  loadError: string | null;
  pwaInstalled: boolean;
  pwaInstalling: boolean;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onInstallApp: () => void;
  onRetryLoad: () => void;
  onResumeReading: () => void;
  onOpenPassage: (bookId: number, chapter: number, verse?: number) => void;
  onOpenToc: (bookId?: number) => void;
  onChangeSearchScope: (scope: SearchScopeFilter) => void;
  onOpenBookDetails: (bookId: number) => void;
  onOpenArchive: (tab?: ArchiveTab) => void;
  onOpenSettings: () => void;
  onCopyQuote: (text: string, label: string) => void;
  activeThemeKey: ReadingTheme;
  onSelectTheme: (theme: ReadingTheme, font: FontChoice) => void;
}

const QUICK_THEMES: Array<{ key: ReadingTheme; font: FontChoice; label: string }> = [
  { key: 'WARM_CREAM', font: 'LITERATA', label: 'Light' },
  { key: 'DARK_BLUE', font: 'GEOMETRIC_SANS', label: 'Dark' },
  { key: 'TERMINAL_GREEN', font: 'TERMINAL_MONO', label: 'Retro Terminal' },
];

export function HomePage({
  books,
  archive,
  settings,
  loading,
  loadError,
  pwaInstalled,
  pwaInstalling,
  searchInputRef,
  onInstallApp,
  onRetryLoad,
  onResumeReading,
  onOpenPassage,
  onOpenToc,
  onChangeSearchScope,
  onOpenBookDetails,
  onOpenArchive,
  onOpenSettings,
  onCopyQuote,
  activeThemeKey,
  onSelectTheme,
}: HomePageProps) {
  const lastRead = settings.lastRead;

  const hasReadingHistory =
    archive.history.length > 0 ||
    Object.values(archive.visitedChaptersByBook).some((chs) => chs.length > 0) ||
    lastRead.bookId !== 1 ||
    lastRead.chapterNumber !== 1 ||
    (lastRead.verseNumber ?? 1) > 1 ||
    (lastRead.spreadIndex ?? 0) > 0 ||
    (lastRead.scrollRatio ?? 0) > 0;

  const studyItemsCount =
    archive.highlights.length + archive.notes.length + archive.bookmarks.length;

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
        preview:
          bm.label !== `${bm.bookName} ${bm.chapterNumber}:${bm.verseNumber}`
            ? bm.label
            : 'Saved verse bookmark',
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

  const homeTypographyStyle = useMemo(
    () => buildHomeTypographyStyle(settings.fontSizeSp, settings.lineHeightMultiplier),
    [settings.fontSizeSp, settings.lineHeightMultiplier],
  );

  return (
    <div className="home-page" style={homeTypographyStyle}>
      <div className="home-sheet">
        {/* Top Utility Masthead */}
        <header className="home-topbar">
          <div className="home-brand">
            <h1 id="home-heading" className="home-brand__label" tabIndex={-1}>
              The Student’s Bible Web App
            </h1>
            <p className="home-brand__tagline">For serious students of the scriptures</p>
          </div>

          <nav className="home-topbar__nav" aria-label="Utility">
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
                title="Add Student's Bible to your device as an app"
              >
                <IconInstallApp size={14} />
                <span>{pwaInstalling ? 'Installing…' : 'Install App'}</span>
              </button>
            )}
          </nav>
        </header>

        {/* Quick Theme Cards */}
        <section className="home-themes" aria-label="Quick themes">
          <div className="home-themes__grid">
            {QUICK_THEMES.map((t) => {
              const cardPalette = PALETTES[t.key];
              const isActive = activeThemeKey === t.key && settings.fontChoice === t.font;
              return (
                <button
                  key={t.key}
                  type="button"
                  className={`home-theme-card ${isActive ? 'is-active' : ''}`}
                  aria-pressed={isActive}
                  title={`Switch to the ${cardPalette.label} theme with ${FONTS[t.font].label}`}
                  onClick={() => onSelectTheme(t.key, t.font)}
                >
                  <span
                    className="home-theme-card__preview"
                    style={{ background: cardPalette.paper, borderColor: cardPalette.hairline }}
                    aria-hidden="true"
                  >
                    <span
                      className="home-theme-card__line home-theme-card__line--accent"
                      style={{ background: cardPalette.accent }}
                    />
                    <span
                      className="home-theme-card__line"
                      style={{ background: cardPalette.ink }}
                    />
                    <span
                      className="home-theme-card__line"
                      style={{ background: cardPalette.inkSecondary }}
                    />
                    <span
                      className="home-theme-card__line home-theme-card__line--short"
                      style={{ background: cardPalette.goldLeaf }}
                    />
                  </span>
                  <span
                    className="home-theme-card__label"
                    style={{ fontFamily: FONTS[t.font].cssFamily }}
                  >
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Dedicated Scripture Search Band */}
        <search className="home-search-band" aria-label="Search Scripture">
          <ScriptureSearchPanel
            active
            variant="inline"
            inputRef={searchInputRef}
            currentBookId={lastRead.bookId ?? 1}
            scope={settings.searchScope}
            onChangeScope={onChangeSearchScope}
            onOpenResult={(bookId, chapter, verse) => onOpenPassage(bookId, chapter, verse)}
            onOpenBookDetails={onOpenBookDetails}
          />
        </search>

        {/* Editorial Reading Desk */}
        <HomeReadingDesk
          archive={archive}
          settings={settings}
          hasReadingHistory={hasReadingHistory}
          onResumeReading={onResumeReading}
          onOpenPassage={onOpenPassage}
          onCopyQuote={onCopyQuote}
        />

        {/* Study Ledger */}
        {recentStudyMarks.length > 0 && (
          <section className="home-ledger" aria-label="Study overview">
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
          </section>
        )}

        {/* Complete Index of the 66 Books */}
        <HomeBooksIndex
          books={books}
          visitedChaptersByBook={archive.visitedChaptersByBook}
          lastRead={lastRead}
          hasReadingHistory={hasReadingHistory}
          loading={loading}
          loadError={loadError}
          onRetryLoad={onRetryLoad}
          onOpenPassage={onOpenPassage}
          onOpenToc={onOpenToc}
        />

        <HomeOfflineSyncStrip />

        {/* Quiet Editorial Colophon */}
        <footer className="home-colophon">
          <div className="home-colophon__copy">
            <p className="home-colophon__primary">Student’s Bible</p>
            <p className="home-colophon__primary">Berean Standard Bible (BSB) · Public Domain</p>
            <p className="home-colophon__secondary">
              Scripture text is quoted verbatim from the{' '}
              <a className="home-colophon__link" href="https://bereanbible.com">
                Holy Bible, Berean Standard Bible (BSB)
              </a>
              , a translation produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com,
              and the Berean Bible Translation Committee and dedicated to the public domain. It is
              not our translation; we reproduce the published text as-is.
            </p>
            <p className="home-colophon__secondary">
              We called this application the Student’s Bible because a disciple (<em>mathētēs</em>)
              is a lifelong student of Scripture—inspired by the Bereans in Acts 17 who were careful
              students of the Scriptures. It is made to be free, ad-free, and distraction-free for
              anyone studying the text, with offline support.
            </p>
            <p className="home-colophon__secondary">
              AI was used to assist in the development of this app and in writing the short section
              summaries and cross-reference summaries shown in the reader. Those summaries are
              AI-generated study aids and are not part of the Berean Standard Bible text; the
              Scripture itself is reproduced verbatim.
            </p>
            <p className="home-colophon__secondary">
              Installed on a device, the app downloads the whole Bible — about five megabytes — so
              Scripture, notes, and marks stay available with no connection; in a browser tab it
              reads online.
            </p>
            <p className="home-colophon__secondary">
              Any feedback or suggestions can be sent to{' '}
              <a className="home-colophon__link" href="mailto:info@studentsbible.com">
                info@studentsbible.com
              </a>
              .
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
