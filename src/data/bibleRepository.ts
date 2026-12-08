import {
  type BibleTocPayload,
  type BookBundle,
  type BookContent,
  type BookEntity,
  type BookSectionItem,
  type CanonOrder,
  type CrossRefEntity,
  type CrossRefPreview,
  type CrossRefSummariesPayload,
  type CrossRefSummary,
  crossRefTargetKey,
  type SearchResultItem,
  type SearchScopeFilter,
  type SearchVerseRow,
  type SectionSummariesPayload,
  type SectionSummary,
} from './models';
import { createBookContent } from './bookContentBuilder';
import {
  extractSearchTerms,
  matchBooks,
  normalizePunctuation,
  parseReferenceWithBooks,
} from './referenceParser';
import type { SearchWorkerRequest, SearchWorkerResponse } from '../workers/searchWorker';
import {
  buildWordBoundaryRegexes,
  compareCanonOrder,
  scoreVerseMatch,
  type SearchSortMode,
} from './searchRanking';

export { matchBooks };

export interface SearchDetailedResult {
  items: SearchResultItem[];
  bookMatches: BookEntity[];
  referenceMatch: SearchResultItem | null;
  elapsedMs: number;
  terms: string[];
}

class BibleRepository {
  private booksCache: BookEntity[] | null = null;
  private booksInFlight: Promise<BookEntity[]> | null = null;
  private bookContentCache = new Map<number, BookContent>();
  private bookContentInFlight = new Map<number, Promise<BookContent>>();
  private xrefSummariesCache: Record<string, CrossRefSummary> | null = null;
  private xrefSummariesInFlight: Promise<Record<string, CrossRefSummary>> | null = null;
  private sectionSummariesCache: Record<string, SectionSummary> | null = null;
  private sectionSummariesInFlight: Promise<Record<string, SectionSummary>> | null = null;
  private bibleTocCache: BibleTocPayload | null = null;
  private bibleTocInFlight: Promise<BibleTocPayload | null> | null = null;
  private searchCorpusCache: SearchVerseRow[] | null = null;
  private searchCorpusInFlight: Promise<SearchVerseRow[]> | null = null;
  private searchWorker: Worker | null = null;
  private searchWorkerFailed = false;
  private searchReqCounter = 0;
  private searchPending = new Map<
    number,
    { resolve: (res: SearchWorkerResponse) => void; reject: (err: Error) => void }
  >();

  private getSearchWorker(): Worker | null {
    if (this.searchWorkerFailed || typeof Worker === 'undefined') return null;
    if (this.searchWorker) return this.searchWorker;
    try {
      const worker = new Worker(new URL('../workers/searchWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<SearchWorkerResponse>) => {
        const msg = event.data;
        const pending = this.searchPending.get(msg.id);
        if (!pending) return;
        this.searchPending.delete(msg.id);
        if (msg.error) pending.reject(new Error(msg.error));
        else pending.resolve(msg);
      };
      worker.onerror = () => {
        this.searchWorkerFailed = true;
        this.searchWorker?.terminate();
        this.searchWorker = null;
        for (const [, pending] of this.searchPending) {
          pending.reject(new Error('Search worker crashed'));
        }
        this.searchPending.clear();
      };
      this.searchWorker = worker;
      return worker;
    } catch {
      this.searchWorkerFailed = true;
      return null;
    }
  }

  private runWorkerSearch(
    req: Omit<SearchWorkerRequest, 'id'>,
  ): Promise<SearchWorkerResponse> | null {
    const worker = this.getSearchWorker();
    if (!worker) return null;
    const id = ++this.searchReqCounter;
    return new Promise<SearchWorkerResponse>((resolve, reject) => {
      this.searchPending.set(id, { resolve, reject });
      worker.postMessage({ ...req, id } satisfies SearchWorkerRequest);
    });
  }

  async getBooks(_order: CanonOrder = 'PROTESTANT'): Promise<BookEntity[]> {
    if (!this.booksCache) {
      if (!this.booksInFlight) {
        this.booksInFlight = (async () => {
          const res = await fetch('./bible/books.json');
          if (!res.ok) throw new Error(`Failed to load books.json (${res.status})`);
          const parsed = (await res.json()) as BookEntity[];
          this.booksCache = parsed;
          return parsed;
        })().finally(() => {
          this.booksInFlight = null;
        });
      }
      await this.booksInFlight;
    }
    return this.booksCache ?? [];
  }

  async getBookContent(bookId: number): Promise<BookContent> {
    const cached = this.bookContentCache.get(bookId);
    if (cached) return cached;

    const existing = this.bookContentInFlight.get(bookId);
    if (existing) return existing;

    const promise = (async () => {
      const res = await fetch(`./bible/books/${bookId}.json`);
      if (!res.ok) throw new Error(`Failed to load book ${bookId} (${res.status})`);
      const bundle = (await res.json()) as BookBundle;
      const content = createBookContent(bundle);
      this.bookContentCache.set(bookId, content);
      return content;
    })().finally(() => {
      this.bookContentInFlight.delete(bookId);
    });

    this.bookContentInFlight.set(bookId, promise);
    return promise;
  }

  async getCrossRefSummaries(): Promise<Record<string, CrossRefSummary>> {
    if (this.xrefSummariesCache) return this.xrefSummariesCache;
    if (this.xrefSummariesInFlight) return this.xrefSummariesInFlight;

    this.xrefSummariesInFlight = (async () => {
      try {
        const res = await fetch('./bible/xref_summaries.json');
        if (!res.ok) return {};
        const parsed = (await res.json()) as Partial<CrossRefSummariesPayload>;
        const byTarget =
          parsed && typeof parsed.byTarget === 'object' && parsed.byTarget !== null
            ? parsed.byTarget
            : {};
        this.xrefSummariesCache = byTarget;
        return byTarget;
      } catch {
        return {};
      }
    })().finally(() => {
      this.xrefSummariesInFlight = null;
    });

    return this.xrefSummariesInFlight;
  }

  async getSectionSummaries(): Promise<Record<string, SectionSummary>> {
    if (this.sectionSummariesCache) return this.sectionSummariesCache;
    if (this.sectionSummariesInFlight) return this.sectionSummariesInFlight;

    this.sectionSummariesInFlight = (async () => {
      try {
        const res = await fetch('./bible/section_summaries.json');
        if (!res.ok) return {};
        const parsed = (await res.json()) as Partial<SectionSummariesPayload>;
        const byBlockId =
          parsed && typeof parsed.byBlockId === 'object' && parsed.byBlockId !== null
            ? parsed.byBlockId
            : {};
        this.sectionSummariesCache = byBlockId;
        return byBlockId;
      } catch {
        return {};
      }
    })().finally(() => {
      this.sectionSummariesInFlight = null;
    });

    return this.sectionSummariesInFlight;
  }

  async getBibleToc(): Promise<BibleTocPayload | null> {
    if (this.bibleTocCache) return this.bibleTocCache;
    if (this.bibleTocInFlight) return this.bibleTocInFlight;

    this.bibleTocInFlight = (async () => {
      try {
        const res = await fetch('./bible/toc_index.json');
        if (!res.ok) return null;
        const parsed = (await res.json()) as Partial<BibleTocPayload>;
        if (!parsed || !Array.isArray(parsed.books)) return null;
        const payload: BibleTocPayload = {
          version: typeof parsed.version === 'number' ? parsed.version : 1,
          books: parsed.books,
        };
        this.bibleTocCache = payload;
        return payload;
      } catch {
        return null;
      }
    })().finally(() => {
      this.bibleTocInFlight = null;
    });

    return this.bibleTocInFlight;
  }

  async getCrossRefPreviews(crossRefs: CrossRefEntity[], maxVersesPerRef = 4): Promise<CrossRefPreview[]> {
    if (crossRefs.length === 0) return [];
    const [books, summaries] = await Promise.all([
      this.getBooks(),
      this.getCrossRefSummaries(),
    ]);
    const bookMap = new Map(books.map((b) => [b.id, b]));

    const validRefs = crossRefs.filter(
      (xr): xr is CrossRefEntity & { targetBookId: number; targetStartChapter: number } =>
        xr.targetBookId != null && xr.targetStartChapter != null && bookMap.has(xr.targetBookId),
    );
    const uniqueBookIds = Array.from(new Set(validRefs.map((xr) => xr.targetBookId)));
    const loadedTargets = new Map<number, BookContent>();
    await Promise.all(
      uniqueBookIds.map(async (id) => {
        try {
          loadedTargets.set(id, await this.getBookContent(id));
        } catch {
          // Leave missing if offline and uncached
        }
      }),
    );

    const results: CrossRefPreview[] = [];
    for (const xref of validRefs) {
      const book = bookMap.get(xref.targetBookId);
      if (!book) continue;
      const startV = xref.targetStartVerse ?? 1;
      const endV = Math.min(xref.targetEndVerse ?? startV, startV + maxVersesPerRef - 1);
      const target = loadedTargets.get(xref.targetBookId);
      let previewText = '';
      if (target) {
        const pieces: string[] = [];
        for (let v = startV; v <= endV; v++) {
          const t = target.verseText(xref.targetStartChapter, v);
          if (t) pieces.push(endV > startV ? `${v} ${t}` : t);
        }
        previewText = pieces.join(' ');
      }
      const targetKey = crossRefTargetKey(xref);
      const summary = targetKey ? summaries[targetKey] : undefined;
      results.push({ crossRef: xref, targetBookName: book.name, previewText, summary });
    }
    return results;
  }

  getBookSections(content: BookContent): BookSectionItem[] {
    const out: BookSectionItem[] = [];
    for (const b of content.blocks) {
      if (b.isHeading === 1 && b.isParallelRef === 0 && b.text.trim()) {
        out.push({
          blockId: b.id,
          chapterNumber: b.chapterNumber,
          verseNumber: b.startVerse ?? 1,
          title: b.text.trim(),
        });
      }
    }
    return out;
  }

  private async getSearchCorpus(): Promise<SearchVerseRow[]> {
    if (this.searchCorpusCache) return this.searchCorpusCache;
    if (this.searchCorpusInFlight) return this.searchCorpusInFlight;

    this.searchCorpusInFlight = (async () => {
      const res = await fetch('./bible/search_verses.tsv');
      if (!res.ok) throw new Error(`Failed to load search corpus (${res.status})`);
      const raw = await res.text();
      const lines = raw.split('\n');
      const rows: SearchVerseRow[] = [];
      for (const line of lines) {
        if (!line) continue;
        const parts = line.split('\t');
        if (parts.length < 5) continue;
        const bookId = Number(parts[0]);
        const chapter = Number(parts[1]);
        const verse = Number(parts[2]);
        const firstBlockId = Number(parts[3]);
        if (Number.isNaN(bookId) || Number.isNaN(chapter) || Number.isNaN(verse)) continue;
        rows.push({
          bookId,
          chapter,
          verse,
          firstBlockId,
          text: parts.slice(4).join('\t').replace(/\r$/, ''),
        });
      }
      this.searchCorpusCache = rows;
      return rows;
    })().finally(() => {
      this.searchCorpusInFlight = null;
    });

    return this.searchCorpusInFlight;
  }

  async searchDetailed(
    rawQuery: string,
    scope: SearchScopeFilter = 'ALL',
    bookIdFilter?: number,
    options: { caseSensitiveLord?: boolean; genre?: string | null; sort?: SearchSortMode } = {},
    limit = 150,
  ): Promise<SearchDetailedResult> {
    const t0 = performance.now();
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      return { items: [], bookMatches: [], referenceMatch: null, elapsedMs: 0, terms: [] };
    }

    const books = await this.getBooks();
    const booksMap = new Map(books.map((b) => [b.id, b]));
    const scopedBooks = books.filter((book) => {
      if (scope === 'CURRENT_BOOK' && bookIdFilter != null && book.id !== bookIdFilter) return false;
      if (scope === 'OT' && book.testament !== 'OT') return false;
      if (scope === 'NT' && book.testament !== 'NT') return false;
      if (options.genre && book.genre.toLowerCase() !== options.genre.toLowerCase()) return false;
      return true;
    });
    const scopedBookIds = new Set(scopedBooks.map((b) => b.id));

    const parsedRef = await this.parseReference(trimmed);
    const bookMatches = parsedRef ? [] : matchBooks(trimmed, scopedBooks, { mode: 'search' });
    const rawTerms = extractSearchTerms(normalizePunctuation(trimmed));

    const toResultItem = (row: SearchVerseRow): SearchResultItem | null => {
      const book = booksMap.get(row.bookId);
      if (!book) return null;
      return {
        bookId: row.bookId,
        bookName: book.name,
        shortName: book.shortName,
        chapterNumber: row.chapter,
        verseNumber: row.verse,
        firstBlockId: row.firstBlockId,
        text: row.text,
        referenceLabel: `${book.shortName} ${row.chapter}:${row.verse}`,
      };
    };

    const corpusUrl =
      typeof document !== 'undefined'
        ? new URL('./bible/search_verses.tsv', document.baseURI).toString()
        : './bible/search_verses.tsv';

    const workerPromise = this.runWorkerSearch({
      corpusUrl,
      rawQuery: trimmed,
      rawTerms,
      scopedBookIds: Array.from(scopedBookIds),
      caseSensitiveLord: Boolean(options.caseSensitiveLord),
      sort: options.sort ?? 'relevance',
      limit,
      refTarget: parsedRef
        ? { bookId: parsedRef.book.id, chapter: parsedRef.chapter, verse: parsedRef.verse }
        : null,
    });

    if (workerPromise) {
      try {
        const wRes = await workerPromise;
        return {
          items: wRes.rows.map(toResultItem).filter((x): x is SearchResultItem => x !== null),
          bookMatches,
          referenceMatch: wRes.referenceRow ? toResultItem(wRes.referenceRow) : null,
          elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
          terms: rawTerms,
        };
      } catch {
        // Fall through to main-thread fallback if worker fails
      }
    }

    const verses = await this.getSearchCorpus();
    let referenceMatch: SearchResultItem | null = null;
    if (parsedRef && scopedBookIds.has(parsedRef.book.id)) {
      const refRow =
        verses.find(
          (r) =>
            r.bookId === parsedRef.book.id &&
            r.chapter === parsedRef.chapter &&
            r.verse === parsedRef.verse,
        ) ??
        verses.find((r) => r.bookId === parsedRef.book.id && r.chapter === parsedRef.chapter);
      if (refRow) {
        referenceMatch = toResultItem(refRow);
      }
    }

    const lowerTerms = rawTerms.map((t) => t.toLowerCase());
    if (lowerTerms.length === 0) {
      return {
        items: [],
        bookMatches,
        referenceMatch,
        elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
        terms: [],
      };
    }

    const sortMode = options.sort ?? 'relevance';
    const fullPhraseLower = normalizePunctuation(trimmed).replace(/"/g, '').trim().toLowerCase();
    const wordBoundaryRegexes = buildWordBoundaryRegexes(lowerTerms);
    const scored: Array<{ item: SearchResultItem; row: SearchVerseRow; score: number }> = [];
    for (const row of verses) {
      if (!scopedBookIds.has(row.bookId)) continue;
      const item = toResultItem(row);
      if (!item) continue;

      const normRaw = normalizePunctuation(row.text);
      const normLower = normRaw.toLowerCase();
      const positions: number[] = [];
      let matched = true;
      for (let i = 0; i < rawTerms.length; i++) {
        const rawTerm = rawTerms[i]!;
        if (options.caseSensitiveLord && rawTerm === 'LORD') {
          if (!/\bLORD\b/.test(normRaw)) {
            matched = false;
            break;
          }
          positions.push(normRaw.indexOf('LORD'));
        } else {
          const idx = normLower.indexOf(lowerTerms[i]!);
          if (idx === -1) {
            matched = false;
            break;
          }
          positions.push(idx);
        }
      }
      if (!matched) continue;
      scored.push({
        item,
        row,
        score: scoreVerseMatch({ normLower, fullPhraseLower, wordBoundaryRegexes, positions }),
      });
    }
    // Stable sort keeps corpus (canon) order among equal scores in relevance mode
    const sorted =
      sortMode === 'canon'
        ? scored.sort((a, b) => compareCanonOrder(a.row, b.row))
        : scored.sort((a, b) => b.score - a.score);
    const results = sorted.slice(0, limit).map((s) => s.item);
    return {
      items: results,
      bookMatches,
      referenceMatch,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      terms: rawTerms,
    };
  }

  async search(
    rawQuery: string,
    scope: SearchScopeFilter = 'ALL',
    bookIdFilter?: number,
    limit = 150,
  ): Promise<SearchResultItem[]> {
    const res = await this.searchDetailed(rawQuery, scope, bookIdFilter, {}, limit);
    return res.items;
  }

  async parseReference(input: string): Promise<{ book: BookEntity; chapter: number; verse: number } | null> {
    if (!input.trim()) return null;
    const books = await this.getBooks();
    return parseReferenceWithBooks(input, books);
  }
}

export const bibleRepo = new BibleRepository();
