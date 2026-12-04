import { doorLeafRect, type RoomRevision } from '../sim/room';
import type { PresentationState } from './presentation';
import { buildSceneV2 } from './sceneV2';

/** 'key-hole' (version 2 only) marks the hole of the key bow: it is not part of the key silhouette. */
export type ObjectId = 'background' | 'exit' | 'door-space' | 'player' | 'key' | 'door-leaf' | 'key-hole';

/** A filled rectangle in viewport coordinates (may extend past the viewport; drawing clips). */
export interface RectCommand {
  kind: 'rect';
  id: ObjectId;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

export interface TextCommand {
  kind: 'text';
  text: string;
  x: number;
  y: number;
  fill: string;
  font: string;
}

/** Version 2 only: a filled circle in viewport coordinates. */
export interface CircleCommand {
  kind: 'circle';
  id: ObjectId;
  cx: number;
  cy: number;
  r: number;
  fill: string;
}

/** Version 2 only: a filled polygon in viewport coordinates. */
export interface PolygonCommand {
  kind: 'polygon';
  id: ObjectId;
  points: ReadonlyArray<{ x: number; y: number }>;
  fill: string;
}

export type DrawCommand = RectCommand | TextCommand | CircleCommand | PolygonCommand;

export const GOAL_TEXT = 'Find the brass key and leave.';

/** Half the player sprite size; the player position is the sprite centre. */
const PLAYER_HALF = 8;

/**
 * Pure: decides everything that is drawn for one presentation state, in paint order.
 * The door leaf comes after the key, so it covers the key. The HUD text comes last.
 * Live play, replay and the id-buffer classifier all consume this list.
 */
export function buildScene(ps: PresentationState, room: RoomRevision, version = 1): DrawCommand[] {
  return buildSceneForVersion(ps, room, version);
}

/**
 * SINGLE DISPATCH POINT for presentation versions. Version 2 is the illustrated foyer;
 * every other version resolves to the original (version 1) scene.
 */
function buildSceneForVersion(ps: PresentationState, room: RoomRevision, version: number): DrawCommand[] {
  switch (version) {
    case 2:
      return buildSceneV2(ps, room);
    default:
      return buildSceneV1(ps, room);
  }
}

function buildSceneV1(ps: PresentationState, room: RoomRevision): DrawCommand[] {
  const cx = ps.camera.x;
  const cy = ps.camera.y;
  const rect = (id: ObjectId, r: { x: number; y: number; w: number; h: number }, fill: string): RectCommand => ({
    kind: 'rect',
    id,
    x: r.x - cx,
    y: r.y - cy,
    w: r.w,
    h: r.h,
    fill,
  });

  const cmds: DrawCommand[] = [
    { kind: 'rect', id: 'background', x: 0, y: 0, w: room.viewport.width, h: room.viewport.height, fill: '#1b1b2a' },
    rect('exit', room.exit, '#2e7d4f'),
    rect('door-space', room.doorSpace, '#2a2a40'),
    rect(
      'player',
      { x: ps.position.x - PLAYER_HALF, y: ps.position.y - PLAYER_HALF, w: PLAYER_HALF * 2, h: PLAYER_HALF * 2 },
      '#e8e8f0',
    ),
  ];
  if (!ps.keyCollected) cmds.push(rect('key', room.key, '#d4a017'));
  cmds.push(rect('door-leaf', doorLeafRect(room, ps.door.open), '#8b5a2b'));
  cmds.push(
    { kind: 'text', text: GOAL_TEXT, x: 12, y: 24, fill: '#ffffff', font: '16px sans-serif' },
    { kind: 'text', text: `Tick ${ps.tick}`, x: 12, y: 46, fill: '#ffffff', font: '16px sans-serif' },
  );
  return cmds;
}

/** Execute the draw commands of buildScene on a canvas. */
export function drawFrame(ctx: CanvasRenderingContext2D, ps: PresentationState, room: RoomRevision, version = 1): void {
  ctx.clearRect(0, 0, room.viewport.width, room.viewport.height);
  for (const c of buildScene(ps, room, version)) {
    ctx.fillStyle = c.fill;
    if (c.kind === 'rect') {
      ctx.fillRect(c.x, c.y, c.w, c.h);
    } else if (c.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (c.kind === 'polygon') {
      ctx.beginPath();
      c.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.font = c.font;
      ctx.fillText(c.text, c.x, c.y);
    }
  }
}
