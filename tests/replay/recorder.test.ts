import { describe, expect, it } from 'vitest';
import { Recorder, buildFixtureRecording, fixtureRecording, getBuildId, validate } from '../../src/recording';
import { initialState, step, type SimInput, type SimState } from '../../src/sim/step';

describe('build identifier', () => {
  it('is set from getBuildId() by default on new runs and on the fixture', () => {
    const id = getBuildId();
    expect(id).not.toBe('');
    expect(new Recorder({ origin: 'human' }).finish().buildId).toBe(id);
    expect(buildFixtureRecording().buildId).toBe(id);
    expect(fixtureRecording.buildId).toBe(id);
    expect(new Recorder({ buildId: 'override' }).finish().buildId).toBe('override');
  });
});

function run(inputs: SimInput[], origin: 'scripted-fixture' | 'human' = 'scripted-fixture') {
  const rec = new Recorder({ origin, buildId: 'test' });
  let s: SimState = initialState();
  rec.record(s);
  for (const input of inputs) {
    s = step(s, input);
    rec.record(s);
  }
  return rec.finish();
}

describe('Recorder', () => {
  it('early end yields run_ended and gapless ticks', () => {
    const r = run([{ right: true }, { right: true }, { endRun: true }]);
    expect(r.ticks.map((t) => t.tick)).toEqual([0, 1, 2, 3]);
    expect(r.events).toEqual([
      { name: 'room_entered', tick: 0, seq: 0 },
      { name: 'run_ended', tick: 3, seq: 0 },
    ]);
    expect(r.runLabel).toBe('Run 1');
    expect(validate(r).ok).toBe(true);
  });

  it('key pickup yields key_collected and a null drawing state after', () => {
    // Start (200,300); walk right to the key area (distance <= 4 from key rect at x 440..464, y 250..274).
    const inputs: SimInput[] = [];
    for (let i = 0; i < 59; i++) inputs.push({ right: true }); // x = 436
    for (let i = 0; i < 7; i++) inputs.push({ up: true }); // y = 272
    inputs.push({ pickup: true });
    const r = run(inputs);
    const ev = r.events.find((e) => e.name === 'key_collected');
    expect(ev).toBeDefined();
    const at = ev!.tick;
    expect(r.ticks[at - 1].keyDrawingState).not.toBeNull();
    expect(r.ticks[at].keyCollected).toBe(true);
    expect(r.ticks[at].keyDrawingState).toBeNull();
    expect(validate(r).ok).toBe(true);
  });

  it('tags origin and gives each run a unique ID', () => {
    const a = run([]);
    const b = run([], 'human');
    expect(a.origin).toBe('scripted-fixture');
    expect(b.origin).toBe('human');
    expect(a.runId).not.toBe(b.runId);
  });
});
