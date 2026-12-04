import { describe, expect, it } from 'vitest';
import { buildFixtureRecording, buildLegacyFixtureRecording } from '../../src/recording';
import type { PresentationState } from '../../src/render/presentation';
import { GOAL_TEXT, buildScene, type DrawCommand } from '../../src/render/scene';
import { resolvePresentationVersion } from '../../src/render/version';
import { cameraX, roomA } from '../../src/sim/room';

/**
 * Pins the version 1 appearance independently of buildScene's default argument.
 * The expected hashes were computed once from the version 1 output (src/render/scene.ts was not
 * modified after task 13.1, so there is no earlier output to compare against).
 */

/** FNV-1a, 32 bit, over UTF-16 code units. Deterministic and dependency free. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const hashOf = (cmds: readonly DrawCommand[]): string => fnv1a(JSON.stringify(cmds));

function ps(over: Partial<PresentationState> & { px?: number; py?: number }): PresentationState {
  const px = over.px ?? roomA.vantagePoint.x;
  const py = over.py ?? roomA.vantagePoint.y;
  return {
    tick: over.tick ?? 0,
    position: { x: px, y: py },
    facing: over.facing ?? 'right',
    camera: over.camera ?? { x: cameraX(roomA, px), y: 0 },
    door: over.door ?? { open: 0 },
    keyCollected: over.keyCollected ?? false,
    keyDrawingState: over.keyCollected ? null : (over.keyDrawingState ?? 'fully drawn'),
  };
}

const CASES: ReadonlyArray<[string, PresentationState, string]> = [
  ['closed door at the vantage point', ps({ tick: 0 }), 'e068d735'],
  ['door at swing step 5', ps({ tick: 97, door: { open: 5 }, keyDrawingState: 'partly drawn' }), '83732526'],
  ['door open at the vantage point', ps({ tick: 110, door: { open: 10 }, keyDrawingState: 'fully covered' }), 'dd66a143'],
  ['key collected', ps({ tick: 140, px: 430, py: 262, door: { open: 10 }, keyCollected: true }), '3e404f20'],
  [
    'camera edge case: key clipped by the viewport edge',
    ps({ tick: 60, px: 770, camera: { x: 450, y: 0 }, keyDrawingState: 'partly drawn' }),
    '7ca81087',
  ],
];

describe('version 1 appearance is pinned independently', () => {
  for (const [name, state, expectedHash] of CASES) {
    describe(name, () => {
      const legacy = { ticks: [state] } as { presentationVersion?: number; ticks: PresentationState[] };
      const viaLegacy = buildScene(state, roomA, resolvePresentationVersion(legacy));
      const explicit = buildScene(state, roomA, 1);

      it('the legacy path (field absent) and explicit version 1 are deep-equal', () => {
        expect('presentationVersion' in legacy).toBe(false);
        expect(resolvePresentationVersion(legacy)).toBe(1);
        expect(viaLegacy).toEqual(explicit);
      });

      it('matches the pinned hash', () => {
        expect(hashOf(explicit)).toBe(expectedHash);
      });

      it('version 1 draws the goal and tick counter text; version 2 draws no text', () => {
        const texts = explicit.filter((c) => c.kind === 'text').map((c) => (c.kind === 'text' ? c.text : ''));
        expect(texts).toEqual([GOAL_TEXT, `Tick ${state.tick}`]);
        expect(buildScene(state, roomA, 2).filter((c) => c.kind === 'text')).toEqual([]);
      });
    });
  }
});

describe('fixtures: key drawing states', () => {
  const legacy = buildLegacyFixtureRecording();
  const v2 = buildFixtureRecording();

  it('reports the key drawing states at ticks 97, 98, 99 and every difference between the fixtures', () => {
    for (const t of [97, 98, 99]) {
      console.info(`tick ${t}: legacy=${legacy.ticks[t]!.keyDrawingState} v2=${v2.ticks[t]!.keyDrawingState}`);
    }
    const diffs: string[] = [];
    legacy.ticks.forEach((l, t) => {
      const v = v2.ticks[t]!;
      if (l.keyDrawingState !== v.keyDrawingState) {
        diffs.push(`tick ${t}: legacy=${l.keyDrawingState} v2=${v.keyDrawingState}`);
      }
    });
    console.info(`differences (${diffs.length} of ${legacy.ticks.length} ticks): ${diffs.join('; ') || 'none'}`);
    expect(v2.ticks.length).toBe(legacy.ticks.length);
  });

  it('the legacy fixture pins ticks 97, 98 and 99', () => {
    expect([97, 98, 99].map((t) => legacy.ticks[t]!.keyDrawingState)).toEqual(['fully drawn', 'partly drawn', 'fully covered']);
  });

  it('both fixtures are fully drawn before the door change and fully covered at the last tick before pickup', () => {
    for (const rec of [legacy, v2]) {
      expect(rec.ticks[0]!.keyDrawingState).toBe('fully drawn');
      const firstSwing = rec.ticks.findIndex((s) => s.door.open > 0);
      expect(firstSwing).toBeGreaterThan(0);
      expect(rec.ticks[firstSwing - 1]!.keyDrawingState).toBe('fully drawn');
      // The final tick is after pickup, where the state is null by design.\r\n      const pickup = rec.ticks.findIndex((s) => s.keyCollected);\r\n      expect(pickup).toBeGreaterThan(0);\r\n      expect(rec.ticks[pickup - 1]!.keyDrawingState).toBe('fully covered');\r\n      expect(rec.ticks[rec.ticks.length - 1]!.keyDrawingState).toBeNull();
    }
  });
});
