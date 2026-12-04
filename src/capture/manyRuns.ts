import type { Capture, CaptureMark, ReportTrack } from './format';
import type { MarkRef } from './pair';
import { nextFullReport, verdictAt, type FullReport, type Verdict } from './reported';
import { ordinal, seconds } from './timeline';

/** Pure counting across a set of recordings. Every state word and detail comes from reported.ts unchanged. */

export const MIN_SET_FILES = 2;
export const MAX_SET_FILES = 24;
export const MAX_SET_BYTES = 1024 ** 3;

export interface Run { capture: Capture; name: string }
export type SetState = Verdict['state'] | 'not reported';
export const SET_STATE_ORDER: readonly SetState[] = [
  'fully drawn', 'partly drawn', 'fully covered', 'inside the view', 'partly inside the view',
  'outside the view', 'unknown', 'absent', 'not reported',
];

/** One run at the chosen moment. */
export interface RunMoment {
  run: number;
  name: string;
  build: string;
  t: number | null;
}

export interface BuildCount {
  build: string;
  runs: number;
  withMoment: number;
}

export interface StateCount { state: SetState; count: number; of: number }

export interface DetailCount { text: string; count: number; of: number }

export interface LaterCount {
  target: FullReport;
  of: number;
  later: number;
  shortest: number | null;
  longest: number | null;
  never: number;
}

export interface CellCount {
  build: string | null;
  of: number;
  reported: number;
  states: StateCount[];
  outside: DetailCount[];
  later: LaterCount[];
}

export interface NameCount {
  name: string;
  builds: CellCount[];
  all: CellCount;
}

export interface MarkCount {
  label: string;
  count: number;
  of: number;
  most: number;
}

export interface SetSummary {
  moment: MarkRef;
  total: number;
  runs: RunMoment[];
  withMoment: number[];
  without: number[];
  builds: BuildCount[];
  names: NameCount[];
  marks: MarkCount[];
}

const LATER_ORDER: readonly FullReport[] = ['fully drawn', 'fully inside the view'];

/** Marks in time order; a stable copy so the capture is never changed. */
function sortedMarks(capture: Capture): CaptureMark[] {
  return capture.marks.map((mark, i) => ({ mark, i }))
    .sort((a, b) => a.mark.t - b.mark.t || a.i - b.i)
    .map(({ mark }) => mark);
}

/** Moment_Time of ref in capture, or null. Occurrence counts marks with the same label in sorted order. */
export function momentTime(capture: Capture, ref: MarkRef): number | null {
  let n = 0;
  for (const mark of sortedMarks(capture)) if (mark.label === ref.label && ++n === ref.occurrence) return mark.t;
  return null;
}

/** Every distinct label: runs containing it, set size, largest per-run occurrence. Most first, ties by first appearance. */
export function markCounts(runs: readonly Run[]): MarkCount[] {
  const found = new Map<string, { count: number; most: number; first: number }>();
  for (const run of runs) {
    const inRun = new Map<string, number>();
    for (const mark of sortedMarks(run.capture)) inRun.set(mark.label, (inRun.get(mark.label) ?? 0) + 1);
    for (const [label, n] of inRun) {
      const entry = found.get(label);
      if (entry) { entry.count++; entry.most = Math.max(entry.most, n); }
      else found.set(label, { count: 1, most: n, first: found.size });
    }
  }
  return [...found].sort(([, a], [, b]) => b.count - a.count || a.first - b.first)
    .map(([label, { count, most }]) => ({ label, count, of: runs.length, most }));
}

/** Ordered union of tracked names across runs (Set order, then each capture's tracks order). */
export function setTrackNames(runs: readonly Run[]): string[] {
  const names = new Set<string>();
  for (const run of runs) for (const track of run.capture.tracks ?? []) names.add(track.name);
  return [...names];
}

interface Observation { capture: Capture; t: number; track: ReportTrack | undefined }

/** The same rule the report table uses to show a later time, and its target. */
function laterTarget(v: Verdict): FullReport | null {
  if (v.state === 'fully drawn' || v.state === 'inside the view') return null;
  return v.covered === undefined ? 'fully inside the view' : 'fully drawn';
}

function countCell(build: string | null, seen: readonly Observation[]): CellCount {
  const states = new Map<SetState, number>();
  const outside = new Map<string, number>();
  const waits = new Map<FullReport, (number | null)[]>();
  for (const { capture, t, track } of seen) {
    if (!track) { states.set('not reported', (states.get('not reported') ?? 0) + 1); continue; }
    const v = verdictAt(capture, track, t);
    states.set(v.state, (states.get(v.state) ?? 0) + 1);
    if (v.state === 'outside the view') outside.set(v.text, (outside.get(v.text) ?? 0) + 1);
    const target = laterTarget(v);
    if (target) {
      const list = waits.get(target) ?? [];
      list.push(nextFullReport(capture, track, t, target));
      waits.set(target, list);
    }
  }
  const of = seen.length;
  const later: LaterCount[] = [];
  for (const target of LATER_ORDER) {
    const list = waits.get(target);
    if (!list) continue;
    const reached = list.filter((w): w is number => w !== null);
    later.push({
      target, of: list.length, later: reached.length,
      shortest: reached.length ? Math.min(...reached) : null,
      longest: reached.length ? Math.max(...reached) : null,
      never: list.length - reached.length,
    });
  }
  return {
    build, of,
    reported: of - (states.get('not reported') ?? 0),
    states: SET_STATE_ORDER.filter(state => states.has(state)).map(state => ({ state, count: states.get(state)!, of })),
    outside: [...outside].map(([text, count]) => ({ text, count, of })),
    later,
  };
}

/** The whole answer for one moment. occurrence defaults to 1. */
export function summariseSet(runs: readonly Run[], label: string, occurrence = 1): SetSummary {
  const moment: MarkRef = { label, occurrence };
  const rows: RunMoment[] = runs.map((run, i) => ({
    run: i, name: run.name, build: run.capture.build, t: momentTime(run.capture, moment),
  }));
  const withMoment = rows.filter(r => r.t !== null).map(r => r.run);
  const without = rows.filter(r => r.t === null).map(r => r.run);

  const builds: BuildCount[] = [];
  const byBuild = new Map<string, BuildCount>();
  for (const row of rows) {
    let entry = byBuild.get(row.build);
    if (!entry) { entry = { build: row.build, runs: 0, withMoment: 0 }; byBuild.set(row.build, entry); builds.push(entry); }
    entry.runs++;
    if (row.t !== null) entry.withMoment++;
  }

  const names: NameCount[] = setTrackNames(runs).map(name => {
    const observe = (rowsIn: readonly RunMoment[]): Observation[] => rowsIn
      .filter((r): r is RunMoment & { t: number } => r.t !== null)
      .map(r => {
        const capture = runs[r.run].capture;
        return { capture, t: r.t, track: capture.tracks?.find(track => track.name === name) };
      });
    return {
      name,
      builds: builds.map(b => countCell(b.build, observe(rows.filter(r => r.build === b.build)))),
      all: countCell(null, observe(rows)),
    };
  });

  return { moment, total: runs.length, runs: rows, withMoment, without, builds, names, marks: markCounts(runs) };
}

// Wording of counted lines. State words, details and targets pass through unchanged; every count shows its denominator.

/** "recordings" after a denominator of anything but 1. */
function recordings(of: number): string {
  return of === 1 ? 'recording' : 'recordings';
}

/** "'takeoff'" for the first occurrence, "2nd 'takeoff'" for later ones. */
function momentName(ref: MarkRef): string {
  return (ref.occurrence > 1 ? ordinal(ref.occurrence) + ' ' : '') + "'" + ref.label + "'";
}

/** "6 recordings · 3 of build a, 3 of build b" */
export function setHeading(builds: readonly BuildCount[], total: number): string {
  return total + ' ' + recordings(total) + ' · ' + builds.map(b => b.runs + ' of build ' + b.build).join(', ');
}

/** "takeoff · 6 of 6" */
export function momentButtonText(mark: MarkCount): string {
  return mark.label + ' · ' + mark.count + ' of ' + mark.of;
}

/** "2nd 'takeoff' in 2 of 6 recordings" */
export function occurrenceLine(ref: MarkRef, have: number, total: number): string {
  return ordinal(ref.occurrence) + " '" + ref.label + "' in " + have + ' of ' + total + ' ' + recordings(total);
}

/** "outside the view · 3 of 3" */
export function stateLine(count: StateCount): string {
  return count.state + ' · ' + count.count + ' of ' + count.of;
}

/** "30 px below the screen in 3 of 3" */
export function detailLine(detail: DetailCount): string {
  return detail.text + ' in ' + detail.count + ' of ' + detail.of;
}

/**
 * "fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3",
 * "fully drawn later in 3 of 3, after 0.4 s", or "not fully inside the view again in 2 of 2".
 */
export function laterLine(later: LaterCount): string {
  if (later.later === 0 || later.shortest === null || later.longest === null)
    return 'not ' + later.target + ' again in ' + later.of + ' of ' + later.of;
  const shortest = seconds(later.shortest), longest = seconds(later.longest);
  const range = shortest === longest ? longest : shortest.slice(0, -2) + ' to ' + longest;
  return later.target + ' later in ' + later.later + ' of ' + later.of + ', after ' + range
    + (later.never > 0 ? ' · not again in ' + later.never + ' of ' + later.of : '');
}

/** "no 'takeoff' in this recording", "no 2nd 'takeoff' in this recording" */
export function missingMoment(ref: MarkRef): string {
  return 'no ' + momentName(ref) + ' in this recording';
}

/** "'landed' in 0 of 3 recordings", for a build none of whose runs has the moment. */
export function noMomentInBuild(ref: MarkRef, runs: number): string {
  return momentName(ref) + ' in 0 of ' + runs + ' ' + recordings(runs);
}

/** "ledge-hop-a-1.poltergeist.zip · build a · after 3.1 s" */
export function runCaption(run: Run, t: number): string {
  return run.name + ' · build ' + run.capture.build + ' · after ' + seconds(t);
}

export const NO_MARKS =
  "None of these recordings names a moment. A call such as mark('takeoff') in the game is what lines recordings up.";

export const SET_FOOTNOTE =
  "Counted from the camera and positions each recording's game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the players noticed.";

/** Ghost-voice refusal before any file is read, or null when the set may be read. Count first, then total size. */
export function setRefusal(files: readonly { size: number }[]): string | null {
  if (files.length < MIN_SET_FILES)
    return 'Open at least two recordings to see one moment in all of them. For one recording, open it as build A above.';
  if (files.length > MAX_SET_FILES)
    return 'That is ' + files.length + ' recordings. I line up at most ' + MAX_SET_FILES + ' at once. Open '
      + MAX_SET_FILES + ' or fewer.';
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_SET_BYTES)
    return 'Those recordings weigh ' + (total / 1024 ** 3).toFixed(1)
      + ' GB together. I hold up to 1 GB for a set. Open fewer or shorter recordings.';
  return null;
}

/** Ghost-voice sentence when fewer than two of the files were captures. */
export function tooFewCaptures(captures: number, files: number): string {
  return 'Only ' + captures + ' of those ' + files + ' files ' + (captures === 1 ? 'is a capture' : 'are captures')
    + ', so I have nothing to line up.';
}
