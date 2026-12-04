import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createFrameSeeker, LEAD_IN, type SeekResult } from '../../src/capture/frameSeek';
import seekerSource from '../../src/capture/frameSeek.ts?raw';

/**
 * Feature: recorder-checks, Properties 7–10: the frame seeker finds the frame it was asked for.
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4**
 *
 * The thing under test is the controller from `createFrameSeeker`. The video is a deterministic model (a scripted
 * fixture, not a decoder): it shows the latest kept frame whose presentation start is at or before the current
 * time, and the lead-in code before the first kept frame. It cannot show that a real `<video>` presents what the
 * model assumes.
 */

/** The controller's own try limit, read from its source so the property follows any change to it. */
const MAX_TRIES = (() => {
  const match = /const\s+MAX_TRIES\s*=\s*(\d+)\s*;/.exec(seekerSource);
  if (!match) throw new Error('MAX_TRIES not found in src/capture/frameSeek.ts');
  return Number(match[1]);
})();

interface VideoParams {
  /** Recorded gap after frame k, in ms (10..100). The last one is how long the final frame lasts in the video. */
  gaps: number[];
  /** Constant difference between video time and recorded time, in ms (-2000..2000). */
  offset: number;
  /** Per-frame jitter as a fraction (-0.4..0.4) of the smaller gap next to the frame. */
  jitter: number[];
  /** Length of the lead-in that opens the video, in ms (0..3000). */
  leadIn: number;
  /** Recorded time of frame 0 beyond the earliest that keeps every presentation time at or after the lead-in, ms. */
  start: number;
  /** Indices the encoder did not keep. At least one frame is kept. */
  dropped: number[];
}

interface ModelVideo {
  frames: { t: number }[];
  /** Presentation start of each frame in video ms, or null when dropped. */
  starts: (number | null)[];
  kept: number[];
  duration: number;
  seekTo: (seconds: number) => Promise<void>;
  readCode: () => number;
  /** seekTo calls since the last reset. */
  seeks: () => number;
  resetSeeks: () => void;
  /** Holds the next seekTo until the returned release is called. */
  holdNextSeek: () => () => void;
}

function modelVideo(p: VideoParams): ModelVideo {
  const n = p.gaps.length;
  const dropped = new Set(p.dropped);
  const t0 = Math.max(0, -p.offset) + 40 + p.start;
  const frames: { t: number }[] = [];
  for (let k = 0, t = t0; k < n; t += p.gaps[k], k++) frames.push({ t });
  const starts = frames.map((f, k) => {
    if (dropped.has(k)) return null;
    // Jitter scaled by the smaller adjacent gap keeps presentation starts strictly increasing (by >= 20% of a gap).
    const span = Math.min(p.gaps[k - 1] ?? p.gaps[k], p.gaps[k]);
    return p.leadIn + f.t + p.offset + p.jitter[k] * span;
  });
  const kept = starts.flatMap((s, k) => (s === null ? [] : [k]));
  const last = kept[kept.length - 1];
  const duration = starts[last]! + p.gaps[last];
  let time = 0;
  let count = 0;
  let hold: Promise<void> | null = null;
  return {
    frames,
    starts,
    kept,
    duration,
    async seekTo(seconds) {
      count++;
      const pending = hold;
      hold = null;
      // As videoFigure.ts does, a seek lands within [0, duration].
      time = Math.max(0, Math.min(seconds * 1000, duration));
      if (pending) await pending;
    },
    readCode() {
      let shown = LEAD_IN;
      for (const k of kept) if (starts[k]! <= time) shown = k;
      return shown;
    },
    seeks: () => count,
    resetSeeks: () => { count = 0; },
    holdNextSeek() {
      let release!: () => void;
      hold = new Promise<void>(resolve => { release = resolve; });
      return release;
    },
  };
}

/** The result a request for frame k must settle with: k itself when kept, else the nearest earlier kept frame. */
function expectedFor(video: ModelVideo, k: number): SeekResult {
  if (video.starts[k] !== null) return { frame: k, exact: true };
  let before = -1;
  for (const j of video.kept) if (j < k) before = j;
  return { frame: before, exact: false };
}

const videoParams: fc.Arbitrary<VideoParams> = fc.integer({ min: 1, max: 60 }).chain(n =>
  fc.record({
    gaps: fc.array(fc.integer({ min: 10, max: 100 }), { minLength: n, maxLength: n }),
    offset: fc.integer({ min: -2000, max: 2000 }),
    jitter: fc.array(fc.double({ min: -0.4, max: 0.4, noNaN: true }), { minLength: n, maxLength: n }),
    leadIn: fc.integer({ min: 0, max: 3000 }),
    start: fc.integer({ min: 0, max: 500 }),
    dropped: fc.subarray(Array.from({ length: n }, (_, k) => k), { maxLength: n - 1 }),
  }),
);

/** Throws with the seed, the shrink path and the shrunk case when a property fails. */
function seedReporter<Ts>(name: string) {
  return (details: fc.RunDetails<Ts>): void => {
    if (!details.failed) return;
    const error = details.errorInstance instanceof Error ? details.errorInstance.message : String(details.errorInstance);
    throw new Error(
      `${name} failed. seed=${details.seed} path=${details.counterexamplePath} ` +
        `counterexample=${JSON.stringify(details.counterexample)}\n${error}`,
    );
  };
}

const TIMEOUT = 60_000;

describe('frame seeker against a model video (scripted fixture)', () => {
  it('reads the try limit from the controller', () => {
    expect(MAX_TRIES).toBeGreaterThan(0);
  });

  // Feature: recorder-checks, Property 7: every kept frame is shown exactly within the try budget
  it('Property 7: every kept frame is shown exactly within the try budget', async () => {
    const name = 'Property 7';
    const arb = videoParams.chain(p => {
      const kept = Array.from({ length: p.gaps.length }, (_, k) => k).filter(k => !p.dropped.includes(k));
      return fc.tuple(fc.constant(p), fc.array(fc.constantFrom(...kept), { minLength: 1, maxLength: 5 }));
    });
    await fc.assert(
      fc.asyncProperty(arb, async ([p, requests]) => {
        const video = modelVideo(p);
        const show = createFrameSeeker(video.frames, video.seekTo, video.readCode);
        for (const [i, k] of requests.entries()) {
          video.resetSeeks();
          const result = await show(k);
          const where = `[scripted fixture, request ${i} for frame ${k} of ${video.frames.length}, ` +
            `${video.kept.length}/${video.frames.length} kept, ${video.seeks()} seeks]`;
          expect(result, `not shown exactly ${where}`).toEqual({ frame: k, exact: true });
          expect(video.seeks(), `over the try budget of ${MAX_TRIES} ${where}`).toBeLessThanOrEqual(MAX_TRIES);
          expect(video.readCode(), `video left on another frame ${where}`).toBe(k);
        }
      }),
      { numRuns: 200, reporter: seedReporter(name) },
    );
  }, TIMEOUT);

  // Feature: recorder-checks, Property 8: a dropped frame resolves to the nearest earlier kept frame
  it('Property 8: a dropped frame resolves to the nearest earlier kept frame', async () => {
    const name = 'Property 8';
    // A dropped frame with at least one kept frame before it, so "the nearest earlier kept frame" exists.
    const arb = fc.integer({ min: 2, max: 60 }).chain(n =>
      fc.record({
        gaps: fc.array(fc.integer({ min: 10, max: 100 }), { minLength: n, maxLength: n }),
        offset: fc.integer({ min: -2000, max: 2000 }),
        jitter: fc.array(fc.double({ min: -0.4, max: 0.4, noNaN: true }), { minLength: n, maxLength: n }),
        leadIn: fc.integer({ min: 0, max: 3000 }),
        start: fc.integer({ min: 0, max: 500 }),
        firstKept: fc.integer({ min: 0, max: n - 2 }),
        target: fc.integer({ min: 1, max: n - 1 }),
        others: fc.subarray(Array.from({ length: n }, (_, k) => k)),
      }).filter(r => r.target > r.firstKept).map(({ firstKept, target, others, ...rest }): [VideoParams, number] => {
        const dropped = new Set(others.filter(k => k !== firstKept));
        dropped.add(target);
        for (let k = 0; k < firstKept; k++) dropped.add(k);
        return [{ ...rest, dropped: [...dropped].sort((a, b) => a - b) }, target];
      }),
    );
    await fc.assert(
      fc.asyncProperty(arb, async ([p, k]) => {
        const video = modelVideo(p);
        const show = createFrameSeeker(video.frames, video.seekTo, video.readCode);
        const expected = expectedFor(video, k);
        const result = await show(k);
        const where = `[scripted fixture, dropped frame ${k} of ${video.frames.length}, ` +
          `${video.kept.length}/${video.frames.length} kept, ${video.seeks()} seeks]`;
        expect(result, `not the nearest earlier kept frame ${where}`).toEqual(expected);
        expect(video.readCode(), `video left on another frame ${where}`).toBe(expected.frame);
      }),
      { numRuns: 150, reporter: seedReporter(name) },
    );
  }, TIMEOUT);

  // Feature: recorder-checks, Property 9: the newest overlapping request wins
  it('Property 9: the newest overlapping request wins', async () => {
    const name = 'Property 9';
    const arb = videoParams.chain(p => {
      const n = p.gaps.length;
      const firstKept = Array.from({ length: n }, (_, k) => k).find(k => !p.dropped.includes(k))!;
      // Requests whose answer is defined: kept frames, or dropped frames after the first kept one.
      const answerable = Array.from({ length: n }, (_, k) => k).filter(k => k >= firstKept);
      return fc.tuple(fc.constant(p), fc.array(fc.constantFrom(...answerable), { minLength: 1, maxLength: 6 }));
    });
    await fc.assert(
      fc.asyncProperty(arb, async ([p, batch]) => {
        const video = modelVideo(p);
        const announced: { result: SeekResult; requested: number }[] = [];
        const show = createFrameSeeker(video.frames, video.seekTo, video.readCode,
          (result, requested) => announced.push({ result, requested }));
        const release = video.holdNextSeek();
        const promises = batch.map(k => show(k));      // all made while the first seek is held
        release();
        const results = await Promise.all(promises);
        const newest = batch[batch.length - 1];
        const expected = expectedFor(video, newest);
        const where = `[scripted fixture, batch ${JSON.stringify(batch)} of ${video.frames.length} frames, ` +
          `${video.kept.length}/${video.frames.length} kept]`;
        for (const r of results) expect(r, `a caller did not settle with the newest request ${where}`).toEqual(expected);
        expect(announced, `announced something other than the newest request ${where}`)
          .toEqual([{ result: expected, requested: newest }]);
        expect(video.readCode(), `video left on another frame ${where}`).toBe(expected.frame);
      }),
      { numRuns: 100, reporter: seedReporter(name) },
    );
  }, TIMEOUT);

  // Feature: recorder-checks, Property 10: a bad index is rejected without seeking
  it('Property 10: a bad index is rejected without seeking', async () => {
    const name = 'Property 10';
    const arb = videoParams.chain(p => {
      const n = p.gaps.length;
      const bad = fc.oneof(
        fc.double().filter(x => !Number.isInteger(x)),        // fractions, NaN, ±Infinity
        fc.integer({ min: -1_000_000, max: -1 }),
        fc.integer({ min: n, max: n + 1_000_000 }),
        fc.constantFrom(NaN, Infinity, -Infinity, n, -1, 0.5, Number.MAX_SAFE_INTEGER + 2),
      );
      return fc.tuple(fc.constant(p), bad);
    });
    await fc.assert(
      fc.asyncProperty(arb, async ([p, k]) => {
        const video = modelVideo(p);
        let announced = 0;
        const show = createFrameSeeker(video.frames, video.seekTo, video.readCode, () => { announced++; });
        const where = `[scripted fixture, index ${String(k)} of ${video.frames.length} frames]`;
        await expect(show(k), `not rejected ${where}`).rejects.toBeInstanceOf(RangeError);
        expect(video.seeks(), `seeked for a bad index ${where}`).toBe(0);
        expect(announced, `announced a bad index ${where}`).toBe(0);
      }),
      { numRuns: 100, reporter: seedReporter(name) },
    );
  }, TIMEOUT);
});
