import { drawReplayGhost } from '../render/replayGhost';
/** Belfry renderer, version 1. The same drawFrame draws live play, replay and the proposed view.
 * Scenery: /art/belfry-backdrop.png (shared; never edited), with a drawn fallback when it is missing. */
import { LANDING, PILLAR, SOLIDS, UPPER_FLOOR, VIEWPORT, WORLD, type Box } from './level';
import type { BelfryFrame } from './recording';

export const BACKDROP_URL = import.meta.env.BASE_URL + 'art/belfry-backdrop.png';

let backdrop: HTMLImageElement | null = null;
let backdropState: 'loading' | 'ready' | 'failed' = 'loading';
const waiting = new Set<() => void>();

/** Start loading the shared backdrop once; `onReady` runs when it loads (to redraw), and also on failure. */
export function loadBackdrop(onReady?: () => void): void {
  if (backdropState !== 'loading') {
    onReady?.();
    return;
  }
  if (typeof Image === 'undefined') {
    backdropState = 'failed';
    onReady?.();
    return;
  }
  if (onReady) waiting.add(onReady);
  if (backdrop) return;
  backdrop = new Image();
  backdrop.decoding = 'async';
  const finish = (state: 'ready' | 'failed'): void => {
    backdropState = state;
    for (const f of waiting) f();
    waiting.clear();
  };
  backdrop.onload = () => finish('ready');
  backdrop.onerror = () => finish('failed');
  backdrop.src = BACKDROP_URL;
}

export const backdropStatus = (): typeof backdropState => backdropState;

const STONE = '#5e5447';
const STONE_DARK = '#4a4239';
const MORTAR = '#2b2520';
const EDGE = '#a08c6c';
const GHOST = '#efe6d0';
const GHOST_SHADE = '#c9c0aa';
const INK = '#14161d';

/** Night sky fallback: gradient, moon and a far roofline. */
function fallbackSky(ctx: CanvasRenderingContext2D, w: number, h: number, ox: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1b2433');
  g.addColorStop(1, '#2c3a49');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c9d6c4';
  ctx.beginPath();
  ctx.arc(w * 0.72 - ox * 0.2, h * 0.2, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26313f';
  for (let i = 0; i < 12; i++) {
    const bx = ((i * 71 - ox * 0.3) % (w + 80)) - 40;
    ctx.fillRect(bx, h * 0.62 - (i % 3) * 14, 46, h);
  }
}

/** Backdrop, cover-fitted with slow parallax from the camera. */
function drawBackdrop(ctx: CanvasRenderingContext2D, cam: { x: number; y: number }, w: number, h: number): void {
  const px = cam.x / Math.max(1, WORLD.width - VIEWPORT.width);
  const py = cam.y / Math.max(1, WORLD.height - VIEWPORT.height);
  if (backdrop && backdropState === 'ready') {
    const bw = Math.round(w * 1.12);
    const bh = Math.round(h * 1.12);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(backdrop, -Math.round(px * (bw - w)), -Math.round(py * (bh - h)), bw, bh);
  } else {
    fallbackSky(ctx, w, h, cam.x);
  }
}

/** Foreground masonry for one solid: staggered blocks, mortar and a worn top edge. */
function masonry(ctx: CanvasRenderingContext2D, b: Box, ox: number, oy: number, scale = 1): void {
  const x = (b.x - ox) * scale;
  const y = (b.y - oy) * scale;
  const w = b.w * scale;
  const h = b.h * scale;
  ctx.fillStyle = STONE;
  ctx.fillRect(x, y, w, h);
  const row = 20 * scale;
  const col = 40 * scale;
  ctx.fillStyle = MORTAR;
  for (let r = 0, ry = y; ry < y + h; r++, ry += row) {
    ctx.fillRect(x, ry, w, Math.max(1, 2 * scale));
    const shift = r % 2 ? col / 2 : 0;
    for (let cx = x - shift; cx < x + w; cx += col) {
      if (cx > x) ctx.fillRect(cx, ry, Math.max(1, 2 * scale), row);
    }
    // A darker block now and then, fixed by position (deterministic).
    ctx.fillStyle = STONE_DARK;
    for (let cx = x - shift + col * ((r * 3) % 5); cx < x + w - col; cx += col * 5) ctx.fillRect(cx + 2 * scale, ry + 2 * scale, col - 4 * scale, row - 4 * scale);
    ctx.fillStyle = MORTAR;
  }
  ctx.fillStyle = EDGE;
  ctx.fillRect(x, y, w, Math.max(1, 3 * scale));
}

/** Pillar details: an arched slit and corbels, so the right side reads as belfry stonework. */
function pillarDetail(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  const x = PILLAR.x - ox;
  const y = PILLAR.y - oy;
  ctx.fillStyle = INK;
  ctx.fillRect(x + 70, y + 120, 36, 120);
  ctx.beginPath();
  ctx.arc(x + 88, y + 120, 18, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = EDGE;
  for (let k = 0; k < 4; k++) ctx.fillRect(x - 6, y + 380 + k * 80, 10, 8);
}

/** The ghost: small, expressive. Stretch on the way up, squash on landing, eyes look where it faces. */
function ghost(ctx: CanvasRenderingContext2D, f: BelfryFrame, ox: number, oy: number): void {
  const x = f.x - ox;
  const y = f.y - oy;
  const airborne = f.surface === null;
  const stretch = airborne ? Math.max(-0.18, Math.min(0.18, -f.vy * 0.025)) : 0;
  const w = 16 * (1 - stretch * 0.6);
  const h = 22 * (1 + stretch);
  const top = y - h;
  ctx.fillStyle = GHOST;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w / 2, top + w / 2);
  ctx.arc(x, top + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w / 2, y);
  // Wavy hem: three small scallops back to the left side.
  ctx.lineTo(x + w / 4, y - 3);
  ctx.lineTo(x, y);
  ctx.lineTo(x - w / 4, y - 3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = GHOST_SHADE;
  ctx.fillRect(x - w / 2, y - 4, w, 2);
  const look = f.facing === 'right' ? 2 : -2;
  const ey = top + h * 0.38;
  const falling = airborne && f.vy > 6;
  ctx.fillStyle = INK;
  for (const ex of [-3.5, 3.5]) {
    ctx.beginPath();
    ctx.ellipse(x + ex + look, ey, 1.6, falling ? 2.6 : 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (falling) {
    ctx.beginPath();
    ctx.ellipse(x + look, ey + 5, 1.4, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One frame of the player's view: backdrop, masonry, ghost, through the given camera. No text on the frame. */
export function drawFrame(ctx: CanvasRenderingContext2D, f: BelfryFrame, cam: { x: number; y: number } = f.camera): void {
  const { width: w, height: h } = VIEWPORT;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  drawBackdrop(ctx, cam, w, h);
  for (const b of SOLIDS) {
    if (b.x - cam.x < w && b.x + b.w - cam.x > 0 && b.y - cam.y < h && b.y + b.h - cam.y > 0) masonry(ctx, b, cam.x, cam.y);
  }
  pillarDetail(ctx, cam.x, cam.y);
  ghost(ctx, f, cam.x, cam.y);
  ctx.restore();
}

export interface MapOptions {
  frames: readonly BelfryFrame[];
  tick: number;
  takeoffTick: number | null;
  proposed: { x: number; y: number } | null;
}

/** The level designer's map: the whole room at half scale, the path, the landing, and the viewport outline(s). */
export function drawMap(ctx: CanvasRenderingContext2D, o: MapOptions): void {
  const s = 0.5;
  const w = WORLD.width * s;
  const h = WORLD.height * s;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  drawBackdrop(ctx, { x: 0, y: 0 }, w, h);
  ctx.fillStyle = 'rgba(15, 17, 23, 0.45)';
  ctx.fillRect(0, 0, w, h);
  masonry(ctx, UPPER_FLOOR, 0, 0, s);
  masonry(ctx, PILLAR, 0, 0, s);
  masonry(ctx, LANDING, 0, 0, s);
  // Landing: outlined and named on the map (designer view only, not on the player's frame).
  ctx.strokeStyle = '#cfa95c';
  ctx.lineWidth = 2;
  ctx.strokeRect(LANDING.x * s, LANDING.y * s, LANDING.w * s, 6);
  label(ctx, 'Landing', LANDING.x * s + 6, LANDING.y * s - 8, '#cfa95c');
  // The solid trail ends at the current ghost. Dashes preview the rest of the recorded jump.
  function trail(from: number, to: number): void {
    ctx.beginPath();
    for (let i = from; i <= to; i++) {
      const { x, y } = o.frames[i];
      if (i === from) ctx.moveTo(x * s, (y - 11) * s);
      else ctx.lineTo(x * s, (y - 11) * s);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#e3f4ef';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 5]);
  trail(o.tick, o.frames.length - 1);
  ctx.setLineDash([]);
  ctx.shadowColor = '#6ce8b8';
  ctx.shadowBlur = 5;
  ctx.strokeStyle = '#a6f8d9';
  ctx.lineWidth = 4;
  trail(0, o.tick);
  ctx.shadowBlur = 0;
  if (o.takeoffTick !== null && o.frames[o.takeoffTick]) {
    const t = o.frames[o.takeoffTick];
    ctx.fillStyle = '#efe6d0';
    ctx.beginPath();
    ctx.moveTo(t.x * s, t.y * s - 2);
    ctx.lineTo(t.x * s - 6, t.y * s + 8);
    ctx.lineTo(t.x * s + 6, t.y * s + 8);
    ctx.closePath();
    ctx.fill();
    label(ctx, 'Takeoff', t.x * s - 22, t.y * s + 22, '#efe6d0');
  }
  const f = o.frames[o.tick];
  if (f) {
    // Recorded viewport outline: solid.
    ctx.setLineDash([]);
    ctx.strokeStyle = '#efe6d0';
    ctx.lineWidth = 2;
    ctx.strokeRect(f.camera.x * s + 1, f.camera.y * s + 1, VIEWPORT.width * s - 2, VIEWPORT.height * s - 2);
    label(ctx, 'Recorded view', f.camera.x * s + 6, f.camera.y * s + 16, '#efe6d0');
    if (o.proposed) {
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#8fb8d8';
      ctx.strokeRect(o.proposed.x * s + 1, o.proposed.y * s + 1, VIEWPORT.width * s - 2, VIEWPORT.height * s - 2);
      ctx.setLineDash([]);
      label(ctx, 'Proposed view', o.proposed.x * s + 6, (o.proposed.y + VIEWPORT.height) * s - 8, '#8fb8d8');
    }
    const previous = o.frames[Math.max(0, o.tick - 3)];
    drawReplayGhost(ctx, f.x * s, (f.y - 11) * s, o.tick, (f.x - previous.x) / 3,
      f.facing === 'left' ? Math.PI : 0, .72);
  }
  ctx.restore();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
