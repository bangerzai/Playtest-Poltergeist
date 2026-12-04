/**
 * Level-edit fidelity (requirements: "Level-edit fidelity"). Moving the seal (original -> remounted) or
 * previewing the Belfry camera fix may change what is visible, but it never changes the recorded run:
 * movement, aim, the original camera and the original view at a tick are repeatable in any seek order.
 *
 * Inputs: the exported original-room recordings of the Cedar and Robin walks
 * (evidence/lantern-persona-20261126/<Name>/recording.json) and the Belfry scripted fixture.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import cedarJson from '../../evidence/lantern-persona-20261126/Cedar/recording.json';
import robinJson from '../../evidence/lantern-persona-20261126/Robin/recording.json';
import measurements from '../../evidence/lantern-persona-20261126/measurements.json';
import { advance, HZ, initial, visibilityAtMount, type Frame, type Mount, type Status } from '../../src/lantern/model';
import { drawPlan, drawPlayer } from '../../src/lantern/render';
import { landingInView, proposedCamera } from '../../src/belfry/analysis';
import { belfryFixture, FIXTURE_JUMP_TICK, frameOf } from '../../src/belfry/recording';
import { drawFrame as drawBelfry } from '../../src/belfry/render';
import { initialBelfryState, stepBelfry } from '../../src/belfry/sim';

interface Walk {
  runId: string;
  layout: Mount;
  hz: number;
  frames: Frame[];
}
const WALKS: Record<'Cedar' | 'Robin', Walk> = { Cedar: cedarJson as unknown as Walk, Robin: robinJson as unknown as Walk };
type Measured = { id: string; ticks: number; original: Side; remounted: Side };
type Side = { longestTicks: number; shownTicks: number; blockedTicks: number; firstShown: number | null; firstBlocked: number | null };
const MEASURED = measurements as unknown as Measured[];

/** Deterministic permutation (mulberry32 + Fisher-Yates), so a failure names a reproducible order. */
function shuffled<T>(items: readonly T[], seed: number): T[] {
  let a = seed >>> 0;
  const r = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---- a recording 2D context: every draw call serialised, so "the same view" means the same command log ----
const logs = new WeakMap<object, string[]>();
const canvases: HTMLCanvasElement[] = [];
/** Log lengths of every canvas when the current view() began. A canvas drawn into during this view (a reused
 * surface) is described by what was painted into it during this view; an untouched one, such as a cached plate,
 * by its whole log. */
let viewStart: Map<object, number> | null = null;
const deltas: string[][] = [];
const describeArg = (v: unknown): unknown => {
  if (typeof v === 'number') return Math.round(v * 1e6) / 1e6;
  if (v && typeof v === 'object') {
    const own = logs.get(v as object);
    if (own) {
      const start = viewStart?.get(v as object);
      const part = start !== undefined && own.length > start ? own.slice(start) : own;
      if (part !== own) deltas.push(part);
      return `obj:${part.length}:${hash(part.join('|'))}`;
    }
    if (Array.isArray(v)) return v.map(describeArg);
  }
  return v;
};
const hash = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
};
function recordingObject(log: string[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  const props: Record<string, unknown> = { ...extra };
  const obj = new Proxy(props, {
    get: (t, p) => {
      if (typeof p === 'symbol') return undefined;
      if (p in t) return t[p];
      return (...args: unknown[]) => {
        log.push(`${p}(${JSON.stringify(args.map(describeArg))})`);
        if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') {
          const glog: string[] = [`${p}(${JSON.stringify(args.map(describeArg))})`];
          const g = recordingObject(glog);
          logs.set(g, glog);
          return g;
        }
        if (p === 'measureText') return { width: String(args[0] ?? '').length * 7 };
        if (p === 'getImageData') return { data: new Uint8ClampedArray(4), width: 1, height: 1 };
        return undefined;
      };
    },
    set: (t, p, v) => {
      if (typeof p === 'string') {
        log.push(`${p}=${JSON.stringify(describeArg(v))}`);
        t[p] = v;
      }
      return true;
    },
  });
  return obj;
}
let restore: (() => void) | null = null;
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown };
  const original = proto.getContext;
  proto.getContext = function (this: HTMLCanvasElement) {
    let ctx = (this as unknown as { __ctx?: unknown }).__ctx;
    if (!ctx) {
      const log: string[] = [];
      logs.set(this, log);
      canvases.push(this);
      ctx = recordingObject(log, { canvas: this });
      (this as unknown as { __ctx?: unknown }).__ctx = ctx;
    }
    return ctx;
  };
  const g = globalThis as unknown as { Path2D?: unknown };
  const hadPath2D = 'Path2D' in g;
  const oldPath2D = g.Path2D;
  g.Path2D = class {
    constructor() {
      const log: string[] = [];
      const p = recordingObject(log);
      logs.set(p, log);
      return p;
    }
  };
  restore = () => {
    proto.getContext = original;
    if (hadPath2D) g.Path2D = oldPath2D;
    else delete g.Path2D;
  };
});
afterAll(() => restore?.());

/** The view drawn for one frame, as a command log. */
function view(draw: (ctx: CanvasRenderingContext2D) => void): string {
  const log: string[] = [];
  const ctx = recordingObject(log) as unknown as CanvasRenderingContext2D;
  logs.set(ctx as unknown as object, log);
  viewStart = new Map(canvases.map((c) => [c as object, logs.get(c)!.length]));
  draw(ctx);
  viewStart = null;
  return `${log.length}:${hash(log.join('|'))}`;
}

/** The ticks to seek: first, last, every visibility change in either mount, and an even spread. */
function seekTicks(frames: readonly Frame[]): number[] {
  const set = new Set<number>([0, frames.length - 1]);
  for (let i = 1; i < frames.length; i++) {
    for (const m of ['original', 'remounted'] as const) {
      if (visibilityAtMount(frames[i], m) !== visibilityAtMount(frames[i - 1], m)) {
        set.add(i - 1);
        set.add(i);
      }
    }
  }
  for (let i = 0; i < frames.length; i += Math.max(1, Math.floor(frames.length / 40))) set.add(i);
  return [...set].sort((a, b) => a - b);
}

function readMount(frames: readonly Frame[], mount: Mount): Side {
  let longest = 0;
  let run = 0;
  let shown = 0;
  let blocked = 0;
  let firstShown: number | null = null;
  let firstBlocked: number | null = null;
  for (const f of frames) {
    const s: Status = visibilityAtMount(f, mount);
    if (s === 'readable') {
      run++;
      shown++;
      longest = Math.max(longest, run);
      firstShown ??= f.tick;
    } else run = 0;
    if (s === 'blocked') {
      blocked++;
      firstBlocked ??= f.tick;
    }
  }
  return { longestTicks: longest, shownTicks: shown, blockedTicks: blocked, firstShown, firstBlocked };
}

describe('Midnight Archive: a level edit changes visibility, never the recorded walk', () => {
  for (const name of ['Cedar', 'Robin'] as const) {
    const walk = WALKS[name];
    const frames = walk.frames;

    it(`${name}: exported original-room recording, 30 Hz, contiguous ticks from the model's start`, () => {
      expect(walk.layout).toBe('original');
      expect(walk.hz).toBe(HZ);
      expect(frames[0]).toEqual(initial());
      frames.forEach((f, i) => expect(f.tick).toBe(i));
    });

    it(`${name}: the model reproduces every recorded step: position exactly, aim to within 1 ULP`, () => {
      // The saved files hold frames, not the per-tick inputs (pointer bearings and fractional turns), so the aim
      // input is taken from the saved frame; the model normalises it with atan2(sin, cos), which can move the last
      // bit. Positions depend only on the previous frame and the keyboard grid, so they must match exactly.
      const grid = [-1, 0, 1];
      const ulp = (a: number): number => Math.max(Number.EPSILON * Math.abs(a), Number.MIN_VALUE);
      let unmatched = -1;
      let exactAim = 0;
      let worstUlps = 0;
      for (let i = 1; i < frames.length && unmatched < 0; i++) {
        const prev = frames[i - 1];
        const want = frames[i];
        let best: Frame | null = null;
        for (const dx of grid) for (const dy of grid) {
          for (const aim of [want.aim, want.aim + 2 * Math.PI, want.aim - 2 * Math.PI]) {
            const got = advance(prev, { dx, dy, aim });
            if (got.tick !== want.tick || got.x !== want.x || got.y !== want.y) continue;
            if (!best || Math.abs(got.aim - want.aim) < Math.abs(best.aim - want.aim)) best = got;
          }
        }
        if (!best) {
          unmatched = i;
          break;
        }
        const ulps = Math.abs(best.aim - want.aim) / ulp(want.aim);
        if (ulps === 0) exactAim++;
        worstUlps = Math.max(worstUlps, ulps);
      }
      expect(unmatched, `first tick whose position the model cannot reproduce in ${name}`).toBe(-1);
      expect(worstUlps, `largest aim difference in ${name}, in ULPs`).toBeLessThanOrEqual(1);
      expect(exactAim).toBeGreaterThan(0);
    });

    it(`${name}: visibility at either mount is a pure read of the frame; the frames stay byte-identical`, () => {
      const before = JSON.stringify(frames);
      const seq = frames.map((f) => [visibilityAtMount(f, 'original'), visibilityAtMount(f, 'remounted')]);
      for (const seed of [1, 2, 3]) {
        for (const t of shuffled(frames.map((f) => f.tick), seed)) {
          expect([visibilityAtMount(frames[t], 'original'), visibilityAtMount(frames[t], 'remounted')]).toEqual(seq[t]);
        }
      }
      expect(JSON.stringify(frames)).toBe(before);
    });

    it(`${name}: the published measurements still follow from the frames and the model`, () => {
      const m = MEASURED.find((x) => x.id === name)!;
      expect(m.ticks).toBe(frames.length);
      for (const mount of ['original', 'remounted'] as const) {
        const side = readMount(frames, mount);
        expect(side).toEqual({
          longestTicks: m[mount].longestTicks,
          shownTicks: m[mount].shownTicks,
          blockedTicks: m[mount].blockedTicks,
          firstShown: m[mount].firstShown,
          firstBlocked: m[mount].firstBlocked,
        });
      }
    });

    it(`${name}: the edit really changes visibility on the same frames`, () => {
      const differs = frames.filter((f) => visibilityAtMount(f, 'original') !== visibilityAtMount(f, 'remounted')).length;
      expect(differs).toBeGreaterThan(0);
    });

    it(`${name}: original view, remounted view and map at a tick are the same in any seek order`, () => {
      const ticks = seekTicks(frames);
      const draw = (t: number): string[] => [
        view((c) => drawPlayer(c, frames[t], 'original')),
        view((c) => drawPlayer(c, frames[t], 'remounted')),
        view((c) => drawPlan(c, frames[t], 'original', frames)),
      ];
      deltas.length = 0;
      const forward = new Map(ticks.map((t) => [t, draw(t)]));
      for (const order of [ticks.slice().reverse(), shuffled(ticks, 7), shuffled(ticks, 11)]) {
        for (const t of order) expect(draw(t), `tick ${t}`).toEqual(forward.get(t));
      }
      // A reused surface is only described by one draw's commands if that draw repaints it from a full-size copy
      // at (0, 0); otherwise earlier frames could show through and this comparison would be too lenient.
      expect(deltas.length).toBeGreaterThan(0);
      for (const d of deltas) expect(d.find((c) => c.startsWith('drawImage(')), 'first copy into a reused surface').toMatch(/,0,0\]\)$/);
      // The edit is visible in the drawn view somewhere on this walk.
      expect(ticks.some((t) => forward.get(t)![0] !== forward.get(t)![1])).toBe(true);
      // Full command logs for three views at every seek tick, in four orders: about 3 s idle, but it passed 5 s
      // under the save hook on 2026-11-26 10:35Z. 30 s still fits inside the hook's 60 s timeout.
    }, 30_000);
  }

  it('Cedar vs Robin: the published contrast holds (remounted never fully shows the seal on Cedar\'s walk)', () => {
    expect(readMount(WALKS.Cedar.frames, 'original').longestTicks).toBe(90);
    expect(readMount(WALKS.Cedar.frames, 'remounted').longestTicks).toBe(0);
    expect(readMount(WALKS.Robin.frames, 'remounted').longestTicks).toBe(90);
  });
});

describe('Belfry: the camera preview changes visibility, never the recorded camera or view', () => {
  const rec = belfryFixture();

  it('re-simulating from tick 0 reproduces every recorded frame and camera', () => {
    let s = initialBelfryState();
    expect(frameOf(s)).toEqual(rec.ticks[0]);
    for (let t = 1; t < rec.ticks.length; t++) {
      s = stepBelfry(s, { right: true, jump: t === FIXTURE_JUMP_TICK }).state;
      expect(frameOf(s), `tick ${t}`).toEqual(rec.ticks[t]);
    }
  });

  it('the recorded camera at a tick is the same in any seek order; the proposed camera only changes visibility', () => {
    const ticks = rec.ticks.map((f) => f.tick);
    const cams = rec.ticks.map((f) => ({ ...f.camera }));
    for (const seed of [5, 9]) {
      for (const t of shuffled(ticks, seed)) {
        const f = rec.ticks[t];
        expect(f.camera).toEqual(cams[t]);
        const p = proposedCamera(f.camera);
        expect(p.x).toBe(f.camera.x);
        expect(f.camera).toEqual(cams[t]); // computing the preview never moves the recorded camera
      }
    }
    expect(landingInView(rec.ticks[125].camera).visible).toBe(false);
    expect(landingInView(proposedCamera(rec.ticks[125].camera)).visible).toBe(true);
  });

  it('the original view at a tick is the same in any seek order, and the proposed view differs', () => {
    const ticks = [0, 124, 125, 126, 168, 169, 170, rec.ticks.length - 1];
    const draw = (t: number): string[] => [
      view((c) => drawBelfry(c, rec.ticks[t])),
      view((c) => drawBelfry(c, rec.ticks[t], proposedCamera(rec.ticks[t].camera))),
    ];
    const forward = new Map(ticks.map((t) => [t, draw(t)]));
    for (const order of [ticks.slice().reverse(), shuffled(ticks, 3)]) {
      for (const t of order) expect(draw(t), `tick ${t}`).toEqual(forward.get(t));
    }
    expect(forward.get(125)![0]).not.toBe(forward.get(125)![1]);
  });
});
