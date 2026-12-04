import fc from 'fast-check';
import type {
  CameraSample, CaptureInput, CaptureMark, FramesCapture, ReportTrack, ReportWorld, TrackSample,
} from '../../src/capture/format';
import { JPEG } from './capture-fixture';

/**
 * fast-check arbitraries for parsed captures, shaped like what `parseCapture` returns for a
 * version 1 file: frames sorted with distinct times, inputs and marks sorted by time (stable),
 * camera and track samples only at listed frame times. These are scripted fixtures, not plays.
 */

/** A few keys, so presses and releases of the same key interleave. */
const KEYS = ['a', ' ', 'ArrowRight', 'Shift'] as const;
/** A few labels, so marks repeat and carry occurrence numbers above 1. */
const MARK_LABELS = ['takeoff', 'landed', 'tapped Hook'] as const;
const TRACK_NAMES = ['player', 'Hook', 'sign', 'crate'] as const;

/** Stable sort by time, as the capture reader does. */
function byTime<T extends { t: number }>(items: T[]): T[] {
  return items.map((item, i) => ({ item, i })).sort((a, b) => a.item.t - b.item.t || a.i - b.i).map(e => e.item);
}

/** A finite double; `-0` becomes `0`, since a capture read from JSON never holds `-0`. */
const real = (min: number, max: number) => fc.double({ min, max, noNaN: true }).map(v => v + 0);
const unit = real(0, 1);
const time = (max: number) => fc.integer({ min: 0, max });

/** Strictly increasing frame times, starting anywhere from 0 to 100 ms. */
const frameTimes = fc
  .tuple(fc.integer({ min: 0, max: 100 }), fc.array(fc.integer({ min: 1, max: 300 }), { maxLength: 24 }))
  .map(([start, gaps]) => gaps.reduce((times, gap) => [...times, times[times.length - 1] + gap], [start]));

/** A key input, sometimes without a key (the reader allows it; the plan skips it). */
const keyInput = (maxT: number): fc.Arbitrary<CaptureInput> =>
  fc.record({
    t: time(maxT),
    kind: fc.constantFrom('keydown', 'keyup'),
    key: fc.option(fc.constantFrom(...KEYS), { nil: undefined, freq: 10 }),
  }).map(({ key, ...rest }) => (key === undefined ? rest : { ...rest, key }));

/** A pointer input, sometimes without a position (the plan reuses the last one or skips it). */
const pointerInput = (maxT: number): fc.Arbitrary<CaptureInput> =>
  fc.record({
    t: time(maxT),
    kind: fc.constantFrom('pointerdown', 'pointermove', 'pointerup'),
    at: fc.option(fc.tuple(unit, unit), { nil: undefined, freq: 10 }),
  }).map(({ at, ...rest }) => (at === undefined ? rest : { ...rest, x: at[0], y: at[1] }));

/** Inputs may run past the last frame, as a game can record input after its final frame. */
const inputs = (lastFrame: number) =>
  fc.array(fc.oneof(keyInput(lastFrame + 600), pointerInput(lastFrame + 600)), { maxLength: 40 }).map(byTime);

/** Marks mostly at frame times, sometimes between them or after the last frame. */
const marks = (frames: number[]): fc.Arbitrary<CaptureMark[]> =>
  fc.array(
    fc.record({
      t: fc.oneof({ weight: 3, arbitrary: fc.constantFrom(...frames) }, { weight: 1, arbitrary: time(frames[frames.length - 1] + 300) }),
      label: fc.constantFrom(...MARK_LABELS),
    }),
    { maxLength: 8 },
  ).map(byTime);

const worldRect = fc.record({
  x: real(-2000, 2000),
  y: real(-2000, 2000),
  width: real(1, 400),
  height: real(1, 400),
});
const screenRect = fc.record({
  x: unit, y: unit,
  width: real(0.01, 1),
  height: real(0.01, 1),
});
const cameraRect = fc.record({
  x: real(-2000, 2000),
  y: real(-2000, 2000),
  width: real(100, 2000),
  height: real(100, 2000),
});

/** A camera sample at the first frame and at most of the others; a report holds until the next. */
const camera = (frames: number[]): fc.Arbitrary<CameraSample[]> =>
  fc.array(fc.option(cameraRect, { nil: undefined, freq: 4 }), { minLength: frames.length, maxLength: frames.length })
    .chain(rows => cameraRect.map(first =>
      rows.flatMap((rect, i): CameraSample[] => {
        const r = i === 0 ? rect ?? first : rect;
        return r ? [{ t: frames[i], ...r }] : [];
      })));

/** One track: per frame no report, a rectangle (optionally with covered), or gone. */
const track = (name: string, frames: number[]): fc.Arbitrary<ReportTrack> =>
  fc.record({ space: fc.constantFrom<'world' | 'screen'>('world', 'screen'), trail: fc.option(fc.boolean(), { nil: undefined }) })
    .chain(({ space, trail }) => {
      const rect = space === 'world' ? worldRect : screenRect;
      const sample = fc.oneof(
        { weight: 1, arbitrary: fc.constant<'none'>('none') },
        { weight: 1, arbitrary: fc.constant<'gone'>('gone') },
        { weight: 6, arbitrary: fc.record({ rect, covered: fc.option(unit, { nil: undefined }) }) },
      );
      return fc.array(sample, { minLength: frames.length, maxLength: frames.length }).map((cells): ReportTrack => {
        const samples: TrackSample[] = cells.flatMap((cell, i): TrackSample[] => {
          const t = frames[i];
          if (cell === 'none') return [];
          if (cell === 'gone') return [{ t, gone: true }];
          return [{ t, ...cell.rect, ...(cell.covered !== undefined && { covered: cell.covered }) }];
        });
        return { name, space, ...(trail !== undefined && { trail }), samples };
      });
    });

const tracks = (frames: number[]): fc.Arbitrary<ReportTrack[]> =>
  fc.subarray([...TRACK_NAMES]).chain(names => (names.length ? fc.tuple(...names.map(name => track(name, frames))) : fc.constant([])));

const world: fc.Arbitrary<ReportWorld> = fc.record({ unit: fc.constantFrom('px', 'm', 'tiles'), yUp: fc.boolean() });

/** A valid parsed version 1 capture with mixed key and pointer inputs and optional reported positions. */
export const arbitraryCapture: fc.Arbitrary<FramesCapture> = frameTimes.chain(frames =>
  fc.record({
    size: fc.record({ width: fc.integer({ min: 160, max: 1920 }), height: fc.integer({ min: 90, max: 1080 }) }),
    fps: fc.constantFrom(4, 10, 30),
    build: fc.constantFrom('a', 'b'),
    inputs: inputs(frames[frames.length - 1]),
    marks: marks(frames),
    world: fc.option(world, { nil: undefined }),
    camera: fc.option(camera(frames), { nil: undefined, freq: 4 }),
    tracks: fc.option(tracks(frames), { nil: undefined, freq: 4 }),
  }).map(({ size, fps, build, inputs, marks, world, camera, tracks }): FramesCapture => ({
    format: 'poltergeist-capture', version: 1, game: 'ledge-hop', build,
    startedAt: '2026-12-03T10:00:00.000Z', size, fps,
    frames: frames.map(t => ({ t, image: JPEG })),
    inputs, marks,
    ...(world !== undefined && { world }),
    ...(camera !== undefined && { camera }),
    ...(tracks !== undefined && { tracks }),
  })),
);
