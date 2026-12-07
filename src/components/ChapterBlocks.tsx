import { Fragment, memo, useEffect, useRef } from 'react';
import {
  type ActiveTextSelection,
  type BlockEntity,
  type BookContent,
  type ChapterNumeralStyle,
  type HighlightColorKey,
  type HighlightItem,
  POETRY_STYLES,
  type SectionSummary,
} from '../data/models';
import type { HighlightPigment } from '../theme/palettes';
import { IconPen } from './Icons';
import { InlineMarginNoteCard } from './reader/InlineMarginNoteCard';
import { renderScriptureBlockContent } from './reader/blockRuns';
import { resolveSegmentTap } from './reader/segmentTap';

export { resolveSegmentTap };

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
  onToggleSectionSummary?: (
    block: BlockEntity,
    bookName: string,
    anchor: { left: number; top: number; bottom: number },
  ) => void;
  onOpenSectionSummary?: (
    block: BlockEntity,
    bookName: string,
    anchor: { left: number; top: number; bottom: number },
  ) => void;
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
  onOpenSectionSummary,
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
  const headingHoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (headingHoverTimerRef.current != null) {
        window.clearTimeout(headingHoverTimerRef.current);
      }
    };
  }, []);

  const clearHeadingHoverTimer = () => {
    if (headingHoverTimerRef.current != null) {
      window.clearTimeout(headingHoverTimerRef.current);
      headingHoverTimerRef.current = null;
    }
  };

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

  const renderBlock = (block: BlockEntity, dropCapChapterNum?: number) =>
    renderScriptureBlockContent({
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
    });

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
                  onPointerEnter={(e) => {
                    if (e.pointerType !== 'mouse' || !onOpenSectionSummary) return;
                    clearHeadingHoverTimer();
                    const btnEl = e.currentTarget;
                    headingHoverTimerRef.current = window.setTimeout(() => {
                      headingHoverTimerRef.current = null;
                      const rect = btnEl.getBoundingClientRect();
                      onOpenSectionSummary(block, bc.book.name, {
                        left: rect.left,
                        top: rect.top,
                        bottom: rect.bottom,
                      });
                    }, 500);
                  }}
                  onPointerLeave={clearHeadingHoverTimer}
                  onClick={(e) => {
                    e.stopPropagation();
                    clearHeadingHoverTimer();
                    const rect = e.currentTarget.getBoundingClientRect();
                    onToggleSectionSummary(block, bc.book.name, {
                      left: rect.left,
                      top: rect.top,
                      bottom: rect.bottom,
                    });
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
              {renderBlock(block)}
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
                {renderBlock(block, dropCapNum)}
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
              return (
                <InlineMarginNoteCard
                  key={`note-card-${n.key}`}
                  bookId={bc.book.id}
                  bookName={bc.book.name}
                  bookShortName={bc.book.shortName}
                  noteKey={n.key}
                  chapter={n.chapter}
                  verse={n.verse}
                  body={n.body}
                  isEditing={inlineEditingVerse === n.verse}
                  draft={inlineNoteDraft}
                  onStartEdit={onStartEditNote}
                  onCancelEdit={onCancelEditNote}
                  onCollapse={onCollapseNote}
                  onChangeDraft={onChangeInlineNoteDraft}
                  onSaveNote={onSaveNoteForVerse}
                />
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
});
