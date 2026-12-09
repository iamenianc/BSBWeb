import { describe, expect, it } from 'vitest';
import {
  blockGutterEntryHeight,
  layoutGutterTops,
  type BlockGutterEntry,
} from './BlockGutter';

describe('blockGutterEntryHeight', () => {
  it('sizes single-glyph and stacked entries', () => {
    const sigilOnly: BlockGutterEntry = { verse: 17, sigil: { footnotes: 1, crossRefs: 0 } };
    const both: BlockGutterEntry = { verse: 17, sigil: { footnotes: 1, crossRefs: 1 }, noteKey: '45:1:17' };
    expect(blockGutterEntryHeight(sigilOnly)).toBe(18);
    expect(blockGutterEntryHeight(both)).toBe(39);
    expect(blockGutterEntryHeight({ verse: 1 })).toBe(0);
  });
});

describe('layoutGutterTops', () => {
  it('keeps distinct measured verse lines untouched', () => {
    const tops = layoutGutterTops([
      { verse: 16, top: 146, height: 18 },
      { verse: 17, top: 208, height: 18 },
    ]);
    expect(tops.get(16)).toBe(146);
    expect(tops.get(17)).toBe(208);
  });

  it('cascades crowded entries downward so glyphs never overlap', () => {
    const tops = layoutGutterTops([
      { verse: 1, top: 100, height: 18 },
      { verse: 2, top: 104, height: 18 },
      { verse: 3, top: 110, height: 39 },
    ]);
    expect(tops.get(1)).toBe(100);
    expect(tops.get(2)!).toBeGreaterThanOrEqual(100 + 18 + 3);
    expect(tops.get(3)!).toBeGreaterThanOrEqual(tops.get(2)! + 18 + 3);
  });

  it('stacks unmeasurable verses after measured ones in verse order', () => {
    const tops = layoutGutterTops([
      { verse: 5, top: null, height: 18 },
      { verse: 3, top: 100, height: 18 },
    ]);
    expect(tops.get(3)).toBe(100);
    expect(tops.get(5)).toBe(100 + 18 + 3);
  });

  it('handles empty input', () => {
    expect(layoutGutterTops([]).size).toBe(0);
  });
});