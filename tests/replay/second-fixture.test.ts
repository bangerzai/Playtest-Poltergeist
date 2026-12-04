import { describe, expect, it } from 'vitest';
import {
  SECOND_FIXTURE_INPUTS,
  bundledFixtures,
  fixtureRecording,
  getBuildId,
  secondFixtureRecording as second,
  validate,
} from '../../src/recording';
import { classifyKey } from '../../src/render/classify';
import { toPresentationState, type PresentationState } from '../../src/render/presentation';
import { roomA } from '../../src/sim/room';
import { initialState, step, type SimState } from '../../src/sim/step';

function liveStates(): PresentationState[] {
  const present = (s: SimState): PresentationState => {
    const draft = toPresentationState(s, roomA, null);
    return toPresentationState(s, roomA, s.keyCollected ? null : classifyKey(draft, roomA, 2));
  };
  let sim = initialState(roomA);
  const out = [present(sim)];
  for (const input of SECOND_FIXTURE_INPUTS) {
    sim = step(sim, input, roomA);
    out.push(present(sim));
  }
  return out;
}

describe('second scripted fixture', () => {
  it('validates and is labeled as a scripted fixture', () => {
    expect(validate(second).ok).toBe(true);
    expect(second.origin).toBe('scripted-fixture');
    expect(second.runId).toBe('fixture-door-first-return');
    expect(second.runLabel).toBe('Fixture: door opened first, then return');
    expect(second.presentationVersion).toBe(2);
    expect(second.buildId).toBe(getBuildId());
    expect(bundledFixtures).toEqual([fixtureRecording, second]);
  });

  it('has gapless ticks', () => {
    second.ticks.forEach((t, i) => expect(t.tick).toBe(i));
    expect(second.ticks).toHaveLength(SECOND_FIXTURE_INPUTS.length + 1);
  });

  it('opens the door, never collects the key, and ends with run_ended', () => {
    expect(second.ticks.some((t) => t.door.open > 0)).toBe(true);
    expect(second.events.some((e) => e.name === 'key_collected')).toBe(false);
    expect(second.events[second.events.length - 1].name).toBe('run_ended');
  });

  it('equals a fresh live run of the scripted inputs', () => {
    expect(second.ticks).toEqual(liveStates());
  });

  it('shares a position with the first fixture: first fully drawn, second fully covered', () => {
    let pair: { a: number; b: number } | undefined;
    for (const a of fixtureRecording.ticks) {
      if (a.keyDrawingState !== 'fully drawn') continue;
      const b = second.ticks.find(
        (t) =>
          t.position.x === a.position.x &&
          t.position.y === a.position.y &&
          t.keyDrawingState === 'fully covered',
      );
      if (b) {
        pair = { a: a.tick, b: b.tick };
        break;
      }
    }
    expect(pair).toBeDefined();
    const pa = fixtureRecording.ticks[pair!.a];
    const pb = second.ticks[pair!.b];
    console.info(
      `shared position (${pa.position.x}, ${pa.position.y}): first fixture tick ${pa.tick} = ${pa.keyDrawingState}, ` +
        `second fixture tick ${pb.tick} = ${pb.keyDrawingState}`,
    );
    expect(pa.keyDrawingState).toBe('fully drawn');
    expect(pb.keyDrawingState).toBe('fully covered');
  });

  it('has a different duration from the first fixture', () => {
    expect(second.ticks.length).not.toBe(fixtureRecording.ticks.length);
    expect(second.ticks.length).toBeLessThan(fixtureRecording.ticks.length);
  });
});
