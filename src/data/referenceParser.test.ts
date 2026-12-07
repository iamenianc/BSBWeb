import { describe, expect, it } from 'vitest';
import type { BookEntity } from './models';
import {
  extractSearchTerms,
  matchBooks,
  normalizePunctuation,
  parseReferenceWithBooks,
} from './referenceParser';

function makeBook(
  overrides: Pick<BookEntity, 'id' | 'code' | 'name' | 'shortName' | 'testament' | 'genre' | 'chapterCount' | 'verseCount'>,
): BookEntity {
  return {
    toc1: overrides.name,
    toc2: overrides.name,
    toc3: overrides.shortName,
    mt1: overrides.name,
    mt2: '',
    protestantOrder: overrides.id,
    tanakhOrder: overrides.id,
    tanakhSection: overrides.genre,
    ...overrides,
  };
}

const SAMPLE_BOOKS: BookEntity[] = [
  makeBook({ id: 1, code: 'GEN', name: 'Genesis', shortName: 'Gen', testament: 'OT', genre: 'Law', chapterCount: 50, verseCount: 1533 }),
  makeBook({ id: 19, code: 'PSA', name: 'Psalms', shortName: 'Ps', testament: 'OT', genre: 'Poetry', chapterCount: 150, verseCount: 2461 }),
  makeBook({ id: 43, code: 'JHN', name: 'John', shortName: 'John', testament: 'NT', genre: 'Gospels', chapterCount: 21, verseCount: 879 }),
  makeBook({ id: 46, code: '1CO', name: '1 Corinthians', shortName: '1 Cor', testament: 'NT', genre: 'Epistles', chapterCount: 16, verseCount: 437 }),
  makeBook({ id: 62, code: '1JN', name: '1 John', shortName: '1 John', testament: 'NT', genre: 'Epistles', chapterCount: 5, verseCount: 105 }),
];

describe('referenceParser', () => {
  it('matches books by alias, ordinal, and prefix', () => {
    expect(matchBooks('jn', SAMPLE_BOOKS)[0]?.code).toBe('JHN');
    expect(matchBooks('1st cor', SAMPLE_BOOKS)[0]?.code).toBe('1CO');
    expect(matchBooks('psalm', SAMPLE_BOOKS)[0]?.code).toBe('PSA');
    expect(matchBooks('1jn', SAMPLE_BOOKS)[0]?.code).toBe('1JN');
    expect(matchBooks('   ', SAMPLE_BOOKS)).toEqual([]);
  });

  it('parses natural Bible references and clamps chapter bounds', () => {
    expect(parseReferenceWithBooks('Jn 3:16', SAMPLE_BOOKS)).toEqual({
      book: SAMPLE_BOOKS[2],
      chapter: 3,
      verse: 16,
    });
    expect(parseReferenceWithBooks('1 Cor 13', SAMPLE_BOOKS)).toEqual({
      book: SAMPLE_BOOKS[3],
      chapter: 13,
      verse: 1,
    });
    // Clamps chapter to chapterCount
    expect(parseReferenceWithBooks('1 John 99:4', SAMPLE_BOOKS)).toEqual({
      book: SAMPLE_BOOKS[4],
      chapter: 5,
      verse: 4,
    });
    expect(parseReferenceWithBooks('not a reference', SAMPLE_BOOKS)).toBeNull();
  });

  it('normalizes typographic punctuation and extracts quoted search terms', () => {
    const normalized = normalizePunctuation('“living water” shepherd* — LORD’s');
    expect(normalized).toBe('"living water" shepherd* - LORD\'s');
    expect(extractSearchTerms(normalized)).toEqual(['living water', 'shepherd', '-', "LORD's"]);
  });
});
