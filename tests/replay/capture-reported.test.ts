import { describe, expect, it } from 'vitest';
import type { ReportTrack } from '../../src/capture/format';
import { nextFullReport, sampleAt, trackNames, verdictAt, worldExtent } from '../../src/capture/reported';
import { makeCapture } from './capture-fixture';

const camera = { t: 10, x: 40, y: 70, width: 100, height: 100 };
const capture = makeCapture({ camera: [camera] });
const track = (x: number, y: number, covered = 0): ReportTrack => ({
  name: 'sign', space: 'world', samples: [{ t: 5, x, y, width: 20, height: 20, covered }],
});

describe('what the game reported', () => {
  it('holds samples at and after their time, including removals, ties and returns', () => {
    const a = { ...camera, t: 5 }, b = { ...camera, t: 40 }, gone = { t: 15, gone: true } as const;
    const samples = [a, { ...a, t: 15 }, gone, b];
    expect([0, 5, 14, 15, 39, 40, 89].map(t => sampleAt(samples, t))).toEqual([undefined, a, a, undefined, undefined, b, b]);
    expect(sampleAt([], 0)).toBeUndefined();
  });
  it('distinguishes absence from a world rectangle with no reported camera yet', () => {
    expect(verdictAt(capture, track(40, 70), 4)).toEqual({ state: 'absent', text: 'not in the game' });
    expect(verdictAt(capture, track(40, 70), 5)).toEqual({ state: 'unknown', text: 'no camera reported', covered: 0 });
  });
  it.each([
    [50, 20, '30 px above the screen'], [50, 200, '30 px below the screen'],
    [8, 80, '12 px left of the screen'], [152, 80, '12 px right of the screen'],
    [8, 20, '30 px above and 12 px left of the screen'], [152, 20, '30 px above and 12 px right of the screen'],
    [8, 200, '30 px below and 12 px left of the screen'], [152, 200, '30 px below and 12 px right of the screen'],
    [140, 80, '0 px right of the screen'],
  ] as const)('measures the nearest edges at (%i, %i)', (x, y, text) => {
    expect(verdictAt(capture, track(x, y, 1), 10)).toMatchObject({ state: 'outside the view', onScreen: 0, visible: 0, text });
  });
  it('maps a bottom-left world to a top-left screen and uses its unit', () => {
    const up = { ...capture, world: { unit: 'm', yUp: true } };
    expect(verdictAt(up, track(50, 200), 10)).toMatchObject({ text: '30 m above the screen', screen: { x: .1, y: -.5, width: .2, height: .2 } });
    expect(verdictAt(up, track(50, 20), 10).text).toBe('30 m below the screen');
    expect(verdictAt(up, track(50, 160), 10).text).toBe('50% drawn, the rest above the screen');
  });
  it('separates clipping and reported cover, including the drawing thresholds', () => {
    const v = (y: number, covered = 0) => verdictAt(capture, track(60, y, covered), 15);
    expect(v(100)).toMatchObject({ state: 'fully drawn', visible: 1, covered: 0, screen: { x: .2, y: .3, width: .2, height: .2 } });
    expect(v(157.6)).toMatchObject({ state: 'partly drawn', text: '62% drawn, the rest below the screen' });
    expect(v(100, .4)).toMatchObject({ state: 'partly drawn', text: '60% drawn, the rest covered', visible: .6, onScreen: 1 });
    expect(v(160, .4)).toMatchObject({ text: '30% drawn, the rest below the screen and covered', visible: .3, onScreen: .5 });
    expect(v(160, .999)).toMatchObject({ state: 'fully covered', covered: .999 });
    expect(v(100, .001).state).toBe('fully drawn');
    expect(v(100, .0011).state).toBe('partly drawn');
  });
  it('uses screen fractions even when the world uses yUp and has no camera', () => {
    const cap = makeCapture({ world: { unit: 'm', yUp: true } });
    const screen = (x: number, y: number): ReportTrack => ({ name: 'hook', space: 'screen',
      samples: [{ t: 0, x, y, width: .1, height: .2 }] });
    expect(verdictAt(cap, screen(.5, 1.12), 0)).toMatchObject({ text: 'below the screen by 12% of its height' });
    expect(verdictAt(cap, screen(-.14, .1), 0).text).toBe('left of the screen by 4% of its width');
    expect(verdictAt(cap, screen(1.05, -.3), 0).text).toBe('above the screen by 10% of its height and right of the screen by 5% of its width');
    expect(verdictAt(cap, screen(.3, .2), 0)).toEqual({ state: 'inside the view', text: 'cover not reported',
      onScreen: 1, screen: { x: .3, y: .2, width: .1, height: .2 } });
    expect(verdictAt(cap, screen(.3, .8001), 0).state).toBe('partly inside the view');
  });
  it('names the share and clipped edges of a world rectangle when cover was omitted', () => {
    const sign: ReportTrack = { name: 'sign', space: 'world', samples: [{ t: 0, x: 60, y: 157.6, width: 20, height: 20 }] };
    const verdict = verdictAt(capture, sign, 10);
    expect(verdict).toMatchObject({ state: 'partly inside the view', text: '62% inside the view, the rest below the screen · cover not reported' });
    expect(verdict.visible).toBeUndefined();
    expect(verdict.covered).toBeUndefined();
  });
  it('finds the next fully drawn sample exactly as the camera moves and a track leaves and returns', () => {
    const cap = makeCapture({ camera: [camera, { ...camera, y: 150, t: 45.7 }] });
    const landing = track(50, 180);
    landing.samples.push({ t: 60, gone: true }, { ...camera, t: 84, x: 50, y: 160, width: 10, height: 10, covered: 0 });
    expect(nextFullReport(cap, landing, 20, 'fully drawn')).toBe(45.7 - 20);
    expect(nextFullReport(cap, landing, 45.7, 'fully drawn')).toBe(84 - 45.7);
    expect(nextFullReport(cap, landing, 60, 'fully drawn')).toBe(24);
    expect(nextFullReport(cap, landing, 84, 'fully drawn')).toBeNull();
    landing.samples.splice(1, 0, { t: 45.7, gone: true });
    expect(nextFullReport(cap, landing, 20, 'fully drawn')).toBe(64);
  });
  it('only checks screen track changes for a projected target', () => {
    const hook: ReportTrack = { name: 'hook', space: 'screen', samples: [{ t: 0, gone: true },
      { t: 38.2, x: 0, y: 0, width: 1, height: 1 }] };
    expect(nextFullReport(capture, hook, 10, 'fully drawn')).toBeNull();
    expect(nextFullReport(capture, hook, 10, 'fully inside the view')).toBe(38.2 - 10);
    expect(nextFullReport(capture, hook, 38.2, 'fully inside the view')).toBeNull();
  });
  it('bounds every world sample and camera, skipping removed and projected rectangles', () => {
    const player = track(-10, 12);
    player.samples.push({ t: 7, gone: true }, { t: 90, x: 200, y: 300, width: 10, height: 10 });
    const screen: ReportTrack = { ...track(-999, 99), name: 'hook', space: 'screen' };
    expect(worldExtent(makeCapture({ camera: [camera, { ...camera, t: 20, y: -40 }], tracks: [player, screen] })))
      .toEqual({ x: -10, y: -40, width: 220, height: 350 });
    expect(worldExtent(makeCapture({ tracks: [screen] }))).toBeUndefined();
  });
  it('keeps the first build’s order followed by names unique to the second', () => {
    const t = track(0, 0);
    const cap = (...names: string[]) => makeCapture({ tracks: names.map(name => ({ ...t, name })) });
    expect(trackNames(cap('z', 'a'))).toEqual(['z', 'a']);
    expect(trackNames(cap('z', 'a'), cap('p', 'a', 'b'))).toEqual(['z', 'a', 'p', 'b']);
  });
});
