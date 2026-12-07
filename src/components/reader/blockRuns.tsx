import { Fragment, type CSSProperties, type ReactNode } from 'react';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type HighlightColorKey,
  type HighlightItem,
  highlightWordRangeForVerse,
} from '../../data/models';
import { resolveSegmentCharRange } from '../../data/wordAnchor';
import type { HighlightPigment } from '../../theme/palettes';

export interface RenderBlockContentOptions {
  bc: BookContent;
  block: BlockEntity;
  dropCapChapterNum?: number;
  chHighlights: HighlightItem[];
  activeSelection: ActiveTextSelection | null;
  versePeekVerse: number | null;
  chapterNotes: Map<number, string> | null;
  chapterBookmarks: Set<number> | null;
  redLetterEnabled: boolean;
  showVerseNumbers: boolean;
  highlightPalette: Record<HighlightColorKey, HighlightPigment>;
  arrivalFlashRange: { startVerse: number; endVerse: number; nonce: number } | null;
}

export function renderScriptureBlockContent({
  bc,
  block,
  dropCapChapterNum,
  chHighlights,
  activeSelection,
  versePeekVerse,
  chapterNotes,
  chapterBookmarks,
  redLetterEnabled,
  showVerseNumbers,
  highlightPalette,
  arrivalFlashRange,
}: RenderBlockContentOptions): ReactNode[] {
  const text = block.text;
  const len = text.length;
  const spans = bc.spansByBlock.get(block.id) ?? [];
  const segs = bc.segmentsByBlock.get(block.id) ?? [];

  const hasInlineSpans = spans.length > 0;
  const hasHighlights = chHighlights.length > 0;
  const hasSelection = Boolean(activeSelection);

  let italic: Uint8Array | null = null;
  let bold: Uint8Array | null = null;
  let smallCaps: Uint8Array | null = null;
  let redLetter: Uint8Array | null = null;
  let washArr: Array<string | undefined> | null = null;
  let underArr: Array<string | undefined> | null = null;
  let selArr: Uint8Array | null = null;

  if (hasInlineSpans) {
    for (const sp of spans) {
      const s = Math.max(0, Math.min(sp.startChar, len));
      const e = Math.max(s, Math.min(sp.endChar, len));
      if (s >= e) continue;
      if (sp.style === 'wj' && redLetterEnabled) {
        if (!redLetter) redLetter = new Uint8Array(len);
        redLetter.fill(1, s, e);
      } else if (sp.style === 'nd') {
        if (!smallCaps) smallCaps = new Uint8Array(len);
        smallCaps.fill(1, s, e);
      } else if (sp.style === 'add' || sp.style === 'qs' || sp.style === 'it' || sp.style === 'tl') {
        if (!italic) italic = new Uint8Array(len);
        italic.fill(1, s, e);
      } else if (sp.style === 'bd') {
        if (!bold) bold = new Uint8Array(len);
        bold.fill(1, s, e);
      }
    }
  }

  if (hasHighlights || hasSelection) {
    for (const seg of segs) {
      const segStart = Math.max(0, Math.min(seg.startChar, len));
      const segEnd = Math.max(segStart, Math.min(seg.endChar, len));
      const segText = text.slice(segStart, segEnd);
      const wordOffset = bc.wordOffsetForSegment(seg);

      if (hasHighlights) {
        for (const hl of chHighlights) {
          const range = highlightWordRangeForVerse(hl, seg.verseNumber);
          if (!range) continue;
          const charRange = resolveSegmentCharRange(segText, wordOffset, range[0], range[1]);
          if (!charRange) continue;
          const pigment = highlightPalette[hl.colorKey] ?? highlightPalette.OCHRE;
          const absStart = Math.max(0, Math.min(seg.startChar + charRange[0], len));
          const absEnd = Math.max(absStart, Math.min(seg.startChar + charRange[1], len));
          if (hl.styleKey === 'UNDERLINE') {
            if (!underArr) underArr = new Array<string | undefined>(len);
            for (let i = absStart; i < absEnd; i++) underArr[i] = pigment.pen;
          } else if (hl.styleKey === 'WASH') {
            if (!washArr) washArr = new Array<string | undefined>(len);
            for (let i = absStart; i < absEnd; i++) washArr[i] = pigment.wash;
          }
        }
      }

      if (
        activeSelection &&
        seg.verseNumber >= activeSelection.startVerse &&
        seg.verseNumber <= activeSelection.endVerse
      ) {
        const sW = seg.verseNumber === activeSelection.startVerse ? activeSelection.startWordIdx : 0;
        const eW =
          seg.verseNumber === activeSelection.endVerse ? activeSelection.endWordIdx : 100_000;
        const charRange = resolveSegmentCharRange(segText, wordOffset, sW, eW);
        if (charRange) {
          const absStart = Math.max(0, Math.min(seg.startChar + charRange[0], len));
          const absEnd = Math.max(absStart, Math.min(seg.startChar + charRange[1], len));
          if (!selArr) selArr = new Uint8Array(len);
          selArr.fill(1, absStart, absEnd);
        }
      }
    }
  }

  const nodes: ReactNode[] = [];
  if (dropCapChapterNum != null) {
    nodes.push(
      <span key={`dropcap-${block.id}`} className="chapter-numeral--drop" aria-hidden="true">
        {dropCapChapterNum}
      </span>,
    );
  }

  if (segs.length === 0) {
    nodes.push(<Fragment key={`raw-${block.id}`}>{text}</Fragment>);
    return nodes;
  }

  let cursor = 0;
  for (const seg of segs) {
    const segStart = Math.max(cursor, Math.min(seg.startChar, len));
    const segEnd = Math.max(segStart, Math.min(seg.endChar, len));
    if (segStart > cursor) {
      nodes.push(<Fragment key={`pre-${seg.id}`}>{text.slice(cursor, segStart)}</Fragment>);
    }

    const isStartOfVerse = seg.segmentIndex === 0;
    const hasNote = isStartOfVerse && Boolean(chapterNotes?.has(seg.verseNumber));
    const isBookmarked = isStartOfVerse && Boolean(chapterBookmarks?.has(seg.verseNumber));
    const isPeeked = versePeekVerse === seg.verseNumber;

    if (isStartOfVerse && (showVerseNumbers || hasNote || isBookmarked)) {
      nodes.push(
        <span
          key={`vnum-${seg.id}`}
          data-verse={seg.verseNumber}
          data-book-id={bc.book.id}
          data-chapter={block.chapterNumber}
          data-pag-chapter={block.chapterNumber}
          data-pag-verse={seg.verseNumber}
          className={`verse-marker ${isPeeked ? 'is-verse-peeked' : ''}`}
        >
          {showVerseNumbers && seg.verseNumber !== 1 && (
            <sup className="verse-num">{seg.verseNumber}</sup>
          )}
          {isBookmarked && (
            <span className="verse-dot verse-dot--bookmark" title="Bookmarked">
              <span className="visually-hidden">Bookmarked</span>
            </span>
          )}
          {hasNote && (
            <span className="verse-dot verse-dot--note" title="Has margin note">
              <span className="visually-hidden">Has margin note</span>
            </span>
          )}
        </span>,
      );
    } else if (isStartOfVerse) {
      nodes.push(
        <span
          key={`vanch-${seg.id}`}
          data-verse={seg.verseNumber}
          data-book-id={bc.book.id}
          data-chapter={block.chapterNumber}
          data-pag-chapter={block.chapterNumber}
          data-pag-verse={seg.verseNumber}
        />,
      );
    }

    const wordOffset = bc.wordOffsetForSegment(seg);
    const anyStyle = Boolean(italic || bold || smallCaps || redLetter || washArr || underArr || selArr);

    let segChildren: ReactNode;
    if (!anyStyle) {
      segChildren = text.slice(segStart, segEnd);
    } else {
      const runs: ReactNode[] = [];
      let rStart = segStart;
      const styleSig = (idx: number) => {
        const it = italic?.[idx] ? 1 : 0;
        const bd = bold?.[idx] ? 2 : 0;
        const sc = smallCaps?.[idx] ? 4 : 0;
        const rl = redLetter?.[idx] ? 8 : 0;
        const sl = selArr?.[idx] ? 16 : 0;
        const w = washArr?.[idx] ?? '';
        const u = underArr?.[idx] ?? '';
        return `${it | bd | sc | rl | sl}|${w}|${u}`;
      };

      let curSig = rStart < segEnd ? styleSig(rStart) : '';
      for (let i = rStart + 1; i <= segEnd; i++) {
        const nextSig = i < segEnd ? styleSig(i) : '';
        if (i === segEnd || nextSig !== curSig) {
          const chunk = text.slice(rStart, i);
          const it = Boolean(italic?.[rStart]);
          const bd = Boolean(bold?.[rStart]);
          const sc = Boolean(smallCaps?.[rStart]);
          const rl = Boolean(redLetter?.[rStart]);
          const sl = Boolean(selArr?.[rStart]);
          const w = washArr?.[rStart];
          const u = underArr?.[rStart];

          if (!it && !bd && !sc && !rl && !sl && !w && !u) {
            runs.push(<Fragment key={`r-${rStart}`}>{chunk}</Fragment>);
          } else {
            const cls = [
              'scripture-word',
              it ? 'is-italic' : '',
              bd ? 'is-bold' : '',
              sc ? 'is-smallcaps' : '',
              rl ? 'is-redletter' : '',
              sl ? 'is-selected' : '',
            ]
              .filter(Boolean)
              .join(' ');
            const inlineStyle: CSSProperties | undefined =
              (w && !sl) || u
                ? {
                    ...(w && !sl ? { backgroundColor: w } : null),
                    ...(u
                      ? {
                          textDecoration: 'underline',
                          textDecorationColor: u,
                          textUnderlineOffset: '3px',
                          textDecorationThickness: '1.5px',
                        }
                      : null),
                  }
                : undefined;
            runs.push(
              <span key={`r-${rStart}`} className={cls} style={inlineStyle}>
                {chunk}
              </span>,
            );
          }
          rStart = i;
          curSig = nextSig;
        }
      }
      segChildren = runs;
    }

    const isArrivalFlash = Boolean(
      arrivalFlashRange &&
        seg.verseNumber >= arrivalFlashRange.startVerse &&
        seg.verseNumber <= arrivalFlashRange.endVerse,
    );

    nodes.push(
      <span
        key={isArrivalFlash ? `seg-${seg.id}-flash-${arrivalFlashRange?.nonce}` : `seg-${seg.id}`}
        className={`scripture-seg${isPeeked ? ' is-verse-peeked' : ''}${isArrivalFlash ? ' is-xref-arrival-flash' : ''}`}
        data-seg-book={bc.book.id}
        data-seg-ch={block.chapterNumber}
        data-seg-v={seg.verseNumber}
        data-seg-wo={wordOffset}
      >
        {segChildren}
      </span>,
    );

    cursor = segEnd;
  }

  if (cursor < len) {
    nodes.push(<Fragment key={`end-${block.id}`}>{text.slice(cursor)}</Fragment>);
  }

  return nodes;
}
