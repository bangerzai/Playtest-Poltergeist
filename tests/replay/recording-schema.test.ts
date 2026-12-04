import { describe, expect, it } from 'vitest';
import { parse, serialize, validate, type Recording } from '../../src/recording';

function sample(): Recording {
  return {
    schemaVersion: 1,
    roomRevision: 'A',
    runId: 'run-1',
    runLabel: 'Run 1',
    origin: 'scripted-fixture',
    tickRate: 30,
    viewport: { width: 640, height: 360 },
    buildId: 'test',
    ticks: [0, 1, 2].map((tick) => ({
      tick,
      position: { x: 200 + tick * 4, y: 300 },
      facing: 'right' as const,
      camera: { x: 0, y: 0 },
      door: { open: 0 },
      keyCollected: tick === 2,
      keyDrawingState: tick === 2 ? null : ('fully drawn' as const),
    })),
    events: [
      { name: 'room_entered', tick: 0, seq: 0 },
      { name: 'key_collected', tick: 2, seq: 0 },
      { name: 'run_ended', tick: 2, seq: 1 },
    ],
  };
}

describe('recording schema', () => {
  it('round-trips a valid recording', () => {
    const rec = sample();
    const result = parse(serialize(rec));
    expect(result).toEqual({ ok: true, value: rec });
  });

  it('names the failing field', () => {
    const rec = sample();
    rec.tickRate = 500;
    const r = validate(rec);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ kind: 'invalid-field', field: 'tickRate' });

    const bad = sample();
    bad.ticks[1].keyDrawingState = null;
    const r2 = validate(bad);
    if (!r2.ok && r2.error.kind === 'invalid-field') expect(r2.error.field).toBe('ticks[1].keyDrawingState');
    else throw new Error('expected invalid-field');
  });

  const fieldOf = (data: unknown): string | undefined => {
    const r = validate(data);
    return r.ok ? undefined : 'field' in r.error ? r.error.field : r.error.kind;
  };

  it('enforces the Requirement 6.1 ranges at their boundaries', () => {
    const cases: [string, (r: any) => void, boolean][] = [
      ['schemaVersion 0', (r) => (r.schemaVersion = 0), false],
      ['tickRate 0', (r) => (r.tickRate = 0), false],
      ['tickRate 240', (r) => (r.tickRate = 240), true],
      ['tickRate 241', (r) => (r.tickRate = 241), false],
      ['tickRate 30.5', (r) => (r.tickRate = 30.5), false],
      ['viewport.width 0', (r) => (r.viewport.width = 0), false],
      ['viewport.width 16384', (r) => (r.viewport.width = 16384), true],
      ['viewport.height 16385', (r) => (r.viewport.height = 16385), false],
      ['runId empty', (r) => (r.runId = ''), false],
      ['runId 64 chars', (r) => (r.runId = 'a'.repeat(64)), true],
      ['runId 65 chars', (r) => (r.runId = 'a'.repeat(65)), false],
      ['runLabel empty', (r) => (r.runLabel = ''), false],
      ['runLabel 65 chars', (r) => (r.runLabel = 'a'.repeat(65)), false],
      ['origin invalid', (r) => (r.origin = 'bot'), false],
    ];
    for (const [name, mutate, ok] of cases) {
      const rec: any = sample();
      mutate(rec);
      expect(validate(rec).ok, name).toBe(ok);
    }
  });

  it('names the field for missing fields, bad ticks and bad events', () => {
    const missing: any = sample();
    delete missing.runId;
    expect(fieldOf(missing)).toBe('runId');

    const gap: any = sample();
    gap.ticks[1].tick = 5;
    expect(fieldOf(gap)).toBe('ticks[1].tick');

    const evTick: any = sample();
    evTick.events[1].tick = 3;
    expect(fieldOf(evTick)).toBe('events[1].tick');

    const evSeq: any = sample();
    evSeq.events[2].seq = 0;
    expect(fieldOf(evSeq)).toBe('events[2].seq');

    const evName: any = sample();
    evName.events[0].name = 'door_opened';
    expect(fieldOf(evName)).toBe('events[0].name');

    expect(fieldOf(null)).toBe('recording');
  });

  it('rejects fields outside the schema so no personal data is carried', () => {
    const top: any = sample();
    top.playerName = 'Sam';
    expect(fieldOf(top)).toBe('playerName');

    const tick: any = sample();
    tick.ticks[2].deviceId = 'abc';
    expect(fieldOf(tick)).toBe('ticks[2].deviceId');

    const ev: any = sample();
    ev.events[0].note = 'free text';
    expect(fieldOf(ev)).toBe('events[0].note');

    const vp: any = sample();
    vp.viewport.account = 'x';
    expect(fieldOf(vp)).toBe('viewport.account');
  });

  it('round-trips every origin tag and a recording without buildId', () => {
    for (const origin of ['human', 'developer', 'scripted-fixture'] as const) {
      const rec = { ...sample(), origin };
      expect(parse(serialize(rec))).toEqual({ ok: true, value: rec });
    }
    const noBuild: any = sample();
    delete noBuild.buildId;
    expect(parse(serialize(noBuild))).toEqual({ ok: true, value: noBuild });
  });

  it('rejects an unsupported schema version and invalid JSON', () => {
    const r = validate({ ...sample(), schemaVersion: 2 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ kind: 'unsupported-version', declared: 2, supported: [1] });
    const j = parse('{nope');
    if (!j.ok) expect(j.error.kind).toBe('invalid-json');
    else throw new Error('expected failure');
  });
});
