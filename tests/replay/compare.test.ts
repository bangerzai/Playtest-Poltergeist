import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildFixtureRecording, type Recording } from '../../src/recording';
import type { KeyDrawingState } from '../../src/render/presentation';
import {
  advanceBoth,
  compatibility,
  createComparison,
  findSharedLocation,
  findSharedLocationDetailed,
  ghostLabel,
  pauseBoth,
  playBoth,
  seekSelected,
  selectGhost,
  stepSelectedBack,
  stepSelectedForward,
} from '../../src/replay';

type Patch = { tick: number; x?: number; y?: number; state?: KeyDrawingState | null; collected?: boolean };

/** Fresh fixture copy with a far-away park position everywhere, then specific ticks patched. */
function synth(patches: Patch[]): Recording {
  const rec = buildFixtureRecording();
  rec.ticks = rec.ticks.map((t) => ({
    ...t,
    position: { x: -1000 - t.tick, y: -1000 },
    keyCollected: false,
    keyDrawingState: 'partly drawn' as KeyDrawingState,
  }));
  for (const p of patches) {
    const t = rec.ticks[p.tick]!;
    if (p.x !== undefined) t.position = { x: p.x, y: p.y ?? 0 };
    if (p.collected) {
      t.keyCollected = true;
      t.keyDrawingState = null;
    } else if (p.state !== undefined) t.keyDrawingState = p.state;
  }
  return rec;
}

const D: KeyDrawingState = 'fully drawn';
const C: KeyDrawingState = 'fully covered';

describe('compatibility', () => {
  it('accepts the same revision', () => {
    expect(compatibility(buildFixtureRecording(), buildFixtureRecording())).toEqual({ ok: true });
  });

  it('rejects different revisions and names both', () => {
    const a = buildFixtureRecording();
    const b = { ...buildFixtureRecording(), roomRevision: 'B' };
    const r = compatibility(a, b);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain(`revision ${a.roomRevision}`);
      expect(r.message).toContain('revision B');
      expect(r.message).toContain('Ghost 1');
    }
  });

  it('never compares a recording with a tick gap', () => {
    const a = buildFixtureRecording();
    const gap = buildFixtureRecording();
    gap.ticks.splice(5, 1);
    const r = compatibility(a, gap);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('tick 5');
  });

  it('never compares an unavailable revision, even when both match', () => {
    const x = { ...buildFixtureRecording(), roomRevision: 'Z' };
    const r = compatibility(x, { ...x });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('"Z"');
  });
});

describe('comparison state', () => {
  it('labels ghosts', () => {
    expect([ghostLabel(0), ghostLabel(1)]).toEqual(['Ghost 1', 'Ghost 2']);
  });

  it('single run has one slot at tick 0, paused', () => {
    const rec = buildFixtureRecording();
    const c = createComparison(rec);
    expect(c.slots).toHaveLength(1);
    expect(c.selected).toBe(0);
    expect(c.slots[0]!.viewer).toEqual({ tick: 0, playing: false, finalTick: rec.ticks.length - 1, error: null });
    expect(selectGhost(c, 1)).toBe(c);
  });

  it('two runs make two slots; selection and stepping leave the other ghost alone', () => {
    const c0 = createComparison(buildFixtureRecording(), buildFixtureRecording());
    expect(c0.slots).toHaveLength(2);
    let c = stepSelectedForward(stepSelectedForward(c0));
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([2, 0]);
    c = selectGhost(c, 1);
    expect(c.selected).toBe(1);
    c = seekSelected(c, 40);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([2, 40]);
    c = stepSelectedBack(c);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([2, 39]);
    c = seekSelected(c, 99999);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([2, 39]);
    expect(c.slots[1]!.viewer.error).not.toBeNull();
    expect(c0.slots[0]!.viewer.tick).toBe(0); // immutable
  });
});

describe('advanceBoth', () => {
  it('holds the shorter ghost at its final tick and ends when both are final', () => {
    const long = buildFixtureRecording();
    const short = buildFixtureRecording();
    short.ticks = short.ticks.slice(0, 4); // final tick 3
    let c = playBoth(createComparison(long, short));
    c = advanceBoth(c);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([1, 1]);
    c = advanceBoth(advanceBoth(c));
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([3, 3]);
    expect(c.slots.map((s) => s.ended)).toEqual([false, true]);
    expect(c.playing).toBe(true);
    c = advanceBoth(c);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([4, 3]);
    const finalLong = long.ticks.length - 1;
    while (c.playing) c = advanceBoth(c);
    expect(c.slots.map((s) => s.viewer.tick)).toEqual([finalLong, 3]);
    expect(c.slots.map((s) => s.ended)).toEqual([true, true]);
    expect(c.playing).toBe(false);
  });

  it('is a no-op while paused', () => {
    const c = createComparison(buildFixtureRecording(), buildFixtureRecording());
    expect(advanceBoth(c)).toBe(c);
    expect(advanceBoth(pauseBoth(playBoth(c)))).toEqual(pauseBoth(playBoth(c)));
  });
});

describe('findSharedLocation', () => {
  it('finds drawn vs covered at an identical position, lowest ticks first (either order)', () => {
    const a = synth([
      { tick: 9, x: 50, y: 7, state: D },
      { tick: 4, x: 50, y: 7, state: D },
      { tick: 12, x: 80, y: 7, state: D },
    ]);
    const b = synth([
      { tick: 20, x: 50, y: 7, state: C },
      { tick: 15, x: 50, y: 7, state: C },
      { tick: 3, x: 80, y: 7, state: C },
    ]);
    expect(findSharedLocation(a, b)).toEqual({
      tickA: 4,
      tickB: 15,
      position: { x: 50, y: 7 },
      stateA: D,
      stateB: C,
    });
    expect(findSharedLocation(b, a)).toEqual({
      tickA: 3,
      tickB: 12,
      position: { x: 80, y: 7 },
      stateA: C,
      stateB: D,
    });
  });

  it('prefers the lowest tickA across positions', () => {
    const a = synth([
      { tick: 8, x: 10, y: 0, state: D },
      { tick: 2, x: 30, y: 0, state: D },
    ]);
    const b = synth([
      { tick: 1, x: 10, y: 0, state: C },
      { tick: 30, x: 30, y: 0, state: C },
    ]);
    expect(findSharedLocation(a, b)).toMatchObject({ tickA: 2, tickB: 30 });
  });

  it('returns null with a reason when both runs have the same state', () => {
    const a = synth([{ tick: 3, x: 5, y: 5, state: D }]);
    const b = synth([{ tick: 6, x: 5, y: 5, state: D }]);
    expect(findSharedLocation(a, b)).toBeNull();
    const r = findSharedLocationDetailed(a, b);
    expect(r.found).toBe(false);
    if (!r.found) expect(r.reason).toContain('fully covered');
  });

  it('requires both x and y to match', () => {
    const a = synth([{ tick: 3, x: 5, y: 5, state: D }]);
    const b = synth([{ tick: 6, x: 5, y: 6, state: C }]);
    expect(findSharedLocation(a, b)).toBeNull();
  });

  it('ignores ticks where the key is collected', () => {
    const a = synth([{ tick: 3, x: 5, y: 5, state: D }]);
    const b = synth([{ tick: 6, x: 5, y: 5, collected: true }]);
    expect(findSharedLocation(a, b)).toBeNull();
  });

  it('property: any non-null result satisfies the definition and is minimal', () => {
    const stateArb = fc.constantFrom<KeyDrawingState | 'collected'>(D, C, 'partly drawn', 'outside the viewport', 'collected');
    const recArb = fc.array(fc.tuple(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 2 }), stateArb), {
      minLength: 1,
      maxLength: 12,
    });
    const base = buildFixtureRecording();
    const build = (rows: [number, number, KeyDrawingState | 'collected'][]): Recording => {
      const rec = structuredClone(base);
      rec.ticks = rows.map(([x, y, s], tick) => ({
        ...rec.ticks[0]!,
        tick,
        position: { x, y },
        keyCollected: s === 'collected',
        keyDrawingState: s === 'collected' ? null : s,
      }));
      return rec;
    };
    fc.assert(
      fc.property(recArb, recArb, (ra, rb) => {
        const a = build(ra);
        const b = build(rb);
        const r = findSharedLocation(a, b);
        const ok = (i: number, j: number): boolean => {
          const p = a.ticks[i]!;
          const q = b.ticks[j]!;
          return (
            !p.keyCollected &&
            !q.keyCollected &&
            p.position.x === q.position.x &&
            p.position.y === q.position.y &&
            ((p.keyDrawingState === D && q.keyDrawingState === C) || (p.keyDrawingState === C && q.keyDrawingState === D))
          );
        };
        let expected: [number, number] | null = null;
        for (let i = 0; i < a.ticks.length && !expected; i++)
          for (let j = 0; j < b.ticks.length && !expected; j++) if (ok(i, j)) expected = [i, j];
        if (!r) return expected === null;
        expect(ok(r.tickA, r.tickB)).toBe(true);
        expect(r.position).toEqual(a.ticks[r.tickA]!.position);
        expect(r.stateA).toBe(a.ticks[r.tickA]!.keyDrawingState);
        expect(r.stateB).toBe(b.ticks[r.tickB]!.keyDrawingState);
        return expected !== null && expected[0] === r.tickA && expected[1] === r.tickB;
      }),
    );
  }, 30000);
});
