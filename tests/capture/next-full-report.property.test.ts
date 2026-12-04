import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CameraSample, Capture, ReportTrack, TrackSample } from '../../src/capture/format';
import { nextFullReport, verdictAt, type FullReport } from '../../src/capture/reported';
import { makeCapture } from '../replay/capture-fixture';

// Feature: recorder-checks, Property 17: the next-full-report delay equals an exhaustive walk
/**
 * `nextFullReport` (the brief's "fullyDrawnLater") against a brute-force walk that calls `verdictAt` at every
 * distinct sample time strictly after the query (corrected after review from "at or after"), counting camera
 * times only for a world track. Generated camera and track histories are small and use quarter-unit
 * times and coordinates so that ties between the camera and the track, exact edge contact and exact containment
 * all occur often. The query is drawn from the union of sample times or is any time around them.
 * fast-check prints the seed and the shrunk case on failure.
 * **Validates: Requirements 5.1, 5.2, 5.3**
 */

const TARGETS: readonly FullReport[] = ['fully drawn', 'fully inside the view'];

/** Does this verdict meet the target? `fully inside the view` is the geometric fact, whether or not cover is reported. */
function meets(capture: Capture, track: ReportTrack, s: number, target: FullReport): boolean {
  const v = verdictAt(capture, track, s);
  return target === 'fully drawn' ? v.state === 'fully drawn' : v.onScreen === 1;
}

/**
 * Brute force: every distinct camera or track sample time strictly after t, in order; the first that meets the target.
 * "Later" excludes t itself: the report shows the delay only while the current verdict misses the target, and
 * `tests/replay/capture-reported.test.ts` expects null when the thing already meets it at t and never again.
 * Camera times count only for a world track: a screen track's verdict is measured against the unit square and
 * cannot change at a camera sample (corrected after review; the example test "only checks screen track changes
 * for a projected target" pins this).
 */
function bruteNextFull(capture: Capture, track: ReportTrack, t: number, target: FullReport): number | null {
  const camera = track.space === 'world' ? capture.camera ?? [] : [];
  const times = [...new Set([...camera, ...track.samples].map(sample => sample.t))]
    .filter(s => s > t)
    .sort((a, b) => a - b);
  for (const s of times) if (meets(capture, track, s, target)) return s - t;
  return null;
}

const quarter = (min: number, max: number) => fc.integer({ min: min * 4, max: max * 4 }).map(n => n / 4);
const eighth = (min: number, max: number) => fc.integer({ min: min * 8, max: max * 8 }).map(n => n / 8);
const time = quarter(0, 6);

const cover = fc.option(
  fc.oneof(fc.constantFrom(0, 0.0005, 0.001, 0.0011, 0.3, 0.998, 0.999, 1), fc.double({ min: 0, max: 1, noNaN: true })),
  { nil: undefined },
);

const cameraSample: fc.Arbitrary<CameraSample> = fc.record({
  t: time, x: quarter(0, 10), y: quarter(0, 10), width: quarter(4, 16), height: quarter(4, 16),
});

function trackSample(space: 'world' | 'screen'): fc.Arbitrary<TrackSample> {
  const rect = space === 'world'
    ? { x: quarter(-6, 24), y: quarter(-6, 24), width: quarter(0.25, 10), height: quarter(0.25, 10) }
    : { x: eighth(-0.5, 1.5), y: eighth(-0.5, 1.5), width: eighth(0.125, 1), height: eighth(0.125, 1) };
  const position = fc.record({ t: time, ...rect, covered: cover }).map(({ covered, ...p }) => (covered === undefined ? p : { ...p, covered }));
  const gone = time.map(t => ({ t, gone: true as const }));
  return fc.oneof({ weight: 4, arbitrary: position }, { weight: 1, arbitrary: gone });
}

/** Sorted by time; Array.prototype.sort is stable, so the generated order of equal times is kept as report order. */
const byTime = <T extends { t: number }>(list: T[]) => [...list].sort((a, b) => a.t - b.t);

interface Case { capture: Capture; track: ReportTrack; t: number }

const scenario: fc.Arbitrary<Case> = fc
  .record({
    space: fc.constantFrom('world' as const, 'screen' as const),
    yUp: fc.boolean(),
    hasCamera: fc.boolean(),
  })
  .chain(({ space, yUp, hasCamera }) =>
    fc.record({
      camera: hasCamera ? fc.array(cameraSample, { maxLength: 8 }).map(byTime) : fc.constant(undefined),
      samples: fc.array(trackSample(space), { maxLength: 8 }).map(byTime),
    }).chain(({ camera, samples }) => {
      const union = [...(camera ?? []), ...samples].map(s => s.t);
      const arbitraryTime = fc.oneof(quarter(-1, 7), fc.double({ min: -1, max: 7, noNaN: true }));
      const query = union.length ? fc.oneof({ weight: 3, arbitrary: fc.constantFrom(...union) }, { weight: 1, arbitrary: arbitraryTime }) : arbitraryTime;
      return query.map((t): Case => {
        const track: ReportTrack = { name: 'thing', space, samples };
        const capture = makeCapture({ world: { unit: 'px', yUp }, ...(camera ? { camera } : {}), tracks: [track] });
        return { capture, track, t };
      });
    }),
  );

describe('Feature: recorder-checks, Property 17: the next-full-report delay equals an exhaustive walk', () => {
  it('matches the brute-force walk for both targets, and is null exactly when the walk finds none', () => {
    fc.assert(
      fc.property(scenario, ({ capture, track, t }) => {
        for (const target of TARGETS) {
          const expected = bruteNextFull(capture, track, t, target);
          const actual = nextFullReport(capture, track, t, target);
          expect({ target, delay: actual }).toEqual({ target, delay: expected });
        }
      }),
      { numRuns: 200 },
    );
  });
});
