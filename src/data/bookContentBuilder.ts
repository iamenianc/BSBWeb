import {
  type BlockEntity,
  type BookBundle,
  type BookContent,
  type CrossRefEntity,
  type FootnoteEntity,
  type InlineSpanEntity,
  type OmittedVerseEntity,
  POETRY_STYLES,
  type VerseSegmentEntity,
  verseKey,
} from './models';
import { buildWordAnchor, tokenizeWords } from './wordAnchor';

export function createBookContent(bundle: BookBundle): BookContent {
  const segmentsByBlock = new Map<number, VerseSegmentEntity[]>();
  for (const s of bundle.segments) {
    const list = segmentsByBlock.get(s.blockId);
    if (list) list.push(s);
    else segmentsByBlock.set(s.blockId, [s]);
  }

  const spansByBlock = new Map<number, InlineSpanEntity[]>();
  for (const s of bundle.spans) {
    const list = spansByBlock.get(s.blockId);
    if (list) list.push(s);
    else spansByBlock.set(s.blockId, [s]);
  }

  const footnotesByBlock = new Map<number, FootnoteEntity[]>();
  const footnotesByVerse = new Map<string, FootnoteEntity[]>();
  for (const f of bundle.footnotes) {
    const bList = footnotesByBlock.get(f.blockId);
    if (bList) bList.push(f);
    else footnotesByBlock.set(f.blockId, [f]);

    const vk = verseKey(f.chapterNumber, f.verseNumber);
    const vList = footnotesByVerse.get(vk);
    if (vList) vList.push(f);
    else footnotesByVerse.set(vk, [f]);
  }

  const crossRefsByBlock = new Map<number, CrossRefEntity[]>();
  const crossRefsByVerse = new Map<string, CrossRefEntity[]>();
  for (const c of bundle.crossRefs) {
    const bList = crossRefsByBlock.get(c.sourceBlockId);
    if (bList) bList.push(c);
    else crossRefsByBlock.set(c.sourceBlockId, [c]);

    const vk = verseKey(c.sourceChapter, c.sourceVerse);
    const vList = crossRefsByVerse.get(vk);
    if (vList) vList.push(c);
    else crossRefsByVerse.set(vk, [c]);
  }

  const omittedByVerse = new Map<string, OmittedVerseEntity>();
  for (const o of bundle.omittedVerses) {
    omittedByVerse.set(verseKey(o.chapterNumber, o.verseNumber), o);
  }

  const blocksByChapter = new Map<number, BlockEntity[]>();
  const firstContentBlockIdByVerse = new Map<string, number>();
  const lastContentBlockIdByVerse = new Map<string, number>();
  for (const b of bundle.blocks) {
    const list = blocksByChapter.get(b.chapterNumber);
    if (list) list.push(b);
    else blocksByChapter.set(b.chapterNumber, [b]);

    if (b.isHeading === 0 && b.isParallelRef === 0 && b.style !== 'b') {
      const segs = segmentsByBlock.get(b.id);
      if (segs && segs.length > 0) {
        for (const seg of segs) {
          const vk = verseKey(b.chapterNumber, seg.verseNumber);
          if (!firstContentBlockIdByVerse.has(vk)) firstContentBlockIdByVerse.set(vk, b.id);
          lastContentBlockIdByVerse.set(vk, b.id);
        }
      } else if (b.startVerse != null) {
        const ev = b.endVerse ?? b.startVerse;
        for (let v = b.startVerse; v <= ev; v++) {
          const vk = verseKey(b.chapterNumber, v);
          if (!firstContentBlockIdByVerse.has(vk)) firstContentBlockIdByVerse.set(vk, b.id);
          lastContentBlockIdByVerse.set(vk, b.id);
        }
      }
    }
  }

  // Compute cumulative whole-verse word offsets across multi-line poetic segments
  const byVerse = new Map<string, Array<{ b: BlockEntity; seg: VerseSegmentEntity }>>();
  for (const b of bundle.blocks) {
    const segs = segmentsByBlock.get(b.id);
    if (!segs) continue;
    for (const seg of segs) {
      const vk = verseKey(seg.chapterNumber, seg.verseNumber);
      const list = byVerse.get(vk);
      if (list) list.push({ b, seg });
      else byVerse.set(vk, [{ b, seg }]);
    }
  }

  const segmentWordOffset = new Map<string, number>();
  for (const list of byVerse.values()) {
    list.sort((a, b) => a.seg.segmentIndex - b.seg.segmentIndex);
    let cumWords = 0;
    for (const { b, seg } of list) {
      segmentWordOffset.set(`${seg.chapterNumber}:${seg.verseNumber}:${seg.segmentIndex}`, cumWords);
      const segText = b.text.slice(
        Math.max(0, Math.min(seg.startChar, b.text.length)),
        Math.max(0, Math.min(seg.endChar, b.text.length)),
      );
      cumWords += tokenizeWords(segText).length;
    }
  }

  const verseText = (chapter: number, verse: number): string => {
    const chBlocks = blocksByChapter.get(chapter) ?? [];
    let out = '';
    let first = true;
    for (const b of chBlocks) {
      const segs = segmentsByBlock.get(b.id);
      if (!segs) continue;
      for (const seg of segs) {
        if (seg.verseNumber === verse) {
          const piece = b.text.slice(
            Math.max(0, Math.min(seg.startChar, b.text.length)),
            Math.max(0, Math.min(seg.endChar, b.text.length)),
          );
          if (!first) out += POETRY_STYLES.has(b.style) ? '\n' : ' ';
          out += piece;
          first = false;
        }
      }
    }
    return out;
  };

  const wordCountForVerse = (chapter: number, verse: number): number =>
    tokenizeWords(verseText(chapter, verse)).length;

  const maxVerseForChapter = (chapter: number): number => {
    const chBlocks = blocksByChapter.get(chapter) ?? [];
    let maxV = 0;
    for (const b of chBlocks) {
      const ev = b.endVerse ?? b.startVerse ?? 0;
      if (ev > maxV) maxV = ev;
    }
    if (maxV > 0) return maxV;
    return Math.max(1, bundle.chapters.find((c) => c.chapterNumber === chapter)?.verseCount ?? 1);
  };

  const extractWordRangeQuote = (
    chapter: number,
    startVerse: number,
    startWordIdx: number,
    endVerse: number,
    endWordIdx: number,
  ): string => {
    if (startVerse === endVerse) {
      return buildWordAnchor(verseText(chapter, startVerse), startWordIdx, endWordIdx).exactQuote;
    }
    const parts: string[] = [];
    for (let v = startVerse; v <= endVerse; v++) {
      const vText = verseText(chapter, v);
      const tokens = tokenizeWords(vText);
      if (tokens.length === 0) continue;
      const s = v === startVerse ? Math.max(0, Math.min(startWordIdx, tokens.length - 1)) : 0;
      const e = v === endVerse ? Math.max(s, Math.min(endWordIdx, tokens.length - 1)) : tokens.length - 1;
      const sTok = tokens[s];
      const eTok = tokens[e];
      if (sTok && eTok) {
        parts.push(vText.slice(sTok.startChar, eTok.endChar));
      }
    }
    return parts.join(' ');
  };

  return {
    book: bundle.book,
    chapters: bundle.chapters,
    blocks: bundle.blocks,
    segmentsByBlock,
    spansByBlock,
    footnotesByBlock,
    footnotesByVerse,
    crossRefsByBlock,
    crossRefsByVerse,
    omittedByVerse,
    firstContentBlockIdByVerse,
    lastContentBlockIdByVerse,
    segmentWordOffset,
    blocksForChapter: (ch) => blocksByChapter.get(ch) ?? [],
    verseText,
    wordCountForVerse,
    maxVerseForChapter,
    extractWordRangeQuote,
    wordOffsetForSegment: (seg) =>
      segmentWordOffset.get(`${seg.chapterNumber}:${seg.verseNumber}:${seg.segmentIndex}`) ?? 0,
  };
}
