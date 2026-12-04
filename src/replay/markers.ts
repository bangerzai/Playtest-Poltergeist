import type { Recording } from '../recording/types';

/** Ticks t > 0 where the door state differs from tick t-1 (Req 5.7). */
export function doorChangeTicks(recording: Pick<Recording, 'ticks'>): number[] {
  const out: number[] = [];
  const t = recording.ticks;
  for (let i = 1; i < t.length; i++) {
    if (t[i].door.open !== t[i - 1].door.open) out.push(i);
  }
  return out;
}

export interface KeyCoveredTransition {
  /** Last saved tick where the key was fully or partly drawn. */
  before: number;
  /** The next saved tick, where the key was fully covered. */
  after: number;
  beforeState: 'fully drawn' | 'partly drawn';
}

/**
 * The first adjacent pair of saved ticks in one recording where the uncollected key goes from fully or partly drawn
 * to fully covered. Built on keyDrawingChangeTicks. "Outside the viewport" and collected (null) states never count,
 * so an offscreen or collected key is never reported as covered. Null when there is no such pair.
 */
export function firstKeyCoveredTransition(recording: Pick<Recording, 'ticks'>): KeyCoveredTransition | null {
  const t = recording.ticks;
  for (const i of keyDrawingChangeTicks(recording)) {
    const a = t[i - 1];
    const b = t[i];
    if (!a || !b || a.keyCollected || b.keyCollected) continue;
    if (b.keyDrawingState !== 'fully covered') continue;
    if (a.keyDrawingState === 'fully drawn' || a.keyDrawingState === 'partly drawn') {
      return { before: i - 1, after: i, beforeState: a.keyDrawingState };
    }
  }
  return null;
}

export interface MovementSummary {
  /** Ticks t > 0 whose saved position differs from tick t-1. */
  movedTicks: number;
  /** First such tick, or null when the position never changed. */
  firstTick: number | null;
  /** Sum of the straight-line steps between consecutive saved positions, in world pixels. */
  distance: number;
  /** Saved position at tick 0. */
  start: { x: number; y: number } | null;
}

/** Movement read from consecutive saved positions only. One pass; callers cache it per recording. */
export function movementSummary(recording: Pick<Recording, 'ticks'>): MovementSummary {
  const t = recording.ticks;
  let movedTicks = 0;
  let firstTick: number | null = null;
  let distance = 0;
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1]?.position;
    const b = t[i]?.position;
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue;
    movedTicks += 1;
    if (firstTick === null) firstTick = i;
    distance += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const p = t[0]?.position;
  return { movedTicks, firstTick, distance: Math.round(distance), start: p ? { x: p.x, y: p.y } : null };
}

/** Ticks t > 0 where the key drawing state (including becoming null on pickup) changes. */
export function keyDrawingChangeTicks(recording: Pick<Recording, 'ticks'>): number[] {
  const out: number[] = [];
  const t = recording.ticks;
  for (let i = 1; i < t.length; i++) {
    if (t[i].keyDrawingState !== t[i - 1].keyDrawingState) out.push(i);
  }
  return out;
}
