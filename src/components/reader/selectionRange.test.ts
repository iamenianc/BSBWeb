import { describe, expect, it } from 'vitest';
import { adjustRange, orderRange, stepWord, type ChapterWordSource } from './selectionRange';

// Chapter with verses 1..4 having 3, 2, 0, 2 words.
const words: Record<number, number> = { 1: 3, 2: 2, 3: 0, 4: 2 };
const src: ChapterWordSource = {
  wordCountForVerse: (_c, v) => words[v] ?? 0,
  maxVerseForChapter: () => 4,
};

describe('selectionRange', () => {
  it('orders reversed positions', () => {
    expect(orderRange({ verse: 2, word: 1 }, { verse: 1, word: 0 })).toEqual({
      start: { verse: 1, word: 0 },
      end: { verse: 2, word: 1 },
    });
  });

  it('steps across verse boundaries and skips empty verses', () => {
    expect(stepWord(src, 1, { verse: 1, word: 2 }, 1)).toEqual({ verse: 2, word: 0 });
    expect(stepWord(src, 1, { verse: 2, word: 1 }, 1)).toEqual({ verse: 4, word: 0 });
    expect(stepWord(src, 1, { verse: 4, word: 0 }, -1)).toEqual({ verse: 2, word: 1 });
  });

  it('clamps at chapter bounds', () => {
    expect(stepWord(src, 1, { verse: 4, word: 1 }, 5)).toEqual({ verse: 4, word: 1 });
    expect(stepWord(src, 1, { verse: 1, word: 0 }, -5)).toEqual({ verse: 1, word: 0 });
  });

  it('never lets edges cross', () => {
    const range = { start: { verse: 1, word: 1 }, end: { verse: 1, word: 1 } };
    expect(adjustRange(src, 1, range, 'start', 1)).toEqual(range);
    expect(adjustRange(src, 1, range, 'end', -1)).toEqual(range);
    expect(adjustRange(src, 1, range, 'end', 1).end).toEqual({ verse: 1, word: 2 });
  });
});
