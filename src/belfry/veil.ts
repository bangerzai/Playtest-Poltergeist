/** The veil of the unseen: a mist over the designer's map wherever the player's screen showed nothing at the selected tick.
 * It is a separate overlay canvas above the map canvas; nothing is drawn into the map itself.
 * The veil states what the game drew on screen. It makes no claim about what the player noticed. */
import './veil.css';
import { VIEWPORT } from './level';

export const VEIL_KEY = 'poltergeist.veil';
/** The map draws the world at this scale (see drawMap). */
export const MAP_SCALE = 0.5;
export const MAP_SIZE = { width: 1280 * MAP_SCALE, height: 720 * MAP_SCALE };

type Cam = { x: number; y: number };
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------- preference ----------
export interface VeilPreference {
  on: boolean;
  set(on: boolean): void;
}

/** `?veil=0|1` wins; otherwise the stored choice; otherwise off. Storage that throws counts as off. */
export function veilPreference(search: string, storage?: Pick<Storage, 'getItem' | 'setItem'> | null): VeilPreference {
  const store = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
    if (storage !== undefined) return storage;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };
  let flag: string | null = null;
  try {
    flag = new URLSearchParams(search).get('veil');
  } catch {
    flag = null;
  }
  let on = false;
  if (flag === '0') on = false;
  else if (flag === '1') on = true;
  else {
    try {
      on = store()?.getItem(VEIL_KEY) === '1';
    } catch {
      on = false;
    }
  }
  const pref: VeilPreference = {
    on,
    set(next) {
      pref.on = next;
      try {
        store()?.setItem(VEIL_KEY, next ? '1' : '0');
      } catch {
        /* the choice still holds for this visit */
      }
    },
  };
  return pref;
}

// ---------- geometry and wording ----------
const toMap = (c: Cam): Rect => ({ x: c.x * MAP_SCALE, y: c.y * MAP_SCALE, w: VIEWPORT.width * MAP_SCALE, h: VIEWPORT.height * MAP_SCALE });

/** Map-space rectangles the veil clears: the recorded view (fully) and, when comparing, the proposed view (lighter). */
export function clearRegions(camera: Cam, proposed: Cam | null): { recorded: Rect; proposed: Rect | null } {
  return { recorded: toMap(camera), proposed: proposed ? toMap(proposed) : null };
}

export function captionText(on: boolean, comparing: boolean): string {
  if (!on) return 'Veil off. The whole map is shown.';
  const base = 'Mist covers what the player\u2019s screen did not show at this moment.';
  return comparing ? base + ' The lighter patch is what the lower camera would also show.' : base;
}

const wrap = (v: number, m: number): number => ((v % m) + m) % m;

/** Drift of the two mist layers after `ms`, in map pixels, wrapped to the texture size. */
export function driftOffset(ms: number, w = MAP_SIZE.width, h = MAP_SIZE.height): { a: { x: number; y: number }; b: { x: number; y: number } } {
  const s = ms / 1000;
  return { a: { x: wrap(s * 7, w), y: wrap(s * 2, h) }, b: { x: wrap(-s * 11, w), y: wrap(s * 1.5, h) } };
}

// ---------- mist textures ----------
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable fractal value noise, values 0..1, row-major. Deterministic for a seed. */
export function noiseField(w: number, h: number, seed: number, cells: number): Float32Array {
  const rand = rng(seed);
  const out = new Float32Array(w * h);
  let amp = 1;
  let total = 0;
  for (let octave = 0; octave < 3; octave++, amp /= 2) {
    const cx = cells * 2 ** octave;
    const cy = Math.max(2, Math.round((cells * 2 ** octave * h) / w));
    const lattice = Float32Array.from({ length: cx * cy }, rand);
    total += amp;
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * cy;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * cx;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const at = (ix: number, iy: number): number => lattice[(iy % cy) * cx + (ix % cx)];
        const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
        const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
        out[y * w + x] += amp * (top * (1 - sy) + bottom * sy);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const TEX = { w: 128, h: 72 };

function texture(seed: number, cells: number, shape: (n: number) => number, color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = TEX.w;
  c.height = TEX.h;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = c.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return null;
  const field = noiseField(TEX.w, TEX.h, seed, cells);
  const img = ctx.createImageData(TEX.w, TEX.h);
  if (!img?.data) return null;
  for (let i = 0; i < field.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, shape(field[i]))));
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TEX.w, TEX.h);
  return c;
}

const cssColor = (name: string, fallback: string): string => {
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  } catch {
    return fallback;
  }
};

// ---------- drawing ----------
const FEATHER = 30; // map px of soft edge around a cleared view
const STEPS = 12;
const BASE_ALPHA = 0.62;

/** Cut a soft-edged hole of the given strength (0..1) with destination-out: stacked, growing rectangles. */
function cutHole(ctx: CanvasRenderingContext2D, r: Rect, strength: number): void {
  const a = 1 - (1 - strength) ** (1 / (STEPS + 1));
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = a;
  ctx.fillStyle = '#000';
  for (let i = 0; i <= STEPS; i++) {
    const g = (FEATHER * (STEPS - i)) / STEPS;
    ctx.fillRect(r.x - g, r.y - g, r.w + 2 * g, r.h + 2 * g);
  }
  ctx.restore();
}

export interface Veil {
  /** The element that wraps the map canvas and the overlay. */
  stage: HTMLElement;
  toggle: HTMLButtonElement;
  caption: HTMLElement;
  /** Put the stage in place of the map canvas, the caption under it and the toggle in the figure's heading. */
  mount(figure: HTMLElement, mapCanvas: HTMLCanvasElement): void;
  update(camera: Cam, proposed: Cam | null): void;
  dispose(): void;
}

export function createVeil(pref: VeilPreference, id = 'belfry-veil'): Veil {
  const stage = document.createElement('div');
  stage.className = 'veil-stage';
  const layer = document.createElement('canvas');
  layer.className = 'veil-layer';
  layer.width = MAP_SIZE.width;
  layer.height = MAP_SIZE.height;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.pointerEvents = 'none';
  const caption = document.createElement('p');
  caption.id = id + '-caption';
  caption.className = 'veil-caption';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = id + '-toggle';
  toggle.className = 'veil-toggle';
  toggle.textContent = 'Veil the unseen';
  toggle.setAttribute('aria-describedby', caption.id);

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = layer.getContext('2d');
  } catch {
    ctx = null;
  }
  let cam: Cam | null = null;
  let prop: Cam | null = null;
  let shade: HTMLCanvasElement | null | undefined;
  let wisps: HTMLCanvasElement | null | undefined;
  let outline = '#8fb8d8';
  let base = '#0f1117';
  let t0 = 0;
  let raf = 0;
  let lastPaint = 0;
  let disposed = false;

  const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const animating = (): boolean => pref.on && !disposed && !reduced() && !hidden() && stage.isConnected;

  function tile(img: HTMLCanvasElement, off: { x: number; y: number }, alpha: number): void {
    if (!ctx) return;
    ctx.globalAlpha = alpha;
    for (const dx of [0, -MAP_SIZE.width]) for (const dy of [0, -MAP_SIZE.height]) {
      ctx.drawImage(img, off.x + dx, off.y + dy, MAP_SIZE.width, MAP_SIZE.height);
    }
    ctx.globalAlpha = 1;
  }

  function paint(ms: number): void {
    if (!ctx || !cam) return;
    if (shade === undefined) {
      base = cssColor('--ink', base);
      outline = cssColor('--ghost', outline);
      shade = texture(7, 4, (n) => n * 1.3, cssColor('--ink-panel', '#1e2330'));
      wisps = texture(23, 5, (n) => (n - 0.42) * 2.4, cssColor('--ivory-dim', '#c9c0aa'));
    }
    ctx.clearRect(0, 0, MAP_SIZE.width, MAP_SIZE.height);
    ctx.fillStyle = base;
    ctx.globalAlpha = BASE_ALPHA;
    ctx.fillRect(0, 0, MAP_SIZE.width, MAP_SIZE.height);
    ctx.globalAlpha = 1;
    const d = driftOffset(ms);
    if (shade) tile(shade, d.a, 0.3);
    if (wisps) tile(wisps, d.b, 0.2);
    const regions = clearRegions(cam, prop);
    if (regions.proposed) cutHole(ctx, regions.proposed, 0.6);
    cutHole(ctx, regions.recorded, 0.995);
    if (regions.proposed) {
      const p = regions.proposed;
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = outline;
      ctx.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
      ctx.restore();
    }
  }

  function frame(now: number): void {
    raf = 0;
    if (!animating()) return;
    if (!t0) t0 = now;
    if (now - lastPaint >= 40) {
      lastPaint = now;
      paint(now - t0);
    }
    raf = requestAnimationFrame(frame);
  }

  /** Start or stop the drift loop to match the current state; a static paint when it cannot run. */
  function sync(): void {
    layer.hidden = !pref.on;
    toggle.setAttribute('aria-pressed', String(pref.on));
    caption.textContent = captionText(pref.on, prop !== null);
    if (pref.on) paint(t0 ? performance.now() - t0 : 0);
    if (animating() && !raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(frame);
  }

  const onVisibility = (): void => sync();
  const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  document.addEventListener('visibilitychange', onVisibility);
  motionQuery?.addEventListener?.('change', onVisibility);
  toggle.addEventListener('click', () => {
    pref.set(!pref.on);
    sync();
  });
  stage.append(layer);
  sync();

  return {
    stage,
    toggle,
    caption,
    mount(figure, mapCanvas) {
      mapCanvas.replaceWith(stage);
      stage.prepend(mapCanvas);
      stage.after(caption);
      figure.querySelector('figcaption')?.append(' ', toggle);
      sync();
    },
    update(camera, proposed) {
      const changed = (prop === null) !== (proposed === null);
      cam = camera;
      prop = proposed;
      if (changed) sync();
      else if (pref.on) paint(t0 ? performance.now() - t0 : 0);
      if (pref.on && animating() && !raf) raf = requestAnimationFrame(frame);
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      document.removeEventListener('visibilitychange', onVisibility);
      motionQuery?.removeEventListener?.('change', onVisibility);
    },
  };
}
