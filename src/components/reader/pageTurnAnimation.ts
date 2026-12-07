export interface BookPageTurnParams {
  dir: 1 | -1;
  viewport: HTMLDivElement;
  flow: HTMLDivElement;
  stage: HTMLDivElement;
  colWidth: number;
  colGap: number;
  isTwoCol: boolean;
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

/**
 * Runs the 14-strip curved paper page-turn animation on `stage` using the Web Animations API.
 * Returns a controller to cancel the animation and (when needed) populate back-faces after React commits the new page.
 */
export function runBookPageTurnAnimation({
  dir,
  viewport: vp,
  flow,
  stage,
  colWidth,
  colGap,
  isTwoCol,
}: BookPageTurnParams): BookPageTurnController | null {
  const W = vp.clientWidth;
  const H = vp.clientHeight;
  if (W <= 0 || H <= 0) return null;

  const cw = Math.max(120, colWidth);
  const gap = Math.max(0, colGap);

  // Extract ONLY blocks currently intersecting vpRect (~1ms even on 150-chapter Psalms)
  const extractVisibleSnapshot = (): HTMLDivElement => {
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
  };

  const oldSnapshot = extractVisibleSnapshot();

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
      const newSnapshot = extractVisibleSnapshot();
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
        const newSnapshot = extractVisibleSnapshot();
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
