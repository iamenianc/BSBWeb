import { describe, expect, it } from 'vitest';
import {
  FIXED_SYNC_FILES,
  bookBundleUrl,
  isStaleNamespaceName,
  missingSyncUrls,
  offlineCacheNamespace,
  syncProgressRatio,
  wantedSyncUrls,
} from './syncPlan';

describe('offlineCacheNamespace', () => {
  it('namespaces per build generation', () => {
    expect(offlineCacheNamespace('abc123')).toBe('bsb-vabc123');
  });

  it('flags only non-current bsb namespaces as stale', () => {
    expect(isStaleNamespaceName('bsb-vold', 'bsb-vnew')).toBe(true);
    expect(isStaleNamespaceName('bsb-vnew', 'bsb-vnew')).toBe(false);
    expect(isStaleNamespaceName('some-other-cache', 'bsb-vnew')).toBe(false);
  });
});

describe('wantedSyncUrls', () => {
  it('lists every book bundle plus the fixed sidecars', () => {
    const urls = wantedSyncUrls(2);
    expect(urls).toEqual([
      './bible/books/1.json',
      './bible/books/2.json',
      ...FIXED_SYNC_FILES,
    ]);
    expect(bookBundleUrl(0)).toBe('./bible/books/1.json');
    expect(bookBundleUrl(65)).toBe('./bible/books/66.json');
  });
});

describe('missingSyncUrls', () => {
  it('resumes by excluding already-cached keys', () => {
    const wanted = wantedSyncUrls(3);
    const cached = new Set(['./bible/books/2.json', './bible/search_verses.tsv']);
    expect(missingSyncUrls(wanted, cached)).toEqual([
      './bible/books/1.json',
      './bible/books/3.json',
      './bible/xref_summaries.json',
      './bible/section_summaries.json',
    ]);
  });

  it('returns everything when nothing is cached', () => {
    expect(missingSyncUrls(wantedSyncUrls(1), new Set())).toEqual([
      './bible/books/1.json',
      ...FIXED_SYNC_FILES,
    ]);
  });
});

describe('syncProgressRatio', () => {
  it('clamps to 0..1 and survives zero totals', () => {
    expect(syncProgressRatio(0, 0)).toBe(0);
    expect(syncProgressRatio(3, 6)).toBe(0.5);
    expect(syncProgressRatio(9, 6)).toBe(1);
    expect(syncProgressRatio(-1, 6)).toBe(0);
  });
});