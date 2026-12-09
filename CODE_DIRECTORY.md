# BSBWeb — Code Directory & Feature Summary

> Static, zero-backend Berean Standard Bible (BSB) web reader built with **React 19, TypeScript, and Vite 6**.

## Page 1 — Code Directory

### Root & Configuration
| Path | Purpose |
| --- | --- |
| `index.html` | App shell, PWA manifest & font links, and `<!-- BSB_PREHYDRATE_THEME -->` placeholder injected at dev/build time. |
| `package.json` | Dependencies (`react`, `react-dom`) and scripts (`dev`, `build` via `tsc -b && vite build`, `preview`). |
| `vite.config.ts` | Vite config (`base: './'`), `bsbPreHydrationThemePlugin` (auto-generates inline theme script from `PALETTES` + `ARCHIVE_STORAGE_KEY`), and `bsbBuildFreshnessPlugin` (`dist/version.json` + `__APP_BUILD_ID__`). |
| `tsconfig.json` | TypeScript compiler configuration. |
| `README.md` | Project overview, local dev/build commands, and deployment workflow docs. |
| `AGENTS.md` | Coding-agent guide, repo conventions, and invariants. |
| `.github/workflows/deploy.yml` | Production deploy to Lightsail/Caddy (`bible.mybuggy.dev`) via AWS OIDC + `rsync` + `version.json` check. |
| `.github/workflows/deploy-web.yml` | Mirror deploy to GitHub Pages (`iamenianc.github.io/BSBWeb/`). |

### Application Source (`src/`)
| Path | Purpose |
| --- | --- |
| `src/main.tsx` | React root mount wrapped in `StrictMode` and `ErrorBoundary`. |
| `src/App.tsx` | Top-level orchestrator: Home/Reader view routing, URL hash sync (`#BOOK/CH/V`), navigation & jump history, keyboard shortcuts, word selection/highlight/note/bookmark actions, chrome auto-hide, toasts/undo, and build freshness monitor. |
| `src/styles.css` | CSS entry point importing `src/styles/{base,home,reader,dialogs,overlays}.css` in cascade order. |
| `src/vite-env.d.ts` | Vite client types and `__APP_BUILD_ID__` global declaration. |

#### Components (`src/components/`)
| Path | Purpose |
| --- | --- |
| `HomePage.tsx` | Editorial Home / Index landing page shell: top utility masthead, quick theme preset cards (palette + font pairings), recent study marks ledger, and colophon composing `home/HomeReadingDesk.tsx` and `home/HomeBooksIndex.tsx`. |
| `home/HomeReadingDesk.tsx` | Daily rotating Scripture passage panel and Continue/Begin Reading desk with live BSB excerpts and recent-chapter snippets. |
| `home/HomeBooksIndex.tsx` | Complete 66-book index (by literary division or compact canon, OT/NT filter) with inline chapter & section drawers. |
| `home/homeTypography.ts` | Pure helper computing balanced Home page UI and Scripture scale CSS custom properties (`--bsb-home-scale`, `--bsb-home-reading-scale`, `--bsb-home-reading-line-height`) from `fontSizeSp` and `lineHeightMultiplier`. |
| `ScrollReader.tsx` | Core reader workspace shell composing paginated (`usePaginatedReader.ts`, `pageTurnAnimation.ts`), scroll (`useScrollModeReader.ts`), overlays (`useReaderOverlays.ts`), press-and-hold (`usePressAndHoldVerse.ts`), and apparatus helpers (`readerApparatus.ts`). |
| `ChapterBlocks.tsx` | Memoized `ChapterSection` renderer for USFM-style blocks, delegating caret tap resolution to `reader/segmentTap.ts`, styled inline run rendering to `reader/blockRuns.tsx`, and margin notes to `reader/InlineMarginNoteCard.tsx`. |
| `reader/ReaderTopBar.tsx` | Reader-mode top navigation bar with Home, Books & Chapters trigger, Jump History dropdown, Pages/Scroll mode toggle, Search, Archive, and Typography controls. |
| `reader/ReaderBottomDock.tsx` | Bottom reading dock with live verse span, paginated folio pager, and 1,189-chapter scrubber. |
| `reader/SelectionToolbar.tsx` | Floating annotation bar: highlight pigment swatches, style selector, margin-note editor, bookmark toggle, and copy-format menu. |
| `reader/ReferenceSheet.tsx` | Floating Notes & References card: omitted-verse manuscript banner, clickable footnote links, and cross-reference previews. |
| `reader/VersePeekBar.tsx` | Quick verse-action strip on verse number tap. |
| `reader/SectionSummaryBar.tsx` | Floating editorial section-summary card triggered from clickable section headings. |
| `reader/BibleFrontMatterToc.tsx` | Table of Contents rendered as the discrete TOC book's content (never as Genesis front matter). |
| `src/data/tocBook.ts` | The TOC as a discrete book: `TOC_BOOK_ID`/`TOC_BOOK` entity and empty `BookContent` builder used by navigation and reader gating. |
| `reader/pageTurnAnimation.ts` | 14-strip curved paper page-turn Web Animations API engine for single- and two-column paginated spreads. |
| `reader/usePaginatedReader.ts` | Paginated layout measurement, binary-search verse span tracking, landing resolution, and wheel/swipe/pinch gestures. |
| `reader/useScrollModeReader.ts` | Continuous scroll positioning, target-verse convergence, reflow/prepend anchor preservation, and wheel deceleration. |
| `reader/useReaderOverlays.ts` | Floating overlay state (`versePeek`, `referenceSheet`, `sectionSummaries`, `activeSectionSummary`), omitted-verse notice handling, and outside-click/Escape dismissal. |
| `reader/usePressAndHoldVerse.ts` | Press-and-hold whole-verse selection and trailing click/contextmenu absorption. |
| `reader/useChapterScrubber.ts` | Scrubber scope (`ALL`/`OT`/`NT`/`BOOK`), 1,189-chapter list, and active index tracking. |
| `reader/readerApparatus.ts` | Per-book gutter/end-note apparatus precomputation, book title header resolution, and chapter-indexed archive lookup maps. |
| `reader/segmentTap.ts` | Caret-accurate DOM hit-testing (`resolveSegmentTap`) mapping click/touch coordinates to a verse word index. |
| `reader/blockRuns.tsx` | Per-character style mask and styled `<span>` run renderer (`renderScriptureBlockContent`) for inline USFM spans, highlights, and selections. |
| `reader/BlockGutter.tsx` | Per-verse right-gutter clusters (footnote/cross-ref sigil + margin-note nib) for one scripture block row, each vertically anchored to its verse's measured first line with a collision cascade for shared poetry lines. |
| `reader/InlineMarginNoteCard.tsx` | Inline expandable/editable margin-note card rendered beneath scripture blocks. |
| `dialogs/ModalDialog.tsx` | Native `<dialog>` wrapper with focus restoration, light-dismiss fallback, and `useMediaMatches` hook. |
| `dialogs/BooksDialog.tsx` | Books & Chapters index (canon order, testament filter, quick-jump, visited progress). |
| `dialogs/SearchDialog.tsx` | Scoped full-text search, reference jump, and book-name matching dialog. |
| `dialogs/ArchiveDialog.tsx` | Tabbed Study Archive (highlights, notes, bookmarks, reading history). |
| `dialogs/DisplaySettingsDialog.tsx` | Themes, fonts, typography, layout, animation toggles, and JSON/Markdown backup/export. |
| `dialogs/InstallAppDialog.tsx` | Native `<dialog>` PWA installation guide fallback for browsers without programmatic install prompts (e.g., iOS/macOS Safari). |
| `Icons.tsx` / `ErrorBoundary.tsx` | Minimal inline SVG icon set and top-level React error boundary. |

#### Data, Workers, Theme, Stage & Utilities
| Path | Purpose |
| --- | --- |
| `src/data/models.ts` | TypeScript interfaces for Bible entities (`BookContent`, `BlockEntity`, `FootnoteEntity`, `CrossRefEntity`, `OmittedVerseEntity`), settings/archive types, defaults, and verse/highlight helpers. |
| `src/data/storageKeys.ts` | Shared `localStorage` (`bsbapp_web_archive_v1`, `bsbapp_web_position_v1`) and IndexedDB constants. |
| `src/data/idbArchive.ts` | IndexedDB mirror (`readArchiveFromIdb`, `writeArchiveToIdb`) and `navigator.storage.persist()` helper. |
| `src/data/archiveNormalizer.ts` | Pure archive schema validation, clamping/sanitization (`normalizeArchive`, `sanitizeLastRead`, `isLikelyArchivePayload`), and Markdown study archive formatting. |
| `src/data/userStore.ts` | `useUserArchive` hook: splits high-frequency reading position from full archive saves, mirrors archive to IndexedDB + `localStorage` with cross-tab sync, undo restore, and JSON/Markdown import/export. |
| `src/hooks/useBibleNavigation.ts` | Home/Reader view routing, URL hash sync (`#BOOK/CH/V`), jump history, multi-book prefetching, chapter/book stepping, TOC jump, and cross-reference return/arrival state. |
| `src/hooks/useReaderAnnotations.ts` | Word/verse selection, highlight upsert/remove, margin-note save, bookmark toggle, and formatted copy actions. |
| `src/hooks/useAppKeyboardShortcuts.ts` | Global desktop keyboard shortcuts (`Ctrl+K`, `/`, `B`/`G`, `T`, `A`, `H`, `M`, `[`/`]`, `+`/`-`/`0`, page turns, `Esc`) with input/dialog guards. |
| `src/data/bibleRepository.ts` | Cached loader for static Bible assets (`books.json`, `books/{1..66}.json`), cross-ref previews, and Web Worker search bridge (with main-thread fallback). |
| `src/data/referenceParser.ts` | Pure book alias matching (`matchBooks`), natural reference parsing (`parseReferenceWithBooks`), punctuation normalization, and search term extraction. |
| `src/data/searchRanking.ts` | Shared search relevance scoring (phrase, word-boundary, term-order, brevity) and canon-order comparator used by both the search Web Worker and the main-thread fallback. |
| `src/data/bookContentBuilder.ts` | Pure `BookBundle` → `BookContent` indexer (chapter/verse maps, cumulative poetic word offsets, quote extraction). |
| `src/data/homePassages.ts` | Curated daily passage rotation, quick-start passages, and Protestant canon literary division order for `HomePage`. |
| `src/data/wordAnchor.ts` | Word tokenization (`tokenizeWords`), quote extraction (`buildWordAnchor`), and multi-segment character-range resolution. |
| `src/workers/searchWorker.ts` | Module Web Worker that fetches/parses `search_verses.tsv` off the main thread and scores matches by phrase, word-boundary, term-order, and brevity relevance. |
| `src/theme/palettes.ts` | Single source of truth for 8 color palettes, 4 highlight pigments, 6 font definitions, and `applyPaletteToDocument`. |
| `src/three/AmbientStage.ts` | Lightweight 2D Canvas atmospheric backdrop: rag-paper grain, warm lamp glow, and soft outer vignette rendered on demand with zero idle animation loop. |
| `src/three/ThreeStage.tsx` | React wrapper mounting `AmbientStage` and exposing `triggerPageSweep` / `triggerBookRipple` via `stageRef`. |
| `src/utils/buildFreshness.ts` | Polls `./version.json` on startup, visibility change, reconnect, and interval; auto-reloads when idle or shows a Refresh toast. |
| `src/utils/usePwaInstall.ts` | Progressive PWA install hook supporting `navigator.install()`, `beforeinstallprompt`, standalone detection, and platform-specific fallback guidance. |
| `src/utils/viewport.ts` | `useViewportFlags` and phone portrait/landscape viewport detection helpers. |

### Static Assets (`public/`)
| Path | Purpose |
| --- | --- |
| `public/bible/books.json` | Metadata for all 66 books (codes, titles, genres, Protestant & Tanakh ordering, chapter/verse counts). |
| `public/bible/books/1.json`–`66.json` | Per-book structured bundles (chapters, blocks, verse segments, inline spans, footnotes, cross-refs, omitted verses). |
| `public/bible/xref_summaries.json` | Sidecar one-line passage context and verse summaries keyed by canonical cross-reference target (`bookId:startCh:startV-endCh:endV`). |
| `public/bible/search_verses.tsv` | Tab-separated full-text verse corpus loaded by the search Web Worker. |
| `public/fonts/` | Self-hosted WOFF2 variable/static fonts (Literata, EB Garamond, Source Serif 4, Spectral, Alegreya, Atkinson Hyperlegible) + `fonts.css`. |
| `public/manifest.json` | Standalone PWA web app manifest (`id`, `start_url`, `icons` in `public/icons/`). |

---
<div style="page-break-before: always;"></div>

## Page 2 — Feature Summary

### 1. Reading Modes & Layout
- **Paginated & Continuous Scroll Modes:** Toggle (`M`) between CSS multi-column paginated spreads (with 8-strip curved paper page-turn animation, wheel/swipe navigation, and 2-finger pinch-to-zoom font sizing) and continuous vertical scrolling with automatic adjacent-book prefetching. The Table of Contents book always renders in continuous scroll regardless of the global mode (its Pages toggle is locked off in the top bar).
- **Editorial Typography:** Faithful prose/poetry layout (`q1`/`q2`/`qr`/`li`), acrostic headers, optional red-letter text, justified or ragged-right alignment, margin or drop-cap chapter numerals, toggleable verse numbers & section headings, and configurable font size (`11–38 sp`), line height, margins, and reading width — with typeface, type size, and Scripture line spacing applied consistently across both the Reader and Home page.
- **Distraction-Free Chrome:** Auto-hiding header/dock with edge reveal button and dedicated phone-landscape layout.

### 2. Themes, Fonts & Atmosphere
- **9 Curated Themes:** Archival Cream, Muted Stone, Sage Green, Soft Charcoal, Dark Blue, AMOLED Night, High-Contrast Paper, High-Contrast Night, and Retro Terminal (phosphor-green CRT), plus optional system light/dark auto-switching with separate preferred light & dark themes. Pre-hydration theme script is auto-generated from `PALETTES` at build/dev time.
- **Theme-linked reading defaults:** Choosing a preset applies its recommended behavior — standard paper themes switch to continuous scroll with verse numbers on and page-turn animations off, while Retro Terminal switches to paginated spreads with verse numbers hidden and the CRT typewriter reveal enabled.
- **6 Self-Hosted Fonts:** Literata, EB Garamond, Source Serif 4, Spectral, Alegreya, and Atkinson Hyperlegible.
- **Lightweight 2D Canvas Stage:** Optional rag-paper grain, warm lamp glow, and soft outer vignette rendered on demand with zero idle animation overhead.

### 3. Navigation & Search
- **Books & Chapters Index (`B` / `G`):** Switch between Protestant and Tanakh canon order, filter by OT/NT, view per-book visited-chapter progress, and quick-jump via natural reference parsing (e.g., `Jn 3:16`, `1 Cor 13`, `Ps 23`).
- **Integrated 1,189-Chapter Scrubber:** Scrub across the whole Bible, OT, NT, or current book directly from the reader dock.
- **URL Hash Deep Links & Jump History:** Bookmarkable `#BOOK/CH/V` hashes (plus `#TOC` for the discrete Table of Contents book), browser hashchange support, and a persistent dropdown of up to 25 jump-history locations.
- **Off-Main-Thread Full-Text Search (`/` or `Ctrl+K`):** Web Worker search over `search_verses.tsv` with relevance ranking (exact phrase, word boundaries, term order, brevity), quoted phrases, OT/NT toggle scopes (selecting both testaments searches the whole Bible), a result-order toggle (relevance vs canon order), plus direct reference and book-name matches. The Home search band and the reader dialog share the same control set.
- **Keyboard Shortcuts:** `H` (Home/Index from reader), `B`/`G` (Books), `/` or `Ctrl+K` (Search), `M` (Mode), `T` (Typography/Settings), `A` (Archive), `[`/`]` (Prev/Next chapter), `+`/`-`/`0` (Font size), `Arrow`/`PageUp`/`PageDown`/`Space` (Paginated turns), `Esc` (Dismiss).

### 4. Study Tools & Apparatus
- **Word-Level Selection & Highlights:** Tap any word (caret-accurate hit testing) or expand to whole verse; a single tap on text inside an existing highlight selects the entire marked range for immediate review/editing; apply 4 archival pigments (`Ochre`, `Sage`, `Slate`, `Rose`) in 3 styles (`Wash`, `Underline`, `Left Bar`), with one-click Undo on removal.
- **Margin Notes & Bookmarks:** Attach editable margin notes (collapsible inline or via selection bar) and verse bookmarks; copy selections as Citation, Plain Prose, or With Verse Numbers.
- **Footnotes, Cross-References & Omitted Verses:** Inspect verse footnotes, preview linked cross-reference passages inline before jumping, peek verse details, and display manuscript notes when navigating to omitted verses (e.g., Acts 8:37).
- **Durable Study Archive (`A`) & Portability:** Unified tabbed archive (Highlights, Notes, Bookmarks, Reading History) persisted in IndexedDB + `localStorage` (with reading position split to its own lightweight key) and cross-tab sync, plus full **JSON backup/restore** and **Markdown notes export**.

### 5. Zero-Backend & Deployment Freshness
- **Relative Static Assets:** All scripture data, search corpus, and fonts are served relative to `./` (compatible with both custom domains and subpath hosts like GitHub Pages).
- **Automatic Build Freshness:** Production builds emit `version.json` with `GITHUB_SHA`; clients check on startup, tab focus, reconnect, and every 5 minutes, silently refreshing when idle or surfacing a non-intrusive Refresh toast.
