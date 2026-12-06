import { useEffect, useState } from 'react';

export function isPhonePortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const portrait =
    window.matchMedia('(orientation: portrait)').matches || window.innerHeight > window.innerWidth;
  if (!portrait) return false;
  return window.innerWidth <= 640;
}

export function isPhoneLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const landscape =
    window.matchMedia('(orientation: landscape)').matches || window.innerWidth > window.innerHeight;
  if (!landscape) return false;
  const coarse =
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(any-pointer: coarse)').matches;
  return coarse
    ? window.innerHeight <= 560 && window.innerWidth <= 1024
    : window.innerHeight <= 500 && window.innerWidth <= 960;
}

export function isMobilePortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const portrait =
    window.matchMedia('(orientation: portrait)').matches || window.innerHeight > window.innerWidth;
  if (!portrait) return false;
  const coarse =
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(any-pointer: coarse)').matches;
  return coarse ? window.innerWidth <= 900 : window.innerWidth <= 640;
}

export function useViewportFlags() {
  const [flags, setFlags] = useState(() => ({
    isPhonePortrait: isPhonePortraitViewport(),
    isPhoneLandscape: isPhoneLandscapeViewport(),
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      const nextPortrait = isPhonePortraitViewport();
      const nextLandscape = isPhoneLandscapeViewport();
      setFlags((prev) =>
        prev.isPhonePortrait === nextPortrait && prev.isPhoneLandscape === nextLandscape
          ? prev
          : { isPhonePortrait: nextPortrait, isPhoneLandscape: nextLandscape },
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const mqPortrait = window.matchMedia('(orientation: portrait)');
    mqPortrait.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      mqPortrait.removeEventListener?.('change', update);
    };
  }, []);

  return flags;
}
