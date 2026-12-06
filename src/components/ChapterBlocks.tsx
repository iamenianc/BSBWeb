import { Fragment, memo } from 'react';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type ChapterNumeralStyle,
  type HighlightColorKey,
  type HighlightItem,
  POETRY_STYLES,
  type SectionSummary,
  highlightWordRangeForVerse,
} from '../data/models';
import { resolveSegmentCharRange, tokenizeWords } from '../data/wordAnchor';
import type { HighlightPigment } from '../theme/palettes';
import { IconPen } from './Icons';

const POETRY_HEADING_CODES = new Set(['JOB', 'PSA', 'PRO', 'ECC', 'SNG']);
const PROSE_NUMERAL_EXCLUDED_STYLES = new Set(['d', 'ms', 'mr', 'qa', 'sp']);

export interface BookApparatus {
  gutterNotesByBlock: Map<number, number[]>;
  gutterHasCrossRefsByBlock: Set<number>;
  endNotesVersesByBlock: Map<number, Array<{ chapter: number; verse: number }>>;
}

function resolveChapterLayoutInfo(bc: BookContent, chapterNumber: number, blocks: BlockEntity[]) {
  const code = bc.book.code.toUpperCase();
  const isPoetryBook = POETRY_HEADING_CODES.has(code);
  const singleChapter = bc.book.chapterCount <= 1;
  const firstScriptureBlock = blocks.find(
    (b) =>
      !b.isParallelRef &&
      !b.isHeading &&
      b.style !== 'b' &&
      b.style !== 'd' &&
      (bc.segmentsByBlock.get(b.id)?.length ?? 0) > 0,
  );
  const allowDropCap = Boolean(
    firstScriptureBlock &&
      !isPoetryBook &&
      !singleChapter &&
      !POETRY_STYLES.has(firstScriptureBlock.style) &&
      !PROSE_NUMERAL_EXCLUDED_STYLES.has(firstScriptureBlock.style),
  );
  const showMarginNumeral = Boolean(!isPoetryBook && !singleChapter);
  const showPoetryHeading = isPoetryBook;
  const poetryHeadingText =
    code === 'PSA' ? `PSALM ${chapterNumber}` : `CHAPTER ${chapterNumber}`;

  return {
    firstScriptureBlockId: firstScriptureBlock?.id ?? null,
    allowDropCap,
    showMarginNumeral,
    showPoetryHeading,
    poetryHeadingText,
  };
}

function formatAcrosticText(raw: string): string {
  const trimmed = raw.trim();
  const spaceIdx = trimmed.indexOf(' ');
  if (spaceIdx > 0 && spaceIdx < 4) {
    const glyph = trimmed.slice(0, spaceIdx);
    const label = trimmed.slice(spaceIdx + 1).trim();
    if (label) return `${glyph} · ${label.toUpperCase()}`;
  }
  return trimmed.toUpperCase();
}

function getTextLength(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').length;
  let total = 0;
  for (let i = 0; i < node.childNodes.length; i++) {
    const child = node.childNodes[i];
    if (child) total += getTextLength(child);
  }
  return total;
}

function computeLocalCharOffset(segEl: HTMLElement, targetNode: Node, targetOffset: number): number {
  let acc = 0;
  let found = false;
  const walk = (node: Node): boolean => {
    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        acc += targetOffset;
      } else {
        for (let i = 0; i < Math.min(targetOffset, node.childNodes.length); i++) {
          const child = node.childNodes[i];
          if (child) acc += getTextLength(child);
        }
      }
      found = true;
      return true;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      acc += (node.textContent ?? '').length;
      return false;
    }
    for (let i = 0; i < node.childNodes.length; i++) {
      const child = node.childNodes[i];
      if (child && walk(child)) return true;
    }
    return false;
  };
  walk(segEl);
  return found ? acc : 0;
}

export function resolveSegmentTap(
  blockEl: HTMLElement,
  targetEl: HTMLElement,
  clientX: number,
  clientY: number,
): { bookId: number; chapter: number; verse: number; wordIdx: number } | null {
  let caretNode: Node | null = null;
  let caretOffset = 0;
  const docWithCaret = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof docWithCaret.caretPositionFromPoint === 'function') {
    const pos = docWithCaret.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      caretNode = pos.offsetNode;
      caretOffset = pos.offset;
    }
  } else if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(clientX, clientY);
    if (range) {
      caretNode = range.startContainer;
      caretOffset = range.startOffset;
    }
  }

  let segEl: HTMLElement | null = null;
  let localChar = 0;

  if (caretNode && blockEl.contains(caretNode)) {
    const startEl =
      caretNode.nodeType === Node.ELEMENT_NODE
        ? (caretNode as HTMLElement)
        : caretNode.parentElement;
    const candidate = startEl?.closest<HTMLElement>('.scripture-seg') ?? null;
    if (candidate && blockEl.contains(candidate)) {
      segEl = candidate;
      localChar = computeLocalCharOffset(segEl, caretNode, caretOffset);
    }
  }

  if (!segEl) {
    const directSeg = targetEl.closest<HTMLElement>('.scripture-seg');
    if (directSeg && blockEl.contains(directSeg)) {
      segEl = directSeg;
    }
  }

  if (!segEl) {
    const segs = blockEl.querySelectorAll<HTMLElement>('.scripture-seg');
    let bestSeg: HTMLElement | null = null;
    let bestRect: DOMRect | null = null;
    let bestDist = Infinity;
    for (const s of segs) {
      const rects = s.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (!r) continue;
        const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
        const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
        const dist = dy * 4 + dx;
        if (dist < bestDist) {
          bestDist = dist;
          bestSeg = s;
          bestRect = r;
        }
      }
    }
    if (!bestSeg || !bestRect) return null;
    segEl = bestSeg;
    const len = (segEl.textContent ?? '').length;
    if (clientX <= bestRect.left) localChar = 0;
    else if (clientX >= bestRect.right) localChar = Math.max(0, len - 1);
    else {
      const ratio = (clientX - bestRect.left) / Math.max(1, bestRect.width);
      localChar = Math.round(ratio * Math.max(0, len - 1));
    }
  }

  const segText = segEl.textContent ?? '';
  const tokens = tokenizeWords(segText);
  const firstTok = tokens[0];
  const lastTok = tokens[tokens.length - 1];
  if (!firstTok || !lastTok) return null;

  let matched = firstTok;
  if (localChar <= firstTok.startChar) {
    matched = firstTok;
  } else if (localChar >= lastTok.endChar) {
    matched = lastTok;
  } else {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      if (localChar >= tok.startChar && localChar <= tok.endChar) {
        matched = tok;
        break;
      }
      const next = tokens[i + 1];
      if (next && localChar > tok.endChar && localChar < next.startChar) {
        matched = localChar - tok.endChar <= next.startChar - localChar ? tok : next;
        break;
      }
    }
  }

  const bookId = Number(segEl.dataset.segBook);
  const chapter = Number(segEl.dataset.segCh);
  const verse = Number(segEl.dataset.segV);
  const wordOffset = Number(segEl.dataset.segWo) || 0;
  if (!Number.isFinite(bookId) || !Number.isFinite(chapter) || !Number.isFinite(verse)) return null;
  return { bookId, chapter, verse, wordIdx: wordOffset + matched.wordIndex };
}

export interface ChapterSectionProps {
  bc: BookContent;
  chapterNum: number;
  apparatus?: BookApparatus;
  chHighlights: HighlightItem[];
  activeSelection: ActiveTextSelection | null;
  versePeekVerse: number | null;
  chapterNotes: Map<number, string> | null;
  chapterBookmarks: Set<number> | null;
  chapterCollapsedNotes: Set<number> | null;
  inlineEditingVerse: number | null;
  inlineNoteDraft: string;
  redLetterEnabled: boolean;
  justifyText: boolean;
  showVerseNumbers: boolean;
  showSectionHeadings: boolean;
  sectionSummaries?: Record<string, SectionSummary> | null;
  activeSectionSummaryId?: number | null;
  onToggleSectionSummary?: (block: BlockEntity, bookName: string) => void;
  chapterNumeralStyle: ChapterNumeralStyle;
  highlightPalette: Record<HighlightColorKey, HighlightPigment>;
  arrivalFlashRange?: { startVerse: number; endVerse: number; nonce: number } | null;
  disableSingleTapWordSelect?: boolean;
  onSelectVerseWord: (bookId: number, chapter: number, verse: number, wordIdx: number) => void;
  onPeekVerse: (
    bookId: number,
    bookName: string,
    bookShortName: string,
    chapterNumber: number,
    verseNumber: number,
  ) => void;
  onOpenReferences: (bc: BookContent, ch: number, verses: number[]) => void;
  onToggleCollapseNote: (key: string) => void;
  onCollapseNote: (key: string) => void;
  onStartEditNote: (key: string, body: string) => void;
  onCancelEditNote: () => void;
  onChangeInlineNoteDraft: (value: string) => void;
  onSaveNoteForVerse: (
    bookId: number,
    bookName: string,
    chapter: number,
    verse: number,
    body: string,
  ) => void;
}

export const ChapterSection = memo(function ChapterSection({
  bc,
  chapterNum,
  apparatus,
  chHighlights,
  activeSelection,
  versePeekVerse,
  chapterNotes,
  chapterBookmarks,
  chapterCollapsedNotes,
  inlineEditingVerse,
  inlineNoteDraft,
  redLetterEnabled,
  justifyText,
  showVerseNumbers,
  showSectionHeadings,
  sectionSummaries = null,
  activeSectionSummaryId = null,
  onToggleSectionSummary,
  chapterNumeralStyle,
  highlightPalette,
  arrivalFlashRange = null,
  disableSingleTapWordSelect = false,
  onSelectVerseWord,
  onPeekVerse,
  onOpenReferences,
  onToggleCollapseNote,
  onCollapseNote,
  onStartEditNote,
  onCancelEditNote,
  onChangeInlineNoteDraft,
  onSaveNoteForVerse,
}: ChapterSectionProps) {
  const blocksList = bc.blocksForChapter(chapterNum);
  const chInfo = resolveChapterLayoutInfo(bc, chapterNum, blocksList);
  const useDropCap = chapterNumeralStyle === 'DROP' && chInfo.allowDropCap;

  const handleBlocksClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    const markerEl = target.closest<HTMLElement>('.verse-marker');
    if (markerEl) {
      const verse = Number(markerEl.dataset.verse);
      if (Number.isFinite(verse)) {
        onPeekVerse(bc.book.id, bc.book.name, bc.book.shortName, chapterNum, verse);
      }
      return;
    }

    if (disableSingleTapWordSelect) return;

    if (
      target.closest(
        '.right-gutter-stack, .inline-margin-note, button, a, input, textarea',
      )
    ) {
      return;
    }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

    const blockEl = target.closest<HTMLElement>('.scripture-block');
    if (!blockEl) return;

    const resolved = resolveSegmentTap(blockEl, target, e.clientX, e.clientY);
    if (!resolved) return;
    onSelectVerseWord(resolved.bookId, resolved.chapter, resolved.verse, resolved.wordIdx);
  };

  const renderBlockContent = (block: BlockEntity, dropCapChapterNum?: number) => {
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

    const nodes: React.ReactNode[] = [];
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
        const suppressDropV1 = dropCapChapterNum != null && seg.verseNumber === 1;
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
            {showVerseNumbers && !suppressDropV1 && (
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

      let segChildren: React.ReactNode;
      if (!anyStyle) {
        segChildren = text.slice(segStart, segEnd);
      } else {
        const runs: React.ReactNode[] = [];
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
              const inlineStyle: React.CSSProperties | undefined =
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
  };

  return (
    <div
      className={`scripture-blocks ${justifyText ? 'is-justified' : ''}`}
      onClick={handleBlocksClick}
    >
      {chInfo.showPoetryHeading && (
        <h2 className="psalm-chapter-heading">{chInfo.poetryHeadingText}</h2>
      )}

      {blocksList.map((block) => {
        if (block.isParallelRef) return null;

        if (block.style === 'ms' || block.style === 'mr') {
          if (!showSectionHeadings) return null;
          return (
            <p key={block.id} className={`scripture-division style-${block.style}`}>
              {block.text}
            </p>
          );
        }

        if (block.style === 'qa') {
          return (
            <p key={block.id} className="scripture-acrostic">
              {formatAcrosticText(block.text)}
            </p>
          );
        }

        if (block.isHeading) {
          if (!showSectionHeadings) return null;
          const hasSummary = Boolean(sectionSummaries && sectionSummaries[String(block.id)]);
          const isActiveSummary = activeSectionSummaryId === block.id;
          if (hasSummary && onToggleSectionSummary) {
            return (
              <h2 key={block.id} className="scripture-section-heading">
                <button
                  type="button"
                  className={`scripture-section-heading__btn ${isActiveSummary ? 'is-active' : ''}`}
                  aria-expanded={isActiveSummary}
                  aria-controls={isActiveSummary ? `section-summary-${block.id}` : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSectionSummary(block, bc.book.name);
                  }}
                >
                  <span className="scripture-section-heading__text">{block.text}</span>
                </button>
              </h2>
            );
          }
          return (
            <h2 key={block.id} className="scripture-section-heading">
              {block.text}
            </h2>
          );
        }

        if (block.style === 'b') {
          return <div key={block.id} className="scripture-stanza-break" />;
        }

        if (block.style === 'd') {
          return (
            <p key={block.id} className="scripture-superscription">
              {renderBlockContent(block)}
            </p>
          );
        }

        const isFirstScriptureBlock = block.id === chInfo.firstScriptureBlockId;
        const showMarginNumeralOnThisBlock =
          isFirstScriptureBlock && !useDropCap && chInfo.showMarginNumeral;
        const dropCapNum = isFirstScriptureBlock && useDropCap ? chapterNum : undefined;

        const blockSegs = bc.segmentsByBlock.get(block.id) ?? [];
        let leftBarColor: string | undefined;
        for (const hl of chHighlights) {
          if (hl.styleKey !== 'LEFT_BAR') continue;
          const endV = Math.max(hl.verseNumber, hl.endVerse);
          if (blockSegs.some((s) => s.verseNumber >= hl.verseNumber && s.verseNumber <= endV)) {
            leftBarColor = (highlightPalette[hl.colorKey] ?? highlightPalette.OCHRE).pen;
            break;
          }
        }

        const gutterVerses = apparatus?.gutterNotesByBlock.get(block.id) ?? [];
        const gutterHasCrossRefs = apparatus?.gutterHasCrossRefsByBlock.has(block.id) ?? false;
        const endingVerses = apparatus?.endNotesVersesByBlock.get(block.id) ?? [];
        const inlineNotesForBlock =
          chapterNotes && endingVerses.length > 0
            ? endingVerses
                .filter((ev) => ev.chapter === chapterNum)
                .map((ev) => ({
                  ...ev,
                  key: `${bc.book.id}:${ev.chapter}:${ev.verse}`,
                  body: chapterNotes.get(ev.verse),
                }))
                .filter((n): n is { chapter: number; verse: number; key: string; body: string } =>
                  Boolean(n.body),
                )
            : [];

        const isPoetry = POETRY_STYLES.has(block.style);

        return (
          <Fragment key={block.id}>
            <div
              className={`scripture-block-row ${leftBarColor ? 'has-left-bar' : ''}`}
              style={leftBarColor ? { borderLeftColor: leftBarColor } : undefined}
            >
              {showMarginNumeralOnThisBlock && (
                <span className="chapter-numeral--margin" aria-hidden="true">
                  {chapterNum}
                </span>
              )}

              <p className={`scripture-block style-${block.style} ${isPoetry ? 'is-poetry' : 'is-prose'}`}>
                {renderBlockContent(block, dropCapNum)}
              </p>

              {(gutterVerses.length > 0 || inlineNotesForBlock.length > 0) && (
                <div className="right-gutter-stack">
                  {gutterVerses.length > 0 && (
                    <button
                      type="button"
                      className={`right-gutter-siglum${gutterHasCrossRefs ? '' : ' right-gutter-siglum--asterisk'}`}
                      title={
                        gutterHasCrossRefs
                          ? `Cross-references & notes (${bc.book.shortName} ${chapterNum}:${gutterVerses[0] ?? ''})`
                          : `Footnotes (${bc.book.shortName} ${chapterNum}:${gutterVerses[0] ?? ''})`
                      }
                      aria-label={
                        gutterHasCrossRefs
                          ? 'Open cross-references and notes'
                          : 'Open footnotes'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenReferences(bc, chapterNum, gutterVerses);
                      }}
                    >
                      {gutterHasCrossRefs ? '†' : '*'}
                    </button>
                  )}
                  {inlineNotesForBlock.map((n) => {
                    const collapsed = Boolean(chapterCollapsedNotes?.has(n.verse));
                    return (
                      <button
                        key={`nib-${n.key}`}
                        type="button"
                        className={`right-gutter-nib ${!collapsed ? 'is-expanded' : ''}`}
                        title={collapsed ? 'Show margin note' : 'Collapse margin note'}
                        aria-label={collapsed ? 'Show margin note' : 'Collapse margin note'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleCollapseNote(n.key);
                        }}
                      >
                        <IconPen size={11} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {inlineNotesForBlock.map((n) => {
              if (chapterCollapsedNotes?.has(n.verse)) return null;
              const isEditing = inlineEditingVerse === n.verse;
              return (
                <aside key={`note-card-${n.key}`} className="inline-margin-note">
                  <div className="inline-margin-note__head">
                    <span className="inline-margin-note__label">
                      NOTE · {bc.book.shortName.toUpperCase()} {n.chapter}:{n.verse}
                    </span>
                    <div className="inline-margin-note__actions">
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => {
                          if (isEditing) {
                            onCancelEditNote();
                          } else {
                            onStartEditNote(n.key, n.body);
                          }
                        }}
                      >
                        {isEditing ? 'Cancel' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        className="text-action"
                        onClick={() => onCollapseNote(n.key)}
                      >
                        Hide
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="inline-margin-note__editor">
                      <textarea
                        className="editorial-textarea"
                        rows={2}
                        value={inlineNoteDraft}
                        onChange={(e) => onChangeInlineNoteDraft(e.target.value)}
                      />
                      <div className="inline-margin-note__save-row">
                        <button
                          type="button"
                          className="editorial-btn editorial-btn--compact"
                          onClick={() => {
                            onSaveNoteForVerse(bc.book.id, bc.book.name, n.chapter, n.verse, '');
                            onCancelEditNote();
                          }}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="editorial-btn editorial-btn--compact editorial-btn--primary"
                          onClick={() => {
                            onSaveNoteForVerse(
                              bc.book.id,
                              bc.book.name,
                              n.chapter,
                              n.verse,
                              inlineNoteDraft,
                            );
                            onCancelEditNote();
                          }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="inline-margin-note__body">{n.body}</p>
                  )}
                </aside>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
});
