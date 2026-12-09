/**
 * Pure planning helpers for the installed-PWA offline sync. Kept free of
 * browser APIs so Vitest can pin the cache-naming and resume-diff logic.
 */

/** Data files fetched alongside every book bundle during offline sync. */
export const FIXED_SYNC_FILES = [
  './bible/search_verses.tsv',
  './bible/xref_summaries.json',
  './bible/section_summaries.json',
] as const;

/** Cache storage namespace for one build generation of synced scripture. */
export function offlineCacheNamespace(buildId: string): string {
  return `bsb-v${buildId}`;
}

/** True for bsb namespaces that no longer match the active build. */
export function isStaleNamespaceName(cacheName: string, activeNamespace: string): boolean {
  return cacheName.startsWith('bsb-') && cacheName !== activeNamespace;
}

/** Relative URL of one book bundle, given its zero-based bundle index. */
export function bookBundleUrl(index: number): string {
  return `./bible/books/${index + 1}.json`;
}

/** Full wanted list: every book bundle plus the fixed study sidecars. */
export function wantedSyncUrls(bookCount: number): string[] {
  const books = Array.from({ length: bookCount }, (_, i) => bookBundleUrl(i));
  return [...books, ...FIXED_SYNC_FILES];
}

/** Resume-friendly diff: which wanted URLs are not in the current namespace yet. */
export function missingSyncUrls(wanted: string[], cachedKeys: ReadonlySet<string>): string[] {
  return wanted.filter((url) => !cachedKeys.has(url));
}

/** 0..1 completion fraction, guarded against divide-by-zero. */
export function syncProgressRatio(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, done / total));
}