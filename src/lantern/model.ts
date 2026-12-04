/** World geometry and fixed-tick rules for The Midnight Archive. All coordinates use world pixels. */
export interface Point { x: number; y: number }
export interface Frame extends Point { tick: number; aim: number }
export type Mount = 'original' | 'remounted';
export type Layout = Mount | 'paired';
export type Status = 'readable' | 'partial' | 'blocked' | 'outside-beam' | 'dormant';
export type Sign = 'moth' | 'raven';
export interface Input { dx: number; dy: number; turn?: number; aim?: number }

export const W = 800;
export const H = 480;
export const HZ = 30;
/** Reach in pixels and half-angle in radians. Zero aim points right; positive angles turn clockwise. */
export const RADIUS = 410;
export const ANGLE = 0.54;
export const PLAYER_RADIUS = 10;
export const WARD_RADIUS = 17;
export const NEAR_DOOR_RADIUS = 38;
export const WALK_SPEED = 2.6;
const TURN_SPEED = Math.PI / 42;
/** Limits for the centre of the player, including the player's clearance from the walls. */
export const WALK_BOUNDS = { left: 52, right: 748, top: 76, bottom: 421 } as const;
export const PILLARS: readonly (Point & { r: number })[] = [
  { x: 138, y: 191, r: 20 },
  { x: 382, y: 191, r: 23 },
  { x: 626, y: 191, r: 20 },
];
export const DOORS: readonly (Point & { sign: Sign })[] = [
  { x: 748, y: 168, sign: 'moth' },
  { x: 748, y: 323, sign: 'raven' },
];
const WARDS = { original: { x: 400, y: 64 }, remounted: { x: 528, y: 64 } } as const;
export const ward = (mount: Mount): Point => WARDS[mount];
const LAYOUT_MOUNTS: Record<Layout, readonly Mount[]> = {
  original: ['original'],
  remounted: ['remounted'],
  paired: ['original', 'remounted'],
};
export const mounts = (layout: Layout): readonly Mount[] => LAYOUT_MOUNTS[layout];

/** The two wingtips, lobes, antennae and body used when describing the lit moth silhouette. */
export const SPOT_OFFSETS: readonly Point[] = [
  { x: -17, y: -7 }, { x: -10, y: -10 }, { x: -8, y: 2 }, { x: -11, y: 8 },
  { x: -4, y: -12 }, { x: 0, y: 0 }, { x: 0, y: 10 }, { x: 4, y: -12 },
  { x: 11, y: 8 }, { x: 8, y: 2 }, { x: 10, y: -10 }, { x: 17, y: -7 },
];

export const PULSE_PERIOD = 5 * HZ;
export const PULSE_START = 12;
export const PULSE_LENGTH = 3 * HZ;
export function inkActive(tick: number): boolean {
  const phase = tick % PULSE_PERIOD;
  return phase >= PULSE_START && phase < PULSE_START + PULSE_LENGTH;
}

const coneCos = Math.cos(ANGLE);
function inCone(frame: Frame, point: Point): boolean {
  const dx = point.x - frame.x;
  const dy = point.y - frame.y;
  const length = Math.hypot(dx, dy);
  return length <= RADIUS && dx * Math.cos(frame.aim) + dy * Math.sin(frame.aim) >= length * coneCos;
}

/** Distance to the nearest point of the finite player-to-light-sample segment, not its infinite line. */
function blocked(frame: Point, point: Point): boolean {
  const dx = point.x - frame.x;
  const dy = point.y - frame.y;
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return false;
  return PILLARS.some((pillar) => {
    const t = Math.max(0, Math.min(1, ((pillar.x - frame.x) * dx + (pillar.y - frame.y) * dy) / length2));
    const px = frame.x + t * dx - pillar.x;
    const py = frame.y + t * dy - pillar.y;
    return px * px + py * py <= pillar.r * pillar.r;
  });
}

/** The flashlight illuminates scenery even between ink pulses. */
export function pointLit(frame: Frame, point: Point): boolean {
  return inCone(frame, point) && !blocked(frame, point);
}

/**
 * What the flashlight showed of the ward at `mount` on one recorded frame.
 * Reads the frame only: a level edit (another mount) can change the result,
 * but never the recorded movement, aim or tick it is computed from.
 */
export function visibilityAtMount(frame: Readonly<Frame>, mount: Mount): Status {
  if (!inkActive(frame.tick)) return 'dormant';
  const center = ward(mount);
  let within = 0;
  let lit = 0;
  for (const offset of SPOT_OFFSETS) {
    const point = { x: center.x + offset.x, y: center.y + offset.y };
    if (!inCone(frame, point)) continue;
    within++;
    if (!blocked(frame, point)) lit++;
  }
  if (lit === SPOT_OFFSETS.length) return 'readable';
  if (lit > 0) return 'partial';
  return within > 0 ? 'blocked' : 'outside-beam';
}

const clarity: Record<Status, number> = { dormant: 0, 'outside-beam': 1, blocked: 2, partial: 3, readable: 4 };

/** A clear clue requires one whole moth. Visible pieces of two copies do not add up. */
export function visibility(frame: Readonly<Frame>, layout: Layout): Status {
  if (layout !== 'paired') return visibilityAtMount(frame, layout);
  const original = visibilityAtMount(frame, 'original');
  if (original === 'readable' || original === 'dormant') return original;
  const east = visibilityAtMount(frame, 'remounted');
  return clarity[east] > clarity[original] ? east : original;
}

export function initial(): Frame {
  return { tick: 0, x: 230, y: 336, aim: Math.atan2(64 - 336, 464 - 230) };
}

function canStand(x: number, y: number): boolean {
  return PILLARS.every((p) => (x - p.x) ** 2 + (y - p.y) ** 2 >= (p.r + PLAYER_RADIUS) ** 2);
}

/** One 30 Hz step. Aim is independent of travel; a pointer bearing overrides keyboard rotation. */
export function advance(frame: Frame, input: Input): Frame {
  const length = Math.max(1, Math.hypot(input.dx, input.dy));
  const nx = Math.max(WALK_BOUNDS.left, Math.min(WALK_BOUNDS.right, frame.x + WALK_SPEED * input.dx / length));
  const ny = Math.max(WALK_BOUNDS.top, Math.min(WALK_BOUNDS.bottom, frame.y + WALK_SPEED * input.dy / length));
  const x = canStand(nx, frame.y) ? nx : frame.x;
  const y = canStand(x, ny) ? ny : frame.y;
  const angle = input.aim ?? frame.aim + Math.max(-1, Math.min(1, input.turn ?? 0)) * TURN_SPEED;
  return { tick: frame.tick + 1, x, y, aim: Math.atan2(Math.sin(angle), Math.cos(angle)) };
}

export function nearDoor(frame: Frame): Sign | null {
  return DOORS.find((d) => Math.hypot(frame.x - d.x, frame.y - d.y) <= NEAR_DOOR_RADIUS)?.sign ?? null;
}

/** A scripted walk from the entry to the raven door. Both mounts use precisely these frames.
 * Follow a bearing between the wall bays during the pulse, then turn smoothly toward the nearer door. */
export function scripted(): Frame[] {
  let f = initial();
  const frames = [f];
  while (nearDoor(f) === null) {
    const aim = f.tick < PULSE_START + PULSE_LENGTH
      ? Math.atan2(64 - f.y, 464 - (f.x + WALK_SPEED))
      : Math.min(0, f.aim + TURN_SPEED);
    f = advance(f, { dx: 1, dy: 0, aim });
    frames.push(f);
  }
  return frames;
}
