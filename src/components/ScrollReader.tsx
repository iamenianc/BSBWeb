import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bibleRepo } from '../data/bibleRepository';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type BookEntity,
  type ChapterNumeralStyle,
  type CopyFormat,
  type CrossRefPreview,
  type FootnoteEntity,
  type HighlightColorKey,
  type HighlightItem,
  type HighlightStyleKey,
  type OmittedVerseEntity,
  POETRY_STYLES,
  type ReaderSettings,
  type WebUserArchive,
  highlightWordRangeForVerse,
  verseIdOf,
  verseKey,
} from '../data/models';
import { resolveSegmentCharRange, tokenizeWords } from '../data/wordAnchor';
import type { BsbPalette, HighlightPigment } from '../theme/palettes';
import { isMobilePortraitViewport, useViewportFlags } from '../utils/viewport';
import {
  IconArchive,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCopy,
  IconNote,
  IconPen,
  IconTrash,
} from './Icons';

export interface ReaderNavHandle {
  nextPage: () => void;
  prevPage: () => void;
}

export interface OmittedVerseNotice {
  key: string;
  bookId: number;
  chapterNumber: number;
  anchorVerse: number;
  requestedVerse: number;
  omitted: OmittedVerseEntity;
}

interface ScrollReaderProps {
  books: BookEntity[];
  bookContent: BookContent;
  loadedBooks: BookContent[];
  chapterNumber: number;
  targetVerse: number | null;
  scrollNonce: number;
  landingEdge: 'restore' | 'start' | 'end';
  chapterEnterDir: 1 | -1 | 0;
  chapterAnimNonce: number;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  hasPrevBook: boolean;
  hasNextBook: boolean;
  omittedNotice: OmittedVerseNotice | null;
  initialPageIndex: number;
  initialScrollRatio: number;
  settings: ReaderSettings;
  palette: BsbPalette;
  archive: WebUserArchive;
  activeSelection: ActiveTextSelection | null;
  cleanFullscreen?: boolean;
  navRef?: React.MutableRefObject<ReaderNavHandle | null>;
  onClearOmittedNotice: () => void;
  onSelectVerseWord: (bookId: number, chapter: number, verse: number, wordIdx: number) => void;
  onSelectWholeVerse: () => void;
  onClearSelection: () => void;
  onApplyHighlight: (color: HighlightColorKey, style: HighlightStyleKey) => void;
  onRemoveHighlight: (id: number) => void;
  onSaveNote: (body: string) => void;
  onSaveNoteForVerse: (
    bookId: number,
    bookName: string,
    chapter: number,
    verse: number,
    body: string,
  ) => void;
  onToggleBookmark: () => void;
  onCopySelection: () => void;
  onUpdateCopyFormat: (fmt: CopyFormat) => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onPrevBook: () => void;
  onNextBook: () => void;
  onEnsureNextBook: () => void;
  onEnsurePrevBook: () => void;
  onActiveScrollChapter: (bookId: number, chapter: number, scrollRatio: number) => void;
  onScrubToPassage: (bookId: number, chapter: number) => void;
  onJumpTo: (bookId: number, chapter: number, verse?: number) => void;
  onScrollProgress: (ratio: number) => void;
  onPersistPosition: (pageIndex: number, scrollRatio: number) => void;
  onPageTurnAnimation: (dir: 1 | -1) => void;
  onStepFontSize: (nextSize: number, silent?: boolean) => void;
}

interface ReferenceSheetState {
  bookId: number;
  bookName: string;
  bookShortName: string;
  chapterNumber: number;
  verseNumbers: number[];
  title: string;
  footnotes: FootnoteEntity[];
  xrefs: CrossRefPreview[];
  totalXrefs: number;
  omittedBanner?: { requestedVerse: number; omitted: OmittedVerseEntity };
}

interface VersePeekState {
  bookId: number;
  bookName: string;
  bookShortName: string;
  chapterNumber: number;
  verseNumber: number;
}

type ScrubberScope = 'ALL' | 'OT' | 'NT' | 'BOOK';

const COLUMN_GAP = 56;
const POETRY_HEADING_CODES = new Set(['JOB', 'PSA', 'PRO', 'ECC', 'SNG']);
const PROSE_NUMERAL_EXCLUDED_STYLES = new Set(['d', 'ms', 'mr', 'qa', 'sp']);
const HISTORICAL_PREFIX_CODES = new Set(['1SA', '2SA', '1KI', '2KI', '1CH', '2CH']);
const EYEBROW_IS_TITLE_CODES = new Set(['ACT', 'REV']);

function resolveBookTitleHeader(book: BookEntity): { eyebrow: string | null; mainTitle: string } {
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

function resolveChapterLayoutInfo(bc: BookContent, chapterNumber: number, blocks: BlockEntity[]) {
  const code = bc.book.code.toUpperCase();
  const isPoetryBook = POETRY_HEADING_CODES.has(code);
  const singleChapter = bc.book.chapterCount <= 1;
  const firstScriptureBlock = blocks.find(
    (b) => !b.isParallelRef && !b.isHeading && b.style !== 'b' && (bc.segmentsByBlock.get(b.id)?.length ?? 0) > 0,
  );
  const continuesFromPrev = Boolean(firstScriptureBlock?.continuesFromPrevChapter);
  const allowDropCap = Boolean(
    firstScriptureBlock &&
      !isPoetryBook &&
      !singleChapter &&
      !continuesFromPrev &&
      !POETRY_STYLES.has(firstScriptureBlock.style) &&
      !PROSE_NUMERAL_EXCLUDED_STYLES.has(firstScriptureBlock.style),
  );
  const showMarginNumeral = Boolean(!isPoetryBook && !singleChapter && !continuesFromPrev);
  const showPoetryHeading = isPoetryBook && !continuesFromPrev;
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

const SCRIPTURE_REF_REGEX = /\b(?:[1-3]\s+)?[A-Za-z][A-Za-z.]+\s+\d+:\d+(?:-\d+)?\b/g;

interface BookApparatus {
  gutterNotesByBlock: Map<number, number[]>;
  endNotesVersesByBlock: Map<number, Array<{ chapter: number; verse: number }>>;
}

const EMPTY_HIGHLIGHTS: HighlightItem[] = [];

function getTextLength(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').length;
  let total = 0;
  for (let i = 0; i < node.childNodes.length; i++) {
    total += getTextLength(node.childNodes[i]);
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
          acc += getTextLength(node.childNodes[i]);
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
      if (walk(node.childNodes[i])) return true;
    }
    return false;
  };
  walk(segEl);
  return found ? acc : 0;
}

function resolveSegmentTap(
  blockEl: HTMLElement,
  targetEl: HTMLElement,
  clientX: number,
  clientY: number,
): { bookId: number; chapter: number; verse: number; wordIdx: number } | null {
  let caretNode: Node | null = null;
  let caretOffset = 0;
  const docAny = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof docAny.caretPositionFromPoint === 'function') {
    const pos = docAny.caretPositionFromPoint(clientX, clientY);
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
  if (tokens.length === 0) return null;

  let matched = tokens[0];
  if (localChar <= tokens[0].startChar) {
    matched = tokens[0];
  } else if (localChar >= tokens[tokens.length - 1].endChar) {
    matched = tokens[tokens.length - 1];
  } else {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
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

interface ChapterSectionProps {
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
  chapterNumeralStyle: ChapterNumeralStyle;
  highlightPalette: Record<HighlightColorKey, HighlightPigment>;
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

const ChapterSection = memo(function ChapterSection({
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
  chapterNumeralStyle,
  highlightPalette,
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
    if (
      target.closest(
        '.verse-marker, .right-gutter-stack, .inline-margin-note, button, a, input, textarea',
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
              if (!underArr) underArr = new Array(len);
              for (let i = absStart; i < absEnd; i++) underArr[i] = pigment.pen;
            } else if (hl.styleKey === 'WASH') {
              if (!washArr) washArr = new Array(len);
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
            onClick={(e) => {
              e.stopPropagation();
              onPeekVerse(
                bc.book.id,
                bc.book.name,
                bc.book.shortName,
                block.chapterNumber,
                seg.verseNumber,
              );
            }}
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

      nodes.push(
        <span
          key={`seg-${seg.id}`}
          className={`scripture-seg${isPeeked ? ' is-verse-peeked' : ''}`}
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
        <h3 className="psalm-chapter-heading">{chInfo.poetryHeadingText}</h3>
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
                      className="right-gutter-siglum"
                      title={`Notes & cross-references (${bc.book.shortName} ${chapterNum}:${gutterVerses[0]})`}
                      aria-label="Open notes and cross-references"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenReferences(bc, chapterNum, gutterVerses);
                      }}
                    >
                      †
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

export function ScrollReader({
  books,
  bookContent,
  loadedBooks,
  chapterNumber,
  targetVerse,
  scrollNonce,
  landingEdge,
  chapterEnterDir,
  chapterAnimNonce,
  hasPrevChapter,
  hasNextChapter,
  hasPrevBook,
  hasNextBook,
  omittedNotice,
  initialPageIndex,
  initialScrollRatio,
  settings,
  palette,
  archive,
  activeSelection,
  cleanFullscreen = false,
  navRef,
  onClearOmittedNotice,
  onSelectVerseWord,
  onSelectWholeVerse,
  onClearSelection,
  onApplyHighlight,
  onRemoveHighlight,
  onSaveNote,
  onSaveNoteForVerse,
  onToggleBookmark,
  onCopySelection,
  onUpdateCopyFormat,
  onPrevChapter,
  onNextChapter,
  onPrevBook,
  onNextBook,
  onEnsureNextBook,
  onEnsurePrevBook,
  onActiveScrollChapter,
  onScrubToPassage,
  onJumpTo,
  onScrollProgress,
  onPersistPosition,
  onPageTurnAnimation,
  onStepFontSize,
}: ScrollReaderProps) {
  const isPaginated = settings.readingMode === 'PAGINATED';
  const { isPhonePortrait, isPhoneLandscape } = useViewportFlags();
  const effectiveLoadedBooks = useMemo(
    () => (loadedBooks.length > 0 ? loadedBooks : [bookContent]),
    [loadedBooks, bookContent],
  );

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollColRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const pagStageRef = useRef<HTMLDivElement | null>(null);
  const pagViewportRef = useRef<HTMLDivElement | null>(null);
  const pagFlowRef = useRef<HTMLDivElement | null>(null);
  const pagSheenRef = useRef<HTMLDivElement | null>(null);
  const sheetAnimRef = useRef<Animation | null>(null);
  const sheenAnimRef = useRef<Animation | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  const fontSizeRef = useRef(settings.fontSizeSp);
  fontSizeRef.current = settings.fontSizeSp;
  const onEnsureNextBookRef = useRef(onEnsureNextBook);
  onEnsureNextBookRef.current = onEnsureNextBook;
  const onEnsurePrevBookRef = useRef(onEnsurePrevBook);
  onEnsurePrevBookRef.current = onEnsurePrevBook;
  const onActiveScrollChapterRef = useRef(onActiveScrollChapter);
  onActiveScrollChapterRef.current = onActiveScrollChapter;

  // Interactive reader overlays & editing states
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [copyFormatOpen, setCopyFormatOpen] = useState(false);
  const [inlineEditingKey, setInlineEditingKey] = useState<string | null>(null);
  const [inlineNoteDraft, setInlineNoteDraft] = useState('');
  const [collapsedNotes, setCollapsedNotes] = useState<Set<string>>(() => new Set());
  const [versePeek, setVersePeek] = useState<VersePeekState | null>(null);
  const [referenceSheet, setReferenceSheet] = useState<ReferenceSheetState | null>(null);
  const [showAllXrefs, setShowAllXrefs] = useState(false);
  const [highlightStyle, setHighlightStyle] = useState<HighlightStyleKey>(settings.lastHighlightStyle);

  // Scrubber state
  const [scrubberScope, setScrubberScope] = useState<ScrubberScope>('ALL');
  const [scrubChapterIndex, setScrubChapterIndex] = useState<number | null>(null);

  // Paginated layout state (whole book across 1..chapterCount)
  const [pageIndex, setPageIndex] = useState(initialPageIndex);
  const [pageCount, setPageCount] = useState(1);
  const [colWidth, setColWidth] = useState(420);
  const [colGap, setColGap] = useState(COLUMN_GAP);
  const [pageStep, setPageStep] = useState(900 + COLUMN_GAP);
  const [isTwoCol, setIsTwoCol] = useState(() => !isMobilePortraitViewport());
  const [pagVerseSpan, setPagVerseSpan] = useState<string>(`${chapterNumber}:1`);
  const [pagActiveChapter, setPagActiveChapter] = useState<number>(chapterNumber);
  const [scrollVerseSpan, setScrollVerseSpan] = useState<string>(`${chapterNumber}:1`);

  const pageIndexRef = useRef(pageIndex);
  pageIndexRef.current = pageIndex;
  const pageCountRef = useRef(pageCount);
  pageCountRef.current = pageCount;
  const pagChapterRef = useRef(pagActiveChapter);
  pagChapterRef.current = pagActiveChapter;

  const wheelCooldownRef = useRef(0);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const restoredScrollKeyRef = useRef('');
  const pendingLandingRef = useRef<{
    key: string;
    edge: 'restore' | 'start' | 'end';
    chapter: number;
    verse: number | null;
  } | null>(null);
  const prevSectionOffsetsRef = useRef<Map<number, number>>(new Map());
  const handledScrollNonceRef = useRef<number>(-1);
  const lastReportedChapterRef = useRef<{ bookId: number; chapter: number }>({
    bookId: bookContent.book.id,
    chapter: chapterNumber,
  });
  const pendingOpenNoteRef = useRef(false);
  const pagVerseOffsetsRef = useRef<Array<{ ch: number; v: number; x: number }>>([]);
  const pagChapterOffsetsRef = useRef<Array<{ ch: number; x: number }>>([]);
  const scrollChaptersRef = useRef<HTMLElement[]>([]);
  const lastMeasuredSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastScrollProgressRef = useRef<number>(-1);

  useEffect(() => {
    setHighlightStyle(settings.lastHighlightStyle);
  }, [settings.lastHighlightStyle]);

  useEffect(() => {
    if (activeSelection) {
      setVersePeek(null);
      setCopyFormatOpen(false);
    }
  }, [activeSelection]);

  // Open Notes & References card for a block or single verse
  const openReferencesFor = useCallback(
    async (
      bc: BookContent,
      ch: number,
      verses: number[],
      omittedBanner?: { requestedVerse: number; omitted: OmittedVerseEntity },
    ) => {
      const uniqueVerses = Array.from(new Set(verses)).sort((a, b) => a - b);
      const footnotes: FootnoteEntity[] = [];
      const seenFn = new Set<number>();
      const rawXrefs = [];
      const seenXref = new Set<number>();

      for (const v of uniqueVerses) {
        const key = verseKey(ch, v);
        for (const fn of bc.footnotesByVerse.get(key) ?? []) {
          if (!seenFn.has(fn.id)) {
            seenFn.add(fn.id);
            footnotes.push(fn);
          }
        }
        for (const xr of bc.crossRefsByVerse.get(key) ?? []) {
          if (!seenXref.has(xr.id)) {
            seenXref.add(xr.id);
            rawXrefs.push(xr);
          }
        }
      }

      const firstV = uniqueVerses[0] ?? 1;
      const lastV = uniqueVerses[uniqueVerses.length - 1] ?? firstV;
      const title =
        uniqueVerses.length > 1
          ? `${bc.book.shortName} ${ch}:${firstV}–${lastV}`
          : `${bc.book.shortName} ${ch}:${firstV}`;

      setShowAllXrefs(false);
      setReferenceSheet({
        bookId: bc.book.id,
        bookName: bc.book.name,
        bookShortName: bc.book.shortName,
        chapterNumber: ch,
        verseNumbers: uniqueVerses,
        title,
        footnotes,
        xrefs: [],
        totalXrefs: rawXrefs.length,
        omittedBanner,
      });

      if (rawXrefs.length > 0) {
        const previews = await bibleRepo.getCrossRefPreviews(rawXrefs.slice(0, 24), 4);
        setReferenceSheet((cur) =>
          cur && cur.bookId === bc.book.id && cur.chapterNumber === ch
            ? { ...cur, xrefs: previews }
            : cur,
        );
      }
    },
    [],
  );

  // Trigger manuscript note sheet when jumping to an omitted verse (e.g. Acts 8:37)
  useEffect(() => {
    if (!omittedNotice) return;
    const bc =
      effectiveLoadedBooks.find((b) => b.book.id === omittedNotice.bookId) ?? bookContent;
    if (bc.book.id !== omittedNotice.bookId) return;
    openReferencesFor(bc, omittedNotice.chapterNumber, [omittedNotice.anchorVerse], {
      requestedVerse: omittedNotice.requestedVerse,
      omitted: omittedNotice.omitted,
    });
    onClearOmittedNotice();
  }, [omittedNotice, effectiveLoadedBooks, bookContent, openReferencesFor, onClearOmittedNotice]);

  // Indexed maps from user archive (grouped per book:chapter so unrelated chapters don't re-render)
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

  const handlePeekVerse = useCallback(
    (
      bookId: number,
      bookName: string,
      bookShortName: string,
      chapterNum: number,
      verseNumber: number,
    ) => {
      onClearSelection();
      setVersePeek((cur) =>
        cur &&
        cur.bookId === bookId &&
        cur.chapterNumber === chapterNum &&
        cur.verseNumber === verseNumber
          ? null
          : {
              bookId,
              bookName,
              bookShortName,
              chapterNumber: chapterNum,
              verseNumber,
            },
      );
    },
    [onClearSelection],
  );

  const handleToggleCollapseNote = useCallback((key: string) => {
    setCollapsedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleCollapseNote = useCallback((key: string) => {
    setCollapsedNotes((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const handleStartEditNote = useCallback((key: string, body: string) => {
    setInlineEditingKey(key);
    setInlineNoteDraft(body);
  }, []);

  const handleCancelEditNote = useCallback(() => {
    setInlineEditingKey(null);
  }, []);

  // Precompute inline apparatus per block for any BookContent
  const getBookApparatus = useCallback((bc: BookContent) => {
    const gutterNotesByBlock = new Map<number, number[]>();
    const endNotesVersesByBlock = new Map<number, Array<{ chapter: number; verse: number }>>();

    const addGutter = (blockId: number, verse: number) => {
      const list = gutterNotesByBlock.get(blockId);
      if (list) {
        if (!list.includes(verse)) list.push(verse);
      } else {
        gutterNotesByBlock.set(blockId, [verse]);
      }
    };

    for (const [vKeyStr, fns] of bc.footnotesByVerse.entries()) {
      if (fns.length === 0) continue;
      const bId = bc.firstContentBlockIdByVerse.get(vKeyStr) ?? fns[0].blockId;
      const [, vStr] = vKeyStr.split(':');
      const vNum = Number(vStr);
      if (bId && Number.isFinite(vNum)) addGutter(bId, vNum);
    }
    for (const [vKeyStr, xrs] of bc.crossRefsByVerse.entries()) {
      if (xrs.length === 0) continue;
      const bId = bc.firstContentBlockIdByVerse.get(vKeyStr);
      const [, vStr] = vKeyStr.split(':');
      const vNum = Number(vStr);
      if (bId && Number.isFinite(vNum)) addGutter(bId, vNum);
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
    return { gutterNotesByBlock, endNotesVersesByBlock };
  }, []);

  const apparatusByBookId = useMemo(() => {
    const map = new Map<number, ReturnType<typeof getBookApparatus>>();
    if (isPaginated) {
      map.set(bookContent.book.id, getBookApparatus(bookContent));
    } else {
      for (const bc of effectiveLoadedBooks) {
        map.set(bc.book.id, getBookApparatus(bc));
      }
    }
    return map;
  }, [isPaginated, bookContent, effectiveLoadedBooks, getBookApparatus]);

  const checkInfiniteBounds = useCallback((el: HTMLElement) => {
    const nearBottom = el.scrollHeight - (el.scrollTop + el.clientHeight) < Math.max(700, el.clientHeight * 1.5);
    const nearTop = el.scrollTop < Math.max(600, el.clientHeight * 1.3);
    if (nearBottom) onEnsureNextBookRef.current();
    if (nearTop) onEnsurePrevBookRef.current();
  }, []);

  // Compute live visible verse span inside Paginated view using cached O(log N) binary search
  const updatePaginatedSpan = useCallback(
    (targetPageIdx: number, stepOverride?: number) => {
      const step = stepOverride ?? pageStep;
      const leftBound = targetPageIdx * step;
      const rightBound = leftBound + step - 8;
      const vOffsets = pagVerseOffsetsRef.current;

      let firstCh: number | null = null;
      let firstV: number | null = null;
      let lastCh: number | null = null;
      let lastV: number | null = null;

      if (vOffsets.length > 0) {
        let lo = 0;
        let hi = vOffsets.length;
        const minX = leftBound - 6;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (vOffsets[mid].x < minX) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo; i < vOffsets.length; i++) {
          const item = vOffsets[i];
          if (item.x > rightBound) break;
          if (firstCh == null) {
            firstCh = item.ch;
            firstV = item.v;
          }
          lastCh = item.ch;
          lastV = item.v;
        }
      }

      if (firstCh != null && firstV != null && lastCh != null && lastV != null) {
        if (firstCh === lastCh) {
          setPagVerseSpan(lastV > firstV ? `${firstCh}:${firstV}–${lastV}` : `${firstCh}:${firstV}`);
        } else {
          setPagVerseSpan(`${firstCh}:${firstV}–${lastCh}:${lastV}`);
        }
        setPagActiveChapter(firstCh);
        if (firstCh !== pagChapterRef.current) {
          pagChapterRef.current = firstCh;
          onActiveScrollChapterRef.current(bookContent.book.id, firstCh, 0);
        }
      } else {
        const chOffsets = pagChapterOffsetsRef.current;
        let matchedCh: number | null = null;
        for (let i = 0; i < chOffsets.length; i++) {
          if (chOffsets[i].x <= rightBound) matchedCh = chOffsets[i].ch;
          else break;
        }
        if (matchedCh != null) {
          setPagActiveChapter(matchedCh);
          setPagVerseSpan(`${matchedCh}:1`);
        }
      }
    },
    [bookContent.book.id, pageStep],
  );

  // Compute pagination column geometry & cache verse/chapter x-offsets ONCE per layout
  const computePaginationMetrics = useCallback(() => {
    const vp = pagViewportRef.current;
    const flow = pagFlowRef.current;
    if (!vp || !flow) return null;
    const rawW = vp.clientWidth;
    if (rawW <= 0) return null;
    sheetAnimRef.current?.cancel();
    const twoCol = !isMobilePortraitViewport();
    const gap = rawW < 640 ? 28 : COLUMN_GAP;
    const cw = twoCol ? Math.max(120, Math.floor((rawW - gap) / 2)) : rawW;
    const spanW = twoCol ? cw * 2 + gap : cw;
    const step = spanW + gap;
    flow.style.width = `${spanW}px`;
    flow.style.columnWidth = `${cw}px`;
    flow.style.columnGap = `${gap}px`;
    const total = Math.max(1, Math.ceil((flow.scrollWidth + gap - 2) / step));

    const flowLeft = flow.getBoundingClientRect().left;
    const vEls = flow.querySelectorAll<HTMLElement>('[data-pag-verse]');
    const vOffsets: Array<{ ch: number; v: number; x: number }> = [];
    for (const vel of vEls) {
      const ch = Number(vel.dataset.pagChapter);
      const v = Number(vel.dataset.pagVerse);
      if (!Number.isFinite(ch) || !Number.isFinite(v)) continue;
      vOffsets.push({ ch, v, x: vel.getBoundingClientRect().left - flowLeft });
    }
    vOffsets.sort((a, b) => a.x - b.x || a.ch - b.ch || a.v - b.v);
    pagVerseOffsetsRef.current = vOffsets;

    const chEls = flow.querySelectorAll<HTMLElement>('[data-pag-chapter-start]');
    const chOffsets: Array<{ ch: number; x: number }> = [];
    for (const cel of chEls) {
      const ch = Number(cel.dataset.pagChapterStart);
      if (!Number.isFinite(ch)) continue;
      const anchor = cel.querySelector<HTMLElement>('[data-pag-verse]') ?? cel;
      chOffsets.push({ ch, x: anchor.getBoundingClientRect().left - flowLeft });
    }
    chOffsets.sort((a, b) => a.x - b.x || a.ch - b.ch);
    pagChapterOffsetsRef.current = chOffsets;
    lastMeasuredSizeRef.current = { w: rawW, h: vp.clientHeight };

    return { cw, gap, spanW, step, twoCol, total };
  }, []);

  const findPaginatedPageForLocation = useCallback(
    (ch: number, verse: number | null, step: number, total: number): number => {
      if (verse && verse > 1) {
        const hit = pagVerseOffsetsRef.current.find((item) => item.ch === ch && item.v === verse);
        if (hit) {
          return Math.max(0, Math.min(total - 1, Math.floor(hit.x / Math.max(1, step))));
        }
      }
      if (ch > 1) {
        const chHit = pagChapterOffsetsRef.current.find((item) => item.ch === ch);
        if (chHit) {
          return Math.max(0, Math.min(total - 1, Math.floor(chHit.x / Math.max(1, step))));
        }
      }
      return 0;
    },
    [],
  );

  const measurePagination = useCallback(() => {
    if (!isPaginated) return;
    const metrics = computePaginationMetrics();
    if (!metrics) return;
    setIsTwoCol(metrics.twoCol);
    setColWidth(metrics.cw);
    setColGap(metrics.gap);
    setPageStep(metrics.step);
    setPageCount(metrics.total);
    pageCountRef.current = metrics.total;

    const pending = pendingLandingRef.current;
    const bookKey = `${bookContent.book.id}:${scrollNonce}`;
    let resolvedIdx = Math.max(0, Math.min(pageIndexRef.current, metrics.total - 1));

    if (pending && pending.key.startsWith(`${bookKey}:`)) {
      if (pending.edge === 'end') {
        resolvedIdx = Math.max(0, metrics.total - 1);
      } else if (pending.edge === 'restore') {
        resolvedIdx = Math.max(0, Math.min(metrics.total - 1, initialPageIndex));
      } else {
        resolvedIdx = findPaginatedPageForLocation(
          pending.chapter,
          pending.verse,
          metrics.step,
          metrics.total,
        );
      }
      const flow = pagFlowRef.current;
      if (flow) flow.style.transition = 'none';
      setPageIndex(resolvedIdx);
      pageIndexRef.current = resolvedIdx;
      updatePaginatedSpan(resolvedIdx, metrics.step);
      requestAnimationFrame(() => {
        if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
      });
    } else {
      setPageIndex(resolvedIdx);
      updatePaginatedSpan(resolvedIdx, metrics.step);
    }
  }, [
    isPaginated,
    computePaginationMetrics,
    bookContent.book.id,
    scrollNonce,
    initialPageIndex,
    findPaginatedPageForLocation,
    updatePaginatedSpan,
  ]);

  useEffect(() => {
    if (!isPaginated) return;
    const vp = pagViewportRef.current;
    if (!vp) return;
    let resizeRaf = 0;
    const ro = new ResizeObserver(() => {
      if (
        vp.clientWidth === lastMeasuredSizeRef.current.w &&
        vp.clientHeight === lastMeasuredSizeRef.current.h
      ) {
        return;
      }
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        measurePagination();
      });
    });
    ro.observe(vp);
    const raf = requestAnimationFrame(measurePagination);
    let fontsRaf = 0;
    let disposed = false;
    document.fonts.ready.then(() => {
      if (disposed) return;
      fontsRaf = requestAnimationFrame(() => {
        measurePagination();
        pendingLandingRef.current = null;
      });
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (fontsRaf) cancelAnimationFrame(fontsRaf);
      ro.disconnect();
    };
  }, [
    isPaginated,
    measurePagination,
    bookContent.book.id,
    settings.fontSizeSp,
    settings.lineHeightMultiplier,
    settings.marginScale,
    settings.windowWidthPercent,
    settings.fontChoice,
    settings.showSectionHeadings,
    settings.showVerseNumbers,
    settings.justifyText,
    settings.chapterNumeralStyle,
    archive.notes.length,
    collapsedNotes,
    cleanFullscreen,
    isPhonePortrait,
    isPhoneLandscape,
  ]);

  const triggerTurn3D = useCallback(
    (dir: 1 | -1, kind: 'page' | 'chapter') => {
      if (!settings.pageTurnAnimations) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const isCoarse =
        window.matchMedia('(pointer: coarse)').matches ||
        window.matchMedia('(any-pointer: coarse)').matches;

      // On mobile/coarse pointers, skip expensive parent perspective/rotateY warp over box-shadowed sheet
      const target = isPaginated ? sheetRef.current : scrollColRef.current;
      if (!isCoarse && target && typeof target.animate === 'function') {
        sheetAnimRef.current?.cancel();
        if (kind === 'page') {
          const tilt = -dir * 8.5;
          const shiftX = -dir * 12;
          const anim = target.animate(
            [
              { transform: 'perspective(1500px) rotateY(0deg) translate3d(0, 0, 0) scale(1)' },
              {
                transform: `perspective(1500px) rotateY(${tilt}deg) translate3d(${shiftX}px, 0, -28px) scale(0.99)`,
                offset: 0.34,
              },
              { transform: 'perspective(1500px) rotateY(0deg) translate3d(0, 0, 0) scale(1)' },
            ],
            {
              duration: 360,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            },
          );
          sheetAnimRef.current = anim;
          anim.onfinish = () => {
            if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
          };
          anim.oncancel = () => {
            if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
          };
        } else {
          const startX = dir * 68;
          const startRot = -dir * 13;
          const anim = target.animate(
            [
              {
                opacity: 0.35,
                transform: `perspective(1500px) translate3d(${startX}px, 0, -90px) rotateY(${startRot}deg) scale(0.97)`,
              },
              {
                opacity: 1,
                transform: 'perspective(1500px) translate3d(0, 0, 0) rotateY(0deg) scale(1)',
              },
            ],
            {
              duration: 420,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            },
          );
          sheetAnimRef.current = anim;
          anim.onfinish = () => {
            if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
          };
          anim.oncancel = () => {
            if (sheetAnimRef.current === anim) sheetAnimRef.current = null;
          };
        }
      }

      const sheen = pagSheenRef.current;
      if (isPaginated && sheen && typeof sheen.animate === 'function') {
        sheenAnimRef.current?.cancel();
        const fromX = dir > 0 ? '95%' : '-95%';
        const toX = dir > 0 ? '-95%' : '95%';
        const anim = sheen.animate(
          [
            { opacity: 0, transform: `translate3d(${fromX}, 0, 0)` },
            { opacity: 1, transform: 'translate3d(0, 0, 0)', offset: 0.35 },
            { opacity: 0, transform: `translate3d(${toX}, 0, 0)` },
          ],
          {
            duration: kind === 'chapter' ? 420 : 340,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        sheenAnimRef.current = anim;
        anim.onfinish = () => {
          if (sheenAnimRef.current === anim) sheenAnimRef.current = null;
        };
        anim.oncancel = () => {
          if (sheenAnimRef.current === anim) sheenAnimRef.current = null;
        };
      }
    },
    [isPaginated, settings.pageTurnAnimations],
  );

  useLayoutEffect(() => {
    if (chapterAnimNonce === 0 || chapterEnterDir === 0) return;
    triggerTurn3D(chapterEnterDir, 'chapter');
  }, [chapterAnimNonce, chapterEnterDir, triggerTurn3D]);

  // Synchronously position before paint on explicit navigation or mode switch
  useLayoutEffect(() => {
    const chapterKey = `${bookContent.book.id}:${scrollNonce}:${chapterNumber}`;

    if (isPaginated) {
      handledScrollNonceRef.current = -1;
      const flow = pagFlowRef.current;
      if (flow) flow.style.transition = 'none';
      pendingLandingRef.current = {
        key: chapterKey,
        edge: landingEdge,
        chapter: chapterNumber,
        verse: targetVerse,
      };

      const metrics = computePaginationMetrics();
      const total = metrics?.total ?? pageCountRef.current;
      const step = metrics?.step ?? pageStep;
      if (metrics) {
        setIsTwoCol(metrics.twoCol);
        setColWidth(metrics.cw);
        setColGap(metrics.gap);
        setPageStep(metrics.step);
        setPageCount(total);
        pageCountRef.current = total;
      }

      let targetPg = 0;
      if (landingEdge === 'end') {
        targetPg = Math.max(0, total - 1);
      } else if (landingEdge === 'restore') {
        targetPg = Math.max(0, Math.min(total - 1, initialPageIndex));
      } else {
        targetPg = findPaginatedPageForLocation(chapterNumber, targetVerse, step, total);
      }
      setPageIndex(targetPg);
      pageIndexRef.current = targetPg;
      updatePaginatedSpan(targetPg, step);

      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => {
          if (pagFlowRef.current) pagFlowRef.current.style.transition = '';
        });
      });
      return () => {
        cancelAnimationFrame(r1);
        if (r2) cancelAnimationFrame(r2);
      };
    }

    // Continuous scroll mode: jump only on explicit scrollNonce or initial entry
    const el = scrollerRef.current;
    if (!el) return;
    if (handledScrollNonceRef.current === scrollNonce && restoredScrollKeyRef.current !== '') {
      return;
    }
    handledScrollNonceRef.current = scrollNonce;
    lastReportedChapterRef.current = { bookId: bookContent.book.id, chapter: chapterNumber };

    const chSel = `[data-scroll-chapter="${bookContent.book.id}:${chapterNumber}"]`;
    const chEl = el.querySelector(chSel) as HTMLElement | null;

    if (targetVerse && targetVerse > 1 && chEl) {
      const targetEl = chEl.querySelector(`[data-verse="${targetVerse}"]`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto', block: 'center' });
        restoredScrollKeyRef.current = chapterKey;
        checkInfiniteBounds(el);
        return;
      }
    }

    if (chEl) {
      const elRect = el.getBoundingClientRect();
      const chTop = chEl.getBoundingClientRect().top - elRect.top + el.scrollTop;
      if (
        landingEdge === 'restore' &&
        restoredScrollKeyRef.current !== chapterKey &&
        initialScrollRatio > 0.01
      ) {
        el.scrollTo({ top: chTop + chEl.offsetHeight * initialScrollRatio, behavior: 'auto' });
      } else if (chapterNumber === 1 && bookContent.book.id === effectiveLoadedBooks[0]?.book.id) {
        el.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        el.scrollTo({ top: Math.max(0, chTop - 20), behavior: 'auto' });
      }
    } else {
      el.scrollTo({ top: 0, behavior: 'auto' });
    }
    restoredScrollKeyRef.current = chapterKey;
    checkInfiniteBounds(el);
    requestAnimationFrame(() => updateVisibleScrollSpan(el));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollNonce, isPaginated, targetVerse, bookContent.book.id, chapterNumber]);

  // Preserve exact scrollTop when books prepend or evict above the viewport & cache scroll chapters
  useLayoutEffect(() => {
    if (isPaginated) {
      prevSectionOffsetsRef.current.clear();
      scrollChaptersRef.current = [];
      return;
    }
    const el = scrollerRef.current;
    if (!el) return;
    const sections = el.querySelectorAll<HTMLElement>('.scroll-book-section[data-book-id]');
    const prevOffsets = prevSectionOffsetsRef.current;
    if (prevOffsets.size > 0) {
      for (const sec of sections) {
        const bId = Number(sec.dataset.bookId);
        const oldTop = prevOffsets.get(bId);
        if (oldTop != null && sec.offsetTop !== oldTop) {
          el.scrollTop += sec.offsetTop - oldTop;
          break;
        }
      }
    }
    const nextOffsets = new Map<number, number>();
    for (const sec of sections) {
      nextOffsets.set(Number(sec.dataset.bookId), sec.offsetTop);
    }
    prevSectionOffsetsRef.current = nextOffsets;
    scrollChaptersRef.current = Array.from(
      el.querySelectorAll<HTMLElement>('.scroll-chapter-section'),
    );
    checkInfiniteBounds(el);
  }, [effectiveLoadedBooks, isPaginated, checkInfiniteBounds]);

  // Book-wide Paginated navigation
  const goNextPage = useCallback(() => {
    pendingLandingRef.current = null;
    if (!isPaginated) {
      if (hasNextChapter) onNextChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur + 1 < total) {
      const next = cur + 1;
      pageIndexRef.current = next;
      setPageIndex(next);
      updatePaginatedSpan(next);
      triggerTurn3D(1, 'page');
      onPageTurnAnimation(1);
      onPersistPosition(next, next / Math.max(1, total - 1));
    } else if (hasNextBook) {
      onNextBook();
    }
  }, [
    isPaginated,
    hasNextChapter,
    hasNextBook,
    onNextChapter,
    onNextBook,
    updatePaginatedSpan,
    triggerTurn3D,
    onPageTurnAnimation,
    onPersistPosition,
  ]);

  const goPrevPage = useCallback(() => {
    pendingLandingRef.current = null;
    if (!isPaginated) {
      if (hasPrevChapter) onPrevChapter();
      return;
    }
    const cur = pageIndexRef.current;
    const total = pageCountRef.current;
    if (cur > 0) {
      const prev = cur - 1;
      pageIndexRef.current = prev;
      setPageIndex(prev);
      updatePaginatedSpan(prev);
      triggerTurn3D(-1, 'page');
      onPageTurnAnimation(-1);
      onPersistPosition(prev, prev / Math.max(1, total - 1));
    } else if (hasPrevBook) {
      onPrevBook();
    }
  }, [
    isPaginated,
    hasPrevChapter,
    hasPrevBook,
    onPrevChapter,
    onPrevBook,
    updatePaginatedSpan,
    triggerTurn3D,
    onPageTurnAnimation,
    onPersistPosition,
  ]);

  useEffect(() => {
    if (navRef) {
      navRef.current = { nextPage: goNextPage, prevPage: goPrevPage };
    }
    return () => {
      if (navRef) navRef.current = null;
    };
  }, [navRef, goNextPage, goPrevPage]);

  // Chapter-end wheel deceleration in Scroll mode (gentle weight near chapter endings, never blocks)
  useEffect(() => {
    if (isPaginated) return;
    const el = scrollerRef.current;
    if (!el) return;

    const onScrollWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        onStepFontSize(fontSizeRef.current + delta);
        return;
      }
      if (e.deltaY <= 0) return;

      const elRect = el.getBoundingClientRect();
      const chSections = el.querySelectorAll<HTMLElement>('.scroll-chapter-section');
      const anchorY = elRect.top + el.clientHeight * 0.48;
      let nearChapterEnd = false;
      for (const sec of chSections) {
        const rect = sec.getBoundingClientRect();
        const distToEnd = rect.bottom - anchorY;
        if (distToEnd > 0 && distToEnd < 110) {
          nearChapterEnd = true;
          break;
        }
      }
      if (!nearChapterEnd) return;

      e.preventDefault();
      const damped = Math.max(2.5, e.deltaY * 0.42);
      el.scrollTop += damped;
    };

    el.addEventListener('wheel', onScrollWheel, { passive: false });
    return () => el.removeEventListener('wheel', onScrollWheel);
  }, [isPaginated, onStepFontSize]);

  // Paginated wheel/swipe/pinch gestures (attach non-passive touchmove ONLY during active 2-finger pinch)
  useEffect(() => {
    if (!isPaginated) return;
    const el = pagStageRef.current;
    if (!el) return;

    let pinchStartDist: number | null = null;
    let pinchStartFont = fontSizeRef.current;
    let lastPinchFont = fontSizeRef.current;
    let lastPinchAppliedAt = 0;
    let pinchMoveAttached = false;
    let swipeStart: { x: number; y: number; t: number } | null = null;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        onStepFontSize(fontSizeRef.current + delta);
        return;
      }
      const mag = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(mag) < 16) return;
      e.preventDefault();
      const now = performance.now();
      if (now - wheelCooldownRef.current < 340) return;
      wheelCooldownRef.current = now;
      if (mag > 0) goNextPage();
      else goPrevPage();
    };

    const onPinchTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist != null) {
        e.preventDefault();
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        const ratio = dist / Math.max(10, pinchStartDist);
        const nextFont = Math.max(14, Math.min(30, Math.round(pinchStartFont * ratio)));
        const now = performance.now();
        if (nextFont !== lastPinchFont && now - lastPinchAppliedAt >= 90) {
          lastPinchFont = nextFont;
          lastPinchAppliedAt = now;
          onStepFontSize(nextFont, true);
        }
      }
    };

    const detachPinchMove = () => {
      if (pinchMoveAttached) {
        el.removeEventListener('touchmove', onPinchTouchMove);
        pinchMoveAttached = false;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        pinchStartFont = fontSizeRef.current;
        lastPinchFont = pinchStartFont;
        lastPinchAppliedAt = 0;
        swipeStart = null;
        if (!pinchMoveAttached) {
          el.addEventListener('touchmove', onPinchTouchMove, { passive: false });
          pinchMoveAttached = true;
        }
      } else if (e.touches.length === 1) {
        pinchStartDist = null;
        detachPinchMove();
        swipeStart = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          t: performance.now(),
        };
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        if (pinchStartDist != null && lastPinchFont !== pinchStartFont) {
          onStepFontSize(lastPinchFont, false);
        }
        pinchStartDist = null;
        detachPinchMove();
      }
      if (e.touches.length === 0 && swipeStart) {
        const t = e.changedTouches[0];
        const dx = t.clientX - swipeStart.x;
        const dy = t.clientY - swipeStart.y;
        const dt = performance.now() - swipeStart.t;
        swipeStart = null;
        const isFlick = dt < 280 && Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy) * 1.15;
        const isSwipe = Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2;
        if (isFlick || isSwipe) {
          if (dx < 0) goNextPage();
          else goPrevPage();
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      detachPinchMove();
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isPaginated, onStepFontSize, goNextPage, goPrevPage]);

  // Keep noteDraft synced with activeSelection
  useEffect(() => {
    if (pendingOpenNoteRef.current && activeSelection) {
      pendingOpenNoteRef.current = false;
      setNoteOpen(true);
    } else {
      setNoteOpen(false);
    }
    if (!activeSelection) return;
    setNoteDraft(
      notesByKey.get(
        `${activeSelection.bookId}:${activeSelection.chapterNumber}:${activeSelection.startVerse}`,
      ) ?? '',
    );
  }, [activeSelection, notesByKey]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current != null) cancelAnimationFrame(scrollRafRef.current);
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
    };
  }, []);

  const updateVisibleScrollSpan = useCallback((el: HTMLElement, visibleChapters?: HTMLElement[]) => {
    const elRect = el.getBoundingClientRect();
    const vTop = elRect.top + 8;
    const vBot = elRect.bottom - 36;
    const scopeNodes = visibleChapters && visibleChapters.length > 0 ? visibleChapters : [el];
    let firstV: { ch: number; v: number } | null = null;
    let lastV: { ch: number; v: number } | null = null;
    for (const scopeEl of scopeNodes) {
      const vEls = scopeEl.querySelectorAll<HTMLElement>('[data-book-id][data-chapter][data-verse]');
      for (const vel of vEls) {
        const r = vel.getBoundingClientRect();
        if (r.bottom >= vTop && r.top <= vBot) {
          const ch = Number(vel.dataset.chapter);
          const v = Number(vel.dataset.verse);
          if (!Number.isFinite(ch) || !Number.isFinite(v)) continue;
          if (!firstV) firstV = { ch, v };
          lastV = { ch, v };
        }
      }
    }
    if (firstV && lastV) {
      if (firstV.ch === lastV.ch) {
        setScrollVerseSpan(
          lastV.v > firstV.v ? `${firstV.ch}:${firstV.v}–${lastV.v}` : `${firstV.ch}:${firstV.v}`,
        );
      } else {
        setScrollVerseSpan(`${firstV.ch}:${firstV.v}–${lastV.ch}:${lastV.v}`);
      }
    }
  }, []);

  const handleScroll = () => {
    if (scrollRafRef.current != null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollerRef.current;
      if (!el) return;
      checkInfiniteBounds(el);

      const elRect = el.getBoundingClientRect();
      const vTop = elRect.top + 8;
      const vBot = elRect.bottom - 36;
      const anchorY = elRect.top + Math.min(110, el.clientHeight * 0.22);
      const chapters =
        scrollChaptersRef.current.length > 0
          ? scrollChaptersRef.current
          : Array.from(el.querySelectorAll<HTMLElement>('.scroll-chapter-section'));

      // Binary search for the first chapter overlapping or just above anchorY
      let activeIdx = 0;
      let lo = 0;
      let hi = chapters.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const rect = chapters[mid].getBoundingClientRect();
        if (rect.top <= anchorY) {
          activeIdx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      const activeChEl: HTMLElement | null = chapters[activeIdx] ?? null;

      // Collect only the 1-3 chapters intersecting the visible viewport for verse span calculation
      const visibleChapters: HTMLElement[] = [];
      let scanStart = activeIdx;
      while (scanStart > 0 && chapters[scanStart - 1].getBoundingClientRect().bottom >= vTop) {
        scanStart--;
      }
      for (let i = scanStart; i < chapters.length; i++) {
        const r = chapters[i].getBoundingClientRect();
        if (r.top > vBot) break;
        if (r.bottom >= vTop) visibleChapters.push(chapters[i]);
      }

      updateVisibleScrollSpan(el, visibleChapters);

      let ratio = 0;
      if (activeChEl) {
        const chRect = activeChEl.getBoundingClientRect();
        ratio = Math.max(0, Math.min(1, (anchorY - chRect.top) / Math.max(1, chRect.height)));
        const bId = Number(activeChEl.dataset.bookId);
        const chNum = Number(activeChEl.dataset.chapter);
        if (
          Number.isFinite(bId) &&
          Number.isFinite(chNum) &&
          (lastReportedChapterRef.current.bookId !== bId ||
            lastReportedChapterRef.current.chapter !== chNum)
        ) {
          lastReportedChapterRef.current = { bookId: bId, chapter: chNum };
          onActiveScrollChapterRef.current(bId, chNum, Number(ratio.toFixed(4)));
        }
      } else {
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        ratio = Math.max(0, Math.min(1, el.scrollTop / max));
      }

      if (Math.abs(ratio - lastScrollProgressRef.current) > 0.004) {
        lastScrollProgressRef.current = ratio;
        onScrollProgress(ratio);
      }
      if (scrollSaveTimerRef.current) window.clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = window.setTimeout(() => {
        onPersistPosition(0, Number(ratio.toFixed(4)));
      }, 300);
    });
  };

  // Render inline clickable scripture references inside footnote copy
  const renderFootnoteBody = (bodyPlain: string) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    SCRIPTURE_REF_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SCRIPTURE_REF_REGEX.exec(bodyPlain)) !== null) {
      if (match.index > lastIndex) {
        parts.push(<Fragment key={`t-${lastIndex}`}>{bodyPlain.slice(lastIndex, match.index)}</Fragment>);
      }
      const refText = match[0];
      parts.push(
        <button
          key={`r-${match.index}`}
          type="button"
          className="footnote-ref-link"
          onClick={async () => {
            const parsed = await bibleRepo.parseReference(refText);
            if (parsed) {
              setReferenceSheet(null);
              onJumpTo(parsed.book.id, parsed.chapter, parsed.verse);
            }
          }}
        >
          {refText}
        </button>,
      );
      lastIndex = match.index + refText.length;
    }
    if (lastIndex < bodyPlain.length) {
      parts.push(<Fragment key="t-end">{bodyPlain.slice(lastIndex)}</Fragment>);
    }
    return parts.length > 0 ? parts : bodyPlain;
  };

  const renderChapter = (bc: BookContent, chapterNum: number) => {
    const chKey = `${bc.book.id}:${chapterNum}`;
    const chHighlights = highlightsByBookChapter.get(chKey) ?? EMPTY_HIGHLIGHTS;
    const selForChapter =
      activeSelection &&
      activeSelection.bookId === bc.book.id &&
      activeSelection.chapterNumber === chapterNum
        ? activeSelection
        : null;
    const peekVerseForChapter =
      versePeek && versePeek.bookId === bc.book.id && versePeek.chapterNumber === chapterNum
        ? versePeek.verseNumber
        : null;

    let inlineEditingVerse: number | null = null;
    if (inlineEditingKey) {
      const prefix = `${chKey}:`;
      if (inlineEditingKey.startsWith(prefix)) {
        const v = Number(inlineEditingKey.slice(prefix.length));
        if (Number.isFinite(v)) inlineEditingVerse = v;
      }
    }

    return (
      <ChapterSection
        bc={bc}
        chapterNum={chapterNum}
        apparatus={apparatusByBookId.get(bc.book.id)}
        chHighlights={chHighlights}
        activeSelection={selForChapter}
        versePeekVerse={peekVerseForChapter}
        chapterNotes={notesByBookChapter.get(chKey) ?? null}
        chapterBookmarks={bookmarksByBookChapter.get(chKey) ?? null}
        chapterCollapsedNotes={collapsedByBookChapter.get(chKey) ?? null}
        inlineEditingVerse={inlineEditingVerse}
        inlineNoteDraft={inlineEditingVerse != null ? inlineNoteDraft : ''}
        redLetterEnabled={settings.redLetterEnabled}
        justifyText={settings.justifyText}
        showVerseNumbers={settings.showVerseNumbers}
        showSectionHeadings={settings.showSectionHeadings}
        chapterNumeralStyle={settings.chapterNumeralStyle}
        highlightPalette={palette.highlights}
        onSelectVerseWord={onSelectVerseWord}
        onPeekVerse={handlePeekVerse}
        onOpenReferences={openReferencesFor}
        onToggleCollapseNote={handleToggleCollapseNote}
        onCollapseNote={handleCollapseNote}
        onStartEditNote={handleStartEditNote}
        onCancelEditNote={handleCancelEditNote}
        onChangeInlineNoteDraft={setInlineNoteDraft}
        onSaveNoteForVerse={onSaveNoteForVerse}
      />
    );
  };

  const renderBookMasthead = (bc: BookContent) => {
    const header = resolveBookTitleHeader(bc.book);
    return (
      <header className="book-masthead">
        {header.eyebrow && <p className="book-masthead__eyebrow">{header.eyebrow}</p>}
        <h1 className="book-masthead__title">{header.mainTitle}</h1>
        <div className="book-masthead__rule" aria-hidden="true">
          <span className="book-masthead__line" />
          <span className="book-masthead__star">✦</span>
          <span className="book-masthead__line" />
        </div>
      </header>
    );
  };

  // Integrated 1,189-chapter Scrubber list
  const scrubberChapters = useMemo(() => {
    const list: Array<{ bookId: number; bookName: string; shortName: string; chapter: number }> = [];
    const targetBooks =
      scrubberScope === 'BOOK'
        ? books.filter((b) => b.id === bookContent.book.id)
        : scrubberScope === 'OT'
          ? books.filter((b) => b.testament === 'OT')
          : scrubberScope === 'NT'
            ? books.filter((b) => b.testament === 'NT')
            : books;
    for (const b of targetBooks) {
      for (let c = 1; c <= b.chapterCount; c++) {
        list.push({ bookId: b.id, bookName: b.name, shortName: b.shortName, chapter: c });
      }
    }
    return list;
  }, [books, scrubberScope, bookContent.book.id]);

  const activeScrubCh = isPaginated ? pagActiveChapter : chapterNumber;
  const currentScrubberIdx = useMemo(() => {
    const found = scrubberChapters.findIndex(
      (item) => item.bookId === bookContent.book.id && item.chapter === activeScrubCh,
    );
    return found >= 0 ? found : 0;
  }, [scrubberChapters, bookContent.book.id, activeScrubCh]);

  const displayedScrubIdx = scrubChapterIndex ?? currentScrubberIdx;
  const displayedScrubTarget = scrubberChapters[displayedScrubIdx] ?? scrubberChapters[0];

  const cycleScrubberScope = () => {
    setScrubberScope((s) =>
      s === 'ALL' ? 'OT' : s === 'OT' ? 'NT' : s === 'NT' ? 'BOOK' : 'ALL',
    );
    setScrubChapterIndex(null);
  };

  const widthPct =
    isPhonePortrait || (cleanFullscreen && isPhoneLandscape)
      ? 100
      : Math.max(40, Math.min(100, settings.windowWidthPercent ?? 70));
  const padX = Math.round(settings.marginScale * 48);
  const isSelBookmarked = activeSelection
    ? archive.bookmarks.some(
        (b) =>
          b.verseId ===
          verseIdOf(activeSelection.bookId, activeSelection.chapterNumber, activeSelection.startVerse),
      )
    : false;

  const translateX = pageIndex * pageStep;
  const atBibleStart = pageIndex === 0 && !hasPrevBook;
  const atBibleEnd = pageIndex >= pageCount - 1 && !hasNextBook;
  const isPagTitlePage = pageIndex === 0;

  // Peek data
  const peekBookContent = versePeek
    ? effectiveLoadedBooks.find((b) => b.book.id === versePeek.bookId) ?? bookContent
    : null;
  const peekDaggerCount =
    versePeek && peekBookContent
      ? (peekBookContent.footnotesByVerse.get(verseKey(versePeek.chapterNumber, versePeek.verseNumber))
          ?.length ?? 0) +
        (peekBookContent.crossRefsByVerse.get(verseKey(versePeek.chapterNumber, versePeek.verseNumber))
          ?.length ?? 0)
      : 0;
  const peekHasNote = versePeek
    ? notesByKey.has(`${versePeek.bookId}:${versePeek.chapterNumber}:${versePeek.verseNumber}`)
    : false;

  return (
    <div className="reader-workspace">
      {isPaginated ? (
        <div ref={pagStageRef} className="paginated-stage">
          <button
            type="button"
            className="page-edge page-edge--left"
            aria-label="Previous page"
            disabled={atBibleStart}
            onClick={goPrevPage}
          >
            <span className="page-edge__hint">
              <IconChevronLeft size={20} />
            </span>
          </button>

          <div
            ref={sheetRef}
            className="paginated-sheet"
            style={{
              maxWidth: isTwoCol ? `min(100%, ${widthPct}vw)` : `min(100%, ${Math.max(55, widthPct)}vw)`,
              paddingLeft: `${padX}px`,
              paddingRight: `${padX}px`,
            }}
          >
            <div className="paginated-sheet__header">
              <span>{isPagTitlePage ? '' : bookContent.book.name.toUpperCase()}</span>
              <span>
                {bookContent.book.shortName.toUpperCase()} {pagActiveChapter}
              </span>
            </div>

            <div ref={pagViewportRef} className="paginated-viewport">
              <div
                ref={pagFlowRef}
                className={`paginated-flow ${!settings.pageTurnAnimations ? 'is-instant' : ''}`}
                style={{
                  fontSize: `${settings.fontSizeSp}px`,
                  lineHeight: settings.lineHeightMultiplier,
                  width: `${isTwoCol ? colWidth * 2 + colGap : colWidth}px`,
                  columnWidth: `${colWidth}px`,
                  columnGap: `${colGap}px`,
                  transform: `translate3d(-${translateX}px, 0, 0)`,
                }}
              >
                {renderBookMasthead(bookContent)}
                {Array.from({ length: bookContent.book.chapterCount }, (_, idx) => idx + 1).map(
                  (ch) => (
                    <section
                      key={`${bookContent.book.id}:${ch}`}
                      data-pag-chapter-start={ch}
                      className="paginated-chapter-section"
                    >
                      {renderChapter(bookContent, ch)}
                    </section>
                  ),
                )}
              </div>
              {isTwoCol && <div className="paginated-center-rule" aria-hidden="true" />}
              <div ref={pagSheenRef} className="paginated-turn-sheen" aria-hidden="true" />
            </div>

            <footer className="paginated-sheet__footer">
              <span className="paginated-sheet__span">{pagVerseSpan}</span>

              <div className="paginated-sheet__pager">
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={goPrevPage}
                  disabled={atBibleStart}
                  aria-label="Previous page"
                >
                  <IconChevronLeft size={14} />
                </button>
                <span className="paginated-sheet__folio">
                  {pageIndex + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={goNextPage}
                  disabled={atBibleEnd}
                  aria-label="Next page"
                >
                  <IconChevronRight size={14} />
                </button>
              </div>
            </footer>
          </div>

          <button
            type="button"
            className="page-edge page-edge--right"
            aria-label="Next page"
            disabled={atBibleEnd}
            onClick={goNextPage}
          >
            <span className="page-edge__hint">
              <IconChevronRight size={20} />
            </span>
          </button>
        </div>
      ) : (
        <div ref={scrollerRef} className="scroll-reader scroll-reader--edgeless" onScroll={handleScroll}>
          <article
            ref={scrollColRef}
            className="scroll-reader__column"
            style={{
              maxWidth: `min(100%, ${widthPct}vw)`,
              paddingLeft: `${padX}px`,
              paddingRight: `${padX}px`,
              fontSize: `${settings.fontSizeSp}px`,
              lineHeight: settings.lineHeightMultiplier,
            }}
          >
            {effectiveLoadedBooks.map((bc) => (
              <section
                key={bc.book.id}
                data-book-id={bc.book.id}
                className="scroll-book-section"
              >
                {renderBookMasthead(bc)}
                {Array.from({ length: bc.book.chapterCount }, (_, idx) => idx + 1).map((ch) => (
                  <div
                    key={`${bc.book.id}:${ch}`}
                    data-scroll-chapter={`${bc.book.id}:${ch}`}
                    data-book-id={bc.book.id}
                    data-chapter={ch}
                    className="scroll-chapter-section"
                  >
                    {renderChapter(bc, ch)}
                  </div>
                ))}
                <div className="book-end-ornament" aria-hidden="true">
                  <span className="book-end-ornament__rule" />
                  <span className="book-end-ornament__glyph">❦</span>
                  <span className="book-end-ornament__rule" />
                </div>
              </section>
            ))}
          </article>
        </div>
      )}

      {/* Minimal Bottom Dock: Live Verse Span + Scrubber */}
      <footer className="reader-bottom-dock" aria-label="Reading position and chapter scrubber">
        <span className="reader-bottom-dock__span">
          {isPaginated
            ? cleanFullscreen
              ? `${bookContent.book.shortName} ${pagVerseSpan}`
              : `${bookContent.book.name} ${pagActiveChapter}`
            : scrollVerseSpan}
        </span>

        {isPaginated && cleanFullscreen && (
          <div className="paginated-sheet__pager reader-bottom-dock__pager">
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={goPrevPage}
              disabled={atBibleStart}
              aria-label="Previous page"
            >
              <IconChevronLeft size={14} />
            </button>
            <span className="paginated-sheet__folio">
              {pageIndex + 1} / {pageCount}
            </span>
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={goNextPage}
              disabled={atBibleEnd}
              aria-label="Next page"
            >
              <IconChevronRight size={14} />
            </button>
          </div>
        )}

        {scrubberChapters.length > 1 && (
          <div className="bible-scrubber-bar">
            {scrubChapterIndex != null && displayedScrubTarget && (
              <div className="bible-scrubber-tooltip" role="status">
                {displayedScrubTarget.bookName} {displayedScrubTarget.chapter}
              </div>
            )}
            <button
              type="button"
              className="bible-scrubber-scope"
              onClick={cycleScrubberScope}
              title="Cycle scrubber range (All Bible / Old Testament / New Testament / Current Book)"
            >
              {scrubberScope}
            </button>
            <input
              type="range"
              className="bible-scrubber-range"
              aria-label="Chapter scrubber"
              min={0}
              max={Math.max(0, scrubberChapters.length - 1)}
              value={displayedScrubIdx}
              onChange={(e) => setScrubChapterIndex(Number(e.target.value))}
              onMouseUp={() => {
                if (scrubChapterIndex == null) return;
                const target = scrubberChapters[scrubChapterIndex];
                setScrubChapterIndex(null);
                if (target) onScrubToPassage(target.bookId, target.chapter);
              }}
              onTouchEnd={() => {
                if (scrubChapterIndex == null) return;
                const target = scrubberChapters[scrubChapterIndex];
                setScrubChapterIndex(null);
                if (target) onScrubToPassage(target.bookId, target.chapter);
              }}
              onKeyUp={() => {
                if (scrubChapterIndex == null) return;
                const target = scrubberChapters[scrubChapterIndex];
                setScrubChapterIndex(null);
                if (target) onScrubToPassage(target.bookId, target.chapter);
              }}
            />
          </div>
        )}
      </footer>

      {/* Verse Peek Action Strip on Verse Number Tap */}
      {versePeek && !activeSelection && (
        <aside className="floating-card verse-peek-bar" aria-label="Verse actions">
          <button
            type="button"
            className="editorial-btn editorial-btn--compact"
            onClick={() => {
              const vp = versePeek;
              setVersePeek(null);
              onSelectVerseWord(vp.bookId, vp.chapterNumber, vp.verseNumber, 0);
            }}
          >
            <strong>
              {versePeek.bookShortName} {versePeek.chapterNumber}:{versePeek.verseNumber}
            </strong>
            <IconChevronDown size={12} />
          </button>

          {peekDaggerCount > 0 && peekBookContent && (
            <button
              type="button"
              className="editorial-btn editorial-btn--compact"
              onClick={() => {
                const vp = versePeek;
                const bc = peekBookContent;
                setVersePeek(null);
                openReferencesFor(bc, vp.chapterNumber, [vp.verseNumber]);
              }}
            >
              <span>{peekDaggerCount} †</span>
            </button>
          )}

          <button
            type="button"
            className="editorial-btn editorial-btn--compact"
            onClick={() => {
              const vp = versePeek;
              setVersePeek(null);
              pendingOpenNoteRef.current = true;
              onSelectVerseWord(vp.bookId, vp.chapterNumber, vp.verseNumber, 0);
            }}
          >
            <IconNote size={13} />
            <span>{peekHasNote ? 'Edit Note' : '+ Note'}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Close verse peek"
            onClick={() => setVersePeek(null)}
          >
            <IconClose size={15} />
          </button>
        </aside>
      )}

      {/* Notes & References Card (Right-Gutter † / Omitted Verse Sheet) */}
      {referenceSheet && (
        <aside className="floating-card anchored-ref-card" aria-label="Notes and References">
          <div className="floating-card__head">
            <div>
              <span className="floating-card__ref">Notes &amp; References</span>
              <span className="anchored-ref-card__sub"> · {referenceSheet.title}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close notes and references"
              onClick={() => setReferenceSheet(null)}
            >
              <IconClose size={16} />
            </button>
          </div>

          {referenceSheet.omittedBanner && (
            <div className="omitted-verse-banner">
              <strong>
                {referenceSheet.bookShortName} {referenceSheet.chapterNumber}:
                {referenceSheet.omittedBanner.requestedVerse} omitted in early manuscripts
              </strong>
              <p>
                {referenceSheet.footnotes.find(
                  (fn) => fn.id === referenceSheet.omittedBanner?.omitted.footnoteId,
                )?.bodyPlain ??
                  `Included as a manuscript footnote anchored at verse ${referenceSheet.omittedBanner.omitted.anchorVerse}.`}
              </p>
            </div>
          )}

          {referenceSheet.footnotes.length > 0 && (
            <div className="ref-section">
              <div className="ref-section__label">Textual &amp; Translation Notes</div>
              <div className="ref-section__list">
                {referenceSheet.footnotes.map((fn) => (
                  <div key={fn.id} className="ref-footnote-item">
                    <span className="ref-footnote-item__caller">{fn.caller}</span>
                    <span className="ref-footnote-item__body">
                      <strong className="ref-footnote-item__ref">{fn.refLabel}</strong> —{' '}
                      {renderFootnoteBody(fn.bodyPlain)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {referenceSheet.xrefs.length > 0 && (
            <div className="ref-section">
              <div className="ref-section__label">
                Cross-References ({referenceSheet.totalXrefs})
              </div>
              <div className="ref-section__list">
                {(showAllXrefs ? referenceSheet.xrefs : referenceSheet.xrefs.slice(0, 6)).map(
                  (item) => (
                    <button
                      key={item.crossRef.id}
                      type="button"
                      className="ref-xref-item"
                      onClick={() => {
                        if (item.crossRef.targetBookId && item.crossRef.targetStartChapter) {
                          setReferenceSheet(null);
                          onJumpTo(
                            item.crossRef.targetBookId,
                            item.crossRef.targetStartChapter,
                            item.crossRef.targetStartVerse ?? 1,
                          );
                        }
                      }}
                    >
                      <div className="ref-xref-item__top">
                        <strong>{item.crossRef.displayText}</strong>
                        <span className="ref-xref-item__jump">Jump →</span>
                      </div>
                      {item.previewText && (
                        <p className="ref-xref-item__preview">{item.previewText}</p>
                      )}
                    </button>
                  ),
                )}
              </div>
              {referenceSheet.xrefs.length > 6 && !showAllXrefs && (
                <button
                  type="button"
                  className="text-action"
                  onClick={() => setShowAllXrefs(true)}
                >
                  Show more ({referenceSheet.xrefs.length - 6} more)
                </button>
              )}
            </div>
          )}

          {referenceSheet.footnotes.length === 0 &&
            referenceSheet.xrefs.length === 0 &&
            !referenceSheet.omittedBanner && (
              <p className="archive-empty">Loading references…</p>
            )}
        </aside>
      )}

      {/* Selection / Annotation action bar */}
      {activeSelection && (
        <aside className="floating-card selection-bar" aria-label="Verse actions">
          <div className="floating-card__head">
            <div className="selection-bar__meta">
              <span className="floating-card__ref">{activeSelection.referenceLabel}</span>
              <button type="button" className="text-action" onClick={onSelectWholeVerse}>
                Select full verse
              </button>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Clear selection"
              onClick={onClearSelection}
            >
              <IconClose size={16} />
            </button>
          </div>

          <div className="selection-bar__row">
            <div className="swatch-row" role="group" aria-label="Highlight colors and styles">
              {(['OCHRE', 'SAGE', 'SLATE', 'ROSE'] as HighlightColorKey[]).map((key) => {
                const p = palette.highlights[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className="swatch-btn"
                    title={`Highlight ${p.label}`}
                    aria-label={`Highlight ${p.label}`}
                    style={{ backgroundColor: p.swatch }}
                    onClick={() => onApplyHighlight(key, highlightStyle)}
                  />
                );
              })}

              <div className="segmented-group" role="group" aria-label="Highlight style">
                {(
                  [
                    { key: 'WASH', label: 'Marker' },
                    { key: 'UNDERLINE', label: 'Underline' },
                    { key: 'LEFT_BAR', label: 'Bar' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    className={`editorial-btn editorial-btn--compact ${highlightStyle === st.key ? 'is-active' : ''}`}
                    onClick={() => setHighlightStyle(st.key)}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {activeSelection.existingHighlightId != null && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Remove highlight"
                  aria-label="Remove highlight"
                  onClick={() => onRemoveHighlight(activeSelection.existingHighlightId!)}
                >
                  <IconTrash size={15} />
                </button>
              )}
            </div>

            <div className="selection-bar__actions">
              <button
                type="button"
                className={`editorial-btn editorial-btn--compact ${noteOpen ? 'is-active' : ''}`}
                onClick={() => setNoteOpen((v) => !v)}
              >
                <IconNote size={14} />
                <span>Note</span>
              </button>
              <button
                type="button"
                className={`editorial-btn editorial-btn--compact ${isSelBookmarked ? 'is-active' : ''}`}
                onClick={onToggleBookmark}
              >
                <IconArchive size={14} />
                <span>{isSelBookmarked ? 'Saved' : 'Bookmark'}</span>
              </button>
              <div className="copy-format-wrap">
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact"
                  onClick={onCopySelection}
                >
                  <IconCopy size={14} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact copy-format-caret"
                  aria-label="Copy format options"
                  aria-expanded={copyFormatOpen}
                  onClick={() => setCopyFormatOpen((v) => !v)}
                >
                  <IconChevronDown size={12} />
                </button>
                {copyFormatOpen && (
                  <div className="copy-format-menu" role="menu">
                    {(
                      [
                        { key: 'PLAIN_PROSE', label: 'Text only' },
                        { key: 'WITH_CITATION', label: 'With citation' },
                        { key: 'WITH_VERSE_NUMBERS', label: 'With verse numbers' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={settings.copyFormat === opt.key}
                        className={`copy-format-menu__item ${settings.copyFormat === opt.key ? 'is-active' : ''}`}
                        onClick={() => {
                          onUpdateCopyFormat(opt.key);
                          setCopyFormatOpen(false);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {noteOpen && (
            <div className="note-editor">
              <textarea
                className="editorial-textarea"
                aria-label={`Margin note for ${activeSelection.referenceLabel}`}
                rows={3}
                placeholder={`Margin note for ${activeSelection.referenceLabel}…`}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="note-editor__actions">
                <button
                  type="button"
                  className="editorial-btn editorial-btn--primary"
                  onClick={() => {
                    onSaveNote(noteDraft);
                    setNoteOpen(false);
                  }}
                >
                  Save Note
                </button>
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
