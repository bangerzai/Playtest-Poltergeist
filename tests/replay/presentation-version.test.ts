import { describe, expect, it } from 'vitest';
import { parse, serialize, validate, type Recording } from '../../src/recording';
import { buildScene } from '../../src/render/scene';
import { classifyKey } from '../../src/render/classify';
import {
  CURRENT_PRESENTATION_VERSION,
  PRESENTATION_VERSIONS,
  resolvePresentationVersion,
} from '../../src/render/version';
import { roomA } from '../../src/sim/room';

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
    ticks: [0, 1].map((tick) => ({
      tick,
      position: { x: 200 + tick * 4, y: 300 },
      facing: 'right' as const,
      camera: { x: 0, y: 0 },
      door: { open: 0 },
      keyCollected: false,
      keyDrawingState: 'fully drawn' as const,
    })),
    events: [{ name: 'room_entered', tick: 0, seq: 0 }],
  };
}

describe('presentationVersion', () => {
  it('exposes supported versions and the current version', () => {
    expect(PRESENTATION_VERSIONS).toEqual([1, 2]);
    expect(CURRENT_PRESENTATION_VERSION).toBe(2);
  });

  it('accepts the field absent, 1 and 2', () => {
    expect(validate(sample()).ok).toBe(true);
    for (const v of [1, 2]) expect(validate({ ...sample(), presentationVersion: v }).ok).toBe(true);
  });

  it.each([3, 1.5, '2', 0, null])('rejects %j naming the field and supported versions', (bad) => {
    const r = validate({ ...sample(), presentationVersion: bad });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatchObject({ kind: 'invalid-field', field: 'presentationVersion' });
      expect(r.error.message).toContain('presentationVersion');
      expect(r.error.message).toContain('declared');
      expect(r.error.message).toContain('1, 2');
    }
  });

  it('resolves a missing version to 1', () => {
    expect(resolvePresentationVersion(sample())).toBe(1);
    expect(resolvePresentationVersion({ ...sample(), presentationVersion: 2 })).toBe(2);
  });

  it('legacy recording round-trips without gaining the field and replays as version 1', () => {
    const rec = sample();
    const r = parse(serialize(rec));
    expect(r).toEqual({ ok: true, value: rec });
    if (!r.ok) return;
    expect('presentationVersion' in r.value).toBe(false);
    const v = resolvePresentationVersion(r.value);
    for (const ps of r.value.ticks) {
      expect(buildScene(ps, roomA, v)).toEqual(buildScene(ps, roomA));
      expect(classifyKey(ps, roomA, v)).toEqual(classifyKey(ps, roomA));
    }
  });
});
