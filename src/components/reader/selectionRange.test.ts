import { describe, expect, it } from 'vitest';
import { orderRange } from './selectionRange';

describe('orderRange', () => {
  it('orders reversed positions', () => {
    expect(orderRange({ verse: 2, word: 1 }, { verse: 1, word: 0 })).toEqual({
      start: { verse: 1, word: 0 },
      end: { verse: 2, word: 1 },
    });
  });

  it('orders within a verse and keeps equal positions', () => {
    expect(orderRange({ verse: 1, word: 4 }, { verse: 1, word: 2 }).start.word).toBe(2);
    const p = { verse: 3, word: 0 };
    expect(orderRange(p, p)).toEqual({ start: p, end: p });
  });
});
