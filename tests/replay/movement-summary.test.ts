import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildLegacyFixtureRecording, bundledFixtures, Recorder, type Recording } from '../../src/recording';
import { movementSummary, type Scheduler } from '../../src/replay';
import { initialState, step, type SimInput, type SimState } from '../../src/sim/step';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

/** A developer run from scripted inputs: idle except where `inputs` says otherwise, then end. */
function run(id: string, length: number, inputs: Record<number, SimInput>): Recording {
  const r = new Recorder({ origin: 'developer', buildId: 'test', runId: id });
  let s: SimState = initialState();
  r.record(s);
  for (let i = 1; i < length; i += 1) {
    s = step(s, inputs[i] ?? {});
    r.record(s);
  }
  s = step(s, { endRun: true });
  r.record(s);
  return r.finish();
}

// Mostly stationary: two right steps at ticks 41-42, one down step at 300, in 400 ticks.
const sparse = run('sparse-run', 400, { 41: { right: true }, 42: { right: true }, 300: { down: true } });
const still = run('still-run', 50, {});

describe('movementSummary', () => {
  it('sparse run: counts the ticks whose saved position changed, the distance and the first one', () => {
    expect(movementSummary(sparse)).toEqual({ movedTicks: 3, firstTick: 41, distance: 12, start: { x: 200, y: 300 } });
  });
  it('stationary run: no movement', () => {
    expect(movementSummary(still)).toMatchObject({ movedTicks: 0, firstTick: null, distance: 0 });
  });
  it('legacy (presentation version 1) fixture is read the same way as its current twin', () => {
    const legacy = buildLegacyFixtureRecording();
    expect(legacy.presentationVersion).toBeUndefined();
    expect(movementSummary(legacy)).toEqual(movementSummary(bundledFixtures[0]));
  });
});

describe('viewer movement line', () => {
  let handle: ViewerHandle | null = null;
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const text = (id: string): string => byId(id).textContent ?? '';
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    handle = null;
  });
  const open = (main: Recording, others: Recording[] = []): ViewerHandle => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: main, others, onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
    return handle;
  };

  it('sparse run: factual line and a keyboard-operable Jump to first movement using seek', () => {
    const h = open(sparse);
    expect(text('viewer-movement')).toBe('Recorded movement on 3 of 400 ticks, 12 world px in total. First movement at tick 41.');
    const b = byId<HTMLButtonElement>('viewer-movement-jump');
    expect(b.hidden).toBe(false);
    expect(b.tagName).toBe('BUTTON');
    expect(b.textContent).toBe('Jump to first movement (tick 41)');
    b.click();
    expect(h.state().tick).toBe(41);
    expect(text('viewer-inspector')).toContain('Selected tick: 41 of 400');
    // The plan keeps its true scale: the same canvas size as before.
    expect(byId<HTMLCanvasElement>('viewer-plan').width).toBe(640);
  });

  it('stationary run: says so, no button', () => {
    open(still);
    expect(text('viewer-movement')).toBe('I saw no movement at (200, 300) in all 50 ticks. Try another run.');
    expect(byId('viewer-movement-jump').hidden).toBe(true);
  });

  it('comparison: follows the selected ghost; Jump moves only that ghost', () => {
    open(still, [sparse]);
    byId('viewer-compare').click();
    const s = byId<HTMLSelectElement>('viewer-second-run');
    s.value = 'sparse-run';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    expect(text('viewer-movement')).toMatch(/^Ghost 1: I saw no movement at /);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-movement')).toMatch(/^Ghost 2: Recorded movement on 3 of 400 ticks/);
    byId('viewer-movement-jump').click();
    const legend = text('viewer-legend');
    expect(legend).toContain('selected tick 41');
    expect(legend).toMatch(/Ghost 1 .*selected tick 0/);
  });

  it('playback frames do not rescan: the scan loop reads ticks.length once per entry; 30 frames read it far fewer times', () => {
    let reads = 0;
    const ticks = new Proxy(sparse.ticks, {
      get(target, prop, recv) {
        if (prop === 'length') reads += 1;
        return Reflect.get(target, prop, recv);
      },
    });
    const h = open({ ...sparse, runId: 'sparse-proxied', ticks });
    reads = 0;
    for (let t = 1; t <= 30; t++) h.update({ ...h.state(), tick: t });
    // One movementSummary scan alone reads length ~400 times (once per loop test). The plan's full-path drawing uses
    // forEach, which reads length once. So 30 frames without rescans stay well under one scan.
    expect(reads).toBeLessThan(sparse.ticks.length);
  });
});
