import { isPlaytestMode, Recorder, type Recording, type RecorderOptions } from '../recording';
import { roomA, type RoomRevision } from '../sim/room';
import { initialState, isRunEnded, step, type SimInput, type SimState } from '../sim/step';

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;
/** Upper bound on ticks simulated for one animation frame, so a stalled tab does not burst. */
export const MAX_CATCH_UP_TICKS = 5;

/**
 * Playtest-mode time limit in simulated ticks: 3,600 ticks at 30 Hz is 2:00. The run ends when the
 * tick counter reaches this value, so the recording holds ticks 0..3600 inclusive. Only simulated
 * ticks count, so a hidden tab (no frames, or catch-up capped at MAX_CATCH_UP_TICKS) adds none.
 */
export const PLAYTEST_TICK_LIMIT = 3600;

export type Direction = 'up' | 'down' | 'left' | 'right';

const MOVE_KEYS: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

export const PICKUP_KEYS: readonly string[] = ['e', ' '];
export const END_RUN_KEYS: readonly string[] = ['Escape', 'q'];

function norm(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

/** Collects key events and turns them into one SimInput per tick. */
export class InputCollector {
  private readonly held = new Set<Direction>();
  /** Directions held by an on-screen pad button (pointer), kept apart from keys so neither cancels the other. */
  private readonly pointerHeld = new Set<Direction>();
  /** Pressed since the last tick: a tap shorter than one tick still moves for one tick. */
  private readonly latched = new Set<Direction>();
  private pickup = false;
  private endRun = false;

  /** On-screen pad: press (pointer down, or keyboard activation of the pad button). */
  pointerDown(dir: Direction): void {
    this.pointerHeld.add(dir);
    this.latched.add(dir);
  }

  /** On-screen pad: release, cancel or lost capture. */
  pointerUp(dir: Direction): void {
    this.pointerHeld.delete(dir);
  }

  /** One tick of movement in a direction (keyboard activation of a pad button). */
  tap(dir: Direction): void {
    this.latched.add(dir);
  }

  /** Returns true when the key is a game key (the caller may then prevent default). */
  keyDown(key: string): boolean {
    const k = norm(key);
    const dir = MOVE_KEYS[k];
    if (dir) {
      this.held.add(dir);
      return true;
    }
    if (PICKUP_KEYS.includes(k)) {
      this.pickup = true;
      return true;
    }
    if (END_RUN_KEYS.includes(k)) {
      this.endRun = true;
      return true;
    }
    return false;
  }

  keyUp(key: string): void {
    const dir = MOVE_KEYS[norm(key)];
    if (dir) this.held.delete(dir);
  }

  /** Request the end-run action (used by the labeled button). */
  requestEndRun(): void {
    this.endRun = true;
  }

  requestPickup(): void {
    this.pickup = true;
  }

  /** Input for the next tick. Pickup and end-run are one-shot and cleared here. */
  take(): SimInput {
    const on = (d: Direction): boolean => this.held.has(d) || this.pointerHeld.has(d) || this.latched.has(d);
    const input: SimInput = {
      up: on('up'),
      down: on('down'),
      left: on('left'),
      right: on('right'),
      pickup: this.pickup,
      endRun: this.endRun,
    };
    this.pickup = false;
    this.endRun = false;
    this.latched.clear();
    return input;
  }

  reset(): void {
    this.held.clear();
    this.pointerHeld.clear();
    this.latched.clear();
    this.pickup = false;
    this.endRun = false;
  }
}

/** First random ID from `generate` that is not in `taken`. */
export function uniqueRunId(taken: Iterable<string>, generate: () => string): string {
  const set = new Set(taken);
  for (let i = 0; i < 1000; i++) {
    const id = generate();
    if (!set.has(id)) return id;
  }
  throw new Error('could not generate a unique run ID');
}

export function randomRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
}

/** One run: simulation plus recorder, fed exactly once per tick. No DOM. */
export class GameSession {
  sim: SimState;
  private readonly recorder: Recorder;
  private readonly room: RoomRevision;
  private readonly playtest: boolean;
  private timedOut = false;

  constructor(options: RecorderOptions & { takenRunIds?: Iterable<string> } = {}) {
    this.room = options.room ?? roomA;
    this.playtest = isPlaytestMode(options.search ?? '');
    const { takenRunIds, ...rest } = options;
    const runId = rest.runId ?? uniqueRunId(takenRunIds ?? [], randomRunId);
    this.recorder = new Recorder({ ...rest, runId });
    this.sim = initialState(this.room);
    this.recorder.record(this.sim); // tick 0
  }

  /** The presentation version this run is drawn and classified with. */
  get presentationVersion(): number {
    return this.recorder.presentationVersion;
  }

  get ended(): boolean {
    return this.timedOut || isRunEnded(this.sim);
  }

  /** True when the run ended because the playtest tick limit was reached. */
  get endedByTimeLimit(): boolean {
    return this.timedOut;
  }

  /**
   * Advance one tick and record it. Does nothing once the run has ended.
   * In playtest mode the run ends when the tick counter reaches PLAYTEST_TICK_LIMIT, unless the
   * player's exit or end-run action happened at that same tick (those win).
   */
  advance(input: SimInput): void {
    if (this.ended) return;
    this.sim = step(this.sim, input, this.room);
    this.recorder.record(this.sim);
    if (this.playtest && !isRunEnded(this.sim) && this.sim.tick >= PLAYTEST_TICK_LIMIT) {
      this.timedOut = true;
      this.recorder.endByTimeLimit(this.sim);
    }
  }

  finish(): Recording {
    return this.recorder.finish();
  }
}

/** Fixed-timestep accumulator: returns how many ticks to run for an elapsed frame time. */
export function ticksDue(accumulatorMs: number, elapsedMs: number): { ticks: number; accumulatorMs: number } {
  let acc = accumulatorMs + Math.max(0, elapsedMs);
  let ticks = Math.floor(acc / TICK_MS);
  acc -= ticks * TICK_MS;
  if (ticks > MAX_CATCH_UP_TICKS) {
    ticks = MAX_CATCH_UP_TICKS;
    acc = 0;
  }
  return { ticks, accumulatorMs: acc };
}
