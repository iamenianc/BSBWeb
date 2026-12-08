export interface WordPos {
  verse: number;
  word: number;
}

export interface WordRange {
  start: WordPos;
  end: WordPos;
}

export interface ChapterWordSource {
  wordCountForVerse: (chapter: number, verse: number) => number;
  maxVerseForChapter: (chapter: number) => number;
}

export type RangeEdge = 'start' | 'end';

function comparePos(a: WordPos, b: WordPos): number {
  return a.verse !== b.verse ? a.verse - b.verse : a.word - b.word;
}

/** Orders two positions so that `start` is never after `end`. */
export function orderRange(a: WordPos, b: WordPos): WordRange {
  return comparePos(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a };
}

/**
 * Moves a position by whole words, crossing verse boundaries within a chapter.
 * Verses with no words are skipped; the result is clamped to the chapter bounds.
 */
export function stepWord(
  src: ChapterWordSource,
  chapter: number,
  pos: WordPos,
  delta: number,
): WordPos {
  const maxVerse = src.maxVerseForChapter(chapter);
  let { verse, word } = pos;
  let remaining = delta;
  while (remaining !== 0) {
    if (remaining > 0) {
      const count = src.wordCountForVerse(chapter, verse);
      if (word + 1 < count) {
        word += 1;
        remaining -= 1;
        continue;
      }
      let next = verse + 1;
      while (next <= maxVerse && src.wordCountForVerse(chapter, next) === 0) next += 1;
      if (next > maxVerse) break;
      verse = next;
      word = 0;
      remaining -= 1;
    } else {
      if (word > 0) {
        word -= 1;
        remaining += 1;
        continue;
      }
      let prev = verse - 1;
      while (prev >= 1 && src.wordCountForVerse(chapter, prev) === 0) prev -= 1;
      if (prev < 1) break;
      verse = prev;
      word = Math.max(0, src.wordCountForVerse(chapter, prev) - 1);
      remaining += 1;
    }
  }
  return { verse, word };
}

/**
 * Nudges one edge of a range by `delta` words. An edge can never cross the other one,
 * so the range always keeps at least one word.
 */
export function adjustRange(
  src: ChapterWordSource,
  chapter: number,
  range: WordRange,
  edge: RangeEdge,
  delta: number,
): WordRange {
  if (edge === 'start') {
    const moved = stepWord(src, chapter, range.start, delta);
    return { start: comparePos(moved, range.end) > 0 ? range.end : moved, end: range.end };
  }
  const moved = stepWord(src, chapter, range.end, delta);
  return { start: range.start, end: comparePos(moved, range.start) < 0 ? range.start : moved };
}
