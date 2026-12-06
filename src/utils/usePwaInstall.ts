import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

type NavigatorWithInstall = Navigator & {
  install?: (options?: { manifest?: string; manifestId?: string }) => Promise<void>;
  standalone?: boolean;
};

export type InstallPlatformHint = 'ios' | 'macos-safari' | 'android' | 'desktop';
export type InstallAttemptResult = 'installed' | 'dismissed' | 'manual' | 'error';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as NavigatorWithInstall;
  if (nav.standalone === true) return true;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches
  );
}

function detectPlatformHint(): InstallPlatformHint {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/i.test(ua);
  if (isSafari && /Macintosh/i.test(ua)) return 'macos-safari';
  return 'desktop';
}

function supportsWebInstallApi(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  const nav = window.navigator as NavigatorWithInstall;
  return typeof nav.install === 'function';
}

export interface PwaInstallState {
  isInstalled: boolean;
  canNativeInstall: boolean;
  installing: boolean;
  platformHint: InstallPlatformHint;
  promptInstall: () => Promise<InstallAttemptResult>;
}

export function usePwaInstall(onInstalled?: () => void): PwaInstallState {
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [hasDeferredPrompt, setHasDeferredPrompt] = useState(false);
  const [installing, setInstalling] = useState(false);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const installingRef = useRef(false);
  const onInstalledRef = useRef(onInstalled);
  onInstalledRef.current = onInstalled;

  const supportsWebInstall = supportsWebInstallApi();
  const platformHint = detectPlatformHint();

  useEffect(() => {
    const mqStandalone = window.matchMedia('(display-mode: standalone)');
    const mqWco = window.matchMedia('(display-mode: window-controls-overlay)');
    const syncStandalone = () => setIsInstalled(detectStandalone());

    mqStandalone.addEventListener('change', syncStandalone);
    mqWco.addEventListener('change', syncStandalone);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPromptRef.current = event as BeforeInstallPromptEvent;
      if (!supportsWebInstallApi()) {
        setHasDeferredPrompt(true);
      }
    };

    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      setHasDeferredPrompt(false);
      setIsInstalled(true);
      onInstalledRef.current?.();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mqStandalone.removeEventListener('change', syncStandalone);
      mqWco.removeEventListener('change', syncStandalone);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<InstallAttemptResult> => {
    if (installingRef.current) return 'dismissed';
    if (detectStandalone()) {
      setIsInstalled(true);
      return 'installed';
    }

    const nav = window.navigator as NavigatorWithInstall;
    if (supportsWebInstallApi() && typeof nav.install === 'function') {
      installingRef.current = true;
      setInstalling(true);
      try {
        // Must be called directly inside click handler to retain transient user activation.
        await nav.install();
        setIsInstalled(true);
        return 'installed';
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return 'dismissed';
        }
        return 'error';
      } finally {
        installingRef.current = false;
        setInstalling(false);
      }
    }

    const promptEvent = deferredPromptRef.current;
    if (promptEvent) {
      // Single-use event: clear before awaiting user choice.
      deferredPromptRef.current = null;
      setHasDeferredPrompt(false);
      installingRef.current = true;
      setInstalling(true);
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          return 'installed';
        }
        return 'dismissed';
      } catch {
        return 'error';
      } finally {
        installingRef.current = false;
        setInstalling(false);
      }
    }

    return 'manual';
  }, []);

  return {
    isInstalled,
    canNativeInstall: supportsWebInstall || hasDeferredPrompt,
    installing,
    platformHint,
    promptInstall,
  };
}
