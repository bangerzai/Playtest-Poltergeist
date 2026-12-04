// Room revision A: static geometry. Integer world coordinates, y grows downward.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface RoomRevision {
  id: string;
  viewport: { width: number; height: number };
  world: { width: number; height: number };
  key: Rect;
  doorLeafClosed: Rect;
  doorLeafOpen: Rect;
  doorSpace: Rect;
  exit: Rect;
  vantagePoint: Point;
  startPosition: Point;
  /** Player movement per tick, in world pixels. */
  step: number;
  /** Ticks for the door leaf to swing from closed to open. */
  doorSwingTicks: number;
}

export const roomA: RoomRevision = {
  id: 'A',
  viewport: { width: 640, height: 360 },
  world: { width: 1280, height: 360 },
  key: { x: 440, y: 250, w: 24, h: 24 },
  doorLeafClosed: { x: 600, y: 100, w: 16, h: 260 },
  doorLeafOpen: { x: 436, y: 240, w: 48, h: 120 },
  doorSpace: { x: 560, y: 280, w: 80, h: 80 },
  exit: { x: 1220, y: 280, w: 40, h: 80 },
  vantagePoint: { x: 200, y: 300 },
  startPosition: { x: 200, y: 300 },
  step: 4,
  doorSwingTicks: 10,
};

/** Revisions this build can play, keyed by id. */
export const roomRevisions: Readonly<Record<string, RoomRevision>> = { A: roomA };

/** Door leaf rectangle for a swing step (0 = closed ... doorSwingTicks = open), linear interpolation. */
export function doorLeafRect(room: RoomRevision, open: number): Rect {
  const t = Math.min(Math.max(open, 0), room.doorSwingTicks) / room.doorSwingTicks;
  const a = room.doorLeafClosed;
  const b = room.doorLeafOpen;
  const lerp = (p: number, q: number): number => Math.round(p + (q - p) * t);
  return { x: lerp(a.x, b.x), y: lerp(a.y, b.y), w: lerp(a.w, b.w), h: lerp(a.h, b.h) };
}

/** Camera x for a player x: a 640-wide window clamped to the world. */
export function cameraX(room: RoomRevision, playerX: number): number {
  const max = room.world.width - room.viewport.width;
  return Math.min(Math.max(playerX - room.viewport.width / 2, 0), max);
}

export function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
}

/** Euclidean distance from a point to the nearest point of a rectangle (0 inside). */
export function distanceToRect(p: Point, r: Rect): number {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.h));
  return Math.hypot(dx, dy);
}
