import { distanceToRect, pointInRect, roomA, type Point, type RoomRevision } from './room';

export type Facing = 'up' | 'down' | 'left' | 'right';

export interface SimInput {
  up?: boolean;
  down?: boolean;
  left?: boolean;
  right?: boolean;
  /** Pickup action activated this tick. */
  pickup?: boolean;
  /** End-run action activated this tick. */
  endRun?: boolean;
}

export interface SimState {
  tick: number;
  position: Point;
  facing: Facing;
  /** Door swing step: 0 = closed ... doorSwingTicks = open. */
  door: number;
  keyCollected: boolean;
  /** Tick at which the key was collected, or null. */
  keyCollectedTick: number | null;
  /** Tick at which the exit was reached with the key, or null. */
  exitReachedTick: number | null;
  /** Tick at which the run ended early through the end-run action, or null. */
  endedTick: number | null;
  /** True once the door space has been entered; the door then swings to open and stays open. */
  doorTriggered: boolean;
}

export function initialState(room: RoomRevision = roomA): SimState {
  return {
    tick: 0,
    position: { ...room.startPosition },
    facing: 'right',
    door: 0,
    keyCollected: false,
    keyCollectedTick: null,
    exitReachedTick: null,
    endedTick: null,
    doorTriggered: false,
  };
}

export function isRunEnded(s: SimState): boolean {
  return s.exitReachedTick !== null || s.endedTick !== null;
}

const DIRECTIONS: ReadonlyArray<{ key: Facing; dx: number; dy: number }> = [
  { key: 'up', dx: 0, dy: -1 },
  { key: 'down', dx: 0, dy: 1 },
  { key: 'left', dx: -1, dy: 0 },
  { key: 'right', dx: 1, dy: 0 },
];

function blocked(p: Point, door: number, hasKey: boolean, room: RoomRevision): boolean {
  if (p.x < 0 || p.y < 0 || p.x >= room.world.width || p.y >= room.world.height) return true;
  // The closed leaf is a wall. Once it starts swinging it no longer blocks.
  if (door === 0 && pointInRect(p, room.doorLeafClosed)) return true;
  // The exit is not enterable without the key.
  if (!hasKey && pointInRect(p, room.exit)) return true;
  return false;
}

/**
 * Advance the simulation by one 30 Hz tick. Pure: returns a new state.
 * Order within a tick: movement, door trigger and swing, pickup, exit, end-run.
 * Once the run has ended the state is returned unchanged.
 */
export function step(state: SimState, input: SimInput, room: RoomRevision = roomA): SimState {
  if (isRunEnded(state)) return state;

  const tick = state.tick + 1;
  let position = state.position;
  let facing = state.facing;

  // One direction per tick, first held key in the order up, down, left, right.
  const dir = DIRECTIONS.find((d) => input[d.key]);
  if (dir) {
    facing = dir.key;
    const next = { x: position.x + dir.dx * room.step, y: position.y + dir.dy * room.step };
    if (!blocked(next, state.door, state.keyCollected, room)) position = next;
  }

  let doorTriggered = state.doorTriggered || pointInRect(position, room.doorSpace);
  let door = state.door;
  if (doorTriggered && door < room.doorSwingTicks) door += 1;
  doorTriggered = doorTriggered || door > 0;

  let keyCollected = state.keyCollected;
  let keyCollectedTick = state.keyCollectedTick;
  if (!keyCollected && input.pickup && distanceToRect(position, room.key) <= room.step) {
    keyCollected = true;
    keyCollectedTick = tick;
  }

  let exitReachedTick: number | null = null;
  if (keyCollected && pointInRect(position, room.exit)) exitReachedTick = tick;

  const endedTick = exitReachedTick === null && input.endRun ? tick : null;

  return {
    tick,
    position,
    facing,
    door,
    keyCollected,
    keyCollectedTick,
    exitReachedTick,
    endedTick,
    doorTriggered,
  };
}
