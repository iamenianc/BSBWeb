import { useMemo } from 'react';
import type {
  BookContent,
  BookEntity,
  HighlightItem,
  WebUserArchive,
} from '../../data/models';
import type { BookApparatus, GutterSiglumEntry } from '../ChapterBlocks';

const HISTORICAL_PREFIX_CODES = new Set(['1SA', '2SA', '1KI', '2KI', '1CH', '2CH']);
const EYEBROW_IS_TITLE_CODES = new Set(['ACT', 'REV']);

export function resolveBookTitleHeader(book: BookEntity): {
  eyebrow: string | null;
  mainTitle: string;
} {
  const code = book.code.toUpperCase();
  if (HISTORICAL_PREFIX_CODES.has(code)) {
    return { eyebrow: null, mainTitle: book.name };
  }
  if (EYEBROW_IS_TITLE_CODES.has(code)) {
    return { eyebrow: null, mainTitle: book.mt2 || book.name };
  }
  const mt1 = book.mt1?.trim() || book.name;
  const mt2 = book.mt2?.trim() || null;
  if (mt2 && mt2.toLowerCase() !== mt1.toLowerCase()) {
    return { eyebrow: mt2, mainTitle: mt1 };
  }
  return { eyebrow: null, mainTitle: mt1 };
}

export function computeBookApparatus(bc: BookContent): BookApparatus {
  const siglaPerBlock = new Map<number, Map<number, { footnotes: number; crossRefs: number }>>();
  const endNotesVersesByBlock = new Map<number, Array<{ chapter: number; verse: number }>>();

  const bump = (vKeyStr: string, fnCount: number, xrCount: number) => {
    if (fnCount <= 0 && xrCount <= 0) return;
    const bId = bc.firstContentBlockIdByVerse.get(vKeyStr);
    if (bId == null) return;
    const [, vStr] = vKeyStr.split(':');
    const vNum = Number(vStr);
    if (!Number.isFinite(vNum)) return;
    let perVerse = siglaPerBlock.get(bId);
    if (!perVerse) {
      perVerse = new Map();
      siglaPerBlock.set(bId, perVerse);
    }
    const cur = perVerse.get(vNum) ?? { footnotes: 0, crossRefs: 0 };
    cur.footnotes += fnCount;
    cur.crossRefs += xrCount;
    perVerse.set(vNum, cur);
  };

  for (const [vKeyStr, fns] of bc.footnotesByVerse.entries()) {
    bump(vKeyStr, fns.length, 0);
  }
  for (const [vKeyStr, xrs] of bc.crossRefsByVerse.entries()) {
    bump(vKeyStr, 0, xrs.length);
  }

  const gutterSiglaByBlock = new Map<number, GutterSiglumEntry[]>();
  for (const [blockId, perVerse] of siglaPerBlock.entries()) {
    const list = [...perVerse.entries()]
      .map(([verse, counts]) => ({ verse, ...counts }))
      .sort((a, b) => a.verse - b.verse);
    gutterSiglaByBlock.set(blockId, list);
  }

  for (const [vKeyStr, bId] of bc.lastContentBlockIdByVerse.entries()) {
    const [chStr, vStr] = vKeyStr.split(':');
    const ch = Number(chStr);
    const v = Number(vStr);
    if (!Number.isFinite(ch) || !Number.isFinite(v)) continue;
    const list = endNotesVersesByBlock.get(bId);
    const entry = { chapter: ch, verse: v };
    if (list) list.push(entry);
    else endNotesVersesByBlock.set(bId, [entry]);
  }
  return { gutterSiglaByBlock, endNotesVersesByBlock };
}

export function useReaderArchiveMaps(archive: WebUserArchive, collapsedNotes: Set<string>) {
  const highlightsByBookChapter = useMemo(() => {
    const map = new Map<string, HighlightItem[]>();
    for (const h of archive.highlights) {
      const key = `${h.bookId}:${h.chapterNumber}`;
      const list = map.get(key);
      if (list) list.push(h);
      else map.set(key, [h]);
    }
    return map;
  }, [archive.highlights]);

  const notesByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of archive.notes) {
      map.set(`${n.bookId}:${n.chapterNumber}:${n.verseNumber}`, n.body);
    }
    return map;
  }, [archive.notes]);

  const notesByBookChapter = useMemo(() => {
    const map = new Map<string, Map<number, string>>();
    for (const n of archive.notes) {
      const chKey = `${n.bookId}:${n.chapterNumber}`;
      let chMap = map.get(chKey);
      if (!chMap) {
        chMap = new Map<number, string>();
        map.set(chKey, chMap);
      }
      chMap.set(n.verseNumber, n.body);
    }
    return map;
  }, [archive.notes]);

  const bookmarksByBookChapter = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const b of archive.bookmarks) {
      const chKey = `${b.bookId}:${b.chapterNumber}`;
      let chSet = map.get(chKey);
      if (!chSet) {
        chSet = new Set<number>();
        map.set(chKey, chSet);
      }
      chSet.add(b.verseNumber);
    }
    return map;
  }, [archive.bookmarks]);

  const collapsedByBookChapter = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const k of collapsedNotes) {
      const parts = k.split(':');
      if (parts.length !== 3) continue;
      const chKey = `${parts[0]}:${parts[1]}`;
      const v = Number(parts[2]);
      if (!Number.isFinite(v)) continue;
      let chSet = map.get(chKey);
      if (!chSet) {
        chSet = new Set<number>();
        map.set(chKey, chSet);
      }
      chSet.add(v);
    }
    return map;
  }, [collapsedNotes]);

  return {
    highlightsByBookChapter,
    notesByKey,
    notesByBookChapter,
    bookmarksByBookChapter,
    collapsedByBookChapter,
  };
}
