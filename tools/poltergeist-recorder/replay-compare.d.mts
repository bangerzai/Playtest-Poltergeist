import type { Capture } from '../../src/capture/format';

/** A mark by label and occurrence: 1 for the first mark with that label, 2 for the second. */
export interface MarkRef { label: string; occurrence: number }
/** A mark ref with its time in the capture that has it. */
export interface TimedMarkRef extends MarkRef { t: number }

export interface MarkDiff {
  ref: MarkRef;
  originalT: number;
  /** Null when the replay has no mark with this label and occurrence. */
  replayT: number | null;
  /** replayT minus originalT, in milliseconds; null when the replay lacks the mark. */
  deltaMs: number | null;
}

export interface TrackMarkDiff {
  ref: MarkRef;
  /** Distance between rectangle origins in the original's world unit (world tracks only). */
  worldDistance: number | null;
  /** Larger of dx / view width and dy / view height; the view is the original's camera (world) or the canvas (screen). */
  viewShare: number | null;
  /** Set when the track is reported at this mark in one capture only. */
  onlyIn: 'original' | 'replay' | null;
  /** Set when neither capture reports the track at this mark. */
  absentInBoth?: true;
}

export interface TrackDiff {
  name: string;
  space: 'world' | 'screen';
  unit: string;
  perMark: TrackMarkDiff[];
  largest: { ref: MarkRef; worldDistance: number | null; viewShare: number | null } | null;
  /** Counts toward the verdict. */
  judged: boolean;
  /** "screen track" | "no camera reported" | a reason the spaces could not be compared. */
  excludedReason?: string;
}

export interface InputRef { index: number; t: number; kind: string; key?: string }

export interface InputDiff {
  pairedByKind: Record<'keydown' | 'keyup' | 'pointerdown' | 'pointerup', { paired: number; inOriginal: number }>;
  unmatchedOriginal: InputRef[];
  extraReplay: InputRef[];
  largestTimeDeltaMs: number;
  /** The original input where the largest time difference occurred. */
  largestTimeDeltaAt: InputRef | null;
  largestPointerViewShare: number;
  /** The original input where the largest pointer position difference occurred. */
  largestPointerViewShareAt: InputRef | null;
  pointerMoveCounts: { original: number; replay: number };
}

export type Part = 'followed closely' | 'followed with drift' | 'did not follow';

export interface Thresholds {
  markCloselyMs: 50; markDriftMs: 250;
  positionCloselyShare: 0.02; positionDriftShare: 0.10;
  inputCloselyMs: 25; inputDriftMs: 100;
  inputCloselyShare: 0.01; inputDriftShare: 0.05;
}

export interface Comparison {
  verdict: Part;
  /** Overall plain sentence; starts with the verdict and names the numbers that decided it. */
  line: string;
  marks: {
    shared: MarkDiff[];
    onlyOriginal: TimedMarkRef[];
    onlyReplay: TimedMarkRef[];
    part: Part | null;
    /** Set with `injected`: the injected recorder reports no marks of its own. */
    notReported?: string;
  };
  tracks: {
    diffs: TrackDiff[];
    /** Number of tracks in the original, the denominator for `diffs`. */
    originalCount: number;
    part: Part | null;
    /** Set with `injected`: the injected recorder reports no tracked things of its own. */
    notReported?: string;
  };
  inputs: InputDiff & { part: Part };
  injected: boolean;
  /** True when only the inputs part decided the verdict. */
  inputsOnly: boolean;
  thresholds: Thresholds;
  provenance: {
    original: { game: string; build: string; startedAt: string; file: string | null };
    replay: { game: string; build: string; page: string | null; startedAt: string };
    note: string;
  };
}

export interface CompareOptions {
  /** The replay was recorded by a recorder the command injected into the page. */
  injected?: boolean;
  /** Path of the original capture file, for the provenance note. */
  originalFile?: string;
  /** Address of the replayed page, for the provenance note. */
  page?: string;
}

export function compareReplay(original: Capture, replay: Capture, options?: CompareOptions): Comparison;
export function formatComparisonTable(comparison: Comparison): string;
export const THRESHOLDS: Readonly<Thresholds>;
