# BSBWeb — Code Directory & Feature Summary

> Offline-first Berean Standard Bible (BSB) web reader built with **React 19, TypeScript, Vite 6, and Three.js**.

## Page 1 — Code Directory

### Root & Configuration
| Path | Purpose |
| --- | --- |
| `index.html` | App shell, PWA manifest & font links, and pre-hydration inline theme script (reads `localStorage` `bsbapp_web_archive_v1` to prevent FOUC). |
| `package.json` | Dependencies (`react`, `react-dom`, `three`) and scripts (`dev`, `build` via `tsc -b && vite build`, `preview`). |
| `vite.config.ts` | Vite config (`base: './'`), manual chunks (`three`, `react`), and `bsbBuildFreshnessPlugin` (cache-busting query params + `dist/version.json` + `__APP_BUILD_ID__`). |
| `tsconfig.json` | TypeScript compiler configuration. |
| `README.md` | Project overview, local dev/build commands, and deployment workflow docs. |
| `AGENTS.md` | Coding-agent guide, repo conventions, and invariants. |
| `.github/workflows/deploy.yml` | Production deploy to Lightsail/Caddy (`bible.mybuggy.dev`) via AWS OIDC + `rsync` + `version.json` check. |
| `.github/workflows/deploy-web.yml` | Mirror deploy to GitHub Pages (`iamenianc.github.io/BSBWeb/`). |

### Application Source (`src/`)
| Path | Purpose |
| --- | --- |
| `src/main.tsx` | React root mount wrapped in `StrictMode` and `ErrorBoundary`. |
| `src/App.tsx` | Top-level orchestrator: URL hash sync (`#BOOK/CH/V`), navigation & jump history, keyboard shortcuts, word selection/highlight/note/bookmark actions, chrome auto-hide, toasts/undo, and build freshness monitor. |
| `src/styles.css` | Editorial layout, typography, CSS variables (`--bsb-*`), responsive portrait/landscape rules, pagination columns, dialogs, and animations. |
| `src/vite-env.d.ts` | Vite client types and `__APP_BUILD_ID__` global declaration. |

#### Components (`src/components/`)
| Path | Purpose |
| --- | --- |
| `ScrollReader.tsx` | Core reader workspace supporting **Paginated** (CSS multi-column + 8-strip curved page-turn animation, wheel/swipe/pinch-to-zoom) and **Scroll** (multi-book lazy prefetch) modes, 1,189-chapter scrubber, selection bar, verse peek, inline margin-note editor, and footnote/cross-ref/omitted-verse sheets. |
| `ChapterBlocks.tsx` | Memoized `ChapterSection` renderer for USFM-style blocks (prose, poetry, headings, acrostics, drop/margin chapter numerals), red-letter spans, word-level highlight/selection overlays, caret tap-to-word resolution, and apparatus markers. |
| `OverlayPanels.tsx` | Native `<dialog>` wrapper (`ModalDialog`) plus `BooksDialog` (canon order, testament filter, quick-jump, visited progress), `SearchDialog` (scoped full-text + reference/book matching), `ArchiveDialog` (highlights, notes, bookmarks, history), and `DisplaySettingsDialog` (themes, typography, layout, backup/export). |
| `Icons.tsx` | Minimal inline SVG icon set. |
| `ErrorBoundary.tsx` | Top-level React error boundary with reload fallback. |

#### Data, Theme, 3D & Utilities
| Path | Purpose |
| --- | --- |
| `src/data/models.ts` | TypeScript interfaces for Bible entities (`BookContent`, `BlockEntity`, `FootnoteEntity`, `CrossRefEntity`, `OmittedVerseEntity`), settings/archive types, defaults, and verse/highlight key helpers. |
| `src/data/bibleRepository.ts` | Cached loader for static Bible assets (`books.json`, `books/{1..66}.json`, `search_verses.tsv`), cross-ref previews, book alias matching, reference parsing, and full-text search. |
| `src/data/userStore.ts` | `useUserArchive` hook backed by `localStorage` (`bsbapp_web_archive_v1`) with debounced writes, cross-tab `storage` sync, schema sanitization/migration, CRUD + undo restore, and JSON/Markdown import/export. |
| `src/data/wordAnchor.ts` | Word tokenization (`tokenizeWords`), quote extraction (`buildWordAnchor`), and multi-segment character-range resolution (`resolveSegmentCharRange`). |
| `src/theme/palettes.ts` | 8 color palettes (light, dark, AMOLED, high-contrast), 4 highlight pigments, 6 font definitions, and `applyPaletteToDocument` CSS-variable applier. |
| `src/three/AmbientStage.ts` | Dual-canvas Three.js WebGL stage: procedural rag-paper/lamp-light shader backdrop, drifting 3D dust motes, directional page-turn breeze, and book-jump radial ripple (honors `prefers-reduced-motion` and mobile FPS caps). |
| `src/three/ThreeStage.tsx` | React wrapper mounting `AmbientStage` and exposing `triggerPageSweep` / `triggerBookRipple` via `stageRef`. |
| `src/utils/buildFreshness.ts` | Polls `./version.json` on startup, visibility change, reconnect, and interval; auto-reloads when idle or prompts user with a Refresh toast. |
| `src/utils/viewport.ts` | `useViewportFlags` and phone portrait/landscape viewport detection helpers. |

### Static Assets (`public/`)
| Path | Purpose |
| --- | --- |
| `public/bible/books.json` | Metadata for all 66 books (codes, titles, genres, Protestant & Tanakh ordering, chapter/verse counts). |
| `public/bible/books/1.json`–`66.json` | Per-book structured bundles (chapters, blocks, verse segments, inline spans, footnotes, cross-refs, omitted verses). |
| `public/bible/search_verses.tsv` | Tab-separated full-text verse corpus powering offline client-side search. |
| `public/fonts/` | Self-hosted WOFF2 variable/static fonts (Literata, EB Garamond, Source Serif 4, Spectral, Alegreya, Atkinson Hyperlegible) + `fonts.css`. |
| `public/manifest.json` | Standalone PWA web app manifest. |

---
<div style="page-break-before: always;"></div>

## Page 2 — Feature Summary

### 1. Reading Modes & Layout
- **Paginated & Continuous Scroll Modes:** Toggle (`M`) between CSS multi-column paginated spreads (with 8-strip curved page-turn effect, wheel/swipe navigation, and 2-finger pinch-to-zoom font sizing) and continuous vertical scrolling with automatic adjacent-book prefetching.
- **Editorial Typography:** Faithful prose/poetry layout (`q1`/`q2`/`qr`/`li`), acrostic headers, optional red-letter text, justified or ragged-right alignment, margin or drop-cap chapter numerals, toggleable verse numbers & section headings, and configurable font size (`11–38 sp`), line height, margins, and reading width.
- **Distraction-Free Chrome:** Auto-hiding header/dock with edge reveal button and dedicated phone-landscape layout.

### 2. Themes, Fonts & Atmosphere
- **8 Curated Themes:** Archival Cream, Muted Stone, Sage Green, Soft Charcoal, Dark Blue, AMOLED Night, High-Contrast Paper, and High-Contrast Night, plus optional system light/dark auto-switching with separate preferred light & dark themes.
- **6 Self-Hosted Fonts:** Literata, EB Garamond, Source Serif 4, Spectral, Alegreya, and Atkinson Hyperlegible (bundled locally for offline use).
- **Three.js Ambient Stage:** Optional subtle paper-grain/lamp-light shader, drifting gold dust motes, page-turn breeze impulses, and book-jump ripples; respects `prefers-reduced-motion` and disables foreground motes on touch devices.

### 3. Navigation & Search
- **Books & Chapters Index (`B` / `G`):** Switch between Protestant and Tanakh canon order, filter by OT/NT, view per-book visited-chapter progress, and quick-jump via natural reference parsing (e.g., `Jn 3:16`, `1 Cor 13`, `Ps 23`).
- **Integrated 1,189-Chapter Scrubber:** Scrub across the whole Bible, OT, NT, or current book directly from the reader dock.
- **URL Hash Deep Links & Jump History:** Bookmarkable `#BOOK/CH/V` hashes, browser hashchange support, and a persistent dropdown of up to 25 jump-history locations.
- **Offline Full-Text Search (`/` or `Ctrl+K`):** Instant client-side search over `search_verses.tsv` with quoted phrases, scope filters (`All`, `OT`, `NT`, `Current Book`), genre filter, case-sensitive `LORD` matching, plus direct reference and book-name matches.
- **Keyboard Shortcuts:** `B`/`G` (Books), `/` or `Ctrl+K` (Search), `M` (Mode), `T` (Typography/Settings), `A` (Archive), `[`/`]` (Prev/Next chapter), `+`/`-`/`0` (Font size), `Arrow`/`PageUp`/`PageDown`/`Space` (Paginated turns), `Esc` (Dismiss).

### 4. Study Tools & Apparatus
- **Word-Level Selection & Highlights:** Tap any word (caret-accurate hit testing) or expand to whole verse; apply 4 archival pigments (`Ochre`, `Sage`, `Slate`, `Rose`) in 3 styles (`Wash`, `Underline`, `Left Bar`), with one-click Undo on removal.
- **Margin Notes & Bookmarks:** Attach editable margin notes (collapsible inline or via selection bar) and verse bookmarks; copy selections as Citation, Plain Prose, or With Verse Numbers.
- **Footnotes, Cross-References & Omitted Verses:** Inspect verse footnotes, preview linked cross-reference passages inline before jumping, peek verse details, and display manuscript notes when navigating to omitted verses (e.g., Acts 8:37).
- **Study Archive (`A`) & Portability:** Unified tabbed archive (Highlights, Notes, Bookmarks, Reading History) persisted in `localStorage` with multi-tab sync, plus full **JSON backup/restore** and **Markdown notes export**.

### 5. Offline-First & Deployment Freshness
- **Zero-Backend Architecture:** All scripture data, search corpus, and fonts are static assets served relative to `./` (compatible with both custom domains and subpath hosts like GitHub Pages).
- **Automatic Build Freshness:** Production builds emit `version.json` with `GITHUB_SHA`; clients check on startup, tab focus, reconnect, and every 5 minutes, silently refreshing when idle or surfacing a non-intrusive Refresh toast.
