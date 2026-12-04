import { describe, expect, it } from 'vitest';
import {
  FIXTURE_LABEL,
  buildFixtureRecording,
  buildLegacyFixtureRecording,
  getBuildId,
  parse,
  serialize,
  type Recording,
} from '../../src/recording';
import { stateAt } from '../../src/replay';
import { resolvePresentationVersion } from '../../src/render/version';
import { capture, runLive } from './live-capture';


const BUILD_ID = getBuildId();

const SAMPLES: ReadonlyArray<[string, number, () => Recording]> = [
  ['legacy fixture (presentationVersion absent)', 1, buildLegacyFixtureRecording],
  ['version 2 fixture', 2, buildFixtureRecording],
];

describe.each(SAMPLES)('live run versus reloaded replay: %s', (_name, version, build) => {
  const live = runLive(version);
  const result = parse(serialize(build()));
  if (!result.ok) throw new Error(`fixture reload failed: ${JSON.stringify(result.error)}`);
  const reloaded = result.value;

  it('reloads with the expected presentation version', () => {
    expect(reloaded.presentationVersion).toBe(version === 1 ? undefined : version);
    expect(resolvePresentationVersion(reloaded)).toBe(version);
  });

  const where = (tick: number): string => `[${FIXTURE_LABEL}, build ${reloaded.buildId ?? 'unknown'}, tick ${tick}]`;

  // First tick where the key drawing state leaves "fully drawn": the door leaf crosses the key.
  const after = live.findIndex((c) => c.state.keyDrawingState !== 'fully drawn');
  const before = after - 1;

  it('finds a door-crosses-key change in the live run', () => {
    expect(reloaded.buildId).toBe(BUILD_ID);
    expect(after, `no key drawing change in live run ${where(0)}`).toBeGreaterThan(0);
    expect(live[before]!.state.keyDrawingState).toBe('fully drawn');
    expect(['partly drawn', 'fully covered']).toContain(live[after]!.state.keyDrawingState);
  });

  const compareTick = (tick: number): void => {
    const state = stateAt(reloaded, tick);
    const got = capture(state, resolvePresentationVersion(reloaded));
    const want = live[tick]!;
    expect(got.state, `presentation state differs ${where(tick)}`).toEqual(want.state);
    expect(got.commands, `draw commands differ ${where(tick)}`).toEqual(want.commands);
    expect(got.ctxCalls, `canvas calls differ ${where(tick)}`).toEqual(want.ctxCalls);
  };

  it('has the same number of ticks live and reloaded', () => {
    expect(reloaded.ticks.length, `tick count ${where(live.length - 1)}`).toBe(live.length);
  });

  it('matches live captures when seeking forward through the whole run', () => {
    for (let t = 0; t < live.length; t++) compareTick(t);
  });

  it('matches live captures at the ticks before and after the door crosses the key, seeking backward', () => {
    const final = live.length - 1;
    for (let t = final; t >= 0; t--) compareTick(t);
    compareTick(after);
    compareTick(before);
    expect(stateAt(reloaded, before).keyDrawingState, `before ${where(before)}`).toBe('fully drawn');
    expect(
      ['partly drawn', 'fully covered'],
      `after ${where(after)}`,
    ).toContain(stateAt(reloaded, after).keyDrawingState);
    // Forward again across the change after seeking backward.
    compareTick(before);
    compareTick(after);
  });
});
