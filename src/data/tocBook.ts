// The front-matter Table of Contents is a discrete book (id 0), not an
// appendix of Genesis: navigation, stepping, hashing, and the reader render
// against this identity like any other book.
import type { BookContent, BookEntity } from './models';

export const TOC_BOOK_ID = 0;

export const TOC_BOOK: BookEntity = {
  id: TOC_BOOK_ID,
  code: 'TOC',
  name: 'Table of Contents',
  shortName: 'TOC',
  toc1: '',
  toc2: '',
  toc3: '',
  mt1: '',
  mt2: '',
  testament: 'FRONT',
  genre: 'Front Matter',
  protestantOrder: 0,
  tanakhOrder: 0,
  tanakhSection: '',
  chapterCount: 1,
  verseCount: 0,
};

// The TOC book carries no scripture blocks; the reader renders the
// BibleFrontMatterToc component in place of chapter content.
export function buildTocBookContent(): BookContent {
  return {
    book: TOC_BOOK,
    chapters: [],
    blocks: [],
    segmentsByBlock: new Map(),
    spansByBlock: new Map(),
    footnotesByBlock: new Map(),
    footnotesByVerse: new Map(),
    crossRefsByBlock: new Map(),
    crossRefsByVerse: new Map(),
    omittedByVerse: new Map(),
    firstContentBlockIdByVerse: new Map(),
    lastContentBlockIdByVerse: new Map(),
    segmentWordOffset: new Map(),
    blocksForChapter: () => [],
    verseText: () => '',
    wordCountForVerse: () => 0,
    maxVerseForChapter: () => 0,
    extractWordRangeQuote: () => '',
    wordOffsetForSegment: () => 0,
  };
}