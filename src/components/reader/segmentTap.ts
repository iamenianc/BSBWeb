import { tokenizeWords } from '../../data/wordAnchor';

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
