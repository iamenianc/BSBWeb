import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function resolveBuildId(): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const sha = env?.GITHUB_SHA?.slice(0, 12);
  const stamp = Date.now().toString(36);
  return sha ? `${sha}-${stamp}` : stamp;
}

function bsbBuildFreshnessPlugin(buildId: string): Plugin {
  let isBuild = false;
  return {
    name: 'bsb-build-freshness',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    transformIndexHtml(html) {
      if (!isBuild) return html;
      return html
        .replace('./fonts/fonts.css', `./fonts/fonts.css?v=${buildId}`)
        .replace('./manifest.json', `./manifest.json?v=${buildId}`);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId }),
      });
    },
  };
}

const BUILD_ID = resolveBuildId();

export default defineConfig({
  plugins: [react(), bsbBuildFreshnessPlugin(BUILD_ID)],
  define: {
    __APP_BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  base: './',
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
