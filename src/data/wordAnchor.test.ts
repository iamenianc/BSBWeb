import { describe, expect, it } from 'vitest';
import { buildWordAnchor, resolveSegmentCharRange, tokenizeWords } from './wordAnchor';

describe('wordAnchor', () => {
  it('tokenizes words with exact character offsets', () => {
    const tokens = tokenizeWords('In the beginning, God created');
    expect(tokens).toEqual([
      { wordIndex: 0, startChar: 0, endChar: 2, text: 'In' },
      { wordIndex: 1, startChar: 3, endChar: 6, text: 'the' },
      { wordIndex: 2, startChar: 7, endChar: 17, text: 'beginning,' },
      { wordIndex: 3, startChar: 18, endChar: 21, text: 'God' },
      { wordIndex: 4, startChar: 22, endChar: 29, text: 'created' },
    ]);
  });

  it('builds clamped word anchors and exact quotes', () => {
    const text = 'The LORD is my shepherd; I shall not want.';
    expect(buildWordAnchor(text, 1, 4)).toEqual({
      startWordIdx: 1,
      endWordIdx: 4,
      exactQuote: 'LORD is my shepherd;',
    });

    // Clamps out-of-bounds indices safely
    expect(buildWordAnchor(text, -5, 999)).toEqual({
      startWordIdx: 0,
      endWordIdx: 8,
      exactQuote: text,
    });

    expect(buildWordAnchor('   ', 0, 2)).toEqual({
      startWordIdx: 0,
      endWordIdx: 0,
      exactQuote: '',
    });
  });

  it('resolves multi-segment character ranges with word offsets', () => {
    const seg1 = 'He makes me lie down'; // 5 words (offset 0..4)
    const seg2 = 'in green pastures;'; // 3 words (offset 5..7)

    expect(resolveSegmentCharRange(seg1, 0, 2, 6)).toEqual([9, seg1.length]);
    expect(resolveSegmentCharRange(seg2, 5, 2, 6)).toEqual([0, 8]); // "in green"
    expect(resolveSegmentCharRange(seg2, 5, 0, 4)).toBeNull();
  });
});
