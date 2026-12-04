import { classifyKey } from '../render/classify';
import { toPresentationState } from '../render/presentation';
import { CURRENT_PRESENTATION_VERSION, ORIGINAL_PRESENTATION_VERSION } from '../render/version';
import { roomA, type RoomRevision } from '../sim/room';
import type { SimState } from '../sim/step';
import { getBuildId } from './build';
import { isJudgeMode, isPlaytestMode, isReviewerMode } from './mode';
import type { EventName, OriginTag, Recording, SemanticEvent } from './types';

export interface RecorderOptions {
  /** Explicit override (for example `scripted-fixture`). Otherwise derived from `search`. */
  origin?: OriginTag;
  /** The page's `location.search`. Reviewer mode gives `developer`, anything else `human`. */
  search?: string;
  room?: RoomRevision;
  buildId?: string;
  /** 1-based number for the anonymous label "Run N". Defaults to 1. */
  runNumber?: number;
  /** Override for tests. Defaults to a random UUID. */
  runId?: string;
  /**
   * Presentation version recorded and used to classify the key. Defaults to the current version (2).
   * Pass 1 to record version 1 explicitly, or null for a legacy recording with the field absent (version 1).
   */
  presentationVersion?: number | null;
}

/** Origin tag implied by the URL. Scripted fixtures must be requested explicitly. */
export function defaultOrigin(search = ''): OriginTag {
  // isJudgeMode already excludes playtest.
  return (isReviewerMode(search) && !isPlaytestMode(search)) || isJudgeMode(search) ? 'developer' : 'human';
}

function newRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Records one run. Call `record(sim)` once per tick, starting with tick 0, then `finish()`.
 * Stores no personal data: the label is "Run N" and the run ID is random.
 */
export class Recorder {
  private readonly room: RoomRevision;
  private readonly declaredVersion: number | null;
  private readonly meta: Pick<Recording, 'origin' | 'runId' | 'runLabel' | 'buildId'>;
  private readonly ticks: Recording['ticks'] = [];
  private readonly events: SemanticEvent[] = [];
  private keyEventDone = false;
  private exitEventDone = false;
  private endEventDone = false;

  constructor(options: RecorderOptions = {}) {
    this.room = options.room ?? roomA;
    this.declaredVersion = options.presentationVersion === undefined ? CURRENT_PRESENTATION_VERSION : options.presentationVersion;
    this.meta = {
      origin: options.origin ?? defaultOrigin(options.search),
      runId: options.runId ?? newRunId(),
      runLabel: `Run ${options.runNumber ?? 1}`,
      buildId: options.buildId ?? getBuildId(),
    };
  }

  /** The version used to draw and classify this run (absent counts as 1). */
  get presentationVersion(): number {
    return this.declaredVersion ?? ORIGINAL_PRESENTATION_VERSION;
  }

  /** Save the presentation state for the next tick and any events that happened at it. */
  record(sim: SimState): void {
    if (sim.tick !== this.ticks.length) {
      throw new Error(`Recorder expected Tick ${this.ticks.length} but received Tick ${sim.tick}`);
    }
    // The key drawing state comes from the drawn frame while the key is uncollected.
    const draft = toPresentationState(sim, this.room, null);
    const keyDrawingState = sim.keyCollected ? null : classifyKey(draft, this.room, this.presentationVersion);
    this.ticks.push(toPresentationState(sim, this.room, keyDrawingState));

    if (sim.tick === 0) this.emit('room_entered', 0);
    if (!this.keyEventDone && sim.keyCollectedTick !== null) {
      this.keyEventDone = true;
      this.emit('key_collected', sim.keyCollectedTick);
    }
    if (!this.exitEventDone && sim.exitReachedTick !== null) {
      this.exitEventDone = true;
      this.emit('exit_reached', sim.exitReachedTick);
    }
    if (!this.endEventDone && sim.endedTick !== null) {
      this.endEventDone = true;
      this.emit('run_ended', sim.endedTick);
    }
  }

  /**
   * End the run at the time limit: `time_limit_reached`, then `run_ended` at the same tick with the next seq.
   * Call after `record(sim)` for the final tick. Does nothing if the run already ended by exit or early end.
   */
  endByTimeLimit(sim: SimState): void {
    if (sim.tick !== this.ticks.length - 1) {
      throw new Error(`Recorder expected the final Tick ${this.ticks.length - 1} but received Tick ${sim.tick}`);
    }
    if (this.endEventDone || this.exitEventDone) return;
    this.endEventDone = true;
    this.emit('time_limit_reached', sim.tick);
    this.emit('run_ended', sim.tick);
  }

  private emit(name: EventName, tick: number): void {
    const seq = this.events.filter((e) => e.tick === tick).length;
    this.events.push({ name, tick, seq });
  }

  /** The finished recording. Safe to call more than once. */
  finish(): Recording {
    const rec: Recording = {
      schemaVersion: 1,
      roomRevision: this.room.id,
      runId: this.meta.runId,
      runLabel: this.meta.runLabel,
      origin: this.meta.origin,
      tickRate: 30,
      viewport: { ...this.room.viewport },
      ticks: this.ticks.map((t) => ({
        ...t,
        position: { ...t.position },
        camera: { ...t.camera },
        door: { ...t.door },
      })),
      events: this.events.map((e) => ({ ...e })),
    };
    if (this.meta.buildId !== undefined) rec.buildId = this.meta.buildId;
    if (this.declaredVersion !== null) rec.presentationVersion = this.declaredVersion;
    return rec;
  }
}
