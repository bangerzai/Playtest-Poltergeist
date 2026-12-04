import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FIXTURE_LABEL,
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
 * Feature: playtest-poltergeist, Property 1: seek order does not change what is shown.
 * **Validates: Requirements 8.1, 8.2, 8.3, 8.5**
 */

/** The replay path under test: seeks the viewer to a target and returns what it presents. */
type ReplayPath = (recording: Recording, target: number, previousTargets: readonly number[]) => Pick<Capture, 'state' | 'commands'>;

/** Viewer-state seek, then stateAt, then buildScene. Keeps no state between seeks. */
const realReplay: ReplayPath = (recording, target) => {
  const viewer = seek(initialViewerState(recording.ticks.length - 1), target);
  const state = stateAt(recording, viewer.tick);
  return { state, commands: buildScene(state, roomA, resolvePresentationVersion(recording)) };
};

function reload(build: () => Recording): Recording {
  const result = parse(serialize(build()));
  if (!result.ok) throw new Error(`fixture reload failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

/** Ticks 0, final, and the ticks immediately before and after every door or key-drawing change. */
function mandatoryTicks(live: readonly Capture[]): number[] {
  const final = live.length - 1;
  const set = new Set<number>([0, final]);
  for (let t = 1; t <= final; t++) {
    const a = live[t - 1]!.state;
    const b = live[t]!.state;
    if (a.door.open !== b.door.open || a.keyDrawingState !== b.keyDrawingState) {
      set.add(t - 1);
      set.add(t);
    }
  }
  return [...set].sort((x, y) => x - y);
}

/** 1..100 seek targets in generated order that always contain every mandatory tick. */
function seekSequence(final: number, mandatory: readonly number[]): fc.Arbitrary<number[]> {
  const maxExtra = Math.max(0, 100 - mandatory.length);
  return fc
    .array(fc.integer({ min: 0, max: final }), { maxLength: maxExtra })
    .chain((extras) => {
      const all = [...mandatory, ...extras];
      return fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length });
    });
}

/** Throws with the seed and the ordered tick sequence when the property fails. */
function seedReporter(details: fc.RunDetails<[number[]]>): void {
  if (!details.failed) return;
  const ticks = details.counterexample?.[0];
  throw new Error(
    `Property 1 failed. seed=${details.seed} path=${details.counterexamplePath} ` +
      `tickSequence=${JSON.stringify(ticks)}\n${details.errorInstance instanceof Error ? details.errorInstance.message : String(details.errorInstance)}`,
  );
}

function checkSeekOrder(
  replay: ReplayPath,
  recording: Recording,
  live: readonly Capture[],
  mandatory: readonly number[],
  params: { seed?: number } = {},
): void {
  const final = live.length - 1;
  fc.assert(
    fc.property(seekSequence(final, mandatory), (ticks) => {
      const visited: number[] = [];
      for (const t of ticks) {
        const got = replay(recording, t, visited);
        visited.push(t);
        const where = `[${FIXTURE_LABEL}, build ${recording.buildId ?? 'unknown'}, tick ${t}, after seeks ${JSON.stringify(visited.slice(0, -1))}]`;
        expect(got.state, `presentation state differs from live ${where}`).toEqual(live[t]!.state);
        expect(got.commands, `scene commands differ from live ${where}`).toEqual(live[t]!.commands);
      }
    }),
    { numRuns: 100, reporter: seedReporter, ...params },
  );
}

const SAMPLES: ReadonlyArray<[string, number, () => Recording]> = [
  ['legacy fixture', 1, buildLegacyFixtureRecording],
  ['version 2 fixture', 2, buildFixtureRecording],
];

describe.each(SAMPLES)('Property 1: seek order does not change what is shown: %s', (_name, version, build) => {
  const live = runLive(version);
  const recording = reload(build);
  const mandatory = mandatoryTicks(live);

  it('has a mandatory tick set with door and key-drawing changes', () => {
    const final = live.length - 1;
    expect(recording.ticks.length).toBe(live.length);
    expect(mandatory).toContain(0);
    expect(mandatory).toContain(final);
    expect(mandatory.length).toBeGreaterThan(2);
    expect(mandatory.length).toBeLessThanOrEqual(100);
  });

  it('replay equals the live capture at every seek, whatever the earlier seeks', () => {
    checkSeekOrder(realReplay, recording, live, mandatory);
  });

  it('can fail: an order-dependent stub is caught and reported with seed and tick sequence', () => {
    // Stale replay: seeking backward shows the previously visited tick.
    const stale: ReplayPath = (rec, target, previous) => {
      const last = previous[previous.length - 1];
      const shown = last !== undefined && target < last ? last : target;
      const state = stateAt(rec, shown);
      return { state, commands: buildScene(state, roomA, version) };
    };
    let message = '';
    try {
      checkSeekOrder(stale, recording, live, mandatory, { seed: 42 });
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    expect(message).toMatch(/seed=42\b/);
    expect(message).toMatch(/tickSequence=\[\d+(,\d+)*\]/);
    expect(message).toContain('differs from live');
  });
});
