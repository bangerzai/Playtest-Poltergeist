import type { Capture, CaptureMark } from './format';
import { captureLength, occurrence, ordinal, seconds } from './timeline';

/** Aspect ratios within 1% count as the same shape; the two frames can then be shown at the same size. */
export function sameShape(a: Capture, b: Capture): boolean {
  const ra = a.size.width / a.size.height, rb = b.size.width / b.size.height;
  return Math.abs(ra - rb) <= 0.01 * Math.max(ra, rb);
}

export function shapeMismatch(a: Capture, b: Capture): string {
  return `I won’t pair these. Build A’s frames are ${a.size.width}×${a.size.height} and build B’s are `
    + `${b.size.width}×${b.size.height}, so the same spot would sit in different places. Record both with the same canvas shape.`;
}

export interface MarkRef { label: string; occurrence: number }
export interface Moment {
  /** Time in build A (the reference timeline) and the matching time in build B. */
  tA: number;
  tB: number;
  /** The latest mark at or before tA that both captures have, if any. */
  anchor: MarkRef | null;
  /** Milliseconds since the anchor in both builds. */
  offset: number;
  /** Build B finished before the matching time and holds its last frame. */
  ended: boolean;
  sentence: string;
}

function nth(marks: CaptureMark[], ref: MarkRef): CaptureMark | undefined {
  let n = 0;
  for (const mark of marks) if (mark.label === ref.label && ++n === ref.occurrence) return mark;
  return undefined;
}

function quoted(ref: MarkRef): string {
  return (ref.occurrence > 1 ? 'the ' + ordinal(ref.occurrence) + ' ' : '') + '\'' + ref.label + '\'';
}

/** Whether any mark of A, by label and occurrence, is also in B. */
export function sharesAMark(a: Capture, b: Capture): boolean {
  return a.marks.some((m, i) => nth(b.marks, { label: m.label, occurrence: occurrence(a.marks, i) }) !== undefined);
}

/**
 * The moment in build B that matches time `tA` in build A.
 * Anchored on the latest mark in A at or before tA whose nth occurrence B also has; otherwise the same elapsed time.
 */
export function matchMoment(a: Capture, b: Capture, tA: number): Moment {
  let anchor: MarkRef | null = null, aMark: CaptureMark | undefined, bMark: CaptureMark | undefined;
  for (let i = a.marks.length - 1; i >= 0; i--) {
    if (a.marks[i].t > tA) continue;
    const ref = { label: a.marks[i].label, occurrence: occurrence(a.marks, i) };
    const other = nth(b.marks, ref);
    if (other) { anchor = ref; aMark = a.marks[i]; bMark = other; break; }
  }
  const offset = anchor ? tA - aMark!.t : tA;
  const wanted = anchor ? bMark!.t + offset : tA;
  const endB = captureLength(b);
  const ended = wanted > endB;
  const tB = Math.min(wanted, endB);
  const clauseB = ended ? `build B ended after ${seconds(endB)} and holds its last frame` : `build B after ${seconds(tB)}`;
  let sentence: string;
  if (anchor && seconds(offset) === seconds(0))
    sentence = `Both at ${quoted(anchor)}: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (anchor)
    sentence = `Both ${seconds(offset)} after ${quoted(anchor)}: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (ended)
    sentence = `Same elapsed time, no shared mark yet: build A after ${seconds(tA)}, ${clauseB}.`;
  else if (sharesAMark(a, b))
    sentence = `Same elapsed time, no shared mark yet: both after ${seconds(tA)}.`;
  else
    sentence = `No mark in both captures, so I match elapsed time: both after ${seconds(tA)}.`;
  return { tA, tB, anchor, offset, ended, sentence };
}
