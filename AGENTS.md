# AGENTS.md

Instructions and context for coding agents working in **BSBWeb** (an offline-first Berean Standard Bible web reader).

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
- **Frontend:** React 19, TypeScript 5.8, Vite 6, Three.js (`three`). Zero backend; all data is static under `public/`.
- **State & Storage:** User settings, highlights, margin notes, bookmarks, reading history, and jump history live in `localStorage` under `bsbapp_web_archive_v1` via `src/data/userStore.ts`.
- **Bible Data:** Static JSON/TSV assets in `public/bible/` (`books.json`, `books/1.json`–`66.json`, `search_verses.tsv`) loaded and cached by `src/data/bibleRepository.ts`.
- **UI Modals:** Built on native `<dialog>` elements (`ModalDialog` in `src/components/OverlayPanels.tsx`) with focus restoration and light-dismiss fallback.
- **3D Stage:** `src/three/AmbientStage.ts` renders only atmospheric backdrop shaders, dust motes, and transition FX — never 3D books or text.

## Key Invariants to Preserve
1. **Relative Paths (`base: './'`):** Keep all asset fetches (`./bible/...`, `./fonts/...`, `./version.json`, `./manifest.json`) relative so the app works identically on root domains (`https://bible.mybuggy.dev`) and subpath mirrors (`https://iamenianc.github.io/BSBWeb/`).
2. **Pre-Hydration Theme Sync:** If you add or change theme colors or keys in `src/theme/palettes.ts` or the storage key in `src/data/userStore.ts`, update the inline pre-hydration script in `index.html` to match.
3. **Archive Schema Compatibility:** When adding fields to `ReaderSettings` or `WebUserArchive` (`src/data/models.ts`), add defaults in `DEFAULT_SETTINGS`/`DEFAULT_ARCHIVE` and sanitize/clamp them in `normalizeArchive()` (`src/data/userStore.ts`) so existing backups and `localStorage` payloads stay backward-compatible.
4. **Build Freshness:** `vite.config.ts` injects `__APP_BUILD_ID__` and emits `dist/version.json`; `src/utils/buildFreshness.ts` polls it in production. Preserve this contract so deployments auto-update cleanly.
5. **Accessibility & Motion:** Respect `prefers-reduced-motion` (in CSS and `AmbientStage.ts`), keep keyboard shortcuts out of form inputs/open dialogs, and maintain focus management on native `<dialog>` panels.
