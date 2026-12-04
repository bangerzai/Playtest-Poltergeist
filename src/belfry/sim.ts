/** The Belfry Drop simulation: pure, deterministic, one call per 30 Hz tick. Live play, the recorder and the
 * scripted fixture all use this same step. */
import {
  CAMERA_FALL_MARGIN,
  CAMERA_GROUND_OFFSET,
  FALL_OUT_Y,
  GRAVITY,
  JUMP_SPEED,
  LANDING,
  MAX_FALL,
  MAX_TICKS,
  PLAYER,
  RUN_SPEED,
  SETTLE_TICKS,
  SOLIDS,
  START,
  UPPER_FLOOR,
  VIEWPORT,
  WORLD,
  type Box,
} from './level';

export interface BelfryInput {
  left?: boolean;
  right?: boolean;
  /** Jump pressed this tick (one-shot). */
  jump?: boolean;
  endRun?: boolean;
}

export type Surface = 'upper' | 'landing' | null;
export type BelfryEventName = 'takeoff' | 'landed' | 'missed' | 'run_ended' | 'time_limit';

export interface BelfryEvent {
  name: BelfryEventName;
  tick: number;
  /** takeoff only: whether it was a jump or a walk off the edge. */
  kind?: 'jump' | 'walk-off';
}

export interface BelfryState {
  tick: number;
  x: number;
  y: number;
  vy: number;
  facing: 'left' | 'right';
  surface: Surface;
  /** Camera the case's framing rules produce (the recorded camera). */
  camera: { x: number; y: number };
  /** Camera actually shown: the rule camera, or the same camera cameraDrop px lower (Try this camera). */
  shown: { x: number; y: number };
  /** Fixed for a run: 0 for the case's camera, PROPOSED_CAMERA_DROP when playing the proposed camera. */
  cameraDrop: number;
  landedTick: number | null;
  outcome: 'landed' | 'missed' | 'ended' | 'time-limit' | null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

function overlaps(x: number, y: number, b: Box): boolean {
  return x + PLAYER.halfWidth > b.x && x - PLAYER.halfWidth < b.x + b.w && y > b.y && y - PLAYER.height < b.y + b.h;
}

/** Recorded camera. Grounded: frame the floor with the feet CAMERA_GROUND_OFFSET px down (eased 8 px/tick).
 * Airborne: hold, unless the feet pass CAMERA_FALL_MARGIN into the frame (then follow down) or rise near the top. */
function camera(prev: { x: number; y: number }, x: number, y: number, grounded: boolean, snap: boolean): { x: number; y: number } {
  const cx = clamp(Math.round(x - VIEWPORT.width / 2), 0, WORLD.width - VIEWPORT.width);
  const maxY = WORLD.height - VIEWPORT.height;
  let cy = prev.y;
  if (grounded) {
    const target = clamp(Math.round(y - CAMERA_GROUND_OFFSET), 0, maxY);
    cy = snap ? target : cy + clamp(target - cy, -8, 8);
  } else if (y > cy + CAMERA_FALL_MARGIN) {
    cy = Math.min(Math.round(y - CAMERA_FALL_MARGIN), maxY);
  } else if (y - PLAYER.height < cy + 40) {
    cy = Math.max(Math.round(y - PLAYER.height - 40), 0);
  }
  return { x: cx, y: cy };
}

const shownCamera = (c: { x: number; y: number }, drop: number): { x: number; y: number } => ({
  x: c.x,
  y: Math.min(c.y + drop, WORLD.height - VIEWPORT.height),
});

export function initialBelfryState(cameraDrop = 0): BelfryState {
  const s: BelfryState = { tick: 0, x: START.x, y: START.y, vy: 0, facing: 'right', surface: 'upper', camera: { x: 0, y: 0 }, shown: { x: 0, y: 0 }, cameraDrop, landedTick: null, outcome: null };
  s.camera = camera(s.camera, s.x, s.y, true, true);
  s.shown = shownCamera(s.camera, cameraDrop);
  return s;
}

export function belfryEnded(s: BelfryState): boolean {
  return s.outcome !== null;
}

/** Advance one tick. Returns the new state and the events of that tick, in order. */
export function stepBelfry(s: BelfryState, input: BelfryInput): { state: BelfryState; events: BelfryEvent[] } {
  if (belfryEnded(s)) return { state: s, events: [] };
  const tick = s.tick + 1;
  const events: BelfryEvent[] = [];
  let { x, y, vy, facing, surface } = s;
  let landedTick = s.landedTick;
  const grounded = surface !== null;

  // Horizontal.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (landedTick === null && dir !== 0) {
    facing = dir > 0 ? 'right' : 'left';
    let nx = x + dir * RUN_SPEED;
    for (const b of SOLIDS) {
      if (overlaps(nx, y, b)) nx = dir > 0 ? b.x - PLAYER.halfWidth : b.x + b.w + PLAYER.halfWidth;
    }
    x = clamp(nx, PLAYER.halfWidth, WORLD.width - PLAYER.halfWidth);
  }

  // Jump, gravity, vertical collision against solid tops.
  if (grounded && input.jump && landedTick === null) {
    vy = -JUMP_SPEED;
    surface = null;
    events.push({ name: 'takeoff', tick, kind: 'jump' });
  } else if (grounded) {
    // Still supported? Walking off an edge starts a fall.
    const under = SOLIDS.find((b) => b.y === y && x + PLAYER.halfWidth > b.x && x - PLAYER.halfWidth < b.x + b.w);
    if (!under) {
      surface = null;
      events.push({ name: 'takeoff', tick, kind: 'walk-off' });
    }
  }
  if (surface === null) {
    vy = Math.min(vy + GRAVITY, MAX_FALL);
    let ny = y + vy;
    if (vy > 0) {
      for (const b of SOLIDS) {
        const across = x + PLAYER.halfWidth > b.x && x - PLAYER.halfWidth < b.x + b.w;
        if (across && y <= b.y && ny >= b.y) {
          ny = b.y;
          vy = 0;
          surface = b === LANDING ? 'landing' : b === UPPER_FLOOR ? 'upper' : 'upper';
        }
      }
    }
    y = ny;
    if (surface === 'landing' && landedTick === null) {
      landedTick = tick;
      events.push({ name: 'landed', tick });
    }
  }

  const cam = camera(s.camera, x, y, surface !== null, false);
  let outcome: BelfryState['outcome'] = null;
  if (y - PLAYER.height > FALL_OUT_Y) {
    outcome = 'missed';
    events.push({ name: 'missed', tick });
  } else if (landedTick !== null && tick - landedTick >= SETTLE_TICKS) {
    outcome = 'landed';
  } else if (input.endRun) {
    outcome = 'ended';
    events.push({ name: 'run_ended', tick });
  } else if (tick >= MAX_TICKS) {
    outcome = 'time-limit';
    events.push({ name: 'time_limit', tick });
  }
  return { state: { tick, x, y, vy, facing, surface, camera: cam, shown: shownCamera(cam, s.cameraDrop), cameraDrop: s.cameraDrop, landedTick, outcome }, events };
}
