import { useLayoutEffect, useRef, useState } from 'react';
import { IconPen } from '../Icons';

export interface BlockGutterEntry {
  verse: number;
  sigil?: { footnotes: number; crossRefs: number };
  noteKey?: string;
  noteCollapsed?: boolean;
}

const GLYPH_H = 18;
const ENTRY_GAP = 3;
/** Nudge below the verse line box so glyphs sit on the text baseline, not above it. */
const BASE_OFFSET_PX = 2;

export function blockGutterEntryHeight(entry: BlockGutterEntry): number {
  let parts = 0;
  if (entry.sigil) parts += 1;
  if (entry.noteKey) parts += 1;
  return parts === 0 ? 0 : parts * GLYPH_H + (parts - 1) * ENTRY_GAP;
}

export interface GutterPlacementItem {
  verse: number;
  /** Measured top of the verse's first line within the block row, or null when unmeasurable. */
  top: number | null;
  height: number;
}

/**
 * Resolve absolute tops for the per-verse gutter entries: each entry keeps its
 * measured verse line unless that would overlap the entry above it (poetry packs
 * several verse starts onto shared lines), in which case it cascades downward.
 * Entries without a measurable line stack after all measured ones, verse order.
 */
export function layoutGutterTops(items: GutterPlacementItem[]): Map<number, number> {
  const out = new Map<number, number>();
  const sorted = [...items].sort((a, b) => {
    const ta = a.top ?? Number.POSITIVE_INFINITY;
    const tb = b.top ?? Number.POSITIVE_INFINITY;
    return ta - tb || a.verse - b.verse;
  });
  let cursor = 0;
  for (const item of sorted) {
    const wanted = item.top ?? cursor;
    const top = Math.max(wanted, cursor);
    out.set(item.verse, top);
    cursor = top + item.height + ENTRY_GAP;
  }
  return out;
}

interface BlockGutterProps {
  entries: BlockGutterEntry[];
  bookShortName: string;
  chapterNum: number;
  onOpenReferences: (verses: number[]) => void;
  onToggleNote: (noteKey: string) => void;
}

/**
 * Right-margin gutter for one scripture block row: one sigil/nib cluster per
 * verse that carries apparatus, vertically anchored to that verse's first line
 * (the old block-top anchor mispointed whenever a paragraph spanned verses).
 */
export function BlockGutter({
  entries,
  bookShortName,
  chapterNum,
  onOpenReferences,
  onToggleNote,
}: BlockGutterProps) {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const [tops, setTops] = useState<Map<number, number> | null>(null);

  const signature = entries.map((e) => `${e.verse}:${e.sigil ? 's' : ''}${e.noteKey ? 'n' : ''}`).join('|');

  useLayoutEffect(() => {
    const measure = () => {
      const stack = stackRef.current;
      if (!stack) return;
      const row = stack.closest('.scripture-block-row') as HTMLElement | null;
      if (!row) return;
      const rowTop = row.getBoundingClientRect().top;
      const items: GutterPlacementItem[] = entriesRef.current.map((entry) => {
        const marker = row.querySelector(`[data-pag-verse="${entry.verse}"]`);
        const top = marker
          ? Math.round(marker.getBoundingClientRect().top - rowTop) + BASE_OFFSET_PX
          : null;
        return { verse: entry.verse, top, height: blockGutterEntryHeight(entry) };
      });
      const next = layoutGutterTops(items);
      setTops((prev) => {
        if (prev && prev.size === next.size) {
          let same = true;
          for (const [verse, top] of next) {
            if (prev.get(verse) !== top) {
              same = false;
              break;
            }
          }
          if (same) return prev;
        }
        return next;
      });
    };

    measure();
    const row = stackRef.current?.closest('.scripture-block-row') ?? null;
    const observer = row ? new ResizeObserver(measure) : null;
    if (row && observer) observer.observe(row);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [signature]);

  return (
    <div className="right-gutter-stack" ref={stackRef}>
      {entries.map((entry) => {
        const top = tops?.get(entry.verse);
        const noteKey = entry.noteKey;
        return (
          <div
            key={entry.verse}
            className={`right-gutter-entry${top == null ? ' is-unmeasured' : ''}`}
            style={top != null ? { top: `${top}px` } : undefined}
          >
            {entry.sigil && (
              <button
                type="button"
                className={`right-gutter-siglum${entry.sigil.crossRefs > 0 ? '' : ' right-gutter-siglum--asterisk'}`}
                title={
                  entry.sigil.crossRefs > 0
                    ? `Cross-references & notes (${bookShortName} ${chapterNum}:${entry.verse})`
                    : `Footnotes (${bookShortName} ${chapterNum}:${entry.verse})`
                }
                aria-label={
                  entry.sigil.crossRefs > 0
                    ? 'Open cross-references and notes'
                    : 'Open footnotes'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenReferences([entry.verse]);
                }}
              >
                {entry.sigil.crossRefs > 0 ? '†' : '*'}
              </button>
            )}
            {noteKey && (
              <button
                type="button"
                className={`right-gutter-nib ${!entry.noteCollapsed ? 'is-expanded' : ''}`}
                title={entry.noteCollapsed ? 'Show margin note' : 'Collapse margin note'}
                aria-label={entry.noteCollapsed ? 'Show margin note' : 'Collapse margin note'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleNote(noteKey);
                }}
              >
                <IconPen size={11} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}