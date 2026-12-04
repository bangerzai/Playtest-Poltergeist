import { doorLeafRect, type Rect, type RoomRevision } from '../sim/room';
import type { PresentationState } from './presentation';
import type { CircleCommand, DrawCommand, ObjectId, PolygonCommand, RectCommand } from './scene';

// Presentation version 2: the illustrated foyer. Pure, deterministic, no text, no remote assets.
// Everything is placed in world coordinates and shifted by the camera exactly like version 1.

const FLOOR_A = '#2b2420';
const FLOOR_B = '#30281f';
const WALL = '#3a3029';
const PANEL_EDGE = '#463a30';
const PANEL_INNER = '#33291f';
const SKIRTING = '#2a211a';
const SKIRTING_TOP = '#403428';
const FRAME = '#4a3a2a';
const DOOR_SPACE = '#1f1a17';
const DOOR_LEAF = '#8b5a2b';
const DOOR_SEAM = '#6e4520';
const EXIT_FILL = '#2f3f35';
const EXIT_MARK = '#4f6b5a';
const PLAYER_BODY = '#a9a5b8';
const PLAYER_HEAD = '#c2bfd0';
const BRASS = '#e6b422';

const TILE = 40;
const WALL_BOTTOM = 140;
const PANEL_PITCH = 80;
const PLAYER_HALF = 8;

/** Bow ring (outer circle, hole circle) relative to the key rect origin. */
export const KEY_BOW = { cx: 7, cy: 9, r: 7, holeR: 3 };
/** Shaft and teeth rectangles relative to the key rect origin. */
export const KEY_RECTS: readonly Rect[] = [
  { x: 13, y: 7, w: 11, h: 4 }, // shaft
  { x: 16, y: 11, w: 3, h: 7 }, // tooth
  { x: 21, y: 11, w: 3, h: 5 }, // tooth
];

export function buildSceneV2(ps: PresentationState, room: RoomRevision): DrawCommand[] {
  const cx = ps.camera.x;
  const cy = ps.camera.y;
  const { width, height } = room.viewport;
  const cmds: DrawCommand[] = [];

  /** Rect in world coordinates, shifted by the camera. */
  const rect = (id: ObjectId, r: Rect, fill: string): RectCommand => ({
    kind: 'rect',
    id,
    x: r.x - cx,
    y: r.y - cy,
    w: r.w,
    h: r.h,
    fill,
  });
  const add = (id: ObjectId, r: Rect, fill: string): void => {
    cmds.push(rect(id, r, fill));
  };
  const visibleX = (x: number, w: number): boolean => x - cx < width && x - cx + w > 0;

  // Floor and wall bands.
  cmds.push({ kind: 'rect', id: 'background', x: 0, y: 0, w: width, h: height, fill: FLOOR_A });
  add('background', { x: 0, y: 0, w: room.world.width, h: WALL_BOTTOM }, WALL);

  // Checkerboard floor: only the lighter tiles are drawn over the base tone.
  const firstCol = Math.floor(cx / TILE);
  const lastCol = Math.floor((cx + width - 1) / TILE);
  for (let col = firstCol; col <= lastCol; col++) {
    for (let row = 0; WALL_BOTTOM + row * TILE < room.world.height; row++) {
      if ((col + row) % 2 !== 0) continue;
      const y = WALL_BOTTOM + row * TILE;
      add('background', { x: col * TILE, y, w: TILE, h: Math.min(TILE, room.world.height - y) }, FLOOR_B);
    }
  }

  // Wall panels: lighter top edge, darker inner rect.
  const firstPanel = Math.floor(cx / PANEL_PITCH);
  const lastPanel = Math.floor((cx + width - 1) / PANEL_PITCH);
  for (let i = firstPanel; i <= lastPanel; i++) {
    const x = i * PANEL_PITCH + 8;
    if (!visibleX(x, 64)) continue;
    add('background', { x, y: 18, w: 64, h: 100 }, PANEL_EDGE);
    add('background', { x: x + 4, y: 22, w: 56, h: 92 }, PANEL_INNER);
  }

  // Skirting / baseboard.
  add('background', { x: 0, y: WALL_BOTTOM - 14, w: room.world.width, h: 14 }, SKIRTING);
  add('background', { x: 0, y: WALL_BOTTOM - 14, w: room.world.width, h: 2 }, SKIRTING_TOP);

  // Exit: quiet mark with a frame (lintel and two jambs).
  const ex = room.exit;
  add('exit', ex, EXIT_FILL);
  add('exit', { x: ex.x - 8, y: ex.y - 8, w: ex.w + 16, h: 8 }, EXIT_MARK);
  add('exit', { x: ex.x - 8, y: ex.y, w: 8, h: ex.h }, EXIT_MARK);
  add('exit', { x: ex.x + ex.w, y: ex.y, w: 8, h: ex.h }, EXIT_MARK);

  // Door space and the doorframe around the closed leaf column.
  add('door-space', room.doorSpace, DOOR_SPACE);
  const closed = room.doorLeafClosed;
  const floorY = room.doorSpace.y + room.doorSpace.h;
  add('door-space', { x: closed.x - 8, y: closed.y - 8, w: closed.w + 16, h: 8 }, FRAME);
  add('door-space', { x: closed.x - 8, y: closed.y, w: 8, h: floorY - closed.y }, FRAME);
  add('door-space', { x: closed.x + closed.w, y: closed.y, w: 8, h: floorY - closed.y }, FRAME);

  // Player silhouette, drawn before the key and the leaf as in version 1.
  const px = ps.position.x - cx;
  const py = ps.position.y - cy;
  const head: CircleCommand = { kind: 'circle', id: 'player', cx: px, cy: py - 4, r: 4, fill: PLAYER_HEAD };
  const body: PolygonCommand = {
    kind: 'polygon',
    id: 'player',
    points: [
      { x: px - 7, y: py + PLAYER_HALF },
      { x: px - 5, y: py },
      { x: px + 5, y: py },
      { x: px + 7, y: py + PLAYER_HALF },
    ],
    fill: PLAYER_BODY,
  };
  cmds.push(body, head, { kind: 'polygon', id: 'player', points: facingMarker(ps.facing, px, py), fill: PLAYER_HEAD });

  // Key: round bow with a hole, shaft and teeth. Always inside room.key.
  if (!ps.keyCollected) {
    const kx = room.key.x - cx;
    const ky = room.key.y - cy;
    cmds.push({ kind: 'circle', id: 'key', cx: kx + KEY_BOW.cx, cy: ky + KEY_BOW.cy, r: KEY_BOW.r, fill: BRASS });
    for (const r of KEY_RECTS) {
      cmds.push({ kind: 'rect', id: 'key', x: kx + r.x, y: ky + r.y, w: r.w, h: r.h, fill: BRASS });
    }
    cmds.push({ kind: 'circle', id: 'key-hole', cx: kx + KEY_BOW.cx, cy: ky + KEY_BOW.cy, r: KEY_BOW.holeR, fill: FLOOR_A });
  }

  // Door leaf: the first command is the full leaf rect (same as version 1); plank seams stay inside it.
  const leaf = doorLeafRect(room, ps.door.open);
  add('door-leaf', leaf, DOOR_LEAF);
  if (leaf.w >= 8) {
    for (const k of [1, 2]) {
      const sx = leaf.x + Math.round((leaf.w * k) / 3);
      add('door-leaf', { x: sx, y: leaf.y, w: 1, h: leaf.h }, DOOR_SEAM);
    }
  }
  return cmds;
}

function facingMarker(facing: PresentationState['facing'], px: number, py: number): Array<{ x: number; y: number }> {
  switch (facing) {
    case 'left':
      return [{ x: px - 4, y: py - 6 }, { x: px - 8, y: py - 4 }, { x: px - 4, y: py - 2 }];
    case 'up':
      return [{ x: px - 2, y: py - 8 }, { x: px + 2, y: py - 8 }, { x: px, y: py - 11 }];
    case 'down':
      return [{ x: px - 2, y: py + PLAYER_HALF }, { x: px + 2, y: py + PLAYER_HALF }, { x: px, y: py + PLAYER_HALF + 3 }];
    default:
      return [{ x: px + 4, y: py - 6 }, { x: px + 8, y: py - 4 }, { x: px + 4, y: py - 2 }];
  }
}
