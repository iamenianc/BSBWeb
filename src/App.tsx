import { useCallback, useEffect, useRef, useState } from 'react';
import { HomePage } from './components/HomePage';
import { type ReaderNavHandle, ScrollReader } from './components/ScrollReader';
import {
  ArchiveDialog,
  BooksDialog,
  DisplaySettingsDialog,
  InstallAppDialog,
  SearchDialog,
} from './components/dialogs';
import { ReaderTopBar } from './components/reader/ReaderTopBar';
import { bibleRepo } from './data/bibleRepository';
import {
  MAX_FONT_SIZE_SP,
  MIN_FONT_SIZE_SP,
  themePresetOverrides,
  type ActiveTextSelection,
  type ArchiveTab,
  type FontChoice,
  type ReadingTheme,
} from './data/models';
import { useUserArchive } from './data/userStore';
import { TOC_BOOK_ID } from './data/tocBook';
import { useAppKeyboardShortcuts } from './hooks/useAppKeyboardShortcuts';
import { useBibleNavigation } from './hooks/useBibleNavigation';
import { type UndoAction, useReaderAnnotations } from './hooks/useReaderAnnotations';
import { FONTS, PALETTES, applyPaletteToDocument } from './theme/palettes';
import { ThreeStage, type ThreeStageHandle } from './three/ThreeStage';
import { startBuildFreshnessMonitor } from './utils/buildFreshness';
import { usePwaInstall } from './utils/usePwaInstall';
import { useViewportFlags } from './utils/viewport';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const {
    archive,
    updateSettings,
    recordVisit,
    pushJumpHistory,
    clearJumpHistory,
    updateReadingPosition,
    upsertHighlight,
    removeHighlight,
    restoreHighlight,
    saveNote,
    removeNote,
    restoreNote,
    toggleBookmark,
    removeBookmark,
    restoreBookmark,
    exportJson,
    importJson,
    exportMarkdown,
  } = useUserArchive();

  const settings = archive.settings;
  const stageRef = useRef<ThreeStageHandle | null>(null);
  const readerNavRef = useRef<ReaderNavHandle | null>(null);
  const homeSearchInputRef = useRef<HTMLInputElement | null>(null);

  // System dark mode tracking (with change listener per Modern Web Guidance)
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const effectiveTheme = settings.followSystemTheme
    ? systemDark
      ? settings.preferredDarkTheme
      : settings.preferredLightTheme
    : settings.theme;
  const palette = PALETTES[effectiveTheme] ?? PALETTES.WARM_CREAM;
  const font = FONTS[settings.fontChoice] ?? FONTS.GEOMETRIC_SANS;

  useEffect(() => {
    applyPaletteToDocument(palette, font);
  }, [palette, font]);

  // Native dialogs & chrome state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerInitialBookId, setPickerInitialBookId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState<string | undefined>(undefined);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);

  // Selection, toast & build freshness state
  const [activeSelection, setActiveSelection] = useState<ActiveTextSelection | null>(null);
  const activeSelectionRef = useRef<ActiveTextSelection | null>(null);
  activeSelectionRef.current = activeSelection;
  const [toast, setToast] = useState<string | null>(null);
  const [pendingUndo, setPendingUndo] = useState<UndoAction | null>(null);
  const [toastPaused, setToastPaused] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<{ apply: () => void } | null>(null);

  const canAutoReloadRef = useRef(true);
  canAutoReloadRef.current =
    !pickerOpen &&
    !searchOpen &&
    !archiveOpen &&
    !settingsOpen &&
    !installGuideOpen &&
    !activeSelection;

  const pwaInstall = usePwaInstall(() => {
    setInstallGuideOpen(false);
    setToast('Bible added to your device');
  });

  const handleInstallApp = useCallback(() => {
    if (pwaInstall.installing) return;
    void pwaInstall.promptInstall().then((outcome) => {
      if (outcome === 'installed') {
        setToast("Student's Bible added to your device");
      } else if (outcome === 'dismissed') {
        setToast('App installation canceled');
      } else {
        setInstallGuideOpen(true);
      }
    });
  }, [pwaInstall]);

  useEffect(() => {
    return startBuildFreshnessMonitor({
      canAutoReload: () => canAutoReloadRef.current,
      onUpdateAvailable: (_buildId, apply) => {
        setPendingUpdate({ apply });
      },
    });
  }, []);

  const { isPhoneLandscape } = useViewportFlags();
  const [chromeRevealed, setChromeRevealed] = useState<boolean>(false);
  const chromeDismissedAtRef = useRef<number>(0);

  // Prevent browser edge-swipe back/forward navigation (e.g. iOS Safari left/right edge swipe)
  useEffect(() => {
    const EDGE_ZONE_PX = 32;
    const onEdgeTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (!touch) return;
      const x = touch.clientX;
      if (x > EDGE_ZONE_PX && x < window.innerWidth - EDGE_ZONE_PX) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, select, [role="slider"]')) return;
      e.preventDefault();
    };
    window.addEventListener('touchstart', onEdgeTouchStart, { passive: false });
    return () => window.removeEventListener('touchstart', onEdgeTouchStart);
  }, []);

  // Auto-hide revealed nav/command bars when clicking or touching outside them
  useEffect(() => {
    if (!chromeRevealed) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.top-bar, .reader-bottom-dock, dialog')) {
        return;
      }
      chromeDismissedAtRef.current = performance.now();
      setChromeRevealed(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [chromeRevealed]);

  const handleRevealChrome = useCallback(() => {
    if (performance.now() - chromeDismissedAtRef.current < 400) return;
    setChromeRevealed(true);
  }, []);

  // Hide nav/command bars when any modal dialog opens
  useEffect(() => {
    if (pickerOpen || searchOpen || archiveOpen || settingsOpen) {
      setChromeRevealed(false);
    }
  }, [pickerOpen, searchOpen, archiveOpen, settingsOpen]);

  useEffect(() => {
    if ((!toast && !pendingUndo) || toastPaused) return;
    const t = window.setTimeout(() => {
      setToast(null);
      setPendingUndo(null);
    }, 3600);
    return () => window.clearTimeout(t);
  }, [toast, pendingUndo, toastPaused]);

  const handleStepFontSize = useCallback(
    (nextSize: number, _silent = false) => {
      const clamped = Math.max(MIN_FONT_SIZE_SP, Math.min(MAX_FONT_SIZE_SP, Math.round(nextSize)));
      updateSettings((s) => (s.fontSizeSp === clamped ? s : { ...s, fontSizeSp: clamped }));
    },
    [updateSettings],
  );

  /** Quick theme presets: an existing palette + font pairing applied together. */
  const handleSelectThemePreset = useCallback(
    (themeKey: ReadingTheme, fontChoice: FontChoice) => {
      const isDark = PALETTES[themeKey]?.isDark ?? false;
      updateSettings((s) => ({
        ...s,
        theme: themeKey,
        fontChoice,
        followSystemTheme: false,
        preferredLightTheme: isDark ? s.preferredLightTheme : themeKey,
        preferredDarkTheme: isDark ? themeKey : s.preferredDarkTheme,
        ...themePresetOverrides(themeKey),
      }));
    },
    [updateSettings],
  );

  const handleDismissTransientUi = useCallback((opts?: { closePicker?: boolean }) => {
    setActiveSelection(null);
    setHistoryMenuOpen(false);
    setChromeRevealed(false);
    if (opts?.closePicker) {
      setPickerOpen(false);
    }
  }, []);

  const nav = useBibleNavigation({
    settings,
    stageRef,
    activeSelectionRef,
    onDismissTransientUi: handleDismissTransientUi,
    onToast: setToast,
    pushJumpHistory,
    recordVisit,
    updateReadingPosition,
  });

  const annotations = useReaderAnnotations({
    archive,
    bookContent: nav.bookContent,
    bookContentRef: nav.bookContentRef,
    loadedBooksRef: nav.loadedBooksRef,
    activeSelection,
    activeSelectionRef,
    setActiveSelection,
    updateSettings,
    upsertHighlight,
    removeHighlight,
    saveNote,
    toggleBookmark,
    onToast: setToast,
    onPendingUndo: setPendingUndo,
  });

  const handleOpenSearchShortcut = useCallback(() => {
    setPickerOpen(false);
    setArchiveOpen(false);
    setSettingsOpen(false);
    setInstallGuideOpen(false);
    if (nav.activeView === 'HOME') {
      homeSearchInputRef.current?.focus();
      return;
    }
    setSearchInitialQuery(undefined);
    setSearchOpen(true);
  }, [nav.activeView]);

  const handleOpenSearchFromKey = useCallback(() => {
    if (nav.activeView === 'HOME') {
      homeSearchInputRef.current?.focus();
      return;
    }
    setSearchInitialQuery(undefined);
    setSearchOpen(true);
  }, [nav.activeView]);

  const handleOpenBooks = useCallback(() => {
    setPickerInitialBookId(null);
    setPickerOpen(true);
  }, []);

  const handleToggleReadingMode = useCallback(() => {
    updateSettings((s) => ({
      ...s,
      readingMode: s.readingMode === 'PAGINATED' ? 'SCROLL' : 'PAGINATED',
    }));
  }, [updateSettings]);

  const handleOpenHome = useCallback(() => nav.openHome(true), [nav]);

  useAppKeyboardShortcuts({
    activeView: nav.activeView,
    anyDialogOpen: pickerOpen || searchOpen || archiveOpen || settingsOpen || installGuideOpen,
    activeSelection,
    historyMenuOpen,
    chromeRevealed,
    readingMode: settings.readingMode,
    fontSizeSp: settings.fontSizeSp,
    readerNavRef,
    onOpenSearchShortcut: handleOpenSearchShortcut,
    onOpenSearchFromKey: handleOpenSearchFromKey,
    onOpenBooks: handleOpenBooks,
    onOpenSettings: useCallback(() => setSettingsOpen(true), []),
    onOpenArchive: useCallback(() => setArchiveOpen(true), []),
    onDismissSelection: annotations.handleClearSelection,
    onDismissHistoryMenu: useCallback(() => setHistoryMenuOpen(false), []),
    onDismissChrome: useCallback(() => setChromeRevealed(false), []),
    onOpenHome: handleOpenHome,
    onToggleReadingMode: handleToggleReadingMode,
    onStepChapter: nav.stepChapter,
    onStepFontSize: handleStepFontSize,
  });

  const handlePageTurnAnimation = useCallback(
    (dir: 1 | -1) => stageRef.current?.triggerPageSweep(dir),
    [],
  );

  const handleOpenArchiveFromHome = useCallback(
    (tab?: ArchiveTab) => {
      if (tab) {
        updateSettings((s) => ({ ...s, archiveTab: tab }));
      }
      setArchiveOpen(true);
    },
    [updateSettings],
  );

  const handleCopyQuote = useCallback((text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setToast(`Copied ${label}`);
  }, []);

  return (
    <div
      className={`app-shell${chromeRevealed && nav.activeView === 'READER' ? ' app-shell--chrome-revealed' : ''}${isPhoneLandscape ? ' app-shell--phone-landscape' : ''}`}
    >
      {/* Ambient 2D Canvas Backdrop Stage */}
      <ThreeStage
        palette={palette}
        animationsEnabled={settings.pageTurnAnimations}
        stageRef={stageRef}
      />

      <a href="#main-content" className="skip-link visually-hidden">
        Skip to content
      </a>

      {/* Minimal Architectural Header (Reader Mode) */}
      {nav.activeView === 'READER' && (
        <ReaderTopBar
          bookContent={nav.bookContent}
          currentChapter={nav.currentChapter}
          jumpHistory={archive.jumpHistory}
          historyMenuOpen={historyMenuOpen}
          readingMode={nav.bookContent?.book.id === TOC_BOOK_ID ? 'SCROLL' : settings.readingMode}
          modeLocked={nav.bookContent?.book.id === TOC_BOOK_ID}
          onSetHistoryMenuOpen={setHistoryMenuOpen}
          onClearJumpHistory={clearJumpHistory}
          onNavigateJumpHistory={(pt) =>
            void nav.navigateTo(pt.bookId, pt.chapterNumber, pt.verseNumber, true)
          }
          onOpenHome={handleOpenHome}
          onOpenBooks={handleOpenBooks}
          onChangeReadingMode={(mode) => updateSettings((s) => ({ ...s, readingMode: mode }))}
          onOpenSearch={handleOpenSearchFromKey}
          onOpenArchive={() => setArchiveOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Main Workspace: Home/Index or Crisp Editorial Reader */}
      <main id="main-content" className="stage-main" tabIndex={-1}>
        {nav.activeView === 'HOME' ? (
          <HomePage
            books={nav.books}
            archive={archive}
            settings={settings}
            loading={nav.loading}
            loadError={nav.loadError}
            pwaInstalled={pwaInstall.isInstalled}
            pwaInstalling={pwaInstall.installing}
            searchInputRef={homeSearchInputRef}
            onInstallApp={handleInstallApp}
            onRetryLoad={nav.retryStartup}
            onResumeReading={nav.handleResumeReading}
            onOpenPassage={(bId, ch, v) => void nav.navigateTo(bId, ch, v, true, 'start', 0, true)}
            onOpenToc={(bId) => void nav.handleOpenToc(bId)}
            onChangeSearchScope={(scope) => updateSettings((s) => ({ ...s, searchScope: scope }))}
            onOpenBookDetails={(bId) => {
              setPickerInitialBookId(bId);
              setPickerOpen(true);
            }}
            onOpenArchive={handleOpenArchiveFromHome}
            onOpenSettings={() => setSettingsOpen(true)}
            onCopyQuote={handleCopyQuote}
            activeThemeKey={effectiveTheme}
            onSelectTheme={handleSelectThemePreset}
          />
        ) : (
          <>
            {nav.loading && <div className="loading-banner">Opening Student’s Bible…</div>}

            {!nav.loading && nav.loadError && !nav.bookContent && (
              <div className="loading-banner" role="alert">
                <div style={{ textAlign: 'center', maxWidth: 420, padding: '0 20px' }}>
                  <p style={{ margin: '0 0 12px', textTransform: 'none', letterSpacing: '0.02em' }}>
                    Could not open Student’s Bible.
                  </p>
                  <p
                    style={{
                      margin: '0 0 16px',
                      fontSize: 12,
                      opacity: 0.75,
                      textTransform: 'none',
                      letterSpacing: 'normal',
                    }}
                  >
                    {nav.loadError}
                  </p>
                  <button
                    type="button"
                    className="editorial-btn editorial-btn--primary"
                    onClick={nav.retryStartup}
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}

            {!nav.loading && nav.bookContent && (
              <ScrollReader
                books={nav.books}
                bookContent={nav.bookContent}
                loadedBooks={nav.loadedBooks}
                chapterNumber={nav.currentChapter}
                targetVerse={nav.targetVerse}
                targetTocBookId={nav.targetTocBookId}
                arrivalFlash={nav.arrivalFlash}
                scrollNonce={nav.scrollNonce}
                landingEdge={nav.landingEdge}
                chapterEnterDir={nav.chapterEnterDir}
                chapterAnimNonce={nav.chapterAnimNonce}
                hasPrevChapter={nav.hasPrevChapter}
                hasNextChapter={nav.hasNextChapter}
                hasPrevBook={nav.hasPrevBook}
                hasNextBook={nav.hasNextBook}
                omittedNotice={nav.omittedNotice}
                initialPageIndex={settings.lastRead.spreadIndex ?? 0}
                initialScrollRatio={settings.lastRead.scrollRatio ?? 0}
                settings={settings}
                palette={palette}
                archive={archive}
                activeSelection={activeSelection}
                navRef={readerNavRef}
                onClearOmittedNotice={nav.handleClearOmittedNotice}
                onSelectVerseWord={annotations.handleSelectVerseWord}
                onSelectVerse={annotations.handleSelectVerse}
                onSelectWholeVerse={annotations.handleSelectWholeVerse}
                onSelectWordRange={annotations.handleSelectWordRange}
                onRevealChrome={handleRevealChrome}
                onClearSelection={annotations.handleClearSelection}
                onApplyHighlight={annotations.handleApplyHighlight}
                onRemoveHighlight={annotations.handleRemoveHighlightFromReader}
                onSaveNote={annotations.handleSaveNoteFromSelection}
                onSaveNoteForVerse={annotations.handleSaveNoteForVerse}
                onToggleBookmark={annotations.handleToggleBookmarkFromSelection}
                onCopySelection={annotations.handleCopySelection}
                onUpdateCopyFormat={annotations.handleUpdateCopyFormat}
                onPrevChapter={nav.handlePrevChapter}
                onNextChapter={nav.handleNextChapter}
                onPrevBook={nav.handlePrevBook}
                onNextBook={nav.handleNextBook}
                onEnsureNextBook={nav.ensureNextBook}
                onEnsurePrevBook={nav.ensurePrevBook}
                onActiveScrollChapter={nav.handleActiveScrollChapter}
                onScrubToPassage={nav.handleScrubToPassage}
                onJumpTo={nav.handleJumpTo}
                onPersistPosition={nav.handlePersistPosition}
                onPageTurnAnimation={handlePageTurnAnimation}
                onStepFontSize={handleStepFontSize}
                onOpenBooks={() => {
                  setPickerInitialBookId(null);
                  setPickerOpen(true);
                }}
                onOpenSettings={() => setSettingsOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Native <dialog> Modals */}
      <BooksDialog
        open={pickerOpen}
        books={nav.books}
        currentBookId={nav.bookContent?.book.id ?? 1}
        currentChapter={nav.currentChapter}
        initialBookId={pickerInitialBookId}
        visitedChaptersByBook={archive.visitedChaptersByBook}
        onSelectPassage={(bId, ch, v) => nav.navigateTo(bId, ch, v, true)}
        onOpenToc={(bId) => void nav.handleOpenToc(bId)}
        onQuickJump={async (q) => {
          try {
            const parsed = await bibleRepo.parseReference(q);
            if (parsed) {
              void nav.navigateTo(parsed.book.id, parsed.chapter, parsed.verse, true);
            } else {
              setToast(`Could not parse reference “${q}”`);
            }
          } catch {
            setToast(`Could not parse reference “${q}”`);
          }
        }}
        onClose={() => {
          setPickerOpen(false);
          setPickerInitialBookId(null);
        }}
      />

      <SearchDialog
        open={searchOpen}
        initialQuery={searchInitialQuery}
        currentBookId={nav.bookContent?.book.id ?? settings.lastRead.bookId ?? 1}
        scope={settings.searchScope}
        onChangeScope={(scope) => updateSettings((s) => ({ ...s, searchScope: scope }))}
        onOpenResult={(bId, ch, v) => nav.navigateTo(bId, ch, v, true)}
        onOpenBookDetails={(bId) => {
          setSearchOpen(false);
          setPickerInitialBookId(bId);
          setPickerOpen(true);
        }}
        onClose={() => {
          setSearchOpen(false);
          setSearchInitialQuery(undefined);
        }}
      />

      <ArchiveDialog
        open={archiveOpen}
        archive={archive}
        tab={settings.archiveTab}
        onChangeTab={(tab) => updateSettings((s) => ({ ...s, archiveTab: tab }))}
        onJumpTo={(bId, ch, v) => nav.navigateTo(bId, ch, v, true)}
        onRemoveHighlight={(id) => {
          const removed = removeHighlight(id);
          if (removed) setPendingUndo({ kind: 'highlight', label: 'Removed highlight', item: removed });
        }}
        onRemoveNote={(vid) => {
          const removed = removeNote(vid);
          if (removed) setPendingUndo({ kind: 'note', label: 'Removed margin note', item: removed });
        }}
        onRemoveBookmark={(vid) => {
          const removed = removeBookmark(vid);
          if (removed) setPendingUndo({ kind: 'bookmark', label: 'Removed bookmark', item: removed });
        }}
        onClose={() => setArchiveOpen(false)}
      />

      <DisplaySettingsDialog
        open={settingsOpen}
        settings={settings}
        onUpdate={updateSettings}
        onExportJson={() => {
          downloadTextFile('students-bible-archive.json', exportJson(), 'application/json');
          setToast('Exported JSON study archive');
        }}
        onExportMarkdown={() => {
          downloadTextFile('students-bible-notes.md', exportMarkdown(), 'text/markdown');
          setToast('Exported Markdown study archive');
        }}
        onImportJson={(raw) => {
          const ok = importJson(raw);
          setToast(ok ? 'Restored study archive' : 'Invalid backup JSON file');
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <InstallAppDialog
        open={installGuideOpen}
        platformHint={pwaInstall.platformHint}
        onClose={() => setInstallGuideOpen(false)}
      />

      {/* Persistent Return Bar after Cross-Reference Jump */}
      {nav.activeView === 'READER' && nav.xrefReturnOrigin && (
        <div className="xref-return-bar" role="region" aria-label="Return to previous passage">
          <button
            type="button"
            className="xref-return-bar__btn"
            onClick={() => {
              const origin = nav.xrefReturnOrigin;
              if (!origin) return;
              nav.setXrefReturnOrigin(null);
              void nav.navigateTo(origin.bookId, origin.chapterNumber, origin.verseNumber, false);
            }}
          >
            <span className="xref-return-bar__arrow" aria-hidden="true">
              ←
            </span>
            <span>Back to {nav.xrefReturnOrigin.label}</span>
          </button>
          <button
            type="button"
            className="xref-return-bar__close"
            aria-label="Dismiss return bar"
            title="Dismiss"
            onClick={() => nav.setXrefReturnOrigin(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* Toast, Undo & Build Update Notification */}
      {(pendingUndo || toast || pendingUpdate) && (
        <div
          className="toast-bar"
          role="status"
          aria-live="polite"
          onMouseEnter={() => setToastPaused(true)}
          onMouseLeave={() => setToastPaused(false)}
          onFocus={() => setToastPaused(true)}
          onBlur={() => setToastPaused(false)}
        >
          <span>
            {pendingUndo
              ? pendingUndo.label
              : toast
                ? toast
                : 'New version available'}
          </span>
          {pendingUndo ? (
            <button
              type="button"
              className="toast-bar__undo"
              onClick={() => {
                if (pendingUndo.kind === 'highlight') restoreHighlight(pendingUndo.item);
                else if (pendingUndo.kind === 'note') restoreNote(pendingUndo.item);
                else restoreBookmark(pendingUndo.item);
                setPendingUndo(null);
              }}
            >
              Undo
            </button>
          ) : (
            !toast &&
            pendingUpdate && (
              <button
                type="button"
                className="toast-bar__undo"
                onClick={() => pendingUpdate.apply()}
              >
                Refresh
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
