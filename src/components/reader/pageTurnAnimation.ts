import type { PageAnimationStyle } from '../../data/models';

export type PageTurnAnimationVariant = PageAnimationStyle;

export interface BookPageTurnParams {
  dir: 1 | -1;
  viewport: HTMLDivElement;
  flow: HTMLDivElement;
  stage: HTMLDivElement;
  colWidth: number;
  colGap: number;
  isTwoCol: boolean;
  variant?: PageTurnAnimationVariant;
  wordFadeSpeed?: number;
  terminalTypingSpeed?: number;
}

export interface BookPageTurnController {
  cancel: () => void;
  fillBackFaces: (() => void) | null;
}

const STRIP_COUNT = 14;
const FRAMES = 15;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

interface TerminalLineBox {
  col: 0 | 1;
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * Extracts visual text line boxes currently visible inside `vp` in natural reading order
 * (left column top-to-bottom, then right column top-to-bottom).
 */
function collectVisibleTextLines(
  vp: HTMLDivElement,
  flow: HTMLDivElement,
  isTwoCol: boolean,
): TerminalLineBox[] {
  const vpRect = vp.getBoundingClientRect();
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  const halfW = Math.round(W / 2);

  const lines: TerminalLineBox[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);

  let node = walker.nextNode();
  while (node) {
    const text = node.nodeValue;
    if (text && text.trim().length > 0) {
      range.selectNodeContents(node);
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (!r || r.width < 1 || r.height < 1) continue;
        if (r.right <= vpRect.left + 1 || r.left >= vpRect.right - 1) continue;
        if (r.bottom <= vpRect.top + 1 || r.top >= vpRect.bottom - 1) continue;

        const left = Math.max(0, r.left - vpRect.left);
        const right = Math.min(W, r.right - vpRect.left);
        const top = Math.max(0, r.top - vpRect.top);
        const bottom = Math.min(H, r.bottom - vpRect.top);
        const width = right - left;
        const height = bottom - top;
        if (width < 1 || height < 1) continue;

        const col: 0 | 1 = isTwoCol && left >= halfW - 4 ? 1 : 0;
        const tol = Math.max(6, height * 0.45);
        const existing = lines.find(
          (ln) => ln.col === col && Math.abs(ln.top - top) <= tol,
        );
        if (existing) {
          existing.left = Math.min(existing.left, left);
          existing.right = Math.max(existing.right, right);
          existing.top = Math.min(existing.top, top);
          existing.bottom = Math.max(existing.bottom, bottom);
          existing.width = existing.right - existing.left;
          existing.height = existing.bottom - existing.top;
        } else {
          lines.push({ col, left, right, top, bottom, width, height });
        }
      }
    }
    node = walker.nextNode();
  }

  lines.sort((a, b) => (a.col !== b.col ? a.col - b.col : a.top - b.top));
  return lines;
}

/**
 * Sequential left-to-right, line-by-line CRT terminal typing reveal for Terminal Phosphor + Terminal Mono.
 * Uses stark-black curtains and a phosphor-green block cursor over the real rendered page so
 * React DOM, highlights, and selections stay untouched at 60fps.
 */
function runTerminalTypingPageTurn({
  viewport: vp,
  flow,
  stage,
  isTwoCol,
  terminalTypingSpeed = 100,
}: BookPageTurnParams): BookPageTurnController | null {
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  if (W <= 0 || H <= 0) return null;

  stage.style.left = `${vp.offsetLeft}px`;
  stage.style.top = `${vp.offsetTop}px`;
  stage.style.width = `${W}px`;
  stage.style.height = `${H}px`;
  stage.replaceChildren();

  const halfW = Math.round(W / 2);

  // Immediately mask the stage in stark paper black before React paints the new page
  const belowShield = document.createElement('div');
  belowShield.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;background:var(--bsb-paper);pointer-events:none;`;

  const col1Shield = document.createElement('div');
  col1Shield.style.cssText = `position:absolute;left:${halfW}px;top:0;width:${W - halfW}px;height:${H}px;background:var(--bsb-paper);pointer-events:none;display:${isTwoCol ? 'block' : 'none'};`;

  const activeCurtain = document.createElement('div');
  activeCurtain.style.cssText =
    'position:absolute;left:0;top:0;width:0;height:0;background:var(--bsb-paper);pointer-events:none;display:none;';

  const cursor = document.createElement('div');
  cursor.style.cssText =
    'position:absolute;left:0;top:0;width:9px;height:18px;background:var(--bsb-ink);box-shadow:0 0 8px var(--bsb-ink);pointer-events:none;display:none;';

  stage.append(belowShield, col1Shield, activeCurtain, cursor);

  let rafId: number | null = null;
  let timerId: number | null = null;
  let cancelled = false;

  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    stage.replaceChildren();
  };

  const fillBackFaces = () => {
    if (cancelled) return;
    const lines = collectVisibleTextLines(vp, flow, isTwoCol);
    if (lines.length === 0) {
      cleanup();
      return;
    }

    const fontSizePx = Math.max(12, parseFloat(flow.style.fontSize) || 19);
    const charStepPx = Math.max(6, fontSizePx * 0.6);

    // Exponential speed spectrum: 100 = crisp max (~40ms/line), 50 = ~160ms/line, 1 = slow manual (~640ms/line)
    const clampedSpeed = Math.max(1, Math.min(100, terminalTypingSpeed));
    const slowness = (100 - clampedSpeed) / 99;
    const msPerLine = 40 * Math.pow(16, slowness);
    const totalWeight = lines.reduce((sum, ln) => sum + Math.max(24, ln.width) + 18, 0);
    const totalTypingMs = Math.max(480, lines.length * msPerLine);
    const cursorHoldMs = Math.round(95 + slowness * 220);

    const schedule: Array<{
      line: TerminalLineBox;
      startMs: number;
      endMs: number;
      steps: number;
    }> = [];
    let accMs = 0;
    for (const ln of lines) {
      const weight = Math.max(24, ln.width) + 18;
      const dur = (weight / totalWeight) * totalTypingMs;
      const steps = Math.max(4, Math.round(ln.width / charStepPx));
      schedule.push({ line: ln, startMs: accMs, endMs: accMs + dur, steps });
      accMs += dur;
    }

    const startTime = performance.now();
    activeCurtain.style.display = 'block';
    cursor.style.display = 'block';

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsed = now - startTime;

      if (elapsed >= totalTypingMs) {
        activeCurtain.style.display = 'none';
        belowShield.style.display = 'none';
        col1Shield.style.display = 'none';
        const last = schedule[schedule.length - 1]?.line;
        if (last) {
          const cursorW = Math.max(7, Math.round(last.height * 0.45));
          const cursorH = Math.max(12, Math.round(last.height * 0.84));
          cursor.style.left = `${Math.min(W - cursorW, Math.round(last.right + 1))}px`;
          cursor.style.top = `${Math.round(last.top + (last.height - cursorH) / 2)}px`;
          cursor.style.width = `${cursorW}px`;
          cursor.style.height = `${cursorH}px`;
        }
        if (elapsed >= totalTypingMs + cursorHoldMs) {
          cleanup();
          return;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Find the currently typing line
      let seg = schedule[schedule.length - 1]!;
      for (let i = 0; i < schedule.length; i++) {
        const s = schedule[i]!;
        if (elapsed < s.endMs) {
          seg = s;
          break;
        }
      }

      const ln = seg.line;
      const rawP = Math.max(0, Math.min(1, (elapsed - seg.startMs) / Math.max(1, seg.endMs - seg.startMs)));
      // Quantize progress to discrete monospace character steps for an authentic manual typing cadence
      const steppedP = Math.min(1, Math.floor(rawP * seg.steps + 0.35) / seg.steps);
      const cursorX = ln.left + ln.width * steppedP;

      const colLeft = isTwoCol && ln.col === 1 ? halfW : 0;
      const colRight = isTwoCol && ln.col === 0 ? halfW : W;
      const colW = colRight - colLeft;

      if (isTwoCol) {
        col1Shield.style.display = ln.col === 0 ? 'block' : 'none';
      }

      // Curtain hides everything to the right of the cursor on the active line
      const lineTop = Math.max(0, Math.floor(ln.top - 2));
      const lineBottom = Math.min(H, Math.ceil(ln.bottom + 2));
      const curtainLeft = Math.floor(cursorX);
      const curtainW = Math.max(0, colRight - curtainLeft);
      activeCurtain.style.left = `${curtainLeft}px`;
      activeCurtain.style.top = `${lineTop}px`;
      activeCurtain.style.width = `${curtainW}px`;
      activeCurtain.style.height = `${Math.max(0, lineBottom - lineTop)}px`;

      // Below-shield hides everything beneath the active line in the current column
      const belowTop = Math.min(H, Math.ceil(ln.bottom + 1));
      belowShield.style.display = belowTop < H ? 'block' : 'none';
      belowShield.style.left = `${colLeft}px`;
      belowShield.style.top = `${belowTop}px`;
      belowShield.style.width = `${colW}px`;
      belowShield.style.height = `${Math.max(0, H - belowTop)}px`;

      // Phosphor block cursor at the exact typing edge
      const cursorW = Math.max(7, Math.round(ln.height * 0.45));
      const cursorH = Math.max(12, Math.round(ln.height * 0.84));
      cursor.style.left = `${Math.min(colRight - cursorW, Math.round(cursorX))}px`;
      cursor.style.top = `${Math.round(ln.top + (ln.height - cursorH) / 2)}px`;
      cursor.style.width = `${cursorW}px`;
      cursor.style.height = `${cursorH}px`;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    timerId = window.setTimeout(cleanup, totalTypingMs + cursorHoldMs + 250);
  };

  return { cancel: cleanup, fillBackFaces };
}

/**
 * Extracts ONLY blocks currently intersecting `vp` (~1ms even on 150-chapter Psalms)
 * into a positioned snapshot container matching the exact layout of the visible spread.
 */
function extractVisibleSnapshot(
  vp: HTMLDivElement,
  flow: HTMLDivElement,
  colWidth: number,
  colGap: number,
): HTMLDivElement {
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  const cw = Math.max(120, colWidth);
  const gap = Math.max(0, colGap);
  const vpRect = vp.getBoundingClientRect();
  const root = document.createElement('div');
  root.className = 'paginated-turn-snapshot';
  root.style.cssText = `width:${W}px;height:${H}px;font-size:${flow.style.fontSize};line-height:${flow.style.lineHeight};`;

  for (let chNode = flow.firstElementChild; chNode; chNode = chNode.nextElementSibling) {
    const secEl = chNode as HTMLElement;
    const r = secEl.getBoundingClientRect();
    if (r.right < vpRect.left - 4 || r.left > vpRect.right + 4) continue;

    if (secEl.classList.contains('bible-toc')) continue;

    if (!secEl.classList.contains('paginated-chapter-section')) {
      const fr = secEl.getClientRects()[0] || r;
      const w = document.createElement('div');
      w.style.cssText = `position:absolute;left:${fr.left - vpRect.left}px;top:${fr.top - vpRect.top}px;width:${fr.width}px;height:${fr.height}px;`;
      const clone = secEl.cloneNode(true) as HTMLElement;
      clone.style.marginTop = '0';
      clone.style.marginBottom = '0';
      w.appendChild(clone);
      root.appendChild(w);
      continue;
    }

    const sb = secEl.querySelector('.scripture-blocks') as HTMLElement | null;
    if (!sb) continue;

    for (let bNode = sb.firstElementChild; bNode; bNode = bNode.nextElementSibling) {
      const bEl = bNode as HTMLElement;
      const rects = bEl.getClientRects();
      let visible = false;
      for (let ri = 0; ri < rects.length; ri++) {
        const fr = rects[ri];
        if (fr && fr.right >= vpRect.left - 2 && fr.left <= vpRect.right + 2) {
          visible = true;
          break;
        }
      }
      if (!visible) continue;
      const first = rects[0];
      if (!first) continue;

      const bc = bEl.cloneNode(true) as HTMLElement;
      bc.style.marginTop = '0';
      bc.style.marginBottom = '0';
      bc.style.marginLeft = '0';

      const w = document.createElement('div');
      w.className = sb.className;
      if (rects.length === 1) {
        w.style.cssText = `position:absolute;left:${first.left - vpRect.left}px;top:${first.top - vpRect.top}px;width:${first.width}px;padding:0;box-sizing:border-box;`;
        w.appendChild(bc);
      } else {
        const colInnerW = Math.max(80, first.width);
        const splitGap = Math.max(gap, cw + gap - colInnerW);
        const totalW = rects.length * colInnerW + (rects.length - 1) * splitGap;
        w.style.cssText = `position:absolute;left:${first.left - vpRect.left}px;top:0px;width:${totalW}px;height:${H}px;padding:0;column-width:${colInnerW}px;column-gap:${splitGap}px;column-count:${rects.length};column-fill:auto;box-sizing:border-box;`;
        const spacer = document.createElement('div');
        spacer.style.height = `${Math.max(0, first.top - vpRect.top)}px`;
        w.append(spacer, bc);
      }
      root.appendChild(w);
    }
  }
  return root;
}

/**
 * Word-by-word back-to-foreground fade-in reveal.
 * Pre-measures every visible word's exact final typeset coordinates directly from the
 * committed `flow` DOM before starting the animation, then places each word at its locked
 * `(left, top)` position on `stage` so typesetting never reflows or snaps during or after fade-in.
 */
function runWordFadePageTurn({
  viewport: vp,
  flow,
  stage,
  isTwoCol,
  wordFadeSpeed = 70,
}: BookPageTurnParams): BookPageTurnController | null {
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  if (W <= 0 || H <= 0) return null;

  stage.style.left = `${vp.offsetLeft}px`;
  stage.style.top = `${vp.offsetTop}px`;
  stage.style.width = `${W}px`;
  stage.style.height = `${H}px`;
  stage.replaceChildren();

  // Immediately cover the incoming page in paper color before React commits the new page
  const initialVeil = document.createElement('div');
  initialVeil.className = 'word-fade-host';
  stage.appendChild(initialVeil);

  let timerId: number | null = null;
  let cancelled = false;

  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    stage.replaceChildren();
  };

  const fillBackFaces = () => {
    if (cancelled) return;
    const vpRect = vp.getBoundingClientRect();
    const halfW = Math.round(W / 2);

    interface PositionedWord {
      text: string;
      col: 0 | 1;
      left: number;
      top: number;
      height: number;
      parent: Element;
    }

    const words: PositionedWord[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
    const wordRe = /\S+/g;

    let node = walker.nextNode();
    while (node) {
      const text = node.nodeValue;
      const parent = node.parentElement;
      if (text && parent && text.trim().length > 0) {
        range.selectNodeContents(node);
        const nodeRect = range.getBoundingClientRect();
        if (
          nodeRect.width > 0.5 &&
          nodeRect.height > 0.5 &&
          nodeRect.right > vpRect.left + 0.5 &&
          nodeRect.left < vpRect.right - 0.5 &&
          nodeRect.bottom > vpRect.top + 0.5 &&
          nodeRect.top < vpRect.bottom - 0.5
        ) {
          wordRe.lastIndex = 0;
          let match = wordRe.exec(text);
          while (match) {
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const rects = range.getClientRects();
            const firstRect = rects.length > 0 ? rects[0] : null;
            if (
              firstRect &&
              firstRect.width > 0.5 &&
              firstRect.height > 0.5 &&
              firstRect.right > vpRect.left + 0.5 &&
              firstRect.left < vpRect.right - 0.5 &&
              firstRect.bottom > vpRect.top + 0.5 &&
              firstRect.top < vpRect.bottom - 0.5
            ) {
              const left = firstRect.left - vpRect.left;
              const top = firstRect.top - vpRect.top;
              const col: 0 | 1 = isTwoCol && left >= halfW - 4 ? 1 : 0;
              words.push({
                text: match[0],
                col,
                left,
                top,
                height: firstRect.height,
                parent,
              });
            }
            match = wordRe.exec(text);
          }
        }
      }
      node = walker.nextNode();
    }

    if (words.length === 0) {
      cleanup();
      return;
    }

    // Group into visual lines per column and sort in reading order (col 0 top->bottom left->right, then col 1)
    const lines: Array<{ col: 0 | 1; top: number; words: PositionedWord[] }> = [];
    for (const w of words) {
      const tol = Math.max(6, w.height * 0.45);
      let line = lines.find((ln) => ln.col === w.col && Math.abs(ln.top - w.top) <= tol);
      if (!line) {
        line = { col: w.col, top: w.top, words: [] };
        lines.push(line);
      } else {
        line.top = Math.min(line.top, w.top);
      }
      line.words.push(w);
    }
    lines.sort((a, b) => (a.col !== b.col ? a.col - b.col : a.top - b.top));

    // Exponential speed curve:
    // 100% (Max) -> 1.0ms/word & 90ms fade (near-instant ~250-350ms total)
    // 70%  (Def) -> ~4.3ms/word & 166ms fade
    // 1%   (Min) -> 120ms/word & 340ms fade
    const clampedSpeed = Math.max(1, Math.min(100, wordFadeSpeed));
    const slowness = (100 - clampedSpeed) / 99;
    const staggerMs = 1.0 * Math.pow(120, slowness);
    const fadeMs = Math.round(90 + slowness * 250);

    // Cache computed typography per parent element so style lookup happens once per span/block
    const styleCache = new Map<Element, string>();
    const getParentStyleCss = (el: Element): string => {
      const cached = styleCache.get(el);
      if (cached !== undefined) return cached;
      const cs = getComputedStyle(el);
      const parts = [
        `font-family:${cs.fontFamily}`,
        `font-size:${cs.fontSize}`,
        `font-weight:${cs.fontWeight}`,
        `font-style:${cs.fontStyle}`,
        `font-variant:${cs.fontVariant}`,
        `letter-spacing:${cs.letterSpacing}`,
        `text-transform:${cs.textTransform}`,
        `color:${cs.color}`,
      ];
      if (cs.textDecorationLine && cs.textDecorationLine !== 'none') {
        parts.push(`text-decoration:${cs.textDecoration}`);
      }
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
        parts.push(`background-color:${cs.backgroundColor}`);
      }
      if (cs.borderBottomWidth && cs.borderBottomWidth !== '0px') {
        parts.push(`border-bottom:${cs.borderBottom}`);
      }
      const css = parts.join(';');
      styleCache.set(el, css);
      return css;
    };

    const host = document.createElement('div');
    host.className = 'word-fade-host';
    const frag = document.createDocumentFragment();

    let wordIdx = 0;
    for (const ln of lines) {
      ln.words.sort((a, b) => a.left - b.left);
      for (const w of ln.words) {
        const span = document.createElement('span');
        span.className = 'word-fade-token';
        span.textContent = w.text;
        span.style.cssText = `${getParentStyleCss(w.parent)};left:${w.left}px;top:${w.top}px;line-height:${w.height}px;animation-duration:${fadeMs}ms;animation-delay:${Math.round(wordIdx * staggerMs)}ms;`;
        frag.appendChild(span);
        wordIdx += 1;
      }
    }

    host.appendChild(frag);
    stage.replaceChildren(host);

    const totalDurationMs = Math.round((Math.max(1, wordIdx) - 1) * staggerMs) + fadeMs;
    timerId = window.setTimeout(cleanup, totalDurationMs + 80);
  };

  return { cancel: cleanup, fillBackFaces };
}

/**
 * Runs the selected page-turn animation (word-by-word fade, 14-strip curved paper turn,
 * or CRT terminal typing reveal) on `stage`. Returns a controller to cancel the animation
 * and populate back-faces or start the reveal after React commits the new page.
 */
export function runBookPageTurnAnimation(
  params: BookPageTurnParams,
): BookPageTurnController | null {
  if (params.variant === 'WORD_FADE') {
    return runWordFadePageTurn(params);
  }
  if (params.variant === 'TERMINAL') {
    return runTerminalTypingPageTurn(params);
  }
  const {
    dir,
    viewport: vp,
    flow,
    stage,
    colWidth,
    colGap,
    isTwoCol,
  } = params;
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  if (W <= 0 || H <= 0) return null;

  const oldSnapshot = extractVisibleSnapshot(vp, flow, colWidth, colGap);

  stage.style.left = `${vp.offsetLeft}px`;
  stage.style.top = `${vp.offsetTop}px`;
  stage.style.width = `${W}px`;
  stage.style.height = `${H}px`;
  stage.replaceChildren();

  const activeAnims: Animation[] = [];
  let timerId: number | null = null;
  let cancelled = false;

  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    for (const a of activeAnims) a.cancel();
    stage.replaceChildren();
  };

  const trackAnim = (anim: Animation) => {
    activeAnims.push(anim);
    return anim;
  };

  let fillBackFaces: (() => void) | null = null;

  if (isTwoCol) {
    const halfW = Math.round(W / 2);
    const rightW = W - halfW;
    const pageW = dir > 0 ? rightW : halfW;
    const stripW = pageW / STRIP_COUNT;
    const turnMs = 620;

    // Stationary underlay on the half that stays covered until the curling leaf lands on it
    const underlay = document.createElement('div');
    underlay.className = 'paginated-turn-half';
    if (dir > 0) {
      underlay.style.left = '0px';
      underlay.style.width = `${halfW}px`;
      underlay.appendChild(oldSnapshot.cloneNode(true));
    } else {
      underlay.style.left = `${halfW}px`;
      underlay.style.width = `${rightW}px`;
      const shiftWrap = document.createElement('div');
      shiftWrap.style.cssText = `margin-left:-${halfW}px;width:${W}px;height:${H}px;`;
      shiftWrap.appendChild(oldSnapshot.cloneNode(true));
      underlay.appendChild(shiftWrap);
    }

    const underlayShade = document.createElement('div');
    underlayShade.className = 'paginated-turn-shade';
    underlayShade.style.opacity = '0';
    underlayShade.style.background =
      dir > 0
        ? 'linear-gradient(270deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 50%, transparent 100%)'
        : 'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.06) 50%, transparent 100%)';
    underlay.appendChild(underlayShade);

    // Cast shadow receding across the newly uncovered half underneath
    const revealCast = document.createElement('div');
    revealCast.className = 'paginated-turn-cast';
    if (dir > 0) {
      revealCast.style.left = `${halfW}px`;
      revealCast.style.width = `${rightW}px`;
      revealCast.style.background =
        'linear-gradient(90deg, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.08) 55%, transparent 100%)';
    } else {
      revealCast.style.left = '0px';
      revealCast.style.width = `${halfW}px`;
      revealCast.style.background =
        'linear-gradient(270deg, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.08) 55%, transparent 100%)';
    }

    const spineLine = document.createElement('div');
    spineLine.className = 'paginated-turn-spine-line';
    stage.append(underlay, revealCast, spineLine);

    // Build nested 3D strip chain for smooth supple paper curvature
    const strips: HTMLDivElement[] = [];
    const backHosts: HTMLDivElement[] = [];
    const frontShades: HTMLDivElement[] = [];
    const backShades: HTMLDivElement[] = [];
    let parentEl: HTMLElement = stage;

    for (let i = 0; i < STRIP_COUNT; i++) {
      const strip = document.createElement('div');
      strip.className = 'paginated-turn-strip';
      strip.style.width = `${stripW}px`;
      if (dir > 0) {
        strip.style.left = i === 0 ? `${halfW}px` : `${stripW}px`;
        strip.style.transformOrigin = '0% 50%';
      } else {
        strip.style.left = i === 0 ? `${halfW - stripW}px` : `-${stripW}px`;
        strip.style.transformOrigin = '100% 50%';
      }

      const sliceW = i === STRIP_COUNT - 1 ? stripW : stripW + 0.9;
      const front = document.createElement('div');
      front.className = 'paginated-turn-face';
      front.style.width = `${sliceW}px`;
      if (i === STRIP_COUNT - 1) {
        if (dir > 0) front.style.borderRight = '1px solid var(--bsb-hairline)';
        else front.style.borderLeft = '1px solid var(--bsb-hairline)';
      }

      const frontOffset = dir > 0 ? halfW + i * stripW : halfW - (i + 1) * stripW;
      const frontShift = document.createElement('div');
      frontShift.style.cssText = `margin-left:-${frontOffset}px;width:${W}px;height:${H}px;`;
      frontShift.appendChild(oldSnapshot.cloneNode(true));
      front.appendChild(frontShift);

      const fShade = document.createElement('div');
      fShade.className = 'paginated-turn-shade';
      fShade.style.background = 'rgba(0,0,0,1)';
      fShade.style.opacity = '0';
      front.appendChild(fShade);

      const back = document.createElement('div');
      back.className = 'paginated-turn-back';
      back.style.width = `${sliceW}px`;
      if (i === STRIP_COUNT - 1) {
        if (dir > 0) back.style.borderLeft = '1px solid var(--bsb-hairline)';
        else back.style.borderRight = '1px solid var(--bsb-hairline)';
      }

      const backHost = document.createElement('div');
      backHost.style.cssText = `width:${W}px;height:${H}px;`;
      back.appendChild(backHost);

      const bShade = document.createElement('div');
      bShade.className = 'paginated-turn-shade';
      bShade.style.background = 'rgba(0,0,0,1)';
      bShade.style.opacity = '0';
      back.appendChild(bShade);

      strip.append(front, back);
      parentEl.appendChild(strip);
      strips.push(strip);
      backHosts.push(backHost);
      frontShades.push(fShade);
      backShades.push(bShade);
      parentEl = strip;
    }

    // After React commits pageIndex=next in useLayoutEffect (before first paint), fill back faces with NEW page
    fillBackFaces = () => {
      if (cancelled) return;
      const newSnapshot = extractVisibleSnapshot(vp, flow, colWidth, colGap);
      for (let i = 0; i < STRIP_COUNT; i++) {
        const bh = backHosts[i];
        if (!bh) continue;
        const backOffset = dir > 0 ? halfW - (i + 1) * stripW : halfW + i * stripW;
        bh.style.marginLeft = `-${backOffset}px`;
        bh.replaceChildren(newSnapshot.cloneNode(true));
      }
    };

    // Outer edge curls upward and rolls across the spine first (supple Bible paper wave)
    const lag = 0.54;
    const computeWorldAngle = (i: number, p: number): number => {
      const u = i / (STRIP_COUNT - 1);
      const localP = (p - (1 - u) * lag) / (1 - lag);
      const base = -180 * smoothstep(localP);
      const sCurve = 12 * Math.sin(Math.PI * p) * Math.pow(u, 2.2);
      return Math.max(-180, Math.min(0, base + sCurve)) * dir;
    };

    if (typeof strips[0]?.animate === 'function') {
      trackAnim(
        revealCast.animate(
          [{ opacity: 1 }, { opacity: 0.45, offset: 0.42 }, { opacity: 0 }],
          { duration: turnMs * 0.78, easing: 'ease-out', fill: 'forwards' },
        ),
      );
      trackAnim(
        underlayShade.animate(
          [{ opacity: 0 }, { opacity: 0.85, offset: 0.72 }, { opacity: 0 }],
          { duration: turnMs, easing: 'ease-in-out', fill: 'forwards' },
        ),
      );

      for (let i = 0; i < STRIP_COUNT; i++) {
        const stripEl = strips[i];
        const fShade = frontShades[i];
        const bShade = backShades[i];
        if (!stripEl || !fShade || !bShade) continue;

        const kfs: Keyframe[] = [];
        const fShadeKfs: Keyframe[] = [];
        const bShadeKfs: Keyframe[] = [];

        for (let k = 0; k < FRAMES; k++) {
          const p = k / (FRAMES - 1);
          const wCur = computeWorldAngle(i, p);
          const wPrev = i > 0 ? computeWorldAngle(i - 1, p) : 0;
          const localAngle = i === 0 ? wCur : wCur - wPrev;
          kfs.push({ transform: `rotateY(${localAngle.toFixed(2)}deg)` });

          const absW = Math.abs(wCur);
          const fDark = absW < 92 ? Math.sin((absW / 92) * Math.PI * 0.5) * 0.11 : 0.11;
          const bDark = absW > 88 ? Math.sin(((180 - absW) / 92) * Math.PI * 0.5) * 0.12 : 0.12;
          fShadeKfs.push({ opacity: +fDark.toFixed(3) });
          bShadeKfs.push({ opacity: +Math.max(0, bDark).toFixed(3) });
        }

        const anim = trackAnim(
          stripEl.animate(kfs, {
            duration: turnMs,
            easing: 'linear',
            fill: 'forwards',
          }),
        );
        trackAnim(
          fShade.animate(fShadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
        );
        trackAnim(
          bShade.animate(bShadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
        );

        if (i === 0) anim.onfinish = cleanup;
      }
    } else {
      cleanup();
    }
    timerId = window.setTimeout(cleanup, turnMs + 140);
  } else {
    // Single-column page turn: supple curved paper hinged along the left spine
    const stripW = W / STRIP_COUNT;
    const turnMs = 560;

    const cast = document.createElement('div');
    cast.className = 'paginated-turn-cast';
    cast.style.left = '0px';
    cast.style.width = `${W}px`;
    cast.style.background =
      'linear-gradient(90deg, rgba(0,0,0,0.24) 0%, rgba(0,0,0,0.10) 48%, transparent 100%)';

    if (dir > 0) {
      stage.appendChild(cast);
    } else {
      const underlay = document.createElement('div');
      underlay.className = 'paginated-turn-half';
      underlay.style.left = '0px';
      underlay.style.width = `${W}px`;
      underlay.appendChild(oldSnapshot.cloneNode(true));
      cast.style.opacity = '0';
      underlay.appendChild(cast);
      stage.appendChild(underlay);
    }

    const leafGroup = document.createElement('div');
    leafGroup.style.cssText =
      'position:absolute;inset:0;perspective:3200px;perspective-origin:50% 50%;pointer-events:none;';
    stage.appendChild(leafGroup);

    const strips: HTMLDivElement[] = [];
    const frontHosts: HTMLDivElement[] = [];
    const frontShades: HTMLDivElement[] = [];
    let parentEl: HTMLElement = leafGroup;

    for (let i = 0; i < STRIP_COUNT; i++) {
      const strip = document.createElement('div');
      strip.className = 'paginated-turn-strip';
      strip.style.width = `${stripW}px`;
      strip.style.left = i === 0 ? '0px' : `${stripW}px`;
      strip.style.transformOrigin = '0% 50%';

      const sliceW = i === STRIP_COUNT - 1 ? stripW : stripW + 0.9;
      const front = document.createElement('div');
      front.className = 'paginated-turn-face';
      front.style.width = `${sliceW}px`;
      if (i === STRIP_COUNT - 1) front.style.borderRight = '1px solid var(--bsb-hairline)';

      const frontHost = document.createElement('div');
      frontHost.style.cssText = `margin-left:-${i * stripW}px;width:${W}px;height:${H}px;`;
      if (dir > 0) frontHost.appendChild(oldSnapshot.cloneNode(true));
      front.appendChild(frontHost);

      const fShade = document.createElement('div');
      fShade.className = 'paginated-turn-shade';
      fShade.style.background = 'rgba(0,0,0,1)';
      fShade.style.opacity = '0';
      front.appendChild(fShade);

      const back = document.createElement('div');
      back.className = 'paginated-turn-back paginated-turn-back--blank';
      back.style.width = `${sliceW}px`;
      if (i === STRIP_COUNT - 1) back.style.borderLeft = '1px solid var(--bsb-hairline)';

      const bShade = document.createElement('div');
      bShade.className = 'paginated-turn-shade';
      bShade.style.background = 'rgba(0,0,0,1)';
      bShade.style.opacity = '0.06';
      back.appendChild(bShade);

      strip.append(front, back);
      parentEl.appendChild(strip);
      strips.push(strip);
      frontHosts.push(frontHost);
      frontShades.push(fShade);
      parentEl = strip;
    }

    if (dir < 0) {
      fillBackFaces = () => {
        if (cancelled) return;
        const newSnapshot = extractVisibleSnapshot(vp, flow, colWidth, colGap);
        for (let i = 0; i < STRIP_COUNT; i++) {
          frontHosts[i]?.replaceChildren(newSnapshot.cloneNode(true));
        }
      };
    }

    const lag = 0.48;
    const computeSingleWorldAngle = (i: number, p: number): number => {
      const t = dir > 0 ? p : 1 - p;
      const u = i / (STRIP_COUNT - 1);
      const localP = (t - (1 - u) * lag) / (1 - lag);
      const base = -126 * smoothstep(localP);
      const sCurve = 12 * Math.sin(Math.PI * t) * Math.pow(u, 2.2);
      return Math.max(-126, Math.min(0, base + sCurve));
    };

    if (typeof strips[0]?.animate === 'function') {
      if (dir > 0) {
        trackAnim(
          cast.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: turnMs * 0.78,
            easing: 'ease-out',
            fill: 'forwards',
          }),
        );
      } else {
        trackAnim(
          cast.animate([{ opacity: 0 }, { opacity: 0.9 }], {
            duration: turnMs,
            easing: 'ease-in',
            fill: 'forwards',
          }),
        );
      }

      for (let i = 0; i < STRIP_COUNT; i++) {
        const stripEl = strips[i];
        const fShade = frontShades[i];
        if (!stripEl || !fShade) continue;

        const kfs: Keyframe[] = [];
        const shadeKfs: Keyframe[] = [];
        for (let k = 0; k < FRAMES; k++) {
          const p = k / (FRAMES - 1);
          const wCur = computeSingleWorldAngle(i, p);
          const wPrev = i > 0 ? computeSingleWorldAngle(i - 1, p) : 0;
          const localAngle = i === 0 ? wCur : wCur - wPrev;

          kfs.push({ transform: `rotateY(${localAngle.toFixed(2)}deg)` });

          const absW = Math.abs(wCur);
          const dark = Math.min(0.14, Math.sin(Math.min(1, absW / 95) * Math.PI * 0.5) * 0.14);
          shadeKfs.push({ opacity: +dark.toFixed(3) });
        }

        const anim = trackAnim(
          stripEl.animate(kfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
        );
        trackAnim(
          fShade.animate(shadeKfs, { duration: turnMs, easing: 'linear', fill: 'forwards' }),
        );
        if (i === 0) {
          trackAnim(
            leafGroup.animate(
              dir > 0
                ? [{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }]
                : [{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1 }],
              { duration: turnMs, easing: 'linear', fill: 'forwards' },
            ),
          );
          anim.onfinish = cleanup;
        }
      }
    } else {
      cleanup();
    }
    timerId = window.setTimeout(cleanup, turnMs + 140);
  }

  return { cancel: cleanup, fillBackFaces };
}
