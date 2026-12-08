export interface WordPos {
  verse: number;
  word: number;
}

export interface WordRange {
  start: WordPos;
  end: WordPos;
}

function comparePos(a: WordPos, b: WordPos): number {
  return a.verse !== b.verse ? a.verse - b.verse : a.word - b.word;
}

/** Orders two positions so that `start` is never after `end`. */
export function orderRange(a: WordPos, b: WordPos): WordRange {
  return comparePos(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a };
}
