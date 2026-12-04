import { describe, expect, it } from 'vitest';
import { analyseBelfry, detailText, findingText, headlineText, landingInView, outcomeText, proposedCamera } from '../../src/belfry/analysis';
import { LANDING, VIEWPORT } from '../../src/belfry/level';
import { belfryFixture, BelfryRun, type BelfryRecording } from '../../src/belfry/recording';
import { caseFor } from '../../src/belfry/route';
import type { BelfryInput } from '../../src/belfry/sim';

const play = (input: (t: number) => BelfryInput, max = 2000): BelfryRecording => {
  const run = new BelfryRun({ runId: 't', runLabel: 'Run 1', origin: 'developer' });
  for (let t = 1; !run.ended && t < max; t++) run.advance(input(t));
  return run.finish();
};

describe('routes', () => {
  it('features the flashlight case and preserves named rooms, shared replays and study entry', () => {
    expect(caseFor('')).toBe('belfry');
    expect(caseFor('?mode=judge')).toBe('belfry');
    expect(caseFor('?mode=judge&replay=study')).toBe('lantern');
    expect(caseFor('?mode=judge&case=belfry')).toBe('belfry');
    expect(caseFor('?mode=judge&replay=belfry')).toBe('belfry');
    expect(caseFor('?mode=judge&replay=lantern')).toBe('lantern');
    expect(caseFor('?mode=playtest&replay=lantern')).toBe('foyer');
    expect(caseFor('?mode=judge&case=foyer')).toBe('foyer');
    expect(caseFor('?case=foyer')).toBe('foyer');
    expect(caseFor('?mode=reviewer')).toBe('foyer');
    expect(caseFor('?mode=playtest')).toBe('foyer');
    expect(caseFor('?mode=judge&mode=playtest')).toBe('foyer');
  });
});

describe('Belfry simulation and findings', () => {
  it('is deterministic: the fixture built twice is identical', () => {
    expect(JSON.stringify(belfryFixture())).toBe(JSON.stringify(belfryFixture()));
  });

  it('fixture (early jump at tick 125): measured ticks', () => {
    const rec = belfryFixture();
    const f = analyseBelfry(rec);
    expect(f.takeoff).toEqual({ tick: 125, kind: 'jump' });
    expect(f.atTakeoff?.visible).toBe(false);
    expect(f.proposedAtTakeoff).toBe(true);
    // Measured on this simulation: x 620 and camera (300, 40) at takeoff; landing top 60 px below the frame.
    expect(rec.ticks[125].x).toBe(620);
    expect(rec.ticks[125].camera).toEqual({ x: 300, y: 40 });
    expect(rec.cameraDrop).toBe(0);
    expect(f.atTakeoff).toEqual({ visible: false, belowBy: 60 });
    expect(f.landingVisible).toBe(169);
    expect(f.outcome).toEqual({ kind: 'missed', tick: 197 });
    expect(findingText(f, 30)).toBe('Takeoff at tick 125 (jump). The landing was out of view: its top was 60 px below the recorded frame. It first entered the recorded view at tick 169, 44 ticks (1.47 s) after takeoff.');
  });

  it('a jump from the edge window lands; the landing is still out of view at takeoff', () => {
    const rec = play((t) => ({ right: true, jump: t === 140 }));
    const f = analyseBelfry(rec);
    expect(f.outcome).toEqual({ kind: 'landed', tick: 189 });
    expect(f.takeoff?.tick).toBe(140);
    expect(f.landingVisible).toBe(184);
    expect(f.atTakeoff?.visible).toBe(false);
  });

  it('walking off the edge without a jump misses', () => {
    const rec = play(() => ({ right: true }));
    const f = analyseBelfry(rec);
    expect(f.takeoff).toEqual({ tick: 147, kind: 'walk-off' });
    expect(f.landingVisible).toBe(166);
    expect(f.outcome).toEqual({ kind: 'missed', tick: 195 });
  });

  it('no jump: says so, no takeoff claimed', () => {
    const rec = play((t) => ({ right: t < 30, endRun: t === 60 }));
    const f = analyseBelfry(rec);
    expect(f.takeoff).toBeNull();
    expect(findingText(f, 30)).toBe('No takeoff recorded: the ghost never left the upper floor.');
    expect(outcomeText(f)).toBe('Ended early at tick 60.');
  });

  it('never visible after takeoff: says so', () => {
    const rec = play((t) => ({ right: t > 0, jump: t === 125 }));
    // Same geometry, but hide the landing from every recorded camera after takeoff by moving cameras up.
    const hidden = { ...rec, ticks: rec.ticks.map((f) => (f.tick >= 125 ? { ...f, camera: { x: f.camera.x, y: 0 } } : f)) };
    const f = analyseBelfry(hidden);
    expect(f.landingVisible).toBeNull();
    expect(findingText(f, 30)).toMatch(/never entered the recorded view after takeoff\./);
  });

  it('Try this camera: same inputs and motion, each saved camera is the shown one (100 px lower), never shifted twice', () => {
    const base = belfryFixture();
    const run = new BelfryRun({ runId: 'p', runLabel: 'Run 2', origin: 'developer', cameraDrop: 100 });
    for (let t = 1; !run.ended && t < 2000; t++) run.advance({ right: true, jump: t === 125 });
    const low = run.finish();
    expect(low.cameraDrop).toBe(100);
    expect(low.ticks.length).toBe(base.ticks.length);
    low.ticks.forEach((f, i) => {
      expect([f.x, f.y]).toEqual([base.ticks[i].x, base.ticks[i].y]);
      expect(f.camera).toEqual(proposedCamera(base.ticks[i].camera));
    });
    const fl = analyseBelfry(low);
    expect(fl.takeoff?.tick).toBe(125);
    expect(fl.atTakeoff?.visible).toBe(true);
    expect(headlineText(fl)).toBe('Landing in view at takeoff');
    expect(headlineText(analyseBelfry(base))).toBe('Landing hidden at takeoff, in view 44 ticks later');
    expect(detailText(analyseBelfry(base), 30)).toBe('Takeoff tick 125 \u00b7 landing top 60 px below the frame \u00b7 first in view tick 169 (1.47 s later) \u00b7 missed, tick 197');
  });

  it('landingInView and the proposed camera use the same geometry', () => {
    expect(landingInView({ x: 400, y: LANDING.y - VIEWPORT.height + 1 }).visible).toBe(true);
    expect(landingInView({ x: 400, y: LANDING.y - VIEWPORT.height })).toEqual({ visible: false, belowBy: 0 });
    expect(landingInView({ x: 300, y: 40 })).toEqual({ visible: false, belowBy: 60 });
    expect(proposedCamera({ x: 10, y: 40 })).toEqual({ x: 10, y: 140 });
  });
});
