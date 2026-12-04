import type { Capture } from '../../src/capture/format';

export type ActionKind = 'keydown' | 'keyup' | 'pointerdown' | 'pointermove' | 'pointerup';

export interface Action {
  /** Milliseconds from the start of recording. */
  t: number;
  kind: ActionKind;
  /** Key actions only. */
  key?: string;
  /** Pointer actions only: 0..1 across the canvas, exactly as recorded. */
  x?: number;
  y?: number;
  /** Set on actions added to release a key or pointer button still held after the last input. */
  release?: true;
}

export interface SkippedInput {
  /** Index in `capture.inputs`. */
  index: number;
  t: number;
  kind: string;
  reason: string;
}

export interface ReplayPlan {
  /** Time-ordered; release actions last, at `endTime`. */
  actions: Action[];
  /** Time of the last input, or 0 when there are none. */
  lastInputTime: number;
  /** When the replay stops: `lastInputTime + settleMs`, or the capture length, never before the last action. */
  endTime: number;
  /** Inputs left out of the plan, with why. */
  skipped: SkippedInput[];
}

/** Throws a RangeError naming `settleMs` when it is negative or not a finite number. */
export function buildReplayPlan(capture: Capture, settleMs?: number): ReplayPlan;
