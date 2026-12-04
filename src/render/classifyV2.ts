import type { RoomRevision } from '../sim/room';
import type { KeyDrawingState, PresentationState } from './presentation';
import { buildSceneV2 } from './sceneV2';
import type { DrawCommand } from './scene';

// Version 2 key coverage: the key area is the real silhouette (bow ring without its hole, shaft,
// teeth), not the key rectangle. Pixel rule: a pixel belongs to a shape when its centre does.

const KEY = 1;
const KEY_HOLE = 2;

type Painter = { x0: number; y0: number; x1: number; y1: number; inside: (px: number, py: number) => boolean };

/** Integer pixel bounds (unclipped) and a pixel-centre test for a shape command. Null for text. */
function painter(c: DrawCommand): Painter | null {
  switch (c.kind) {
    case 'rect': {
      const x0 = Math.round(c.x);
      const y0 = Math.round(c.y);
      return { x0, y0, x1: x0 + Math.round(c.w), y1: y0 + Math.round(c.h), inside: () => true };
    }
    case 'circle': {
      const r2 = c.r * c.r;
      return {
        x0: Math.floor(c.cx - c.r),
        y0: Math.floor(c.cy - c.r),
        x1: Math.ceil(c.cx + c.r),
        y1: Math.ceil(c.cy + c.r),
        inside: (px, py) => (px + 0.5 - c.cx) ** 2 + (py + 0.5 - c.cy) ** 2 <= r2,
      };
    }
    case 'polygon': {
      const pts = c.points;
      if (pts.length < 3) return null;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      return {
        x0: Math.floor(Math.min(...xs)),
        y0: Math.floor(Math.min(...ys)),
        x1: Math.ceil(Math.max(...xs)),
        y1: Math.ceil(Math.max(...ys)),
        inside: (px, py) => {
          const x = px + 0.5;
          const y = py + 0.5;
          let odd = false;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const a = pts[i];
            const b = pts[j];
            if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
          }
          return odd;
        },
      };
    }
    default:
      return null;
  }
}

function codeOf(id: string): number {
  switch (id) {
    case 'key':
      return KEY;
    case 'key-hole':
      return KEY_HOLE;
    default:
      return 0; // any other object: only matters as "not the key"
  }
}

export function classifyKeyV2(ps: PresentationState, room: RoomRevision): KeyDrawingState | null {
  return classifyKeyV2Commands(buildSceneV2(ps, room), room.viewport.width, room.viewport.height);
}

/**
 * Classify the key from an explicit command list (exported so tests can pose an occluder the
 * ten door-swing steps never produce). Text commands are skipped.
 */
export function classifyKeyV2Commands(cmds: readonly DrawCommand[], width: number, height: number): KeyDrawingState | null {
  // Pass 1: the key silhouette alone, unoccluded and unclipped (hole removed).
  const keyCmds = cmds.filter((c) => c.kind !== 'text' && (c.id === 'key' || c.id === 'key-hole'));
  const keyPainters = keyCmds.map((c) => ({ p: painter(c), code: codeOf(c.kind === 'text' ? '' : c.id) }));
  const solid = new Set<number>();
  const keyOf = (x: number, y: number): number => (y + 100000) * 200000 + (x + 100000);
  let any = false;
  for (const { p, code } of keyPainters) {
    if (!p || code !== KEY) continue;
    any = true;
    for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) if (p.inside(x, y)) solid.add(keyOf(x, y));
  }
  if (!any) return null; // no key command: collected
  for (const { p, code } of keyPainters) {
    if (!p || code !== KEY_HOLE) continue;
    for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) if (p.inside(x, y)) solid.delete(keyOf(x, y));
  }
  const keyAll = solid.size;
  if (keyAll === 0) return null;
  let keyClip = 0;
  for (const k of solid) {
    const x = (k % 200000) - 100000;
    const y = Math.floor(k / 200000) - 100000;
    if (x >= 0 && x < width && y >= 0 && y < height) keyClip++;
  }
  if (keyClip === 0) return 'outside the viewport';

  // Pass 2: id-buffer in paint order, clipped to the viewport; 1 = key silhouette pixel.
  const buffer = new Uint8Array(width * height);
  for (const c of cmds) {
    const p = painter(c);
    if (!p || c.kind === 'text') continue;
    const code = codeOf(c.id) === KEY ? KEY : 0; // hole and every other object overwrite with "not key"
    for (let y = Math.max(0, p.y0); y < Math.min(height, p.y1); y++) {
      for (let x = Math.max(0, p.x0); x < Math.min(width, p.x1); x++) {
        if (p.inside(x, y)) buffer[y * width + x] = code;
      }
    }
  }
  let keyDrawn = 0;
  for (let i = 0; i < buffer.length; i++) if (buffer[i] === KEY) keyDrawn++;
  if (keyDrawn === 0) return 'fully covered';
  if (keyDrawn < keyAll) return 'partly drawn';
  return 'fully drawn';
}
