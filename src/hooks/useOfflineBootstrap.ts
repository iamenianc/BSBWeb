import { useEffect, useRef, useState } from 'react';

export type OfflineBootstrapStatus = 'idle' | 'syncing' | 'done' | 'deferred';

export interface OfflineBootstrapState {
  status: OfflineBootstrapStatus;
  done: number;
  total: number;
}

interface SaveDataConnection extends Navigator {
  connection?: { saveData?: boolean };
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches
  );
}

/**
 * Installed-PWA offline bootstrap: when the app runs as an installed PWA (or
 * reports a fresh install mid-session), ask the service worker to mirror the
 * full scripture corpus into its build-namespaced cache so airplane mode keeps
 * working. Plain browser tabs stay online-only by design; save-data mode
 * defers the download instead of surprising the user's plan.
 */
export function useOfflineBootstrap(): OfflineBootstrapState {
  const [state, setState] = useState<OfflineBootstrapState>({ status: 'idle', done: 0, total: 0 });
  const startedRef = useRef(false);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!import.meta.env.PROD) return; // sw.js ships with built output only
    const conn = (navigator as SaveDataConnection).connection;
    if (conn?.saveData === true) {
      setState((s) => ({ ...s, status: 'deferred' }));
      return;
    }

    const start = async () => {
      if (startedRef.current) return;
      startedRef.current = true;
      try {
        const existing = await navigator.serviceWorker.getRegistration();
        if (!existing) {
          await navigator.serviceWorker.register('./sw.js', { scope: './' });
        }
        const ready = await navigator.serviceWorker.ready;
        ready.active?.postMessage({ type: 'bsb-bootstrap-start' });
        setState((s) => ({ ...s, status: 'syncing' }));
      } catch {
        /* registration trouble leaves the tab online-only, as designed */
      }
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; done?: number; total?: number } | undefined;
      if (!data || typeof data.type !== 'string') return;
      if (data.type === 'bsb-bootstrap-progress') {
        setState({ status: 'syncing', done: data.done ?? 0, total: data.total ?? 0 });
      } else if (data.type === 'bsb-bootstrap-done') {
        setState({ status: 'done', done: data.done ?? 0, total: data.total ?? 0 });
      }
    };

    navigator.serviceWorker.addEventListener('message', onMessage);
    if (detectStandalone()) void start();
    const onInstalled = () => void start();
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return state;
}