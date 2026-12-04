import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CameraSample, Capture, PositionSample, ReportRect, ReportTrack, TrackSample } from '../../src/capture/format';
import { afterTime, sampleAt, worldExtent } from '../../src/capture/reported';
import { makeCapture } from '../replay/capture-fixture';

/**
 * Sample index (`afterTime`, `sampleAt`) and world bounds (`worldExtent`) from `src/capture/reported.ts`,
 * each against a plain definition written independently here: a linear scan for the index, and a separate
 * min/max fold for the extent. Times are small integers so repeated times (ties) are common, and coordinates are
 * quarter units so every edge sum is exact in floating point. Inputs are sorted by time, as `format.ts` sorts them
 * on import; that sorting is not re-tested here. fast-check prints the seed and the shrunk case on failure.
 */

const quarter = (min: number, max: number) => fc.integer({ min: min * 4, max: max * 4 }).map(n => n / 4);
const sampleTime = fc.integer({ min: 0, max: 12 });
/** Queries land on sample times, between them and outside the range on either side. */
const query = fc.oneof(fc.integer({ min: -2, max: 14 }), quarter(-2, 14), fc.constantFrom(-Infinity, Infinity));
const byTime = <T extends { t: number }>(list: T[]) => [...list].sort((a, b) => a.t - b.t);

const rect = { x: quarter(-20, 20), y: quarter(-20, 20), width: quarter(0, 10), height: quarter(0, 10) };
const positioned: fc.Arbitrary<PositionSample> = fc.record(
  { t: sampleTime, ...rect, covered: fc.double({ min: 0, max: 1, noNaN: true }) },
  { requiredKeys: ['t', 'x', 'y', 'width', 'height'] },
);
const gone: fc.Arbitrary<TrackSample> = sampleTime.map(t => ({ t, gone: true as const }));
const trackSamples = fc.array(fc.oneof({ weight: 3, arbitrary: positioned }, { weight: 1, arbitrary: gone }), { maxLength: 14 })
  .map(byTime);
const cameraSamples = fc.array(fc.record<CameraSample>({ t: sampleTime, ...rect }), { maxLength: 8 }).map(byTime);
const track: fc.Arbitrary<ReportTrack> = fc.record({
  name: fc.constantFrom('key', 'door', 'sign', 'cursor'),
  space: fc.constantFrom<'world' | 'screen'>('world', 'screen'),
  samples: trackSamples,
});

// Feature: recorder-checks, Property 22: afterTime equals a linear scan
/** **Validates: Requirements 7.1** */
describe('Property 22: afterTime equals a linear scan', () => {
  it('returns the count of samples at or before the query', () => {
    fc.assert(
      fc.property(fc.array(sampleTime.map(t => ({ t })), { maxLength: 20 }).map(byTime), query, (samples, t) => {
        const scan = samples.filter(sample => sample.t <= t).length;
        expect(afterTime(samples, t)).toBe(scan);
      }),
      { numRuns: 300 },
    );
  });
});

// Feature: recorder-checks, Property 23: sampleAt returns the in-force positioned sample
/** **Validates: Requirements 7.2** */
describe('Property 23: sampleAt returns the in-force positioned sample', () => {
  it('returns the last sample at or before the query, or undefined when that is gone or nothing precedes', () => {
    fc.assert(
      fc.property(trackSamples, query, (samples, t) => {
        let inForce: TrackSample | undefined;
        for (const sample of samples) if (sample.t <= t) inForce = sample;
        const expected = inForce && !('gone' in inForce) ? inForce : undefined;
        expect(sampleAt(samples, t)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});

// Feature: recorder-checks, Property 24: worldExtent is the tightest world bounds
/** **Validates: Requirements 7.3** */
describe('Property 24: worldExtent is the tightest world bounds', () => {
  it('spans the min and max edges of world camera and positioned world track rectangles only', () => {
    fc.assert(
      fc.property(fc.option(cameraSamples, { nil: undefined }), fc.option(fc.array(track, { maxLength: 4 }), { nil: undefined }), (camera, tracks) => {
        const capture: Capture = { ...makeCapture(), camera, tracks };
        const included: ReportRect[] = [...(camera ?? [])];
        for (const tr of tracks ?? []) {
          if (tr.space !== 'world') continue;
          for (const s of tr.samples) if (!('gone' in s)) included.push(s);
        }
        const extent = worldExtent(capture);
        if (included.length === 0) {
          expect(extent).toBeUndefined();
          return;
        }
        const left = included.reduce((m, r) => (r.x < m ? r.x : m), included[0].x);
        const bottom = included.reduce((m, r) => (r.y < m ? r.y : m), included[0].y);
        const right = included.reduce((m, r) => (r.x + r.width > m ? r.x + r.width : m), included[0].x + included[0].width);
        const top = included.reduce((m, r) => (r.y + r.height > m ? r.y + r.height : m), included[0].y + included[0].height);
        expect(extent).toEqual({ x: left, y: bottom, width: right - left, height: top - bottom });
      }),
      { numRuns: 200 },
    );
  });
});
