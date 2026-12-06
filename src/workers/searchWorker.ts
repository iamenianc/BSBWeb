import type { SearchVerseRow } from '../data/models';

export interface SearchWorkerRequest {
  id: number;
  corpusUrl: string;
  rawQuery: string;
  rawTerms: string[];
  scopedBookIds: number[];
  caseSensitiveLord: boolean;
  limit: number;
  refTarget: { bookId: number; chapter: number; verse: number } | null;
}

export interface SearchWorkerResponse {
  id: number;
  rows: SearchVerseRow[];
  referenceRow: SearchVerseRow | null;
  elapsedMs: number;
  error?: string;
}

interface IndexedVerse {
  row: SearchVerseRow;
  normRaw: string;
  normLower: string;
  order: number;
}

let cachedUrl = '';
let corpusPromise: Promise<IndexedVerse[]> | null = null;

function normalizePunctuation(input: string): string {
  return input
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013|\u2014/g, '-');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function loadCorpus(url: string): Promise<IndexedVerse[]> {
  if (corpusPromise && cachedUrl === url) return corpusPromise;
  cachedUrl = url;
  corpusPromise = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load search corpus (${res.status})`);
    const raw = await res.text();
    const lines = raw.split('\n');
    const out: IndexedVerse[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 5) continue;
      const bookId = Number(parts[0]);
      const chapter = Number(parts[1]);
      const verse = Number(parts[2]);
      const firstBlockId = Number(parts[3]);
      if (Number.isNaN(bookId) || Number.isNaN(chapter) || Number.isNaN(verse)) continue;
      const text = parts.slice(4).join('\t').replace(/\r$/, '');
      const normRaw = normalizePunctuation(text);
      out.push({
        row: { bookId, chapter, verse, firstBlockId, text },
        normRaw,
        normLower: normRaw.toLowerCase(),
        order: out.length,
      });
    }
    return out;
  })().catch((err) => {
    corpusPromise = null;
    throw err;
  });
  return corpusPromise;
}

self.onmessage = async (event: MessageEvent<SearchWorkerRequest>) => {
  const req = event.data;
  const t0 = performance.now();
  try {
    const corpus = await loadCorpus(req.corpusUrl);
    const scopedSet = new Set(req.scopedBookIds);

    let referenceRow: SearchVerseRow | null = null;
    if (req.refTarget && scopedSet.has(req.refTarget.bookId)) {
      const { bookId, chapter, verse } = req.refTarget;
      let fallbackChapterRow: SearchVerseRow | null = null;
      for (const entry of corpus) {
        if (entry.row.bookId === bookId && entry.row.chapter === chapter) {
          if (!fallbackChapterRow) fallbackChapterRow = entry.row;
          if (entry.row.verse === verse) {
            referenceRow = entry.row;
            break;
          }
        }
      }
      if (!referenceRow) referenceRow = fallbackChapterRow;
    }

    const lowerTerms = req.rawTerms.map((t) => t.toLowerCase());
    if (lowerTerms.length === 0) {
      const resp: SearchWorkerResponse = {
        id: req.id,
        rows: [],
        referenceRow,
        elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      };
      self.postMessage(resp);
      return;
    }

    const fullPhraseLower = normalizePunctuation(req.rawQuery)
      .replace(/"/g, '')
      .trim()
      .toLowerCase();
    const wordBoundaryRegexes = lowerTerms.map(
      (term) => new RegExp(`\\b${escapeRegExp(term)}\\b`),
    );

    const scored: Array<{ row: SearchVerseRow; score: number; order: number }> = [];

    for (const entry of corpus) {
      if (!scopedSet.has(entry.row.bookId)) continue;

      let matched = true;
      const positions: number[] = [];
      for (let i = 0; i < req.rawTerms.length; i++) {
        const rawTerm = req.rawTerms[i]!;
        const lowerTerm = lowerTerms[i]!;
        if (req.caseSensitiveLord && rawTerm === 'LORD') {
          if (!/\bLORD\b/.test(entry.normRaw)) {
            matched = false;
            break;
          }
          positions.push(entry.normRaw.indexOf('LORD'));
        } else {
          const idx = entry.normLower.indexOf(lowerTerm);
          if (idx === -1) {
            matched = false;
            break;
          }
          positions.push(idx);
        }
      }
      if (!matched) continue;

      // Relevance scoring
      let score = 0;
      if (fullPhraseLower.length > 0 && entry.normLower.includes(fullPhraseLower)) {
        score += 40;
      }
      for (let i = 0; i < wordBoundaryRegexes.length; i++) {
        if (wordBoundaryRegexes[i]!.test(entry.normLower)) {
          score += 12;
        }
      }
      if (positions.length > 1) {
        let inOrder = true;
        for (let i = 1; i < positions.length; i++) {
          if (positions[i]! < positions[i - 1]!) {
            inOrder = false;
            break;
          }
        }
        if (inOrder) score += 15;
      }
      // Subtle brevity preference for tighter matches
      score += Math.max(0, 5 - Math.floor(entry.normLower.length / 80));

      scored.push({ row: entry.row, score, order: entry.order });
    }

    scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.order - b.order));
    const topRows = scored.slice(0, req.limit).map((s) => s.row);

    const resp: SearchWorkerResponse = {
      id: req.id,
      rows: topRows,
      referenceRow,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
    };
    self.postMessage(resp);
  } catch (err) {
    const resp: SearchWorkerResponse = {
      id: req.id,
      rows: [],
      referenceRow: null,
      elapsedMs: Math.max(1, Math.round(performance.now() - t0)),
      error: err instanceof Error ? err.message : 'Search worker failed',
    };
    self.postMessage(resp);
  }
};
