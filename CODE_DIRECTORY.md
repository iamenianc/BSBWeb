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
| `HomePage.tsx` | Editorial Home / Index landing page: frontispiece masthead, unified passage-jump & search bar, Continue/Begin Reading desk with live BSB excerpts, daily rotating Scripture passage, reading progress & study archive ledger, and complete 66-book index (by literary division or compact canon) with inline chapter & section drawers. |
| `ScrollReader.tsx` | Core reader workspace: **Paginated** (CSS multi-column + 8-strip curved paper page-turn animation, wheel/swipe/pinch-to-zoom) and **Scroll** (multi-book lazy prefetch) modes. |
| `ChapterBlocks.tsx` | Memoized `ChapterSection` renderer for USFM-style blocks (prose, poetry, headings, acrostics, drop/margin chapter numerals), red-letter spans, word-level highlight/selection overlays, caret tap-to-word resolution, and apparatus markers. |
| `reader/ReaderBottomDock.tsx` | Bottom reading dock with live verse span, paginated folio pager, and 1,189-chapter scrubber. |
| `reader/SelectionToolbar.tsx` | Floating annotation bar: highlight pigment swatches, style selector, margin-note editor, bookmark toggle, and copy-format menu. |
| `reader/ReferenceSheet.tsx` | Floating Notes & References card: omitted-verse manuscript banner, clickable footnote links, and cross-reference previews. |
| `reader/VersePeekBar.tsx` | Quick verse-action strip on verse number tap. |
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
| `src/data/userStore.ts` | `useUserArchive` hook: splits high-frequency reading position from full archive saves, mirrors archive to IndexedDB + `localStorage` with cross-tab sync, schema sanitization, undo restore, and JSON/Markdown import/export. |
| `src/data/bibleRepository.ts` | Cached loader for static Bible assets (`books.json`, `books/{1..66}.json`), cross-ref previews, book alias matching, reference parsing, and Web Worker search bridge (with main-thread fallback). |
| `src/data/homePassages.ts` | Curated daily passage rotation, quick-start passages, and Protestant canon literary division order for `HomePage`. |
| `src/data/wordAnchor.ts` | Word tokenization (`tokenizeWords`), quote extraction (`buildWordAnchor`), and multi-segment character-range resolution. |
| `src/workers/searchWorker.ts` | Module Web Worker that fetches/parses `search_verses.tsv` off the main thread and scores matches by phrase, word-boundary, term-order, and brevity relevance. |
| `src/theme/palettes.ts` | Single source of truth for 8 color palettes, 4 highlight pigments, 6 font definitions, and `applyPaletteToDocument`. |
| `src/three/AmbientStage.ts` | Lightweight 2D Canvas atmospheric stage: rag-paper grain, warm lamp glow, drifting dust motes, page-turn breeze impulses, and book-jump radial ripples (honors `prefers-reduced-motion` and coarse-pointer FPS caps). |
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
- **Paginated & Continuous Scroll Modes:** Toggle (`M`) between CSS multi-column paginated spreads (with 8-strip curved paper page-turn animation, wheel/swipe navigation, and 2-finger pinch-to-zoom font sizing) and continuous vertical scrolling with automatic adjacent-book prefetching.
- **Editorial Typography:** Faithful prose/poetry layout (`q1`/`q2`/`qr`/`li`), acrostic headers, optional red-letter text, justified or ragged-right alignment, margin or drop-cap chapter numerals, toggleable verse numbers & section headings, and configurable font size (`11–38 sp`), line height, margins, and reading width.
- **Distraction-Free Chrome:** Auto-hiding header/dock with edge reveal button and dedicated phone-landscape layout.

### 2. Themes, Fonts & Atmosphere
- **8 Curated Themes:** Archival Cream, Muted Stone, Sage Green, Soft Charcoal, Dark Blue, AMOLED Night, High-Contrast Paper, and High-Contrast Night, plus optional system light/dark auto-switching with separate preferred light & dark themes. Pre-hydration theme script is auto-generated from `PALETTES` at build/dev time.
- **6 Self-Hosted Fonts:** Literata, EB Garamond, Source Serif 4, Spectral, Alegreya, and Atkinson Hyperlegible.
- **Lightweight 2D Canvas Stage:** Optional rag-paper grain, warm lamp glow, drifting gold dust motes, page-turn breeze impulses, and book-jump ripples; respects `prefers-reduced-motion` and disables foreground motes on touch devices.

### 3. Navigation & Search
- **Books & Chapters Index (`B` / `G`):** Switch between Protestant and Tanakh canon order, filter by OT/NT, view per-book visited-chapter progress, and quick-jump via natural reference parsing (e.g., `Jn 3:16`, `1 Cor 13`, `Ps 23`).
- **Integrated 1,189-Chapter Scrubber:** Scrub across the whole Bible, OT, NT, or current book directly from the reader dock.
- **URL Hash Deep Links & Jump History:** Bookmarkable `#BOOK/CH/V` hashes, browser hashchange support, and a persistent dropdown of up to 25 jump-history locations.
- **Off-Main-Thread Full-Text Search (`/` or `Ctrl+K`):** Web Worker search over `search_verses.tsv` with relevance ranking (exact phrase, word boundaries, term order, brevity), quoted phrases, scope filters (`All`, `OT`, `NT`, `Current Book`), genre filter, case-sensitive `LORD` matching, plus direct reference and book-name matches.
- **Keyboard Shortcuts:** `H` (Home/Index from reader), `B`/`G` (Books), `/` or `Ctrl+K` (Search), `M` (Mode), `T` (Typography/Settings), `A` (Archive), `[`/`]` (Prev/Next chapter), `+`/`-`/`0` (Font size), `Arrow`/`PageUp`/`PageDown`/`Space` (Paginated turns), `Esc` (Dismiss).

### 4. Study Tools & Apparatus
- **Word-Level Selection & Highlights:** Tap any word (caret-accurate hit testing) or expand to whole verse; apply 4 archival pigments (`Ochre`, `Sage`, `Slate`, `Rose`) in 3 styles (`Wash`, `Underline`, `Left Bar`), with one-click Undo on removal.
- **Margin Notes & Bookmarks:** Attach editable margin notes (collapsible inline or via selection bar) and verse bookmarks; copy selections as Citation, Plain Prose, or With Verse Numbers.
- **Footnotes, Cross-References & Omitted Verses:** Inspect verse footnotes, preview linked cross-reference passages inline before jumping, peek verse details, and display manuscript notes when navigating to omitted verses (e.g., Acts 8:37).
- **Durable Study Archive (`A`) & Portability:** Unified tabbed archive (Highlights, Notes, Bookmarks, Reading History) persisted in IndexedDB + `localStorage` (with reading position split to its own lightweight key) and cross-tab sync, plus full **JSON backup/restore** and **Markdown notes export**.

### 5. Zero-Backend & Deployment Freshness
- **Relative Static Assets:** All scripture data, search corpus, and fonts are served relative to `./` (compatible with both custom domains and subpath hosts like GitHub Pages).
- **Automatic Build Freshness:** Production builds emit `version.json` with `GITHUB_SHA`; clients check on startup, tab focus, reconnect, and every 5 minutes, silently refreshing when idle or surfacing a non-intrusive Refresh toast.
