# AGENTS.md

Instructions and context for coding agents working in **BSBWeb** (a static, zero-backend Berean Standard Bible web reader).

## Reference Docs
- **Code Directory & Feature Summary:** [CODE_DIRECTORY.md](CODE_DIRECTORY.md) — start here for file layout and feature overview.
- **Setup & Deployment:** [README.md](README.md) — local setup and GitHub Actions deployment workflows.

## Commands
- `npm ci` — install dependencies
- `npm run dev` — start Vite dev server (default port `5173`)
- `npm run build` — type-check and build production bundle (`tsc -b && vite build`)
- `npm run preview` — preview production `dist/` build locally

Always run `npm run build` after TypeScript/React changes to verify both `tsc -b` and the Vite bundle succeed.

## Stack & Architecture
- **Frontend:** React 19, TypeScript 5.8, Vite 6. Zero backend; all data is static under `public/`.
- **State & Storage:** Reading position is stored separately in `localStorage` under `bsbapp_web_position_v1` for fast scroll/page writes; the full study archive (settings, highlights, notes, bookmarks, history, jump history) is mirrored to both `localStorage` (`bsbapp_web_archive_v1`) and IndexedDB (`src/data/idbArchive.ts`) via `src/data/userStore.ts`.
- **Bible Data & Search:** Static JSON/TSV assets in `public/bible/` (`books.json`, `books/1.json`–`66.json`, `search_verses.tsv`) loaded by `src/data/bibleRepository.ts`. Full-text search runs off the main thread in `src/workers/searchWorker.ts` with relevance ranking.
- **UI Structure:** Native `<dialog>` modals live in `src/components/dialogs/`; reader floating panels and bottom dock live in `src/components/reader/`; CSS is split into `src/styles/{base,reader,dialogs,overlays}.css` imported by `src/styles.css`.
- **Ambient Stage:** `src/three/AmbientStage.ts` is a lightweight 2D Canvas backdrop/FX stage (paper grain, lamp glow, dust motes, breeze, radial ripple) with zero WebGL/Three.js overhead.

## Key Invariants to Preserve
1. **Relative Paths (`base: './'`):** Keep all asset fetches (`./bible/...`, `./fonts/...`, `./version.json`, `./manifest.json`) relative so the app works identically on root domains (`https://bible.mybuggy.dev`) and subpath mirrors (`https://iamenianc.github.io/BSBWeb/`). Pass resolved `document.baseURI` URLs into Web Workers.
2. **Pre-Hydration Theme Single Source of Truth:** `vite.config.ts` (`bsbPreHydrationThemePlugin`) generates the inline theme script in `index.html` directly from `src/theme/palettes.ts` and `src/data/storageKeys.ts`. Keep `src/theme/palettes.ts` free of top-level browser-only code so Node/Vite can import it at config time.
3. **Archive Schema Compatibility:** When adding fields to `ReaderSettings` or `WebUserArchive` (`src/data/models.ts`), add defaults in `DEFAULT_SETTINGS`/`DEFAULT_ARCHIVE` and sanitize/clamp them in `normalizeArchive()` (`src/data/userStore.ts`) so existing backups, `localStorage`, and IndexedDB payloads stay backward-compatible.
4. **Build Freshness:** `vite.config.ts` injects `__APP_BUILD_ID__` and emits `dist/version.json`; `src/utils/buildFreshness.ts` polls it in production. Preserve this contract so deployments auto-update cleanly.
5. **Accessibility & Motion:** Respect `prefers-reduced-motion` (in CSS and `AmbientStage.ts`), keep keyboard shortcuts out of form inputs/open dialogs, and maintain focus management on native `<dialog>` panels.
