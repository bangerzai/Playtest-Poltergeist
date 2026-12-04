import type { Recording } from '../recording/types';
import { checkAvailability } from './availability';
import {
  initialViewerState,
  pause,
  play,
  seek,
  stepBack,
  stepForward,
  type ViewerState,
} from './viewerState';

export type Compatibility = { ok: true } | { ok: false; message: string };

export function ghostLabel(i: number): string {
  return `Ghost ${i + 1}`;
}

/**
 * Whether `candidate` can be compared with `base` (the run already open, shown as Ghost 1).
 * Differing revisions are reported first. A recording whose revision is missing from this
 * build, or whose ticks have a gap, is never comparable.
 */
export function compatibility(base: Recording, candidate: Recording): Compatibility {
  if (base.roomRevision !== candidate.roomRevision) {
    return {
      ok: false,
      message: `I need a match for ${ghostLabel(0)}. Pick revision ${base.roomRevision}. This run is revision ${candidate.roomRevision}.`,
    };
  }
  for (const rec of [base, candidate]) {
    const a = checkAvailability(rec);
    if (!a.available) return { ok: false, message: a.message };
  }
  return { ok: true };
}

export interface GhostSlot {
  recording: Recording;
  viewer: ViewerState;
  /** True once lockstep playback held this ghost at its final tick. */
  ended: boolean;
}

export interface ComparisonState {
  /** One slot is a single run. */
  slots: GhostSlot[];
  selected: 0 | 1;
  /** True while lockstep playback is running. */
  playing: boolean;
}

function finalTickOf(rec: Recording): number {
  return Math.max(rec.ticks.length - 1, 0);
}

function makeSlot(rec: Recording): GhostSlot {
  return { recording: rec, viewer: initialViewerState(finalTickOf(rec)), ended: false };
}

export function createComparison(rec1: Recording, rec2?: Recording): ComparisonState {
  return {
    slots: rec2 ? [makeSlot(rec1), makeSlot(rec2)] : [makeSlot(rec1)],
    selected: 0,
    playing: false,
  };
}

export function selectGhost(c: ComparisonState, i: number): ComparisonState {
  if ((i !== 0 && i !== 1) || i >= c.slots.length || i === c.selected) return c;
  return { ...c, selected: i };
}

function updateSelected(c: ComparisonState, f: (v: ViewerState) => ViewerState): ComparisonState {
  const slots = c.slots.map((s, i) => {
    if (i !== c.selected) return s;
    const viewer = f(s.viewer);
    return { ...s, viewer, ended: s.ended && viewer.tick >= viewer.finalTick };
  });
  return { ...c, slots };
}

export const stepSelectedForward = (c: ComparisonState): ComparisonState => updateSelected(c, stepForward);
export const stepSelectedBack = (c: ComparisonState): ComparisonState => updateSelected(c, stepBack);
export const seekSelected = (c: ComparisonState, target: unknown): ComparisonState =>
  updateSelected(c, (v) => seek(v, target));

/** Per-ghost play/pause: toggles only the selected ghost's own playing flag. */
export const playSelected = (c: ComparisonState): ComparisonState => updateSelected(c, play);
export const pauseSelected = (c: ComparisonState): ComparisonState => updateSelected(c, pause);

/** Start lockstep playback for every ghost. */
export function playBoth(c: ComparisonState): ComparisonState {
  return { ...c, playing: true, slots: c.slots.map((s) => ({ ...s, viewer: play(s.viewer) })) };
}

export function pauseBoth(c: ComparisonState): ComparisonState {
  return { ...c, playing: false, slots: c.slots.map((s) => ({ ...s, viewer: pause(s.viewer) })) };
}

/**
 * One lockstep timer firing. Every ghost below its final tick advances one tick. A ghost at
 * its final tick holds and is marked ended. Playback stops once every ghost is final.
 * No-op while not playing.
 */
export function advanceBoth(c: ComparisonState): ComparisonState {
  if (!c.playing) return c;
  const slots = c.slots.map((s) => {
    const v = s.viewer;
    const tick = Math.min(v.tick + 1, v.finalTick);
    const atFinal = tick >= v.finalTick;
    return { ...s, viewer: { ...v, tick, error: null, playing: !atFinal }, ended: atFinal };
  });
  const allFinal = slots.every((s) => s.viewer.tick >= s.viewer.finalTick);
  return { ...c, slots, playing: !allFinal };
}
