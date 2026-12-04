/** Belfry recordings: one saved frame state per tick plus events. Stored locally under its own key. */
import { defaultOrigin, getBuildId, type OriginTag } from '../recording';
import { BELFRY_CASE_ID, BELFRY_REVISION, TICK_RATE, VIEWPORT } from './level';
import { initialBelfryState, stepBelfry, type BelfryEvent, type BelfryInput, type BelfryState } from './sim';

export const BELFRY_SCHEMA = 1;
/** Renderer version for this case's art. Stored so a later art change can still draw old runs as recorded. */
export const BELFRY_RENDERER = 1;
export const BELFRY_STORE_KEY = 'poltergeist.belfry.v1';
const KEEP = 12;

/** What the renderer and the analysis need from one saved tick. */
export interface BelfryFrame {
  tick: number;
  x: number;
  y: number;
  vy: number;
  facing: 'left' | 'right';
  surface: 'upper' | 'landing' | null;
  camera: { x: number; y: number };
}

export interface BelfryRecording {
  schema: number;
  caseId: string;
  revision: string;
  renderer: number;
  runId: string;
  runLabel: string;
  origin: OriginTag;
  buildId: string;
  tickRate: number;
  viewport: { width: number; height: number };
  outcome: BelfryState['outcome'];
  /** 0, or how many px lower than the case's camera this run was played and recorded (Try this camera). Each
   * frame's camera is the camera actually shown; replay never adds this again. Absent in older runs means 0. */
  cameraDrop?: number;
  ticks: BelfryFrame[];
  events: BelfryEvent[];
}

/** The saved frame: the camera stored is the one actually shown. */
export const frameOf = (s: BelfryState): BelfryFrame => ({ tick: s.tick, x: s.x, y: s.y, vy: s.vy, facing: s.facing, surface: s.surface, camera: { ...s.shown } });

/** One run: the simulation plus its recording, fed exactly once per tick. */
export class BelfryRun {
  state: BelfryState;
  private readonly ticks: BelfryFrame[];
  private readonly events: BelfryEvent[] = [];
  constructor(private readonly meta: { runId: string; runLabel: string; origin: OriginTag; cameraDrop?: number }) {
    this.state = initialBelfryState(meta.cameraDrop ?? 0);
    this.ticks = [frameOf(this.state)];
  }
  get ended(): boolean {
    return this.state.outcome !== null;
  }
  advance(input: BelfryInput): BelfryEvent[] {
    if (this.ended) return [];
    const r = stepBelfry(this.state, input);
    this.state = r.state;
    this.ticks.push(frameOf(r.state));
    this.events.push(...r.events);
    return r.events;
  }
  finish(): BelfryRecording {
    return {
      schema: BELFRY_SCHEMA,
      caseId: BELFRY_CASE_ID,
      revision: BELFRY_REVISION,
      renderer: BELFRY_RENDERER,
      runId: this.meta.runId,
      runLabel: this.meta.runLabel,
      origin: this.meta.origin,
      buildId: getBuildId(),
      tickRate: TICK_RATE,
      viewport: { ...VIEWPORT },
      outcome: this.state.outcome,
      cameraDrop: this.state.cameraDrop,
      ticks: this.ticks.slice(),
      events: this.events.slice(),
    };
  }
}

export const newRunId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');

export function originFor(search: string): OriginTag {
  return defaultOrigin(search);
}

/** Scripted fixture: hold right from tick 1 and press jump once at tick 125 (x 620, before the edge window). */
export const FIXTURE_JUMP_TICK = 125;
export function belfryFixture(): BelfryRecording {
  const run = new BelfryRun({ runId: 'fixture-belfry-early-jump', runLabel: 'Scripted: early jump', origin: 'scripted-fixture' });
  for (let t = 1; !run.ended && t < 2000; t++) run.advance({ right: true, jump: t === FIXTURE_JUMP_TICK });
  return run.finish();
}

// ---- local store (this browser only) ----

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Saved runs, newest last. Anything unreadable is ignored rather than guessed at. */
export function listBelfryRuns(): BelfryRecording[] {
  const s = storage();
  if (!s) return [];
  try {
    const v = JSON.parse(s.getItem(BELFRY_STORE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r) => r && r.caseId === BELFRY_CASE_ID && r.schema === BELFRY_SCHEMA && Array.isArray(r.ticks)) : [];
  } catch {
    return [];
  }
}

export function saveBelfryRun(rec: BelfryRecording): { ok: true } | { ok: false; message: string } {
  const s = storage();
  if (!s) return { ok: false, message: 'this browser does not allow local storage' };
  try {
    const all = [...listBelfryRuns(), rec].slice(-KEEP);
    s.setItem(BELFRY_STORE_KEY, JSON.stringify(all));
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
