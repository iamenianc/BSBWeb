// Shared relevance scoring and canon-order comparison for Scripture search.
// Used by both the search Web Worker and the main-thread fallback so both
// paths rank results identically.

export type SearchSortMode = 'relevance' | 'canon';

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildWordBoundaryRegexes(lowerTerms: string[]): RegExp[] {
  return lowerTerms.map((term) => new RegExp(`\\b${escapeRegExp(term)}\\b`));
}

export interface CanonOrderRow {
  bookId: number;
  chapter: number;
  verse: number;
}

export function compareCanonOrder(a: CanonOrderRow, b: CanonOrderRow): number {
  return a.bookId - b.bookId || a.chapter - b.chapter || a.verse - b.verse;
}

export function scoreVerseMatch(options: {
  normLower: string;
  fullPhraseLower: string;
  wordBoundaryRegexes: RegExp[];
  positions: number[];
}): number {
  const { normLower, fullPhraseLower, wordBoundaryRegexes, positions } = options;
  let score = 0;
  if (fullPhraseLower.length > 0 && normLower.includes(fullPhraseLower)) {
    score += 40;
  }
  for (const regex of wordBoundaryRegexes) {
    if (regex.test(normLower)) {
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
  score += Math.max(0, 5 - Math.floor(normLower.length / 80));
  return score;
}