import { describe, expect, it } from 'vitest';
import { createFrameSeeker, LEAD_IN, type SeekResult } from '../../src/capture/frameSeek';
import seekerSource from '../../src/capture/frameSeek.ts?raw';

/**
 * Feature: recorder-checks, regression cases kept from Properties 7 and 8 (frame-seeker.property.test.ts): their two
 * shrunk cases, plus the far end of the generated regime, a first aim past the end of the video, a dropped last
 * frame, and a dropped frame from a stress run that used to exhaust the try budget.
 * **Validates: Requirements 3.1, 3.2**
 *
 * Each case is a scripted fixture: the same deterministic model video the properties use (it shows the latest kept
 * frame whose presentation start is at or before the current time, the lead-in code before the first kept frame,
 * and clamps a seek to [0, duration] as videoFigure.ts does). It is not a decoder.
 */

const MAX_TRIES = (() => {
  const match = /const\s+MAX_TRIES\s*=\s*(\d+)\s*;/.exec(seekerSource);
  if (!match) throw new Error('MAX_TRIES not found in src/capture/frameSeek.ts');
  return Number(match[1]);
})();

interface Fixture { gaps: number[]; offset: number; jitter: number[]; leadIn: number; start: number; dropped: number[] }

function modelVideo(p: Fixture) {
  const dropped = new Set(p.dropped);
  const t0 = Math.max(0, -p.offset) + 40 + p.start;
  const frames: { t: number }[] = [];
  for (let k = 0, t = t0; k < p.gaps.length; t += p.gaps[k], k++) frames.push({ t });
  const starts = frames.map((f, k) => {
    if (dropped.has(k)) return null;
    const span = Math.min(p.gaps[k - 1] ?? p.gaps[k], p.gaps[k]);
    return p.leadIn + f.t + p.offset + p.jitter[k] * span;
  });
  const kept = starts.flatMap((s, k) => (s === null ? [] : [k]));
  const last = kept[kept.length - 1];
  const duration = starts[last]! + p.gaps[last];
  let time = 0, seeks = 0;
  return {
    frames,
    seeks: () => seeks,
    async seekTo(seconds: number) { seeks++; time = Math.max(0, Math.min(seconds * 1000, duration)); },
    readCode() {
      let shown = LEAD_IN;
      for (const k of kept) if (starts[k]! <= time) shown = k;
      return shown;
    },
  };
}

async function request(p: Fixture, k: number): Promise<{ result: SeekResult; seeks: number; onScreen: number }> {
  const video = modelVideo(p);
  const result = await createFrameSeeker(video.frames, video.seekTo, video.readCode)(k);
  return { result, seeks: video.seeks(), onScreen: video.readCode() };
}

describe('frame seeker regressions (scripted fixtures)', () => {
  it('shows the only frame of a video that opens with a 367 ms lead-in (Property 7 shrunk case)', async () => {
    const { result, seeks, onScreen } = await request(
      { gaps: [10], offset: 0, jitter: [0], leadIn: 367, start: 0, dropped: [] }, 0);
    expect(result).toEqual({ frame: 0, exact: true });
    expect(seeks).toBeLessThanOrEqual(MAX_TRIES);
    expect(onScreen).toBe(0);
  });

  it('settles a dropped frame behind a 365 ms lead-in on the kept frame before it (Property 8 shrunk case)', async () => {
    const { result, onScreen } = await request(
      { gaps: [10, 10], offset: 0, jitter: [0, 0], leadIn: 365, start: 0, dropped: [1] }, 1);
    expect(result).toEqual({ frame: 0, exact: false });
    expect(onScreen).toBe(0);
  });

  it('shows a 2 ms frame behind a 3 s lead-in with the encoder 2 s late (far end of the regime)', async () => {
    // Frame 0 starts 5004 ms after its recorded time and frame 1 starts 2 ms later; nothing tells the first request.
    const { result, seeks, onScreen } = await request(
      { gaps: [10, 10], offset: 2000, jitter: [0.4, -0.4], leadIn: 3000, start: 0, dropped: [] }, 0);
    expect(result).toEqual({ frame: 0, exact: true });
    expect(seeks).toBeLessThanOrEqual(MAX_TRIES);
    expect(onScreen).toBe(0);
  });

  it('shows the first of two frames when the encoder runs 2 s early and the first aim is past the end', async () => {
    // Frame 0 is recorded at 2040 ms but starts at 40 ms in a 240 ms video, so every seek past the end shows frame 1.
    const { result, seeks, onScreen } = await request(
      { gaps: [100, 100], offset: -2000, jitter: [0, 0], leadIn: 0, start: 0, dropped: [] }, 0);
    expect(result).toEqual({ frame: 0, exact: true });
    expect(seeks).toBeLessThanOrEqual(MAX_TRIES);
    expect(onScreen).toBe(0);
  });

  it('settles a dropped last frame on the frame before it in two seeks (the proving step past the spread bound)', async () => {
    // Frame 2 was not kept, so the video ends on frame 1. One step of 1.875 gaps past a read of frame 1 still shows
    // frame 1, which proves frame 2 absent under the 40% jitter bound.
    const { result, seeks, onScreen } = await request(
      { gaps: [40, 40, 40], offset: 0, jitter: [0, 0, 0], leadIn: 0, start: 0, dropped: [2] }, 2);
    expect(result).toEqual({ frame: 1, exact: false });
    expect(seeks).toBe(2);
    expect(onScreen).toBe(1);
  });

  it('settles a dropped frame in an early-running video within the try budget (stress seed 11, extremes only)', async () => {
    // The first aim is past the end. Stepping back by one gap landed on frame 35 again because of jitter; halving
    // from 0 then cost the whole budget (17 seeks). Halving from where frame 34 can start at the earliest does not.
    const { result, seeks, onScreen } = await request({
      gaps: [100, 10, 100, 100, 100, 10, 10, 100, 10, 100, 100, 100, 10, 10, 100, 10, 100, 10, 10, 100, 100, 10, 10, 100,
        10, 100, 10, 10, 10, 100, 10, 100, 100, 10, 10, 10, 10, 10, 100, 100, 100, 100, 10, 100, 10, 10, 10, 100, 100,
        100, 100, 100, 100, 10, 100],
      jitter: [-0.4, 0.4, 0.4, 0.4, 0.4, -0.4, -0.4, -0.4, -0.4, 0.4, 0.4, -0.4, 0.4, 0.4, -0.4, -0.4, -0.4, -0.4, -0.4,
        0.4, 0.4, 0.4, 0.4, 0.4, -0.4, 0.4, -0.4, 0.4, -0.4, 0.4, -0.4, -0.4, -0.4, -0.4, 0.4, -0.4, -0.4, 0.4, 0.4,
        0.4, 0.4, 0.4, -0.4, -0.4, -0.4, 0.4, -0.4, 0.4, 0.4, -0.4, 0.4, -0.4, 0.4, -0.4, -0.4],
      offset: -2000, leadIn: 0, start: 484,
      dropped: [0, 1, 2, 8, 11, 12, 14, 16, 17, 18, 26, 27, 29, 30, 32, 34, 36, 37, 38, 42, 44, 45, 48, 49, 50],
    }, 34);
    expect(result).toEqual({ frame: 33, exact: false });
    expect(seeks).toBeLessThanOrEqual(MAX_TRIES);
    expect(onScreen).toBe(33);
  });
});
