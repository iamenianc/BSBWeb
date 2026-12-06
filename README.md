# BSBWeb

An offline-first Berean Standard Bible (BSB) web reader, split out from [BSBApp](https://github.com/iamenianc/BSBApp).

- **Stack:** React 19, TypeScript, Vite, Three.js
- **Live Site:** https://iamenianc.github.io/BSBWeb/

## Development

```bash
npm ci
npm run dev
```

## Build & Deployment

```bash
npm run build
```

Pushing to `main` (or triggering `.github/workflows/deploy-web.yml` manually) builds `dist/` and deploys to GitHub Pages at `https://iamenianc.github.io/BSBWeb/`.
