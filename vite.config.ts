import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { PALETTES } from './src/theme/palettes';
import { ARCHIVE_STORAGE_KEY } from './src/data/storageKeys';

function resolveBuildId(): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const sha = env?.GITHUB_SHA?.slice(0, 12);
  const stamp = Date.now().toString(36);
  return sha ? `${sha}-${stamp}` : stamp;
}

function buildPreHydrationThemeScript(): string {
  const map: Record<string, [string, string, string, string, 'dark' | 'light']> = {};
  for (const [key, p] of Object.entries(PALETTES)) {
    map[key] = [p.desk, p.paper, p.ink, p.surface, p.isDark ? 'dark' : 'light'];
  }
  const serializedMap = JSON.stringify(map);
  const storageKey = JSON.stringify(ARCHIVE_STORAGE_KEY);
  return `<script>(function(){try{var raw=localStorage.getItem(${storageKey});if(!raw)return;var s=JSON.parse(raw).settings||{};var darkSys=window.matchMedia('(prefers-color-scheme: dark)').matches;var theme=s.followSystemTheme?(darkSys?s.preferredDarkTheme:s.preferredLightTheme):s.theme;var map=${serializedMap};var entry=map[theme];if(entry){var r=document.documentElement;r.style.colorScheme=entry[4];r.style.setProperty('--bsb-desk',entry[0]);r.style.setProperty('--bsb-paper',entry[1]);r.style.setProperty('--bsb-ink',entry[2]);r.style.setProperty('--bsb-surface',entry[3]);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',entry[1]);var c=document.querySelector('meta[name="color-scheme"]');if(c)c.setAttribute('content',entry[4]);}}catch(_){}})();</script>`;
}

function bsbPreHydrationThemePlugin(): Plugin {
  return {
    name: 'bsb-prehydration-theme',
    transformIndexHtml(html) {
      return html.replace('<!-- BSB_PREHYDRATE_THEME -->', buildPreHydrationThemeScript());
    },
  };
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
  plugins: [react(), bsbPreHydrationThemePlugin(), bsbBuildFreshnessPlugin(BUILD_ID)],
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
