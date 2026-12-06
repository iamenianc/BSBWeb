# BSBWeb

An offline-first Berean Standard Bible (BSB) web reader, split out from [BSBApp](https://github.com/iamenianc/BSBApp).

- **Stack:** React 19, TypeScript, Vite, Three.js
- **Live Site:** https://bible.mybuggy.dev (also mirrored on GitHub Pages at https://iamenianc.github.io/BSBWeb/)

## Documentation

- **[CODE_DIRECTORY.md](CODE_DIRECTORY.md)** — Condensed code directory (Page 1) and feature summary (Page 2).
- **[AGENTS.md](AGENTS.md)** — Coding-agent guide, commands, and architectural invariants.

## Development

```bash
npm ci
npm run dev
```

## Build & Deployment

```bash
npm run build
```

Pushing to `main` (or triggering either workflow manually via `workflow_dispatch`) deploys the app:

- **Production Server (`.github/workflows/deploy.yml`):** Builds `dist/` (embedding `GITHUB_SHA` into `dist/version.json`), authenticates to AWS via GitHub OIDC (`BSBWebDeployLightsailPortRole`) to temporarily open the Lightsail SSH port for the runner's IP, syncs to `/opt/apps/bible/dist/` on the Caddy server using `rsync -az --delete --delay-updates` over SSH, closes the temporary SSH rule, and verifies `https://bible.mybuggy.dev/version.json` returns HTTP 200 with the matching `buildId` prefix.
  - Required GitHub Actions secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (and optional `DEPLOY_PORT`, defaulting to `22`).
- **GitHub Pages (`.github/workflows/deploy-web.yml`):** Builds `dist/` and deploys to `https://iamenianc.github.io/BSBWeb/`.
