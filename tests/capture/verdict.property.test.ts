import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FramesCapture, ReportRect, ReportTrack, ReportWorld } from '../../src/capture/format';
import { verdictAt } from '../../src/capture/reported';

/**
 * Feature: recorder-checks, Properties 11–16: a verdict is a fact about rectangles.
 * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
 *
 * Cases are generated fixtures, not playtests. Coordinates sit on dyadic grids (multiples of 1/8, 1, 12.5 in a
 * world; 1/1024 to 1/16 of the screen) so edge sums are exact in floating point and touching edges occur often.
 * Magnitudes stay within about ±1000 world units and ±3 screens.
 */

type Kind = 'yDown' | 'yUp' | 'screen';
interface Case { kind: Kind; rect: ReportRect; camera: ReportRect; cover: number | undefined; world: ReportWorld | undefined }

const STATES = ['fully drawn', 'partly drawn', 'fully covered', 'inside the view', 'partly inside the view',
  'outside the view', 'unknown', 'absent'] as const;
const UNIT_SQUARE: ReportRect = { x: 0, y: 0, width: 1, height: 1 };
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

function captureOf(c: Pick<Case, 'camera' | 'world'>): FramesCapture {
  return {
    format: 'poltergeist-capture', version: 1, game: 'verdict-fixture', build: 'generated',
    startedAt: '2026-12-04T00:00:00.000Z', size: { width: 480, height: 270 }, fps: 4,
    frames: [{ t: 0, image: JPEG }], inputs: [], marks: [],
    camera: [{ t: 0, ...c.camera }], ...(c.world && { world: c.world }),
  };
}
function trackOf(c: Pick<Case, 'kind' | 'rect' | 'cover'>): ReportTrack {
  return { name: 'thing', space: c.kind === 'screen' ? 'screen' : 'world',
    samples: [{ t: 0, ...c.rect, ...(c.cover !== undefined && { covered: c.cover }) }] };
}
const verdictOf = (c: Case) => verdictAt(captureOf(c), trackOf(c), 0);
const viewOf = (c: Case): ReportRect => c.kind === 'screen' ? UNIT_SQUARE : c.camera;

/** Independent check: open rectangles share area. */
function overlaps(a: ReportRect, b: ReportRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
/** Independent check: a lies wholly inside b, edges included. */
function inside(a: ReportRect, b: ReportRect): boolean {
  return a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
}

// ---- generators ----
const grid = (unit: number, min: number, max: number) => fc.integer({ min, max }).map(k => k * unit);
const rectOn = (unit: number): fc.Arbitrary<ReportRect> => fc.record({
  x: grid(unit, -40, 40), y: grid(unit, -40, 40), width: grid(unit, 1, 40), height: grid(unit, 1, 40),
});
/** A large rectangle inside a camera or protruding by at most 4 grid steps on the low sides (near the 0.999 line). */
const nearlyInside = (unit: number, camera: fc.Arbitrary<ReportRect>) => camera.chain(cam => fc.record({
  camera: fc.constant(cam),
  rect: fc.record({
    x: grid(unit, -4, 160).map(d => cam.x + d), y: grid(unit, -4, 160).map(d => cam.y + d),
    width: grid(unit, 600, 780), height: grid(unit, 600, 780),
  }),
}));
const worldCamera = fc.record({ x: grid(1, -100, 100), y: grid(1, -100, 100), width: grid(1, 800, 1000), height: grid(1, 800, 1000) });
/**
 * Added in task 4.3: a rectangle almost the size of the camera, sticking out by 0 to 2 fine grid steps on the low
 * sides, so its on-screen share lands between 0.999 and 1 (nearlyInside protrudes by 0.13% or more and misses it).
 */
const sliver = (unit: number, camera: fc.Arbitrary<ReportRect>) => camera.chain(cam => fc.record({
  camera: fc.constant(cam),
  rect: fc.record({ dx: fc.integer({ min: 0, max: 2 }), dy: fc.integer({ min: 0, max: 2 }),
    sw: fc.integer({ min: 0, max: 4 }), sh: fc.integer({ min: 0, max: 4 }) })
    .map(({ dx, dy, sw, sh }) => ({ x: cam.x - dx * unit, y: cam.y - dy * unit, width: cam.width - sw * unit, height: cam.height - sh * unit })),
}));
const worldPair = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(0.125, 1, 12.5).chain(u => fc.record({ rect: rectOn(u), camera: rectOn(u) })) },
  { weight: 1, arbitrary: nearlyInside(0.125, worldCamera) },
  { weight: 1, arbitrary: sliver(0.125, worldCamera) },
);
const screenRect = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(1 / 256, 1 / 64, 1 / 16).chain(rectOn) },
  { weight: 1, arbitrary: nearlyInside(1 / 1024, fc.constant(UNIT_SQUARE)).map(p => p.rect) },
  { weight: 1, arbitrary: sliver(1 / 4096, fc.constant(UNIT_SQUARE)).map(p => p.rect) },
);
const anyCover: fc.Arbitrary<number | undefined> = fc.oneof(
  fc.constant(undefined), fc.constantFrom(0, 0.001, 0.0011, 0.5, 0.999, 1), fc.double({ min: 0, max: 1, noNaN: true }),
);
const unitName = fc.constantFrom('px', 'm');
const worldFor = (kind: Kind): fc.Arbitrary<ReportWorld | undefined> =>
  kind === 'yUp' ? unitName.map(unit => ({ unit, yUp: true }))
    : kind === 'yDown' ? fc.option(unitName.map(unit => ({ unit, yUp: false })), { nil: undefined })
      // Screen space ignores the world; a y-up world and a decoy camera must not change it.
      : fc.option(fc.record({ unit: unitName, yUp: fc.boolean() }), { nil: undefined });
const kindArb = fc.constantFrom<Kind>('yDown', 'yUp', 'screen');

function caseArb(cover: fc.Arbitrary<number | undefined> = anyCover): fc.Arbitrary<Case> {
  return kindArb.chain((kind): fc.Arbitrary<Case> => kind === 'screen'
    ? fc.record({ kind: fc.constant(kind), rect: screenRect, camera: rectOn(1), cover, world: worldFor(kind) })
    : worldPair.chain(({ rect, camera }) =>
      fc.record({ kind: fc.constant(kind), rect: fc.constant(rect), camera: fc.constant(camera), cover, world: worldFor(kind) })));
}

type Side = 'before' | 'after' | 'overlap';
/** Rectangles that do not overlap: separated on at least one axis by a grid gap of 0 or more. */
const outsideCase: fc.Arbitrary<Case> = kindArb.chain(kind => {
  const unit = kind === 'screen' ? fc.constantFrom(1 / 256, 1 / 64) : fc.constantFrom(0.125, 1, 12.5);
  const sides = fc.tuple(fc.constantFrom<Side>('before', 'after', 'overlap'), fc.constantFrom<Side>('before', 'after', 'overlap'))
    .filter(([h, v]) => h !== 'overlap' || v !== 'overlap');
  return fc.record({
    u: unit, sides, cam: fc.record({ x: fc.integer({ min: -40, max: 40 }), y: fc.integer({ min: -40, max: 40 }),
      w: fc.integer({ min: 1, max: 40 }), h: fc.integer({ min: 1, max: 40 }) }),
    w: fc.integer({ min: 1, max: 40 }), h: fc.integer({ min: 1, max: 40 }),
    gx: fc.integer({ min: 0, max: 40 }), gy: fc.integer({ min: 0, max: 40 }),
    ox: fc.nat(), oy: fc.nat(), cover: anyCover, world: worldFor(kind), decoy: rectOn(1),
  }).map(({ u, sides: [hs, vs], cam: k, w, h, gx, gy, ox, oy, cover, world, decoy }): Case => {
    const cam = kind === 'screen' ? { x: 0, y: 0, w: Math.round(1 / u), h: Math.round(1 / u) } : k;
    const place = (side: Side, start: number, span: number, len: number, gap: number, o: number) =>
      side === 'before' ? start - gap - len : side === 'after' ? start + span + gap : start - len + 1 + (o % (span + len - 1));
    const rect = { x: place(hs, cam.x, cam.w, w, gx, ox) * u, y: place(vs, cam.y, cam.h, h, gy, oy) * u, width: w * u, height: h * u };
    const camera = kind === 'screen' ? decoy : { x: cam.x * u, y: cam.y * u, width: cam.w * u, height: cam.h * u };
    return { kind, rect, camera, cover, world };
  });
});

/** Throws with the seed, the shrink path and the shrunk case when a property fails. */
function seedReporter(property: string) {
  return (details: fc.RunDetails<[Case]>): void => {
    if (!details.failed) return;
    const why = details.errorInstance instanceof Error ? details.errorInstance.message : String(details.errorInstance);
    throw new Error(`${property} failed after ${details.numRuns} of its runs. seed=${details.seed} path=${details.counterexamplePath} ` +
      `counterexample=${fc.stringify(details.counterexample?.[0])}\n${why}`);
  };
}
const where = (c: Case) => `[generated fixture, ${c.kind}, t=0, case ${fc.stringify(c)}]`;

describe('verdict properties (recorder-checks P11–P16)', () => {
  // Feature: recorder-checks, Property 11: exactly one drawing state
  it('Property 11: exactly one drawing state', () => {
    fc.assert(fc.property(caseArb(), c => {
      const v = verdictOf(c);
      expect(STATES, `state ${String(v.state)} ${where(c)}`).toContain(v.state);
      // A rectangle and a view are both present, so neither of the missing-data states applies.
      expect(['absent', 'unknown'], `missing-data state ${where(c)}`).not.toContain(v.state);
      expect(typeof v.text === 'string' && v.text.trim() !== '', `empty text ${where(c)}`).toBe(true);
    }), { numRuns: 200, reporter: seedReporter('Property 11') });
  });

  // Feature: recorder-checks, Property 12: outside the view exactly when the rectangles do not overlap
  it('Property 12: outside the view exactly when the rectangles do not overlap', () => {
    fc.assert(fc.property(caseArb(), c => {
      const v = verdictOf(c);
      expect(v.state === 'outside the view', `state ${v.state}, overlap ${overlaps(c.rect, viewOf(c))} ${where(c)}`)
        .toBe(!overlaps(c.rect, viewOf(c)));
    }), { numRuns: 200, reporter: seedReporter('Property 12') });
  });

  // Feature: recorder-checks, Property 13: the reported gaps close the view to touching
  it('Property 13: the reported gaps close the view to touching', () => {
    fc.assert(fc.property(outsideCase, c => {
      const v = verdictOf(c);
      expect(v.state, `state ${where(c)}`).toBe('outside the view');
      expect(v.gaps?.length, `no gaps reported ${where(c)}`).toBeGreaterThan(0);
      const up = c.kind === 'yUp';
      const cam = { ...viewOf(c) };
      for (const { direction, distance } of v.gaps!) {
        const amount = c.kind === 'screen' ? parseFloat(distance) / 100 : parseFloat(distance);
        expect(Number.isFinite(amount) && amount >= 0, `distance "${distance}" ${where(c)}`).toBe(true);
        if (direction === 'left') cam.x -= amount;
        else if (direction === 'right') cam.x += amount;
        else if (direction === 'above') cam.y += up ? amount : -amount;
        else cam.y += up ? -amount : amount;
      }
      // Reported figures carry two decimals: of world units, or of percent of the screen.
      const tol = (c.kind === 'screen' ? 0.00005 : 0.005) + 1e-9;
      const shared = (a0: number, al: number, b0: number, bl: number) => Math.min(a0 + al, b0 + bl) - Math.max(a0, b0);
      const sx = shared(c.rect.x, c.rect.width, cam.x, cam.width), sy = shared(c.rect.y, c.rect.height, cam.y, cam.height);
      const moved = `camera moved to ${JSON.stringify(cam)} by ${JSON.stringify(v.gaps)}, shared x ${sx} y ${sy} ${where(c)}`;
      expect(sx >= -tol && sy >= -tol, `still apart: ${moved}`).toBe(true);
      expect(Math.min(sx, sy) <= tol, `now overlapping: ${moved}`).toBe(true);
    }), { numRuns: 150, reporter: seedReporter('Property 13') });
  });

  // Feature: recorder-checks, Property 14: fully drawn exactly when inside the camera with cover reported at most 0.1%
  // Corrected after review (task 4.3): the brief's "cover is a reported 0" ignored the documented 0.1% cover
  // tolerance pinned by tests/replay/capture-reported.test.ts (cover .001 is fully drawn, .0011 is not). The
  // tolerance is written as the code's own threshold, 1 - cover >= 0.999, which is cover <= 0.001 up to one
  // rounding of the subtraction. The inside-the-camera half is unchanged: no tolerance for sticking out.
  it('Property 14: fully drawn exactly when inside the camera with cover reported at most 0.1%', () => {
    fc.assert(fc.property(caseArb(), c => {
      const v = verdictOf(c);
      const expected = inside(c.rect, viewOf(c)) && c.cover !== undefined && 1 - c.cover >= 0.999;
      expect(v.state === 'fully drawn', `state ${v.state}, inside ${inside(c.rect, viewOf(c))}, cover ${c.cover} ${where(c)}`)
        .toBe(expected);
    }), { numRuns: 200, reporter: seedReporter('Property 14') });
  });

  // Feature: recorder-checks, Property 15: cover omitted hides the words "drawn" and "covered"
  it('Property 15: cover omitted hides the words "drawn" and "covered"', () => {
    fc.assert(fc.property(caseArb(fc.constant(undefined)), c => {
      const { text } = verdictOf(c);
      expect(text.includes('drawn') || text.includes('covered'), `text "${text}" ${where(c)}`).toBe(false);
    }), { numRuns: 150, reporter: seedReporter('Property 15') });
  });

  // Feature: recorder-checks, Property 16: screen space equals a world with the unit-square camera
  // Corrected after review (task 4.3): screen gaps are worded as a share of the screen ("below the screen by 12% of
  // its height"), pinned by tests/replay/capture-reported.test.ts, while world gaps are worded in world units
  // ("0.12 px below the screen"). So the outside-the-view text differs by design. The property now requires the
  // same state, onScreen, visible, covered, screen rectangle and gap directions in every case; gap distances that
  // agree after unit conversion (screen % / 100 against unit-square units, each rounded to two decimals of its own
  // unit); and identical text for every state other than outside the view.
  it('Property 16: screen space equals a world with the unit-square camera', () => {
    const arb = fc.record({
      kind: fc.constant<Kind>('screen'), rect: screenRect, camera: rectOn(1), cover: anyCover, world: worldFor('screen'),
    });
    fc.assert(fc.property(arb, (c: Case) => {
      const screen = verdictOf(c);
      const world: Case = { kind: 'yDown', rect: c.rect, camera: UNIT_SQUARE, cover: c.cover, world: undefined };
      const asWorld = verdictOf(world);
      const pick = (v: typeof screen) => ({ state: v.state, onScreen: v.onScreen, visible: v.visible, covered: v.covered,
        screen: v.screen, directions: v.gaps?.map(g => g.direction) });
      const why = `screen "${screen.text}" vs unit-square world "${asWorld.text}" ${where(c)}`;
      expect(pick(asWorld), why).toEqual(pick(screen));
      if (screen.state !== 'outside the view') {
        expect(asWorld.text, why).toBe(screen.text);
        return;
      }
      screen.gaps!.forEach((gap, i) => {
        const percent = /^(-?[\d.]+)%$/.exec(gap.distance), units = /^(-?[\d.]+) px$/.exec(asWorld.gaps![i].distance);
        expect(percent && units, `distance formats ${why}`).toBeTruthy();
        // Screen % carries two decimals of a percent (±0.00005 of the screen); world units two decimals (±0.005).
        expect(Math.abs(Number(percent![1]) / 100 - Number(units![1])), `distance ${i} ${why}`)
          .toBeLessThanOrEqual(0.005 + 0.00005 + 1e-12);
      });
    }), { numRuns: 150, reporter: seedReporter('Property 16') });
  });
});
