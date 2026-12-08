import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveTextSelection } from '../../data/models';
import { resolveSegmentTap } from './segmentTap';
import type { WordPos } from './selectionRange';

interface SelectionHandlesProps {
  activeSelection: ActiveTextSelection;
  workspaceRef: RefObject<HTMLDivElement | null>;
  onSelectWordRange: (bookId: number, chapter: number, a: WordPos, b: WordPos) => void;
}

interface HandlePoints {
  start: { x: number; y: number };
  end: { x: number; y: number };
}

/** Distance above the fingertip that is hit-tested, so the finger never covers the target word. */
const FINGER_OFFSET_PX = 30;

function measure(workspace: HTMLElement): HandlePoints | null {
  const runs = workspace.querySelectorAll<HTMLElement>('.scripture-word.is-selected');
  const first = runs[0];
  const last = runs[runs.length - 1];
  if (!first || !last) return null;
  const firstRects = first.getClientRects();
  const lastRects = last.getClientRects();
  const fr = firstRects[0];
  const lr = lastRects[lastRects.length - 1];
  if (!fr || !lr) return null;
  const bounds = workspace.getBoundingClientRect();
  const inView = (y: number) => y >= bounds.top && y <= bounds.bottom;
  const points: HandlePoints = {
    start: { x: fr.left, y: fr.bottom },
    end: { x: lr.right, y: lr.bottom },
  };
  // Hide handles for an edge scrolled out of view.
  return {
    start: inView(points.start.y) ? points.start : { x: -999, y: -999 },
    end: inView(points.end.y) ? points.end : { x: -999, y: -999 },
  };
}

/** Draggable grips at both ends of the active selection for fine-tuning its extent. */
export function SelectionHandles({
  activeSelection,
  workspaceRef,
  onSelectWordRange,
}: SelectionHandlesProps) {
  const [points, setPoints] = useState<HandlePoints | null>(null);
  const [dragging, setDragging] = useState<'start' | 'end' | null>(null);
  const frameRef = useRef<number | null>(null);
  const anchorRef = useRef<WordPos | null>(null);

  const update = useCallback(() => {
    if (frameRef.current != null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      const ws = workspaceRef.current;
      setPoints(ws ? measure(ws) : null);
    });
  }, [workspaceRef]);

  // Re-measure after the selection re-renders, and whenever the layout moves.
  useEffect(() => {
    update();
    const ws = workspaceRef.current;
    ws?.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    return () => {
      ws?.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      if (frameRef.current != null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [activeSelection, workspaceRef, update]);

  const onPointerDown = (edge: 'start' | 'end') => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    // The opposite edge stays put while this one is dragged.
    anchorRef.current =
      edge === 'start'
        ? { verse: activeSelection.endVerse, word: activeSelection.endWordIdx }
        : { verse: activeSelection.startVerse, word: activeSelection.startWordIdx };
    setDragging(edge);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const anchor = anchorRef.current;
    if (!dragging || !anchor) return;
    const el = document.elementFromPoint(e.clientX, e.clientY - FINGER_OFFSET_PX) as HTMLElement | null;
    const blockEl = el?.closest<HTMLElement>('.scripture-block');
    if (!el || !blockEl) return;
    const hit = resolveSegmentTap(blockEl, el, e.clientX, e.clientY - FINGER_OFFSET_PX);
    if (!hit || hit.bookId !== activeSelection.bookId || hit.chapter !== activeSelection.chapterNumber) {
      return;
    }
    onSelectWordRange(hit.bookId, hit.chapter, anchor, { verse: hit.verse, word: hit.wordIdx });
  };

  const endDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    anchorRef.current = null;
    setDragging(null);
  };

  if (!points) return null;

  return (
    <>
      {(['start', 'end'] as const).map((edge) => (
        <button
          key={edge}
          type="button"
          className={`selection-handle ${dragging === edge ? 'is-dragging' : ''}`}
          style={{ left: points[edge].x, top: points[edge].y }}
          aria-label={edge === 'start' ? 'Drag to adjust selection start' : 'Drag to adjust selection end'}
          onPointerDown={onPointerDown(edge)}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      ))}
    </>
  );
}
