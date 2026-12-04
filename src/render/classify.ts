import type { RoomRevision } from '../sim/room';
import type { KeyDrawingState, PresentationState } from './presentation';
import { classifyKeyV2 } from './classifyV2';
import { buildScene, type ObjectId } from './scene';

const ID_CODES: Record<ObjectId, number> = {
  background: 1,
  exit: 2,
  'door-space': 3,
  player: 4,
  key: 5,
  'door-leaf': 6,
  'key-hole': 7, // version 2 only
};

/**
 * Classify how the key is drawn by rasterizing the buildScene rectangles into an id-buffer
 * at the room viewport (integer coordinates, no anti-aliasing, last drawn wins). Text
 * commands are skipped. Returns null when the key is collected (it is not drawn).
 * Any drawn sliver counts as partly drawn; there is no percentage threshold.
 */
export function classifyKey(ps: PresentationState, room: RoomRevision, version = 1): KeyDrawingState | null {
  return classifyKeyForVersion(ps, room, version);
}

/** SINGLE DISPATCH POINT for classification. Version 2 uses the key silhouette; others use version 1. */
function classifyKeyForVersion(ps: PresentationState, room: RoomRevision, version: number): KeyDrawingState | null {
  switch (version) {
    case 2:
      return classifyKeyV2(ps, room);
    default:
      return classifyKeyV1(ps, room, version);
  }
}

function classifyKeyV1(ps: PresentationState, room: RoomRevision, version: number): KeyDrawingState | null {
  const { width, height } = room.viewport;
  const buffer = new Uint8Array(width * height);
  let keyAll = 0;
  let keyClip = 0;

  for (const c of buildScene(ps, room, version)) {
    if (c.kind !== 'rect') continue;
    const x0 = Math.round(c.x);
    const y0 = Math.round(c.y);
    const x1 = x0 + Math.round(c.w);
    const y1 = y0 + Math.round(c.h);
    const cx0 = Math.max(0, x0);
    const cy0 = Math.max(0, y0);
    const cx1 = Math.min(width, x1);
    const cy1 = Math.min(height, y1);
    if (c.id === 'key') {
      keyAll = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
      keyClip = Math.max(0, cx1 - cx0) * Math.max(0, cy1 - cy0);
    }
    const code = ID_CODES[c.id];
    for (let y = cy0; y < cy1; y++) {
      buffer.fill(code, y * width + cx0, y * width + Math.max(cx0, cx1));
    }
  }

  if (keyAll === 0) return null; // no key command: collected
  if (keyClip === 0) return 'outside the viewport';
  let keyDrawn = 0;
  const keyCode = ID_CODES.key;
  for (let i = 0; i < buffer.length; i++) if (buffer[i] === keyCode) keyDrawn++;
  if (keyDrawn === 0) return 'fully covered';
  if (keyDrawn < keyAll) return 'partly drawn';
  return 'fully drawn';
}
