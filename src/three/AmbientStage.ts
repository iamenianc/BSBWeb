import type { BsbPalette } from '../theme/palettes';

export interface AmbientStageOptions {
  atmosphereEnabled?: boolean;
  animationsEnabled?: boolean;
}

interface Mote {
  x: number;
  y: number;
  depth: number;
  radius: number;
  phase: number;
  speedX: number;
  speedY: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [200, 170, 110];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function createPaperGrainCanvas(isDark: boolean): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  // Deterministic lightweight hash for subtle rag-paper fiber texture
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const f1 = n1 - Math.floor(n1);
      const n2 = Math.sin((x >> 1) * 39.346 + y * 11.135) * 24634.6345;
      const f2 = n2 - Math.floor(n2);
      const v = f1 * 0.45 + f2 * 0.55;
      const bright = v > 0.5 ? 255 : 0;
      const alpha = Math.round(Math.abs(v - 0.5) * 2 * (isDark ? 10 : 14));
      data[idx] = bright;
      data[idx + 1] = bright;
      data[idx + 2] = bright;
      data[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function createMoteSprite(hexColor: string): HTMLCanvasElement {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const [r, g, b] = hexToRgb(hexColor);
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, 1)`);
  grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.55)`);
  grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, 0.14)`);
  grad.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Lightweight 2D Canvas atmospheric backdrop & transition FX stage.
 * Renders subtle rag-paper grain, warm lamp glow, drifting dust motes,
 * page-turn breeze impulses, and book-jump radial ripples with zero WebGL overhead.
 */
export class AmbientStage {
  private bgContainer: HTMLElement;
  private bgCanvas: HTMLCanvasElement;
  private fxCanvas: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D | null;
  private fxCtx: CanvasRenderingContext2D | null;

  private width = 1;
  private height = 1;
  private dpr = 1;

  private rafId = 0;
  private disposed = false;
  private reducedMotionQuery: MediaQueryList;
  private reducedMotion: boolean;
  private isCoarsePointer: boolean;

  private palette: BsbPalette;
  private atmosphereEnabled: boolean;
  private animationsEnabled: boolean;

  private grainPattern: CanvasPattern | null = null;
  private grainIsDark: boolean | null = null;
  private moteSprite: HTMLCanvasElement;

  private bgMotes: Mote[] = [];
  private fgMotes: Mote[] = [];

  private breezeVelX = 0;
  private breezeOffsetX = 0;
  private rippleActive = false;
  private rippleProgress = 0;

  private fxCleared = true;
  private bgDirty = true;
  private lastBgFrameAt = 0;
  private lastAnimAt = 0;

  constructor(
    bgContainer: HTMLElement,
    fxContainer: HTMLElement,
    initialPalette: BsbPalette,
    options: AmbientStageOptions = {},
  ) {
    this.bgContainer = bgContainer;
    this.palette = initialPalette;
    this.atmosphereEnabled = options.atmosphereEnabled ?? true;
    this.animationsEnabled = options.animationsEnabled ?? true;

    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reducedMotionQuery.matches;
    this.isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(any-pointer: coarse)').matches;

    this.bgCanvas = document.createElement('canvas');
    this.fxCanvas = document.createElement('canvas');
    this.bgCtx = this.bgCanvas.getContext('2d', { alpha: false });
    this.fxCtx = this.fxCanvas.getContext('2d', { alpha: true });

    bgContainer.appendChild(this.bgCanvas);
    fxContainer.appendChild(this.fxCanvas);

    this.moteSprite = createMoteSprite(initialPalette.goldLeaf);

    const bgCount = this.isCoarsePointer ? 24 : 52;
    for (let i = 0; i < bgCount; i++) {
      const depth = 0.4 + Math.random() * 0.9;
      this.bgMotes.push({
        x: Math.random(),
        y: Math.random(),
        depth,
        radius: (3 + Math.random() * 4.5) * depth,
        phase: Math.random() * Math.PI * 2,
        speedX: (Math.random() - 0.5) * 0.008,
        speedY: 0.004 + Math.random() * 0.008,
      });
    }

    const fgCount = 22;
    for (let i = 0; i < fgCount; i++) {
      const onLeft = i % 2 === 0;
      const depth = 0.7 + Math.random() * 0.7;
      this.fgMotes.push({
        x: onLeft ? Math.random() * 0.22 : 0.78 + Math.random() * 0.22,
        y: Math.random(),
        depth,
        radius: (2.8 + Math.random() * 3.8) * depth,
        phase: Math.random() * Math.PI * 2,
        speedX: (Math.random() - 0.5) * 0.006,
        speedY: 0.005 + Math.random() * 0.009,
      });
    }

    this.resizeCanvases();
    this.applyPalette(initialPalette);

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.reducedMotionQuery.addEventListener('change', this.handleReducedMotionChange);

    this.scheduleFrame();
  }

  public applyPalette(palette: BsbPalette): void {
    this.palette = palette;
    this.moteSprite = createMoteSprite(palette.goldLeaf);
    if (this.bgCtx && this.grainIsDark !== palette.isDark) {
      this.grainPattern = this.bgCtx.createPattern(createPaperGrainCanvas(palette.isDark), 'repeat');
      this.grainIsDark = palette.isDark;
    }
    this.bgDirty = true;
    this.scheduleFrame();
  }

  public setAtmosphereEnabled(enabled: boolean): void {
    this.atmosphereEnabled = enabled;
    this.bgDirty = true;
    this.scheduleFrame();
  }

  public setAnimationsEnabled(enabled: boolean): void {
    this.animationsEnabled = enabled;
    if (!enabled) {
      this.breezeVelX = 0;
      this.rippleActive = false;
      this.rippleProgress = 0;
    }
    this.scheduleFrame();
  }

  public triggerPageSweep(direction: 1 | -1): void {
    if (this.reducedMotion || !this.animationsEnabled) return;
    this.breezeVelX = -direction * 0.012;
    this.scheduleFrame();
  }

  public triggerBookRipple(): void {
    if (this.reducedMotion || !this.animationsEnabled) return;
    this.rippleProgress = 0.001;
    this.rippleActive = true;
    this.scheduleFrame();
  }

  private get showBgMotes(): boolean {
    return this.atmosphereEnabled && !this.reducedMotion && this.palette.theme !== 'AMOLED_DARK';
  }

  private get showFgMotes(): boolean {
    return this.showBgMotes && !this.isCoarsePointer;
  }

  private resizeCanvases(): void {
    this.width = Math.max(1, this.bgContainer.clientWidth || window.innerWidth);
    this.height = Math.max(1, this.bgContainer.clientHeight || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 1 : 1.5);

    const pw = Math.round(this.width * this.dpr);
    const ph = Math.round(this.height * this.dpr);

    this.bgCanvas.width = pw;
    this.bgCanvas.height = ph;
    this.fxCanvas.width = pw;
    this.fxCanvas.height = ph;

    this.bgCtx?.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.fxCtx?.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private handleReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
    if (this.reducedMotion) {
      this.rippleActive = false;
      this.rippleProgress = 0;
      this.breezeVelX = 0;
      this.breezeOffsetX = 0;
    }
    this.bgDirty = true;
    this.scheduleFrame();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else {
      this.lastAnimAt = 0;
      this.bgDirty = true;
      this.scheduleFrame();
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    this.resizeCanvases();
    this.bgDirty = true;
    this.scheduleFrame();
  };

  private scheduleFrame(): void {
    if (this.disposed || this.rafId !== 0 || document.hidden) return;
    this.rafId = requestAnimationFrame(this.animate);
  }

  private renderBackdrop(t: number): void {
    const ctx = this.bgCtx;
    if (!ctx) return;

    const w = this.width;
    const h = this.height;

    ctx.fillStyle = this.palette.desk;
    ctx.fillRect(0, 0, w, h);

    if (this.atmosphereEnabled) {
      if (this.grainPattern) {
        ctx.fillStyle = this.grainPattern;
        ctx.fillRect(0, 0, w, h);
      }

      // Warm overhead reading-lamp glow
      const [ar, ag, ab] = hexToRgb(this.palette.accent);
      const lr = Math.round(255 * 0.84 + ar * 0.16);
      const lg = Math.round(242 * 0.84 + ag * 0.16);
      const lb = Math.round(219 * 0.84 + ab * 0.16);
      const lampAlpha = this.palette.isDark ? 0.065 : 0.05;
      const lx = w * 0.55;
      const ly = h * 0.4;
      const maxR = Math.hypot(w, h) * 0.65;

      const lamp = ctx.createRadialGradient(lx, ly, 0, lx, ly, maxR);
      lamp.addColorStop(0, `rgba(${lr}, ${lg}, ${lb}, ${lampAlpha})`);
      lamp.addColorStop(1, `rgba(${lr}, ${lg}, ${lb}, 0)`);
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, w, h);

      // Soft outer vignette
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, maxR * 0.25, w * 0.5, h * 0.5, maxR * 1.05);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.showBgMotes) {
      ctx.save();
      ctx.globalAlpha = this.palette.isDark ? 0.28 : 0.34;
      for (const m of this.bgMotes) {
        const nx = ((m.x + t * m.speedX + this.breezeOffsetX * 0.7 * m.depth) % 1 + 1) % 1;
        const ny = ((m.y + Math.sin(t * 0.24 + m.phase) * 0.015 - t * m.speedY * 0.25) % 1 + 1) % 1;
        const r = m.radius;
        ctx.drawImage(this.moteSprite, nx * w - r, ny * h - r, r * 2, r * 2);
      }
      ctx.restore();
    }
  }

  private renderForegroundFx(t: number): void {
    const ctx = this.fxCtx;
    if (!ctx) return;

    const w = this.width;
    const h = this.height;
    const hasFx = this.showFgMotes || this.rippleActive;

    if (!hasFx) {
      if (!this.fxCleared) {
        ctx.clearRect(0, 0, w, h);
        this.fxCleared = true;
      }
      return;
    }

    ctx.clearRect(0, 0, w, h);
    this.fxCleared = false;

    if (this.showFgMotes) {
      ctx.save();
      ctx.globalAlpha = this.palette.isDark ? 0.26 : 0.3;
      for (const m of this.fgMotes) {
        const nx = ((m.x + t * m.speedX + this.breezeOffsetX * 1.3 * m.depth) % 1 + 1) % 1;
        const ny = ((m.y + Math.cos(t * 0.28 + m.phase) * 0.018 - t * m.speedY * 0.2) % 1 + 1) % 1;
        const r = m.radius;
        ctx.drawImage(this.moteSprite, nx * w - r, ny * h - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    if (this.rippleActive && this.rippleProgress > 0 && this.rippleProgress < 1) {
      const p = this.rippleProgress;
      const fade = Math.sin(p * Math.PI) * (1 - p * 0.25);
      const [gr, gg, gb] = hexToRgb(this.palette.goldLeaf);
      const [ar, ag, ab] = hexToRgb(this.palette.accent);
      const cr = Math.round(gr * 0.62 + ar * 0.38);
      const cg = Math.round(gg * 0.62 + ag * 0.38);
      const cb = Math.round(gb * 0.62 + ab * 0.38);
      const baseAlpha = fade * (this.palette.isDark ? 0.22 : 0.18);
      const maxDim = Math.max(w, h) * 0.6;
      const cx = w * 0.5;
      const cy = h * 0.5;

      ctx.save();
      ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${baseAlpha})`;
      ctx.lineWidth = Math.max(1.5, maxDim * 0.014);
      ctx.beginPath();
      ctx.arc(cx, cy, p * maxDim * 0.95, 0, Math.PI * 2);
      ctx.stroke();

      const p2 = Math.max(0, p - 0.14);
      if (p2 > 0) {
        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${baseAlpha * 0.5})`;
        ctx.lineWidth = Math.max(1, maxDim * 0.009);
        ctx.beginPath();
        ctx.arc(cx, cy, p2 * maxDim * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private animate = (): void => {
    this.rafId = 0;
    if (this.disposed || document.hidden) return;

    const now = performance.now();
    const dt = this.lastAnimAt > 0 ? Math.min(0.05, (now - this.lastAnimAt) / 1000) : 1 / 60;
    this.lastAnimAt = now;
    const t = now * 0.001;

    if (this.showBgMotes) {
      const decayScale = dt * 60;
      this.breezeOffsetX += this.breezeVelX * decayScale;
      this.breezeVelX *= Math.pow(0.92, decayScale);
      this.breezeOffsetX *= Math.pow(0.96, decayScale);
    }

    if (this.rippleActive) {
      this.rippleProgress += dt / 0.95;
      if (this.rippleProgress >= 1) {
        this.rippleActive = false;
        this.rippleProgress = 0;
      }
    }

    const minBgInterval = this.isCoarsePointer && !this.rippleActive ? 50 : 0;
    const shouldRenderBg =
      this.bgDirty || (this.showBgMotes && now - this.lastBgFrameAt >= minBgInterval);

    if (shouldRenderBg) {
      this.renderBackdrop(t);
      this.lastBgFrameAt = now;
      this.bgDirty = false;
    }

    this.renderForegroundFx(t);

    const keepLooping =
      this.showBgMotes ||
      this.showFgMotes ||
      this.rippleActive ||
      Math.abs(this.breezeVelX) > 1e-4 ||
      Math.abs(this.breezeOffsetX) > 1e-4;

    if (keepLooping) {
      this.scheduleFrame();
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.reducedMotionQuery.removeEventListener('change', this.handleReducedMotionChange);
    this.bgCanvas.remove();
    this.fxCanvas.remove();
  }
}
