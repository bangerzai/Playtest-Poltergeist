import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CameraSample, CaptureMark, ReportTrack, TrackSample } from '../../src/capture/format';
import {
  MAX_SET_BYTES, SET_STATE_ORDER, detailLine, laterLine, markCounts, momentButtonText, setHeading, setRefusal,
  setTrackNames, stateLine, summariseSet,
  type BuildCount, type CellCount, type DetailCount, type LaterCount, type MarkCount, type Run, type SetState,
  type SetSummary, type StateCount,
} from '../../src/capture/manyRuns';
import { nextFullReport, verdictAt, type FullReport } from '../../src/capture/reported';
import { seconds } from '../../src/capture/timeline';
import { makeCapture } from './capture-fixture';
import {
  NO_MARKS, SET_FOOTNOTE, missingMoment, momentTime, noMomentInBuild, occurrenceLine, runCaption, tooFewCaptures,
} from '../../src/capture/manyRuns';

// ---------------------------------------------------------------------------------------------
// Generators. Every run is a version 1 capture from makeCapture (frames every 250 ms).
// ---------------------------------------------------------------------------------------------

const NUM_RUNS = 100;
const LABELS = ['takeoff', 'landed', 'fell'] as const;
const BUILDS = ['a', 'b', 'c'] as const;
const NAMES = ['landing', 'player', 'hook', 'door'] as const;
const TARGETS: readonly FullReport[] = ['fully drawn', 'fully inside the view'];

/** A time on the 250 ms frame grid, 0 to 3000 ms. */
const frameTime = fc.integer({ min: 0, max: 12 }).map(i => i * 250);

const markArb: fc.Arbitrary<CaptureMark> = fc.record({ t: frameTime, label: fc.constantFrom(...LABELS) });

/** Camera rectangles in world units, sorted by time. */
const cameraArb: fc.Arbitrary<CameraSample[]> = fc.array(
  fc.record({
    t: frameTime,
    x: fc.integer({ min: -200, max: 200 }),
    y: fc.integer({ min: -200, max: 200 }),
    width: fc.integer({ min: 100, max: 400 }),
    height: fc.integer({ min: 100, max: 300 }),
  }),
  { maxLength: 5 },
).map(list => [...list].sort((a, b) => a.t - b.t));

const coveredArb = fc.constantFrom<(number | undefined)[]>(0, 0.5, 1, undefined);

/** A position sample, or a gone sample. World rectangles land inside, across or outside a camera. */
function sampleArb(space: 'world' | 'screen'): fc.Arbitrary<TrackSample> {
  const position = space === 'world'
    ? fc.record({
      x: fc.integer({ min: -600, max: 600 }), y: fc.integer({ min: -600, max: 600 }),
      width: fc.integer({ min: 1, max: 200 }), height: fc.integer({ min: 1, max: 200 }),
    })
    : fc.record({
      x: fc.integer({ min: -6, max: 6 }).map(n => n / 4), y: fc.integer({ min: -6, max: 6 }).map(n => n / 4),
      width: fc.integer({ min: 1, max: 4 }).map(n => n / 4), height: fc.integer({ min: 1, max: 4 }).map(n => n / 4),
    });
  return fc.oneof(
    { weight: 5, arbitrary: fc.tuple(frameTime, position, coveredArb).map(([t, rect, covered]): TrackSample =>
      covered === undefined ? { t, ...rect } : { t, ...rect, covered }) },
    { weight: 1, arbitrary: frameTime.map((t): TrackSample => ({ t, gone: true })) },
  );
}

function trackArb(name: string): fc.Arbitrary<ReportTrack> {
  return fc.constantFrom<('world' | 'screen')[]>('world', 'screen').chain(space =>
    fc.array(sampleArb(space), { maxLength: 6 }).map(samples => ({
      name, space, samples: [...samples].sort((a, b) => a.t - b.t),
    })));
}

/** Up to four tracks with distinct names, in a random order. */
const tracksArb: fc.Arbitrary<ReportTrack[]> = fc.shuffledSubarray([...NAMES], { maxLength: 4 })
  .chain(names => fc.tuple(...names.map(trackArb)));

const runArb: fc.Arbitrary<Run> = fc.record({
  build: fc.constantFrom(...BUILDS),
  name: fc.string({ maxLength: 12 }),
  marks: fc.array(markArb, { maxLength: 6 }),
  camera: fc.option(cameraArb, { nil: undefined }),
  world: fc.option(fc.record({ unit: fc.constantFrom('px', 'm'), yUp: fc.boolean() }), { nil: undefined }),
  tracks: fc.option(tracksArb, { nil: undefined }),
}).map(({ build, name, marks, camera, world, tracks }) => {
  const capture = makeCapture({ build, marks, lengthMs: 3000 });
  if (camera) capture.camera = camera;
  if (world) capture.world = world;
  if (tracks) capture.tracks = tracks;
  return { capture, name };
});

const runsArb = fc.array(runArb, { maxLength: 8 });
const labelArb = fc.constantFrom(...LABELS);
const occurrenceArb = fc.integer({ min: 1, max: 4 });

// ---------------------------------------------------------------------------------------------
// Naive references.
// ---------------------------------------------------------------------------------------------

function nthMarkTime(run: Run, label: string, occurrence: number): number | null {
  const sorted = run.capture.marks.map((mark, i) => ({ mark, i }))
    .sort((a, b) => a.mark.t - b.mark.t || a.i - b.i).map(({ mark }) => mark);
  const hits = sorted.filter(mark => mark.label === label);
  return hits.length >= occurrence ? hits[occurrence - 1].t : null;
}

function naiveNames(runs: readonly Run[]): string[] {
  const names: string[] = [];
  for (const run of runs) for (const track of run.capture.tracks ?? []) if (!names.includes(track.name)) names.push(track.name);
  return names;
}

/** Runs of a build (or all runs, for build null) that have the moment, with their times. */
function observed(summary: SetSummary, runs: readonly Run[], build: string | null): { run: Run; t: number }[] {
  return summary.runs
    .filter(r => r.t !== null && (build === null || r.build === build))
    .map(r => ({ run: runs[r.run], t: r.t as number }));
}

function trackOf(run: Run, name: string): ReportTrack | undefined {
  return run.capture.tracks?.find(track => track.name === name);
}

function cellsOf(summary: SetSummary): CellCount[][] {
  return summary.names.map(n => [...n.builds, n.all]);
}

function stateMap(cell: CellCount): Map<SetState, number> {
  return new Map(cell.states.map(s => [s.state, s.count]));
}

function stateCount(cell: CellCount, state: SetState): number {
  return cell.states.find(s => s.state === state)?.count ?? 0;
}

function naiveLater(seen: readonly { run: Run; t: number }[], name: string): LaterCount[] {
  const waits = new Map<FullReport, (number | null)[]>();
  for (const { run, t } of seen) {
    const track = trackOf(run, name);
    if (!track) continue;
    const v = verdictAt(run.capture, track, t);
    if (v.state === 'fully drawn' || v.state === 'inside the view') continue;
    const target: FullReport = v.covered === undefined ? 'fully inside the view' : 'fully drawn';
    waits.set(target, [...(waits.get(target) ?? []), nextFullReport(run.capture, track, t, target)]);
  }
  return TARGETS.filter(target => waits.has(target)).map(target => {
    const list = waits.get(target)!;
    const reached = list.filter((w): w is number => w !== null);
    return {
      target, of: list.length, later: reached.length,
      shortest: reached.length ? Math.min(...reached) : null,
      longest: reached.length ? Math.max(...reached) : null,
      never: list.length - reached.length,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Properties.
// ---------------------------------------------------------------------------------------------

describe('manyRuns properties', () => {
  // Feature: across-recordings, Property 1: Moment rows match the nth mark and partition the set
  // **Validates: Requirements 1.1, 1.2, 1.3, 1.4**
  it('Property 1: Moment rows match the nth mark and partition the set', () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      expect(summary.runs).toHaveLength(runs.length);
      runs.forEach((run, i) => {
        expect(summary.runs[i]).toEqual({ run: i, name: run.name, build: run.capture.build, t: nthMarkTime(run, label, occurrence) });
      });
      const ascending = (list: number[]) => list.every((v, i) => i === 0 || list[i - 1] < v);
      expect(ascending(summary.withMoment)).toBe(true);
      expect(ascending(summary.without)).toBe(true);
      expect(summary.withMoment.filter(i => summary.without.includes(i))).toEqual([]);
      expect([...summary.withMoment, ...summary.without].sort((a, b) => a - b)).toEqual(runs.map((_, i) => i));
      expect(summary.withMoment).toEqual(summary.runs.filter(r => r.t !== null).map(r => r.run));
      expect(summariseSet(runs, label)).toEqual(summariseSet(runs, label, 1));
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 2: Summaries are deterministic and leave their inputs unchanged
  // **Validates: Requirements 1.5**
  it('Property 2: Summaries are deterministic and leave their inputs unchanged', () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const before = structuredClone(runs);
      const first = summariseSet(runs, label, occurrence);
      const second = summariseSet(runs, label, occurrence);
      expect(second).toEqual(first);
      expect(runs).toEqual(before);
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 3: Builds and tracked names keep first-appearance order
  // **Validates: Requirements 2.1, 2.2**
  it('Property 3: Builds and tracked names keep first-appearance order', () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      const order: string[] = [];
      for (const run of runs) if (!order.includes(run.capture.build)) order.push(run.capture.build);
      const expected: BuildCount[] = order.map(build => ({
        build,
        runs: runs.filter(run => run.capture.build === build).length,
        withMoment: summary.runs.filter(r => r.build === build && r.t !== null).length,
      }));
      expect(summary.builds).toEqual(expected);
      const names = naiveNames(runs);
      expect(summary.names.map(n => n.name)).toEqual(names);
      expect(setTrackNames(runs)).toEqual(names);
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 4: Every cell's counts add up to its denominator
  // **Validates: Requirements 2.3, 2.7, 2.9, 4.3**
  it("Property 4: Every cell's counts add up to its denominator", () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      for (const cells of cellsOf(summary)) for (const cell of cells) {
        expect(cell.of).toBe(observed(summary, runs, cell.build).length);
        const positions = cell.states.map(s => SET_STATE_ORDER.indexOf(s.state));
        expect(positions.every((p, i) => p >= 0 && (i === 0 || positions[i - 1] < p))).toBe(true);
        for (const s of cell.states) { expect(s.of).toBe(cell.of); expect(s.count).toBeGreaterThan(0); }
        expect(cell.states.reduce((sum, s) => sum + s.count, 0)).toBe(cell.of);
        expect(cell.reported).toBe(cell.of - stateCount(cell, 'not reported'));
        for (const d of cell.outside) { expect(d.of).toBe(cell.of); expect(d.count).toBeGreaterThan(0); }
        expect(cell.outside.reduce((sum, d) => sum + d.count, 0)).toBe(stateCount(cell, 'outside the view'));
      }
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 5: Cell states and details equal a naive tally of `verdictAt`
  // **Validates: Requirements 2.4, 2.5, 2.6, 4.1, 4.2**
  it('Property 5: Cell states and details equal a naive tally of verdictAt', () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      for (const named of summary.names) for (const cell of [...named.builds, named.all]) {
        const states = new Map<SetState, number>();
        const outside: { text: string; count: number }[] = [];
        for (const { run, t } of observed(summary, runs, cell.build)) {
          const track = trackOf(run, named.name);
          if (!track) { states.set('not reported', (states.get('not reported') ?? 0) + 1); continue; }
          const v = verdictAt(run.capture, track, t);
          states.set(v.state, (states.get(v.state) ?? 0) + 1);
          if (v.state === 'outside the view') {
            const found = outside.find(d => d.text === v.text);
            if (found) found.count++; else outside.push({ text: v.text, count: 1 });
          }
        }
        expect(stateMap(cell)).toEqual(states);
        expect(cell.outside.map(({ text, count }) => ({ text, count }))).toEqual(outside);
      }
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 6: Later summaries follow the report table's rule and `nextFullReport`
  // **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**
  it("Property 6: Later summaries follow the report table's rule and nextFullReport", () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      for (const named of summary.names) for (const cell of [...named.builds, named.all]) {
        expect(cell.later).toEqual(naiveLater(observed(summary, runs, cell.build), named.name));
        const targets = cell.later.map(l => l.target);
        expect(new Set(targets).size).toBe(targets.length);
        if (targets.length === 2) expect(targets[0]).toBe('fully drawn');
        for (const l of cell.later) {
          expect(l.later + l.never).toBe(l.of);
          if (l.later === 0) { expect(l.shortest).toBeNull(); expect(l.longest).toBeNull(); }
          else expect(l.shortest!).toBeLessThanOrEqual(l.longest!);
        }
        const excluded = stateCount(cell, 'not reported') + stateCount(cell, 'fully drawn') + stateCount(cell, 'inside the view');
        expect(cell.later.reduce((sum, l) => sum + l.of, 0)).toBe(cell.of - excluded);
      }
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 7: The All column is the sum of the build columns
  // **Validates: Requirements 2.8**
  it('Property 7: The All column is the sum of the build columns', () => {
    fc.assert(fc.property(runsArb, labelArb, occurrenceArb, (runs, label, occurrence) => {
      const summary = summariseSet(runs, label, occurrence);
      for (const { builds, all } of summary.names) {
        const sum = (f: (cell: CellCount) => number) => builds.reduce((total, cell) => total + f(cell), 0);
        expect(all.build).toBeNull();
        expect(all.of).toBe(sum(c => c.of));
        expect(all.reported).toBe(sum(c => c.reported));
        for (const state of SET_STATE_ORDER) expect(stateCount(all, state)).toBe(sum(c => stateCount(c, state)));
        const texts = new Set([...all.outside, ...builds.flatMap(c => c.outside)].map(d => d.text));
        for (const text of texts) {
          const count = (cell: CellCount) => cell.outside.find(d => d.text === text)?.count ?? 0;
          expect(count(all)).toBe(sum(count));
        }
        for (const target of TARGETS) {
          const of = (cell: CellCount) => cell.later.find(l => l.target === target);
          const parts = builds.map(of).filter((l): l is LaterCount => l !== undefined);
          const whole = of(all);
          if (!parts.length) { expect(whole).toBeUndefined(); continue; }
          expect(whole).toBeDefined();
          expect(whole!.of).toBe(parts.reduce((t, l) => t + l.of, 0));
          expect(whole!.later).toBe(parts.reduce((t, l) => t + l.later, 0));
          expect(whole!.never).toBe(parts.reduce((t, l) => t + l.never, 0));
          const shortest = parts.map(l => l.shortest).filter((v): v is number => v !== null);
          const longest = parts.map(l => l.longest).filter((v): v is number => v !== null);
          expect(whole!.shortest).toBe(shortest.length ? Math.min(...shortest) : null);
          expect(whole!.longest).toBe(longest.length ? Math.max(...longest) : null);
        }
      }
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 8: Reordering the runs changes no count
  // **Validates: Requirements 2.3, 2.4, 2.5, 5.1, 5.3**
  it('Property 8: Reordering the runs changes no count', () => {
    const permuted = runsArb.chain(runs => fc.tuple(fc.constant(runs), fc.shuffledSubarray(runs, { minLength: runs.length, maxLength: runs.length })));
    fc.assert(fc.property(permuted, labelArb, occurrenceArb, ([runs, shuffled], label, occurrence) => {
      const a = summariseSet(runs, label, occurrence), b = summariseSet(shuffled, label, occurrence);
      const normal = (cell: CellCount) => ({
        of: cell.of, reported: cell.reported, states: cell.states,
        outside: [...cell.outside].sort((x, y) => (x.text < y.text ? -1 : x.text > y.text ? 1 : 0)),
        later: cell.later,
      });
      const cells = (summary: SetSummary) => new Map(summary.names.flatMap(n =>
        [...n.builds, n.all].map(cell => [n.name + '\u0000' + (cell.build ?? '\u0000all'), normal(cell)] as const)));
      expect(cells(b)).toEqual(cells(a));
      const marks = (list: MarkCount[]) => new Map(list.map(m => [m.label, m]));
      expect(marks(b.marks)).toEqual(marks(a.marks));
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 9: Mark counts are complete and ordered most first
  // **Validates: Requirements 5.1, 5.2, 5.3**
  it('Property 9: Mark counts are complete and ordered most first', () => {
    fc.assert(fc.property(runsArb, runs => {
      const counts = markCounts(runs);
      // Within one run, marks count in time order, as parsed captures store them (byTime in format.ts).
      const first: string[] = [];
      for (const run of runs) {
        const sorted = run.capture.marks.map((mark, i) => ({ mark, i }))
          .sort((a, b) => a.mark.t - b.mark.t || a.i - b.i).map(({ mark }) => mark);
        for (const mark of sorted) if (!first.includes(mark.label)) first.push(mark.label);
      }
      expect(counts.map(m => m.label).sort()).toEqual([...first].sort());
      for (const m of counts) {
        const per = runs.map(run => run.capture.marks.filter(mark => mark.label === m.label).length);
        expect(m.count).toBe(per.filter(n => n > 0).length);
        expect(m.of).toBe(runs.length);
        expect(m.most).toBe(Math.max(...per));
      }
      for (let i = 1; i < counts.length; i++) {
        expect(counts[i - 1].count).toBeGreaterThanOrEqual(counts[i].count);
        if (counts[i - 1].count === counts[i].count)
          expect(first.indexOf(counts[i - 1].label)).toBeLessThan(first.indexOf(counts[i].label));
      }
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 10: Set refusals depend only on count and total size
  // **Validates: Requirements 6.3, 6.4, 6.5**
  it('Property 10: Set refusals depend only on count and total size', () => {
    const sizes = fc.array(fc.integer({ min: 0, max: 2 ** 29 }), { maxLength: 30 });
    fc.assert(fc.property(sizes, list => {
      const refusal = setRefusal(list.map(size => ({ size })));
      const total = list.reduce((sum, size) => sum + size, 0);
      if (list.length < 2) expect(refusal).toMatch(/^Open at least two/);
      else if (list.length > 24) {
        expect(refusal).toContain(String(list.length));
        expect(refusal).toContain('24');
      } else if (total > MAX_SET_BYTES) {
        expect(refusal).toContain((total / 1024 ** 3).toFixed(1) + ' GB');
        expect(refusal).toContain('1 GB');
      } else expect(refusal).toBeNull();
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 11: Counted lines keep the state words and show their denominators
  // **Validates: Requirements 7.3, 7.4, 9.5, 9.7**
  it('Property 11: Counted lines keep the state words and show their denominators', () => {
    const count = fc.nat({ max: 30 });
    const stateArb: fc.Arbitrary<StateCount> = fc.record({ state: fc.constantFrom(...SET_STATE_ORDER), count, of: count });
    const detailArb: fc.Arbitrary<DetailCount> = fc.record({ text: fc.string({ maxLength: 30 }), count, of: count });
    // A set holds at least two runs, so the heading always counts "recordings".
    const buildsArb = fc.array(fc.record({ build: fc.string({ maxLength: 6 }), runs: fc.integer({ min: 1, max: 12 }), withMoment: count }),
      { minLength: 1, maxLength: 4 }).filter(list => list.reduce((t, b) => t + b.runs, 0) >= 2);
    const markArbitrary: fc.Arbitrary<MarkCount> = fc.record({ label: fc.string({ maxLength: 12 }), count, of: count, most: count });
    fc.assert(fc.property(stateArb, detailArb, buildsArb, markArbitrary, (s, d, builds, mark) => {
      expect(stateLine(s)).toBe(s.state + ' · ' + s.count + ' of ' + s.of);
      expect(detailLine(d)).toBe(d.text + ' in ' + d.count + ' of ' + d.of);
      const total = builds.reduce((t, b) => t + b.runs, 0);
      expect(setHeading(builds, total)).toBe(total + ' recordings · ' + builds.map(b => b.runs + ' of build ' + b.build).join(', '));
      expect(momentButtonText(mark)).toBe(mark.label + ' · ' + mark.count + ' of ' + mark.of);
    }), { numRuns: NUM_RUNS });
  });

  // Feature: across-recordings, Property 12: Later lines state the target, the range and the never count
  // **Validates: Requirements 9.8, 9.9**
  it('Property 12: Later lines state the target, the range and the never count', () => {
    const laterArb: fc.Arbitrary<LaterCount> = fc.record({
      target: fc.constantFrom(...TARGETS),
      later: fc.nat({ max: 12 }),
      never: fc.nat({ max: 12 }),
      a: fc.integer({ min: 1, max: 5000 }),
      b: fc.integer({ min: 1, max: 5000 }),
    }).filter(r => r.later + r.never > 0).map(({ target, later, never, a, b }) => ({
      target, later, never, of: later + never,
      shortest: later ? Math.min(a, b) : null,
      longest: later ? Math.max(a, b) : null,
    }));
    fc.assert(fc.property(laterArb, l => {
      const line = laterLine(l);
      if (l.later === 0) { expect(line).toBe('not ' + l.target + ' again in ' + l.of + ' of ' + l.of); return; }
      expect(line.startsWith(l.target + ' later in ' + l.later + ' of ' + l.of + ', after ')).toBe(true);
      const shortest = seconds(l.shortest!), longest = seconds(l.longest!);
      expect(line).toContain(longest);
      if (shortest !== longest) expect(line).toContain(shortest.slice(0, -2) + ' to ' + longest);
      const tail = ' · not again in ' + l.never + ' of ' + l.of;
      expect(line.endsWith(tail)).toBe(l.never > 0);
    }), { numRuns: NUM_RUNS });
  });
});

// ---------------------------------------------------------------------------------------------
// Examples with literal expected values.
// ---------------------------------------------------------------------------------------------

/** The camera of every example run: one 480 by 270 px view at the world origin, y down. */
const VIEW: CameraSample[] = [{ t: 0, x: 0, y: 0, width: 480, height: 270 }];
/** 30 px below the bottom edge of VIEW. */
const BELOW = { x: 100, y: 300, width: 50, height: 20 };
/** Wholly inside VIEW. */
const ON = { x: 100, y: 100, width: 50, height: 20 };

function exampleRun(name: string, build: string, marks: CaptureMark[], tracks: ReportTrack[], camera = VIEW): Run {
  return { name, capture: makeCapture({ build, marks, lengthMs: 3000, camera, tracks }) };
}

function landing(samples: TrackSample[]): ReportTrack {
  return { name: 'landing', space: 'world', samples };
}

function cellOf(summary: SetSummary, name: string, build: string | null): CellCount {
  const named = summary.names.find(n => n.name === name)!;
  return build === null ? named.all : named.builds.find(c => c.build === build)!;
}

/** Every line a cell would show, in table order. */
function linesOf(cell: CellCount): string[] {
  return [...cell.states.map(stateLine), ...cell.outside.map(detailLine), ...cell.later.map(laterLine)];
}

describe('manyRuns examples', () => {
  const takeoff = { t: 1000, label: 'takeoff' };
  const landed = { t: 1600, label: 'landed' };
  /** Builds a and b, three plays each. In build a the landing is 30 px below the screen at takeoff. */
  const sixRuns: Run[] = [
    // Marks out of time order on purpose; counting uses time order.
    exampleRun('ledge-hop-a-1.poltergeist.zip', 'a', [landed, takeoff],
      [landing([{ t: 0, ...BELOW, covered: 0 }, { t: 1400, ...ON, covered: 0 }])]),
    exampleRun('ledge-hop-a-2.poltergeist.zip', 'a', [takeoff, landed],
      [landing([{ t: 0, ...BELOW, covered: 0 }, { t: 1900, ...ON, covered: 0 }])]),
    exampleRun('ledge-hop-a-3.poltergeist.zip', 'a', [takeoff], [landing([{ t: 0, ...BELOW, covered: 0 }])]),
    exampleRun('ledge-hop-b-1.poltergeist.zip', 'b', [takeoff, landed], [landing([{ t: 0, ...ON, covered: 0 }])]),
    exampleRun('ledge-hop-b-2.poltergeist.zip', 'b', [takeoff, landed], [landing([{ t: 0, ...ON, covered: 0 }])]),
    exampleRun('ledge-hop-b-3.poltergeist.zip', 'b', [takeoff], [landing([{ t: 0, ...ON, covered: 0 }])]),
  ];

  it('counts six runs of builds a and b at takeoff, each with its denominator', () => {
    const summary = summariseSet(sixRuns, 'takeoff');
    expect(summary.moment).toEqual({ label: 'takeoff', occurrence: 1 });
    expect(summary.total).toBe(6);
    expect(summary.runs.map(r => r.t)).toEqual([1000, 1000, 1000, 1000, 1000, 1000]);
    expect(summary.runs[0]).toEqual({ run: 0, name: 'ledge-hop-a-1.poltergeist.zip', build: 'a', t: 1000 });
    expect(summary.withMoment).toEqual([0, 1, 2, 3, 4, 5]);
    expect(summary.without).toEqual([]);
    expect(summary.builds).toEqual([{ build: 'a', runs: 3, withMoment: 3 }, { build: 'b', runs: 3, withMoment: 3 }]);
    expect(setHeading(summary.builds, summary.total)).toBe('6 recordings · 3 of build a, 3 of build b');
    expect(summary.names.map(n => n.name)).toEqual(['landing']);

    const a = cellOf(summary, 'landing', 'a');
    expect(a).toEqual({
      build: 'a', of: 3, reported: 3,
      states: [{ state: 'outside the view', count: 3, of: 3 }],
      outside: [{ text: '30 px below the screen', count: 3, of: 3 }],
      later: [{ target: 'fully drawn', of: 3, later: 2, shortest: 400, longest: 900, never: 1 }],
    });
    expect(linesOf(a)).toEqual([
      'outside the view · 3 of 3',
      '30 px below the screen in 3 of 3',
      'fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3',
    ]);

    const b = cellOf(summary, 'landing', 'b');
    expect(b).toEqual({
      build: 'b', of: 3, reported: 3, states: [{ state: 'fully drawn', count: 3, of: 3 }], outside: [], later: [],
    });
    expect(linesOf(b)).toEqual(['fully drawn · 3 of 3']);

    const all = cellOf(summary, 'landing', null);
    expect(all.build).toBeNull();
    expect(all.of).toBe(6);
    expect(all.reported).toBe(6);
    expect(linesOf(all)).toEqual([
      'fully drawn · 3 of 6',
      'outside the view · 3 of 6',
      '30 px below the screen in 3 of 6',
      'fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3',
    ]);

    expect(summary.marks).toEqual([
      { label: 'takeoff', count: 6, of: 6, most: 1 },
      { label: 'landed', count: 4, of: 6, most: 1 },
    ]);
    expect(summary.marks.map(momentButtonText)).toEqual(['takeoff · 6 of 6', 'landed · 4 of 6']);
  });

  it('counts the same six runs at landed, where two runs lack the moment', () => {
    const summary = summariseSet(sixRuns, 'landed');
    expect(summary.runs.map(r => r.t)).toEqual([1600, 1600, null, 1600, 1600, null]);
    expect(summary.withMoment).toEqual([0, 1, 3, 4]);
    expect(summary.without).toEqual([2, 5]);
    expect(summary.builds).toEqual([{ build: 'a', runs: 3, withMoment: 2 }, { build: 'b', runs: 3, withMoment: 2 }]);
    expect(linesOf(cellOf(summary, 'landing', 'a'))).toEqual([
      'fully drawn · 1 of 2',
      'outside the view · 1 of 2',
      '30 px below the screen in 1 of 2',
      'fully drawn later in 1 of 1, after 0.3 s',
    ]);
    expect(linesOf(cellOf(summary, 'landing', 'b'))).toEqual(['fully drawn · 2 of 2']);
    expect(linesOf(cellOf(summary, 'landing', null))).toEqual([
      'fully drawn · 3 of 4',
      'outside the view · 1 of 4',
      '30 px below the screen in 1 of 4',
      'fully drawn later in 1 of 1, after 0.3 s',
    ]);
  });

  it('leaves a run without the moment out of every denominator', () => {
    const runs = [
      exampleRun('one', 'a', [takeoff], [landing([{ t: 0, ...BELOW, covered: 0 }])]),
      exampleRun('two', 'a', [takeoff], [landing([{ t: 0, ...BELOW, covered: 0 }])]),
      exampleRun('three', 'a', [landed], [landing([{ t: 0, ...ON, covered: 0 }])]),
    ];
    const summary = summariseSet(runs, 'takeoff');
    expect(summary.runs[2]).toEqual({ run: 2, name: 'three', build: 'a', t: null });
    expect(summary.withMoment).toEqual([0, 1]);
    expect(summary.without).toEqual([2]);
    expect(summary.builds).toEqual([{ build: 'a', runs: 3, withMoment: 2 }]);
    const cell = cellOf(summary, 'landing', 'a');
    expect(cell.of).toBe(2);
    expect(linesOf(cell)).toEqual([
      'outside the view · 2 of 2',
      '30 px below the screen in 2 of 2',
      'not fully drawn again in 2 of 2',
    ]);
    expect(momentTime(runs[2].capture, { label: 'takeoff', occurrence: 1 })).toBeNull();
  });

  it('counts a name missing from some runs as not reported and leaves it out of the later line', () => {
    const hook = (samples: TrackSample[]): ReportTrack => ({ name: 'hook', space: 'world', samples });
    const runs = [
      exampleRun('one', 'a', [takeoff], [landing([{ t: 0, ...ON, covered: 0 }]),
        hook([{ t: 0, ...BELOW, covered: 0 }, { t: 1500, ...ON, covered: 0 }])]),
      exampleRun('two', 'a', [takeoff], [hook([{ t: 0, ...ON, covered: 0 }]), landing([{ t: 0, ...ON, covered: 0 }])]),
      exampleRun('three', 'a', [takeoff], [landing([{ t: 0, ...ON, covered: 0 }])]),
    ];
    const summary = summariseSet(runs, 'takeoff');
    expect(summary.names.map(n => n.name)).toEqual(['landing', 'hook']);
    const cell = cellOf(summary, 'hook', 'a');
    expect(cell.of).toBe(3);
    expect(cell.reported).toBe(2);
    expect(linesOf(cell)).toEqual([
      'fully drawn · 1 of 3',
      'outside the view · 1 of 3',
      'not reported · 1 of 3',
      '30 px below the screen in 1 of 3',
      'fully drawn later in 1 of 1, after 0.5 s',
    ]);
    expect(linesOf(cellOf(summary, 'landing', 'a'))).toEqual(['fully drawn · 3 of 3']);
  });

  it('measures runs with unknown cover against fully inside the view', () => {
    // Half of the rectangle hangs below the screen; cover is not reported.
    const half = { x: 100, y: 260, width: 50, height: 20 };
    const runs = [
      exampleRun('inside', 'a', [takeoff], [landing([{ t: 0, ...ON }])]),
      exampleRun('half', 'a', [takeoff], [landing([{ t: 0, ...half }, { t: 1500, ...ON }])]),
      exampleRun('half again', 'a', [takeoff], [landing([{ t: 0, ...half }])]),
    ];
    const summary = summariseSet(runs, 'takeoff');
    const cell = cellOf(summary, 'landing', 'a');
    expect(cell.states).toEqual([
      { state: 'inside the view', count: 1, of: 3 },
      { state: 'partly inside the view', count: 2, of: 3 },
    ]);
    expect(cell.outside).toEqual([]);
    expect(cell.later).toEqual([
      { target: 'fully inside the view', of: 2, later: 1, shortest: 500, longest: 500, never: 1 },
    ]);
    expect(linesOf(cell)).toEqual([
      'inside the view · 1 of 3',
      'partly inside the view · 2 of 3',
      'fully inside the view later in 1 of 2, after 0.5 s · not again in 1 of 2',
    ]);
  });

  it('gives one later line per target, fully drawn first', () => {
    const runs = [
      exampleRun('no cover', 'a', [takeoff], [landing([{ t: 0, ...BELOW }])]),
      exampleRun('cover', 'a', [takeoff], [landing([{ t: 0, ...ON, covered: 0.5 }])]),
    ];
    const cell = cellOf(summariseSet(runs, 'takeoff'), 'landing', 'a');
    expect(cell.later.map(l => l.target)).toEqual(['fully drawn', 'fully inside the view']);
    expect(cell.later.map(laterLine)).toEqual(['not fully drawn again in 1 of 1', 'not fully inside the view again in 1 of 1']);
    expect(cell.states.map(stateLine)).toEqual(['partly drawn · 1 of 2', 'outside the view · 1 of 2']);
  });

  it('writes the later line with never, a range and a single time', () => {
    const never = [1, 2, 3].map(n => exampleRun('never ' + n, 'a', [takeoff], [landing([{ t: 0, ...BELOW, covered: 0 }])]));
    const neverCell = cellOf(summariseSet(never, 'takeoff'), 'landing', 'a');
    expect(neverCell.later).toEqual([{ target: 'fully drawn', of: 3, later: 0, shortest: null, longest: null, never: 3 }]);
    expect(neverCell.later.map(laterLine)).toEqual(['not fully drawn again in 3 of 3']);

    // 400 ms and 440 ms both round to 0.4 s.
    const close = [400, 440].map(wait => exampleRun('wait ' + wait, 'a', [takeoff],
      [landing([{ t: 0, ...BELOW, covered: 0 }, { t: 1000 + wait, ...ON, covered: 0 }])]));
    const closeCell = cellOf(summariseSet(close, 'takeoff'), 'landing', 'a');
    expect(closeCell.later).toEqual([{ target: 'fully drawn', of: 2, later: 2, shortest: 400, longest: 440, never: 0 }]);
    expect(closeCell.later.map(laterLine)).toEqual(['fully drawn later in 2 of 2, after 0.4 s']);

    expect(laterLine({ target: 'fully drawn', of: 3, later: 2, shortest: 400, longest: 900, never: 1 }))
      .toBe('fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3');
    expect(laterLine({ target: 'fully inside the view', of: 2, later: 0, shortest: null, longest: null, never: 2 }))
      .toBe('not fully inside the view again in 2 of 2');
  });

  it('finds the 2nd occurrence of a label in the runs that have it', () => {
    const twice = [{ t: 2200, label: 'takeoff' }, { t: 600, label: 'takeoff' }];
    const runs = [
      exampleRun('r0', 'a', twice, []), exampleRun('r1', 'a', [takeoff], []), exampleRun('r2', 'a', [takeoff], []),
      exampleRun('r3', 'b', twice, []), exampleRun('r4', 'b', [takeoff], []), exampleRun('r5', 'b', [], []),
    ];
    const summary = summariseSet(runs, 'takeoff', 2);
    expect(summary.moment).toEqual({ label: 'takeoff', occurrence: 2 });
    expect(summary.runs.map(r => r.t)).toEqual([2200, null, null, 2200, null, null]);
    expect(summary.withMoment).toEqual([0, 3]);
    expect(summariseSet(runs, 'takeoff').runs.map(r => r.t)).toEqual([600, 1000, 1000, 600, 1000, null]);
    expect(momentTime(runs[0].capture, { label: 'takeoff', occurrence: 3 })).toBeNull();
    expect(summary.names).toEqual([]);
    expect(summary.marks).toEqual([{ label: 'takeoff', count: 5, of: 6, most: 2 }]);
    expect(occurrenceLine(summary.moment, summary.withMoment.length, summary.total)).toBe("2nd 'takeoff' in 2 of 6 recordings");
    expect(missingMoment(summary.moment)).toBe("no 2nd 'takeoff' in this recording");
    expect(missingMoment({ label: 'takeoff', occurrence: 1 })).toBe("no 'takeoff' in this recording");
  });

  it('orders marks most first and breaks a tie by first appearance', () => {
    const runs = [
      // In time order this run shows fell before landed.
      exampleRun('r0', 'a', [{ t: 1500, label: 'landed' }, { t: 500, label: 'fell' }], []),
      exampleRun('r1', 'a', [{ t: 300, label: 'takeoff' }, { t: 1200, label: 'landed' }], []),
      exampleRun('r2', 'a', [{ t: 300, label: 'takeoff' }], []),
    ];
    expect(markCounts(runs)).toEqual([
      { label: 'landed', count: 2, of: 3, most: 1 },
      { label: 'takeoff', count: 2, of: 3, most: 1 },
      { label: 'fell', count: 1, of: 3, most: 1 },
    ]);
    expect(markCounts(runs).map(momentButtonText)).toEqual(['landed · 2 of 3', 'takeoff · 2 of 3', 'fell · 1 of 3']);
    expect(markCounts([exampleRun('r', 'a', [], []), exampleRun('s', 'a', [], [])])).toEqual([]);
  });

  it('gives one build an All cell equal to its build cell', () => {
    const runs = [1, 2].map(n => exampleRun('r' + n, 'a', [takeoff], [landing([{ t: 0, ...ON, covered: 0 }])]));
    const summary = summariseSet(runs, 'takeoff');
    expect(summary.builds).toEqual([{ build: 'a', runs: 2, withMoment: 2 }]);
    expect(setHeading(summary.builds, summary.total)).toBe('2 recordings · 2 of build a');
    const [named] = summary.names;
    expect(named.builds).toHaveLength(1);
    expect({ ...named.all, build: 'a' }).toEqual(named.builds[0]);
    expect(linesOf(named.all)).toEqual(['fully drawn · 2 of 2']);
  });

  it('keeps three builds in first-appearance order and counts a build without the moment', () => {
    const on = [landing([{ t: 0, ...ON, covered: 0 }])];
    const runs = [
      exampleRun('c1', 'c', [takeoff], on), exampleRun('a1', 'a', [takeoff, landed], on),
      exampleRun('b1', 'b', [takeoff, landed], on), exampleRun('c2', 'c', [takeoff], on),
      exampleRun('a2', 'a', [takeoff, landed], on),
    ];
    const summary = summariseSet(runs, 'landed');
    expect(summary.builds).toEqual([
      { build: 'c', runs: 2, withMoment: 0 },
      { build: 'a', runs: 2, withMoment: 2 },
      { build: 'b', runs: 1, withMoment: 1 },
    ]);
    expect(setHeading(summary.builds, summary.total)).toBe('5 recordings · 2 of build c, 2 of build a, 1 of build b');
    const [named] = summary.names;
    expect(named.builds.map(c => c.build)).toEqual(['c', 'a', 'b']);
    expect(named.builds[0]).toEqual({ build: 'c', of: 0, reported: 0, states: [], outside: [], later: [] });
    expect(noMomentInBuild(summary.moment, 2)).toBe("'landed' in 0 of 2 recordings");
    expect(noMomentInBuild(summary.moment, 1)).toBe("'landed' in 0 of 1 recording");
    expect(noMomentInBuild({ label: 'landed', occurrence: 2 }, 3)).toBe("2nd 'landed' in 0 of 3 recordings");
    expect(linesOf(named.builds[1])).toEqual(['fully drawn · 2 of 2']);
    expect(linesOf(named.builds[2])).toEqual(['fully drawn · 1 of 1']);
    expect(linesOf(named.all)).toEqual(['fully drawn · 3 of 3']);
  });

  it('writes the caption, the fixed sentences, the refusals and the skip sentences', () => {
    expect(runCaption(sixRuns[0], 3100)).toBe('ledge-hop-a-1.poltergeist.zip · build a · after 3.1 s');
    expect(NO_MARKS).toBe("None of these recordings names a moment. A call such as mark('takeoff') in the game is what lines recordings up.");
    expect(SET_FOOTNOTE).toBe("Counted from the camera and positions each recording's game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the players noticed.");

    const files = (n: number, size = 1000) => Array.from({ length: n }, () => ({ size }));
    const askTwo = 'Open at least two recordings to see one moment in all of them. For one recording, open it as build A above.';
    expect(setRefusal([])).toBe(askTwo);
    expect(setRefusal(files(1))).toBe(askTwo);
    expect(setRefusal(files(2))).toBeNull();
    expect(setRefusal(files(24))).toBeNull();
    expect(setRefusal(files(25))).toBe('That is 25 recordings. I line up at most 24 at once. Open 24 or fewer.');
    // The count is checked before the size.
    expect(setRefusal(files(25, MAX_SET_BYTES))).toBe('That is 25 recordings. I line up at most 24 at once. Open 24 or fewer.');
    expect(setRefusal(files(3, MAX_SET_BYTES / 2)))
      .toBe('Those recordings weigh 1.5 GB together. I hold up to 1 GB for a set. Open fewer or shorter recordings.');
    expect(setRefusal(files(2, MAX_SET_BYTES / 2))).toBeNull();

    expect(tooFewCaptures(1, 3)).toBe('Only 1 of those 3 files is a capture, so I have nothing to line up.');
    expect(tooFewCaptures(0, 2)).toBe('Only 0 of those 2 files are captures, so I have nothing to line up.');
  });
});
