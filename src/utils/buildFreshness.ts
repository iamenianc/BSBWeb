const RELOAD_GUARD_KEY = 'bsb_freshness_reload_id';
const MIN_CHECK_INTERVAL_MS = 30_000;
const PERIODIC_CHECK_INTERVAL_MS = 5 * 60_000;

export interface BuildFreshnessOptions {
  /** Return false when an auto-reload would interrupt active editing or open modals. */
  canAutoReload?: () => boolean;
  /** Invoked when a newer build is detected while auto-reload is deferred (or already attempted once). */
  onUpdateAvailable?: (buildId: string, applyUpdate: () => void) => void;
}

function getBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'dev';
}

function readReloadGuard(): string | null {
  try {
    return sessionStorage.getItem(RELOAD_GUARD_KEY);
  } catch {
    return null;
  }
}

function writeReloadGuard(id: string): void {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, id);
  } catch {
    // sessionStorage may be unavailable in restricted contexts
  }
}

function clearReloadGuardIfCurrent(): void {
  try {
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) === getBuildId()) {
      sessionStorage.removeItem(RELOAD_GUARD_KEY);
    }
  } catch {
    // ignore
  }
}

function isDocumentIdleForReload(): boolean {
  if (typeof document === 'undefined') return true;
  if (document.querySelector('dialog[open]')) return false;
  const active = document.activeElement;
  if (active instanceof HTMLElement) {
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
      return false;
    }
  }
  return true;
}

/**
 * Forces the browser HTTP cache to revalidate and update the current HTML document
 * before reloading, bypassing static-host max-age caching (e.g. GitHub Pages 600s TTL).
 */
export async function reloadToFreshBuild(targetBuildId: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (readReloadGuard() === targetBuildId) {
    return false;
  }
  writeReloadGuard(targetBuildId);

  try {
    const docUrl = window.location.href.split('#')[0] ?? window.location.href;
    await fetch(docUrl, { cache: 'reload', credentials: 'same-origin' });
  } catch {
    // Offline or network hiccup — do not force reload into a broken offline state.
    if (navigator.onLine === false) return false;
  }

  window.location.reload();
  return true;
}

async function fetchRemoteBuildId(): Promise<string | null> {
  if (import.meta.env.DEV || typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const url = new URL('./version.json', document.baseURI);
    url.searchParams.set('t', String(Date.now()));
    const res = await fetch(url.toString(), {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    if (typeof data?.buildId !== 'string' || !data.buildId.trim()) return null;
    return data.buildId.trim();
  } catch {
    return null;
  }
}

export function startBuildFreshnessMonitor(options: BuildFreshnessOptions = {}): () => void {
  if (import.meta.env.DEV || typeof window === 'undefined') {
    return () => {};
  }

  clearReloadGuardIfCurrent();

  let disposed = false;
  let inFlight = false;
  let lastCheckAt = 0;

  const runCheck = async (force = false) => {
    if (disposed || inFlight) return;
    const now = Date.now();
    if (!force && now - lastCheckAt < MIN_CHECK_INTERVAL_MS) return;

    inFlight = true;
    lastCheckAt = now;
    try {
      const remoteBuildId = await fetchRemoteBuildId();
      if (disposed || !remoteBuildId) return;

      if (remoteBuildId === getBuildId()) {
        clearReloadGuardIfCurrent();
        return;
      }

      const applyUpdate = () => {
        // Manual user click bypasses the one-shot auto-reload guard so they can retry anytime.
        try {
          sessionStorage.removeItem(RELOAD_GUARD_KEY);
        } catch {
          // ignore
        }
        void reloadToFreshBuild(remoteBuildId);
      };

      const canReload =
        isDocumentIdleForReload() &&
        (options.canAutoReload ? options.canAutoReload() : true) &&
        readReloadGuard() !== remoteBuildId;

      if (canReload) {
        await reloadToFreshBuild(remoteBuildId);
        return;
      }

      options.onUpdateAvailable?.(remoteBuildId, applyUpdate);
    } finally {
      inFlight = false;
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void runCheck(false);
    }
  };

  const onOnline = () => {
    void runCheck(true);
  };

  const onPreloadError = () => {
    if (readReloadGuard() !== 'preload-error') {
      void reloadToFreshBuild('preload-error');
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onOnline);
  window.addEventListener('vite:preloadError', onPreloadError);

  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void runCheck(false);
    }
  }, PERIODIC_CHECK_INTERVAL_MS);

  // Initial startup check
  void runCheck(true);

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('vite:preloadError', onPreloadError);
    window.clearInterval(timer);
  };
}
