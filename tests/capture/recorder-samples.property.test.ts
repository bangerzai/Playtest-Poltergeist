import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder, type FramesCapture, type ReportTrack } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { JPEG } from '../replay/capture-fixture';

/**
 * The recorder's reporting block (`camera`, `track`, `untrack` and the per-frame `sample`) against a reference
 * recorder. Scripts interleave reports with waits that let the frames-mode interval grab frames every 250 ms
 * (fps 4) under fake timers, the harness of `tests/replay/capture-report-recorder.test.ts` copied here.
 * Generated values sit on the recorder's own precision (hundredths in the world, ten-thousandths on screen and
 * for cover), so its rounding is the identity and the reference needs no rounding of its own. Small value pools
 * make repeated reports, and so de-duplication, common. These are scripted fixtures, not playtests.
 * fast-check prints the seed and the shrunk script on failure.
 * **Validates: Requirements 6.1, 6.2, 6.3, 6.4**
 */

const FPS = 4;
const FRAME_MS = 1000 / FPS;

type Rect = { x: number; y: number; width: number; height: number };
type Options = { trail?: boolean; covered?: number | boolean };
type Latest = Rect & { covered?: number } | { gone: true };
type Good =
  | { kind: 'camera'; value: Rect }
  | { kind: 'track'; name: string; value: Rect | { screen: Rect }; options?: Options }
  | { kind: 'untrack'; name: string };
type Bad = { kind: 'bad'; method: 'camera' | 'track' | 'untrack'; args: unknown[] };
type Op = Good | Bad | { kind: 'wait'; ms: number };

const WORLD_NAMES = ['sign', 'door', 'lamp key', 'n'.repeat(60)] as const;
const SCREEN_NAMES = ['hook', 'hud', 'badge'] as const;
const ALL_NAMES: readonly string[] = [...WORLD_NAMES, ...SCREEN_NAMES];

// ---------- reference recorder: latest value per stream, appended at a frame when it differs ----------

type Snapshot = { t: number; camera: Rect | undefined; tracks: Map<string, Latest> };

function referenceRecorder() {
  let camera: Rect | undefined;
  const tracks = new Map<string, { name: string; space: 'world' | 'screen'; trail?: true; latest: Latest; framed: boolean }>();
  const snapshots: Snapshot[] = [];
  return {
    snapshots,
    apply(op: Good) {
      if (op.kind === 'camera') camera = { ...op.value };
      else if (op.kind === 'untrack') {
        const track = tracks.get(op.name);
        if (track) track.latest = { gone: true };
      } else {
        const space = 'screen' in op.value ? 'screen' : 'world';
        const rect: Rect & { covered?: number } = { ...('screen' in op.value ? op.value.screen : op.value) };
        const cover = op.options?.covered;
        if (cover !== undefined) rect.covered = Number(cover);
        let track = tracks.get(op.name);
        if (!track) tracks.set(op.name, track = { name: op.name, space, latest: rect, framed: false });
        if (op.options?.trail) track.trail = true;
        track.latest = rect;
      }
    },
    sample(t: number) {
      for (const track of tracks.values()) track.framed = true;
      snapshots.push({ t, camera: camera && { ...camera }, tracks: new Map([...tracks].map(([n, tr]) => [n, { ...tr.latest }])) });
    },
    /** Tracks written to the capture: those alive at some frame, in first-report order. */
    meta() {
      return [...tracks.values()].filter(track => track.framed)
        .map(({ name, space, trail }) => ({ name, space, ...(trail && { trail }) }));
    },
    hasCamera: () => snapshots.some(s => s.camera),
  };
}

// ---------- harness (copied from capture-report-recorder.test.ts) ----------

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(JPEG);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage() {}, fillRect() {} })) as never);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function run(ops: readonly Op[]) {
  const r = createRecorder(document.createElement('canvas'), { mode: 'frames', fps: FPS });
  const ref = referenceRecorder();
  r.start();
  ref.sample(0);
  let elapsed = 0;
  for (const [i, op] of ops.entries()) {
    if (op.kind === 'wait') {
      const before = Math.floor(elapsed / FRAME_MS);
      elapsed += op.ms;
      vi.advanceTimersByTime(op.ms);
      for (let k = before + 1; k <= Math.floor(elapsed / FRAME_MS); k++) ref.sample(k * FRAME_MS);
      continue;
    }
    const method = op.kind === 'bad' ? op.method : op.kind;
    const args = op.kind === 'bad' ? op.args
      : op.kind === 'camera' ? [op.value]
      : op.kind === 'untrack' ? [op.name]
      : op.options === undefined ? [op.name, op.value] : [op.name, op.value, op.options];
    try {
      (r[method] as (...a: unknown[]) => void)(...args);
    } catch (error) {
      throw new Error(`op ${i} (${method}) threw: ${String(error)}`);
    }
    if (op.kind !== 'bad') ref.apply(op);
  }
  const cap = r.stop();
  expect(cap.frames.map(f => f.t)).toEqual(ref.snapshots.map(s => s.t));
  return { cap, ref };
}

const strip = <T extends { t: number }>(sample: T | undefined) => {
  if (!sample) return undefined;
  const { t: _t, ...rest } = sample;
  return rest;
};
const valueAt = <T extends { t: number }>(samples: readonly T[], t: number) =>
  strip(samples.filter(s => s.t <= t).at(-1));

/** Every frame's latest value is what the written samples say at that frame; same tracks, spaces, trails and world. */
function expectLatestAtEveryFrame(cap: FramesCapture, ref: ReturnType<typeof referenceRecorder>) {
  expect((cap.tracks ?? []).map(({ name, space, trail }) => ({ name, space, ...(trail && { trail }) }))).toStrictEqual(ref.meta());
  const worldTrack = (cap.tracks ?? []).some(track => track.space === 'world');
  expect(cap.world).toStrictEqual(ref.hasCamera() || worldTrack ? { unit: 'px', yUp: false } : undefined);
  for (const snap of ref.snapshots) {
    expect(valueAt(cap.camera ?? [], snap.t), `camera at ${snap.t}`).toStrictEqual(snap.camera);
    for (const name of ALL_NAMES) {
      const track = cap.tracks?.find(tr => tr.name === name);
      expect(valueAt(track?.samples ?? [], snap.t), `${name} at ${snap.t}`).toStrictEqual(snap.tracks.get(name));
    }
  }
}

type Stream = { label: string; samples: readonly { t: number; gone?: true; x?: number; y?: number; width?: number; height?: number; covered?: number }[] };
const streams = (cap: FramesCapture): Stream[] => [
  { label: 'camera', samples: cap.camera ?? [] },
  ...(cap.tracks ?? []).map((track: ReportTrack) => ({ label: track.name, samples: track.samples })),
];
const FIELDS = ['gone', 'x', 'y', 'width', 'height', 'covered'] as const;

// ---------- generators ----------

const scaled = (places: number, min: number, max: number, common: number[]) => fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...common) },
  { weight: 1, arbitrary: fc.integer({ min: min * 10 ** places, max: max * 10 ** places }).map(k => k / 10 ** places) },
);
const worldRect: fc.Arbitrary<Rect> = fc.record({
  x: scaled(2, -1000, 1000, [0, 10, -3.25]), y: scaled(2, -1000, 1000, [0, 20]),
  width: scaled(2, 0.01, 500, [3, 0.01]), height: scaled(2, 0.01, 500, [4]),
});
const screenRect: fc.Arbitrary<Rect> = fc.record({
  x: scaled(4, -2, 2, [0, 0.5432]), y: scaled(4, -2, 2, [0.25]),
  width: scaled(4, 0.0001, 2, [0.1, 0.0001]), height: scaled(4, 0.0001, 2, [0.2]),
});
const cover = fc.oneof(fc.boolean(), fc.constantFrom(0, 1, 0.5), fc.integer({ min: 0, max: 10_000 }).map(k => k / 10_000));
const options: fc.Arbitrary<Options | undefined> = fc.option(
  fc.record({ trail: fc.boolean(), covered: cover }, { requiredKeys: [] }), { nil: undefined });

const goodOp: fc.Arbitrary<Good> = fc.oneof(
  fc.record({ kind: fc.constant('camera' as const), value: worldRect }),
  fc.record({ kind: fc.constant('track' as const), name: fc.constantFrom(...WORLD_NAMES), value: worldRect, options }),
  fc.record({ kind: fc.constant('track' as const), name: fc.constantFrom(...SCREEN_NAMES),
    value: screenRect.map(screen => ({ screen })), options }),
  fc.record({ kind: fc.constant('untrack' as const), name: fc.constantFrom(...ALL_NAMES) }),
);
const waitOp = fc.oneof(
  { weight: 3, arbitrary: fc.constant(FRAME_MS) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: 400 }) },
).map(ms => ({ kind: 'wait' as const, ms }));

const badNumber = fc.constantFrom<unknown>(NaN, Infinity, -Infinity, '10', null, undefined);
const badRect: fc.Arbitrary<unknown> = fc.oneof(
  fc.tuple(worldRect, fc.constantFrom('x', 'y', 'width', 'height'), badNumber).map(([r, k, v]) => ({ ...r, [k]: v })),
  fc.tuple(worldRect, fc.constantFrom('width', 'height'), fc.constantFrom(0, -0.01, -1, -0.001)).map(([r, k, v]) => ({ ...r, [k]: v })),
  fc.tuple(worldRect, fc.constantFrom('x', 'y', 'width', 'height')).map(([r, k]) => {
    const copy: Record<string, unknown> = { ...r };
    delete copy[k];
    return copy;
  }),
  fc.constantFrom<unknown>(null, undefined, 'rect', 7, [], {}),
);
const badName = fc.constantFrom<unknown>('', '   ', 'x'.repeat(61), null, undefined, 42, {});
const badOptions = fc.oneof(
  fc.constantFrom<unknown>(-0.1, 1.1, NaN, Infinity, 'half', null).map(covered => ({ covered })),
  fc.constantFrom<unknown>('yes', 1, null).map(trail => ({ trail })),
  fc.constant<unknown>(null),
);
const badOp: fc.Arbitrary<Bad> = fc.oneof(
  badRect.map(v => ({ kind: 'bad' as const, method: 'camera' as const, args: [v] })),
  fc.tuple(fc.constantFrom(...WORLD_NAMES), badRect).map(([n, v]) => ({ kind: 'bad' as const, method: 'track' as const, args: [n, v] })),
  fc.tuple(fc.constantFrom(...SCREEN_NAMES), badRect).map(([n, v]) => ({ kind: 'bad' as const, method: 'track' as const, args: [n, { screen: v }] })),
  fc.tuple(fc.constantFrom(...WORLD_NAMES), worldRect, badOptions)
    .map(([n, v, o]) => ({ kind: 'bad' as const, method: 'track' as const, args: [n, v, o] })),
  fc.tuple(fc.constantFrom(...SCREEN_NAMES), screenRect, badOptions)
    .map(([n, v, o]) => ({ kind: 'bad' as const, method: 'track' as const, args: [n, { screen: v }, o] })),
  fc.tuple(badName, worldRect).map(([n, v]) => ({ kind: 'bad' as const, method: 'track' as const, args: [n, v] })),
  badName.map(n => ({ kind: 'bad' as const, method: 'untrack' as const, args: [n] })),
);

const goodScript = fc.array(fc.oneof({ weight: 3, arbitrary: goodOp }, { weight: 2, arbitrary: waitOp }), { minLength: 10, maxLength: 80, size: 'max' });
const mixedScript = fc.array(fc.oneof(
  { weight: 3, arbitrary: goodOp }, { weight: 2, arbitrary: waitOp }, { weight: 3, arbitrary: badOp },
), { minLength: 10, maxLength: 80, size: 'max' });

// ---------- properties ----------

describe('recorder reporting block', () => {
  // Feature: recorder-checks, Property 18: each written sample is the latest value at its frame
  it('writes, at every frame, the latest value reported at or before it', () => {
    fc.assert(fc.property(goodScript, ops => {
      const { cap, ref } = run(ops);
      expectLatestAtEveryFrame(cap, ref);
    }), { numRuns: 150 });
  });

  // Feature: recorder-checks, Property 19: no two equal samples in a row
  it('never writes two equal samples in a row for the camera or any track', () => {
    fc.assert(fc.property(goodScript, ops => {
      const { cap } = run(ops);
      for (const { label, samples } of streams(cap)) {
        for (let i = 1; i < samples.length; i++) {
          const a = samples[i - 1]!, b = samples[i]!;
          expect(FIELDS.every(f => a[f] === b[f]), `${label} samples ${i - 1} and ${i} are equal`).toBe(false);
        }
      }
    }), { numRuns: 150 });
  });

  // Feature: recorder-checks, Property 20: sample times are listed frame times in order
  it('stamps every sample with a listed frame time, in non-decreasing order', () => {
    fc.assert(fc.property(goodScript, ops => {
      const { cap } = run(ops);
      const frameTimes = new Set(cap.frames.map(f => f.t));
      for (const { label, samples } of streams(cap)) {
        for (const [i, s] of samples.entries()) {
          expect(frameTimes.has(s.t), `${label} sample ${i} at ${s.t} is not a frame time`).toBe(true);
          if (i) expect(s.t, `${label} sample ${i} goes back in time`).toBeGreaterThanOrEqual(samples[i - 1]!.t);
        }
      }
    }), { numRuns: 150 });
  });

  // Feature: recorder-checks, Property 21: bad values never throw and the last good value survives
  it('ignores malformed reports without throwing and keeps the last good value', () => {
    fc.assert(fc.property(mixedScript, ops => {
      const { cap, ref } = run(ops);
      expectLatestAtEveryFrame(cap, ref);
    }), { numRuns: 150 });
  });
});
