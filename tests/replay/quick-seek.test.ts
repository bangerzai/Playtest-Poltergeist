import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildFixtureRecording,
  buildLegacyFixtureRecording,
  parse,
  serialize,
  type Recording,
} from '../../src/recording';
import { initialViewerState, seek, stateAt } from '../../src/replay';
import { buildScene } from '../../src/render/scene';
import { resolvePresentationVersion } from '../../src/render/version';
import { roomA } from '../../src/sim/room';
import { runLive, type Capture } from './live-capture';

/**
 * Fast, fully deterministic seek check run by the replay-check save hook (`test:replay:quick`).
 * Fixed seed, 30 runs, both fixtures, no browser. Complements Property 1 in
 * seek-order.property.test.ts, which uses 100 runs and a random seed.
 */

const SEED = 20261125;
const NUM_RUNS = 30;

function reload(build: () => Recording): Recording {
  const result = parse(serialize(build()));
  if (!result.ok) throw new Error(`fixture reload failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

function shown(recording: Recording, target: number): Pick<Capture, 'state' | 'commands'> {
  const viewer = seek(initialViewerState(recording.ticks.length - 1), target);
  const state = stateAt(recording, viewer.tick);
  return { state, commands: buildScene(state, roomA, resolvePresentationVersion(recording)) };
}

/** Ticks where the door or the key drawing state differs from the previous tick. */
function changeTicks(live: readonly Capture[]): number[] {
  const out: number[] = [];
  for (let t = 1; t < live.length; t++) {
    const a = live[t - 1]!.state;
    const b = live[t]!.state;
    if (a.door.open !== b.door.open || a.keyDrawingState !== b.keyDrawingState) out.push(t);
  }
  return out;
}

const SAMPLES: ReadonlyArray<[string, number, () => Recording]> = [
  ['legacy fixture', 1, buildLegacyFixtureRecording],
  ['version 2 fixture', 2, buildFixtureRecording],
];

describe.each(SAMPLES)('quick seek check: %s', (_name, version, build) => {
  const live = runLive(version);
  const recording = reload(build);
  const final = live.length - 1;
  const changes = changeTicks(live);

  it('has door or key drawing changes to check', () => {
    expect(recording.ticks.length).toBe(live.length);
    expect(changes.length).toBeGreaterThan(0);
  });

  it('shows the live door and key states just before and at every change tick', () => {
    for (const t of changes) {
      for (const tick of [t - 1, t]) {
        const got = shown(recording, tick);
        expect(got.state.door.open, `door at tick ${tick}`).toBe(live[tick]!.state.door.open);
        expect(got.state.keyDrawingState, `key drawing at tick ${tick}`).toBe(live[tick]!.state.keyDrawingState);
        expect(got.state).toEqual(live[tick]!.state);
      }
    }
  });

  it('shows the live capture at every seek in any order (seed fixed)', () => {
    const targets = [...new Set([0, final, ...changes, ...changes.map((t) => t - 1)])];
    fc.assert(
      fc.property(fc.shuffledSubarray(targets, { minLength: targets.length, maxLength: targets.length }), (ticks) => {
        for (const t of ticks) {
          const got = shown(recording, t);
          expect(got.state, `state differs from live at tick ${t}`).toEqual(live[t]!.state);
          expect(got.commands, `scene differs from live at tick ${t}`).toEqual(live[t]!.commands);
        }
      }),
      { numRuns: NUM_RUNS, seed: SEED },
    );
  });
});
