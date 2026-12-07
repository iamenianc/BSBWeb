import {
  type BibleTocPayload,
  type BlockEntity,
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
  type FootnoteEntity,
  type InlineSpanEntity,
  type OmittedVerseEntity,
  POETRY_STYLES,
  type SearchResultItem,
  type SearchScopeFilter,
  type SearchVerseRow,
  type SectionSummariesPayload,
  type SectionSummary,
  type VerseSegmentEntity,
  verseKey,
} from './models';
import { buildWordAnchor, tokenizeWords } from './wordAnchor';
import type { SearchWorkerRequest, SearchWorkerResponse } from '../workers/searchWorker';

const REF_PATTERN = /^([1-3]?\s*[A-Za-z. ]+?)\s+(\d+)(?:\s*[:.\s]\s*(\d+))?$/;

const BOOK_ALIASES: Record<string, string> = {
  gn: 'GEN', ge: 'GEN', gen: 'GEN',
  ex: 'EXO', exo: 'EXO', exod: 'EXO',
  lv: 'LEV', le: 'LEV', lev: 'LEV',
  nm: 'NUM', nu: 'NUM', num: 'NUM', numb: 'NUM',
  dt: 'DEU', de: 'DEU', deu: 'DEU', deut: 'DEU',
  jos: 'JOS', josh: 'JOS',
  jdg: 'JDG', jg: 'JDG', judg: 'JDG',
  ru: 'RUT', rut: 'RUT',
  '1sa': '1SA', '1sm': '1SA', '1sam': '1SA',
  '2sa': '2SA', '2sm': '2SA', '2sam': '2SA',
  '1ki': '1KI', '1kg': '1KI', '1kgs': '1KI',
  '2ki': '2KI', '2kg': '2KI', '2kgs': '2KI',
  '1ch': '1CH', '1chr': '1CH', '1chron': '1CH',
  '2ch': '2CH', '2chr': '2CH', '2chron': '2CH',
  ezr: 'EZR', ne: 'NEH', neh: 'NEH',
  es: 'EST', est: 'EST', esth: 'EST',
  jb: 'JOB',
  ps: 'PSA', psa: 'PSA', psalm: 'PSA', psalms: 'PSA',
  pr: 'PRO', pro: 'PRO', prv: 'PRO', prov: 'PRO',
  ec: 'ECC', ecc: 'ECC', eccl: 'ECC', eccles: 'ECC', qoheleth: 'ECC',
  song: 'SNG', sng: 'SNG', sos: 'SNG', 'song of songs': 'SNG', canticles: 'SNG', cant: 'SNG',
  is: 'ISA', isa: 'ISA',
  je: 'JER', jer: 'JER',
  la: 'LAM', lam: 'LAM',
  ez: 'EZK', eze: 'EZK', ezk: 'EZK', ezek: 'EZK',
  da: 'DAN', dn: 'DAN', dan: 'DAN',
  ho: 'HOS', hos: 'HOS',
  jl: 'JOL', jol: 'JOL',
  am: 'AMO', amo: 'AMO',
  ob: 'OBA', oba: 'OBA', obad: 'OBA',
  jnh: 'JON', jon: 'JON',
  mi: 'MIC', mic: 'MIC',
  na: 'NAM', nam: 'NAM', nah: 'NAM',
  hab: 'HAB',
  zp: 'ZEP', zep: 'ZEP', zeph: 'ZEP',
  hg: 'HAG', hag: 'HAG',
  zc: 'ZEC', zec: 'ZEC', zech: 'ZEC',
  ml: 'MAL', mal: 'MAL',
  mt: 'MAT', mat: 'MAT', matt: 'MAT',
  mk: 'MRK', mr: 'MRK', mrk: 'MRK', mar: 'MRK',
  lk: 'LUK', lu: 'LUK', luk: 'LUK',
  jn: 'JHN', jh: 'JHN', jhn: 'JHN', joh: 'JHN',
  ac: 'ACT', act: 'ACT', acts: 'ACT',
  rm: 'ROM', ro: 'ROM', rom: 'ROM',
  '1co': '1CO', '1cor': '1CO',
  '2co': '2CO', '2cor': '2CO',
  ga: 'GAL', gal: 'GAL',
  ep: 'EPH', eph: 'EPH',
  php: 'PHP', phil: 'PHP', pp: 'PHP',
  co: 'COL', col: 'COL',
  '1th': '1TH', '1thes': '1TH', '1thess': '1TH',
  '2th': '2TH', '2thes': '2TH', '2thess': '2TH',
  '1ti': '1TI', '1tm': '1TI', '1tim': '1TI',
  '2ti': '2TI', '2tm': '2TI', '2tim': '2TI',
  ti: 'TIT', tit: 'TIT',
  phm: 'PHM', phlm: 'PHM', pm: 'PHM',
  heb: 'HEB',
  ja: 'JAS', jm: 'JAS', jas: 'JAS',
  '1pe': '1PE', '1pt': '1PE', '1pet': '1PE',
  '2pe': '2PE', '2pt': '2PE', '2pet': '2PE',
  '1jn': '1JN', '1jh': '1JN', '1jhn': '1JN', '1jo': '1JN',
  '2jn': '2JN', '2jh': '2JN', '2jhn': '2JN', '2jo': '2JN',
  '3jn': '3JN', '3jh': '3JN', '3jhn': '3JN', '3jo': '3JN',
  jd: 'JUD', jud: 'JUD', jude: 'JUD',
  re: 'REV', rv: 'REV', rev: 'REV', apoc: 'REV', apocalypse: 'REV',
};

function normalizeBookQuery(input: string): string {
  return normalizePunctuation(input)
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\b1st\b/g, '1')
    .replace(/\b2nd\b/g, '2')
    .replace(/\b3rd\b/g, '3')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchBooks(
  rawQuery: string,
  books: BookEntity[],
  options: { mode?: 'picker' | 'search' } = {},
): BookEntity[] {
  const mode = options.mode ?? 'picker';
  const norm = normalizeBookQuery(rawQuery);
  const compact = norm.replace(/\s+/g, '');
  if (!compact) return [];

  const aliasCode = BOOK_ALIASES[norm] ?? BOOK_ALIASES[compact];
  const scored: Array<{ book: BookEntity; score: number; idx: number }> = [];

  for (let i = 0; i < books.length; i++) {
    const b = books[i];
    if (!b) continue;
    const name = b.name.toLowerCase();
    const shortName = b.shortName.toLowerCase();
    const code = b.code.toLowerCase();
    const mt1 = b.mt1.toLowerCase().trim();
    const compactName = name.replace(/\s+/g, '');
    const compactShort = shortName.replace(/\s+/g, '');
    const compactMt1 = mt1.replace(/\s+/g, '');

    let score = 0;
    if (
      aliasCode === b.code ||
      name === norm ||
      shortName === norm ||
      code === norm ||
      code === compact ||
      compactName === compact ||
      compactShort === compact ||
      (mt1 && (mt1 === norm || compactMt1 === compact))
    ) {
      score = 100;
    } else if (mode === 'picker' || (compact.length >= 4 && norm !== 'the')) {
      if (
        name.startsWith(norm) ||
        shortName.startsWith(norm) ||
        compactName.startsWith(compact) ||
        compactShort.startsWith(compact) ||
        (mt1 && (mt1.startsWith(norm) || compactMt1.startsWith(compact)))
      ) {
        score = 80;
      } else {
        const words = name.split(/\s+/).filter((w) => !/^[1-3]$/.test(w) && w !== 'of');
        if (words.some((w) => w.startsWith(norm) || w.startsWith(compact))) {
          score = 65;
        } else if (
          name.includes(norm) ||
          shortName.includes(norm) ||
          compactName.includes(compact) ||
          compactShort.includes(compact)
        ) {
          score = 50;
        }
      }
    }

    if (score > 0) {
      scored.push({ book: b, score, idx: i });
    }
  }

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return scored.map((s) => s.book);
}

function normalizePunctuation(input: string): string {
  return input
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013|\u2014/g, '-');
}

function extractSearchTerms(normalized: string): string[] {
  const out: string[] = [];
  const regex = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    const phrase = (m[1] ?? '').trim();
    const word = (m[2] ?? '').trim().replace(/\*$/, '');
    if (phrase) out.push(phrase);
    else if (word) out.push(word);
  }
  return out;
}

function createBookContent(bundle: BookBundle): BookContent {
  const segmentsByBlock = new Map<number, VerseSegmentEntity[]>();
  for (const s of bundle.segments) {
    const list = segmentsByBlock.get(s.blockId);
    if (list) list.push(s);
    else segmentsByBlock.set(s.blockId, [s]);
  }

  const spansByBlock = new Map<number, InlineSpanEntity[]>();
  for (const s of bundle.spans) {
    const list = spansByBlock.get(s.blockId);
    if (list) list.push(s);
    else spansByBlock.set(s.blockId, [s]);
  }

  const footnotesByBlock = new Map<number, FootnoteEntity[]>();
  const footnotesByVerse = new Map<string, FootnoteEntity[]>();
  for (const f of bundle.footnotes) {
    const bList = footnotesByBlock.get(f.blockId);
    if (bList) bList.push(f);
    else footnotesByBlock.set(f.blockId, [f]);

    const vk = verseKey(f.chapterNumber, f.verseNumber);
    const vList = footnotesByVerse.get(vk);
    if (vList) vList.push(f);
    else footnotesByVerse.set(vk, [f]);
  }

  const crossRefsByBlock = new Map<number, CrossRefEntity[]>();
  const crossRefsByVerse = new Map<string, CrossRefEntity[]>();
  for (const c of bundle.crossRefs) {
    const bList = crossRefsByBlock.get(c.sourceBlockId);
    if (bList) bList.push(c);
    else crossRefsByBlock.set(c.sourceBlockId, [c]);

    const vk = verseKey(c.sourceChapter, c.sourceVerse);
    const vList = crossRefsByVerse.get(vk);
    if (vList) vList.push(c);
    else crossRefsByVerse.set(vk, [c]);
  }

  const omittedByVerse = new Map<string, OmittedVerseEntity>();
  for (const o of bundle.omittedVerses) {
    omittedByVerse.set(verseKey(o.chapterNumber, o.verseNumber), o);
  }

  const blocksByChapter = new Map<number, BlockEntity[]>();
  const firstContentBlockIdByVerse = new Map<string, number>();
  const lastContentBlockIdByVerse = new Map<string, number>();
  for (const b of bundle.blocks) {
    const list = blocksByChapter.get(b.chapterNumber);
    if (list) list.push(b);
    else blocksByChapter.set(b.chapterNumber, [b]);

    if (b.isHeading === 0 && b.isParallelRef === 0 && b.style !== 'b') {
      const segs = segmentsByBlock.get(b.id);
      if (segs && segs.length > 0) {
        for (const seg of segs) {
          const vk = verseKey(b.chapterNumber, seg.verseNumber);
          if (!firstContentBlockIdByVerse.has(vk)) firstContentBlockIdByVerse.set(vk, b.id);
          lastContentBlockIdByVerse.set(vk, b.id);
        }
      } else if (b.startVerse != null) {
        const ev = b.endVerse ?? b.startVerse;
        for (let v = b.startVerse; v <= ev; v++) {
          const vk = verseKey(b.chapterNumber, v);
          if (!firstContentBlockIdByVerse.has(vk)) firstContentBlockIdByVerse.set(vk, b.id);
          lastContentBlockIdByVerse.set(vk, b.id);
        }
      }
    }
  }

  // Compute cumulative whole-verse word offsets across multi-line poetic segments
  const byVerse = new Map<string, Array<{ b: BlockEntity; seg: VerseSegmentEntity }>>();
  for (const b of bundle.blocks) {
    const segs = segmentsByBlock.get(b.id);
    if (!segs) continue;
    for (const seg of segs) {
      const vk = verseKey(seg.chapterNumber, seg.verseNumber);
      const list = byVerse.get(vk);
      if (list) list.push({ b, seg });
      else byVerse.set(vk, [{ b, seg }]);
    }
  }

  const segmentWordOffset = new Map<string, number>();
  for (const list of byVerse.values()) {
    list.sort((a, b) => a.seg.segmentIndex - b.seg.segmentIndex);
    let cumWords = 0;
    for (const { b, seg } of list) {
      segmentWordOffset.set(`${seg.chapterNumber}:${seg.verseNumber}:${seg.segmentIndex}`, cumWords);
      const segText = b.text.slice(
        Math.max(0, Math.min(seg.startChar, b.text.length)),
        Math.max(0, Math.min(seg.endChar, b.text.length)),
      );
      cumWords += tokenizeWords(segText).length;
    }
  }

  const verseText = (chapter: number, verse: number): string => {
    const chBlocks = blocksByChapter.get(chapter) ?? [];
    let out = '';
    let first = true;
    for (const b of chBlocks) {
      const segs = segmentsByBlock.get(b.id);
      if (!segs) continue;
      for (const seg of segs) {
        if (seg.verseNumber === verse) {
          const piece = b.text.slice(
            Math.max(0, Math.min(seg.startChar, b.text.length)),
            Math.max(0, Math.min(seg.endChar, b.text.length)),
          );
          if (!first) out += POETRY_STYLES.has(b.style) ? '\n' : ' ';
          out += piece;
          first = false;
        }
      }
    }
    return out;
  };

  const wordCountForVerse = (chapter: number, verse: number): number =>
    tokenizeWords(verseText(chapter, verse)).length;

  const maxVerseForChapter = (chapter: number): number => {
    const chBlocks = blocksByChapter.get(chapter) ?? [];
    let maxV = 0;
    for (const b of chBlocks) {
      const ev = b.endVerse ?? b.startVerse ?? 0;
      if (ev > maxV) maxV = ev;
    }
    if (maxV > 0) return maxV;
    return Math.max(1, bundle.chapters.find((c) => c.chapterNumber === chapter)?.verseCount ?? 1);
  };

  const extractWordRangeQuote = (
    chapter: number,
    startVerse: number,
    startWordIdx: number,
    endVerse: number,
    endWordIdx: number,
  ): string => {
    if (startVerse === endVerse) {
      return buildWordAnchor(verseText(chapter, startVerse), startWordIdx, endWordIdx).exactQuote;
    }
    const parts: string[] = [];
    for (let v = startVerse; v <= endVerse; v++) {
      const vText = verseText(chapter, v);
      const tokens = tokenizeWords(vText);
      if (tokens.length === 0) continue;
      const s = v === startVerse ? Math.max(0, Math.min(startWordIdx, tokens.length - 1)) : 0;
      const e = v === endVerse ? Math.max(s, Math.min(endWordIdx, tokens.length - 1)) : tokens.length - 1;
      const sTok = tokens[s];
      const eTok = tokens[e];
      if (sTok && eTok) {
        parts.push(vText.slice(sTok.startChar, eTok.endChar));
      }
    }
    return parts.join(' ');
  };

  return {
    book: bundle.book,
    chapters: bundle.chapters,
    blocks: bundle.blocks,
    segmentsByBlock,
    spansByBlock,
    footnotesByBlock,
    footnotesByVerse,
    crossRefsByBlock,
    crossRefsByVerse,
    omittedByVerse,
    firstContentBlockIdByVerse,
    lastContentBlockIdByVerse,
    segmentWordOffset,
    blocksForChapter: (ch) => blocksByChapter.get(ch) ?? [],
    verseText,
    wordCountForVerse,
    maxVerseForChapter,
    extractWordRangeQuote,
    wordOffsetForSegment: (seg) =>
      segmentWordOffset.get(`${seg.chapterNumber}:${seg.verseNumber}:${seg.segmentIndex}`) ?? 0,
  };
}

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
    options: { caseSensitiveLord?: boolean; genre?: string | null } = {},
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

    const results: SearchResultItem[] = [];
    for (const row of verses) {
      if (results.length >= limit) break;
      if (!scopedBookIds.has(row.bookId)) continue;
      const item = toResultItem(row);
      if (!item) continue;

      const normRaw = normalizePunctuation(row.text);
      const normLower = normRaw.toLowerCase();
      const matched = rawTerms.every((rawTerm, idx) => {
        if (options.caseSensitiveLord && rawTerm === 'LORD') {
          return /\bLORD\b/.test(normRaw);
        }
        const term = lowerTerms[idx];
        return term != null && normLower.includes(term);
      });
      if (matched) {
        results.push(item);
      }
    }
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
    const trimmed = input.trim();
    if (!trimmed) return null;
    const books = await this.getBooks();
    const match = REF_PATTERN.exec(trimmed);
    if (!match || !match[1]) return null;

    const chapter = Number(match[2]) || 1;
    const verse = Number(match[3]) || 1;
    const matched = matchBooks(match[1], books, { mode: 'picker' })[0];

    if (!matched) return null;
    return {
      book: matched,
      chapter: Math.max(1, Math.min(chapter, matched.chapterCount)),
      verse: Math.max(1, verse),
    };
  }
}

export const bibleRepo = new BibleRepository();
