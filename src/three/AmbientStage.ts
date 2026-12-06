import type { BsbPalette } from '../theme/palettes';

export interface AmbientStageOptions {
  atmosphereEnabled?: boolean;
  animationsEnabled?: boolean;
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

/**
 * Lightweight 2D Canvas atmospheric backdrop stage.
 * Renders subtle rag-paper grain, warm reading-lamp glow, and outer vignette
 * on demand with zero idle animation loop or WebGL overhead.
 */
export class AmbientStage {
  private bgContainer: HTMLElement;
  private bgCanvas: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D | null;

  private width = 1;
  private height = 1;
  private dpr = 1;

  private rafId = 0;
  private disposed = false;
  private isCoarsePointer: boolean;

  private palette: BsbPalette;
  private atmosphereEnabled: boolean;

  private grainPattern: CanvasPattern | null = null;
  private grainIsDark: boolean | null = null;

  constructor(
    bgContainer: HTMLElement,
    _fxContainer: HTMLElement,
    initialPalette: BsbPalette,
    options: AmbientStageOptions = {},
  ) {
    this.bgContainer = bgContainer;
    this.palette = initialPalette;
    this.atmosphereEnabled = options.atmosphereEnabled ?? true;

    this.isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(any-pointer: coarse)').matches;

    this.bgCanvas = document.createElement('canvas');
    this.bgCtx = this.bgCanvas.getContext('2d', { alpha: false });
    bgContainer.appendChild(this.bgCanvas);

    this.resizeCanvases();
    this.applyPalette(initialPalette);

    window.addEventListener('resize', this.handleResize);
  }

  public applyPalette(palette: BsbPalette): void {
    this.palette = palette;
    if (this.bgCtx && this.grainIsDark !== palette.isDark) {
      this.grainPattern = this.bgCtx.createPattern(createPaperGrainCanvas(palette.isDark), 'repeat');
      this.grainIsDark = palette.isDark;
    }
    this.scheduleRender();
  }

  public setAtmosphereEnabled(enabled: boolean): void {
    this.atmosphereEnabled = enabled;
    this.scheduleRender();
  }

  public setAnimationsEnabled(_enabled: boolean): void {
    // Backdrop is static; no animation state to toggle.
  }

  public triggerPageSweep(_direction: 1 | -1): void {
    // No-op since dust mote breeze effects were removed.
  }

  private resizeCanvases(): void {
    this.width = Math.max(1, this.bgContainer.clientWidth || window.innerWidth);
    this.height = Math.max(1, this.bgContainer.clientHeight || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isCoarsePointer ? 1 : 1.5);

    this.bgCanvas.width = Math.round(this.width * this.dpr);
    this.bgCanvas.height = Math.round(this.height * this.dpr);
    this.bgCtx?.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    this.resizeCanvases();
    this.scheduleRender();
  };

  private scheduleRender(): void {
    if (this.disposed || this.rafId !== 0) return;
    this.rafId = requestAnimationFrame(this.render);
  }

  private render = (): void => {
    this.rafId = 0;
    if (this.disposed) return;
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
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        maxR * 0.25,
        w * 0.5,
        h * 0.5,
        maxR * 1.05,
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener('resize', this.handleResize);
    this.bgCanvas.remove();
  }
}
