import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledFixtures, Recorder, type Recording } from '../../src/recording';
import type { Scheduler } from '../../src/replay';
import { initialState, step, type SimInput, type SimState } from '../../src/sim/step';
import { openViewer, playbackPosition, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

describe('playbackPosition', () => {
  it('Crew-sized developer run at 30 Hz: tick 3010 of 6137', () => {
    expect(playbackPosition(3010, 6137, 30)).toEqual({
      text: 'Tick 3010 of 6137 · 1:40.33 of 3:24.57',
      valueText: 'Tick 3010 of 6137, 1 min 40.33 s of 3 min 24.57 s',
    });
  });
  it('adjacent ticks always read differently (30 Hz, 60 Hz, 240 Hz)', () => {
    for (const rate of [30, 60, 240]) {
      const seen = new Set<string>();
      for (let t = 0; t <= rate * 70; t++) seen.add(playbackPosition(t, rate * 70, rate).text);
      expect(seen.size).toBe(rate * 70 + 1);
    }
  });
  it('minute and hour boundaries, and the tick rate is the recording\'s', () => {
    expect(playbackPosition(1799, 1800, 30).text).toBe('Tick 1799 of 1800 · 0:59.97 of 1:00.00');
    expect(playbackPosition(60, 120, 60).text).toBe('Tick 60 of 120 · 0:01.00 of 0:02.00');
    expect(playbackPosition(1, 2, 240).text).toBe('Tick 1 of 2 · 0:00.004 of 0:00.008');
    expect(playbackPosition(108000, 108000, 30).text).toBe('Tick 108000 of 108000 · 1:00:00.00 of 1:00:00.00');
    expect(playbackPosition(5, 9, 30).valueText).toBe('Tick 5 of 9, 0.17 s of 0.30 s');
  });
  it('an unusable rate shows ticks only, never a guessed 30 Hz', () => {
    expect(playbackPosition(5, 9, 0)).toEqual({ text: 'Tick 5 of 9', valueText: 'Tick 5 of 9' });
  });
});

describe('viewer position beside the scrubber', () => {
  let handle: ViewerHandle | null = null;
  let tickFn: (() => void) | null = null;
  const scheduler: Scheduler = {
    setInterval: (fn: () => void) => {
      tickFn = fn;
      return 1;
    },
    clearInterval: () => {
      tickFn = null;
    },
  };
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const text = (id: string): string => byId(id).textContent ?? '';
  const btn = (label: string): HTMLButtonElement => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    handle = null;
  });
  const open = (main: Recording, others: Recording[] = [], reducedMotion = true): ViewerHandle => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: main, others, onPlayAgain: () => {}, reducedMotion, scheduler });
    return handle;
  };
  function run(rate: number, length: number, inputs: Record<number, SimInput>): Recording {
    const r = new Recorder({ origin: 'developer', buildId: 'test', runId: `rate-${rate}` });
    let s: SimState = initialState();
    r.record(s);
    for (let i = 1; i < length; i++) {
      s = step(s, inputs[i] ?? {});
      r.record(s);
    }
    s = step(s, { endRun: true });
    r.record(s);
    return { ...r.finish(), tickRate: rate };
  }

  it('next to the native range; plain text, no live region, no focus stop; inspector keeps raw ticks', () => {
    open(bundledFixtures[0]);
    const pos = byId('viewer-position');
    expect(byId('viewer-tick').tagName).toBe('INPUT');
    expect((byId('viewer-tick') as HTMLInputElement).type).toBe('range');
    expect(pos.previousElementSibling?.contains(byId('viewer-tick'))).toBe(true);
    expect(pos.hasAttribute('aria-live')).toBe(false);
    expect(pos.closest('[aria-live]')).toBeNull();
    expect(pos.hasAttribute('tabindex')).toBe(false);
    const last = bundledFixtures[0].ticks.length - 1;
    expect(text('viewer-position')).toBe(playbackPosition(0, last, 30).text);
    expect(byId('viewer-tick').getAttribute('aria-valuetext')).toBe(playbackPosition(0, last, 30).valueText);
    expect(text('viewer-inspector')).toContain(`Selected tick: 0 of ${last}`);
  });

  it('follows seek, step and Jump to first movement; uses the recording\'s own 60 Hz rate', () => {
    const rec = run(60, 200, { 120: { right: true } });
    open(rec);
    const t = byId<HTMLInputElement>('viewer-tick-input');
    t.value = '60';
    byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(text('viewer-position')).toBe('Tick 60 of 200 · 0:01.00 of 0:03.33');
    btn('Step forward').click();
    expect(text('viewer-position')).toBe('Tick 61 of 200 · 0:01.02 of 0:03.33');
    byId('viewer-movement-jump').click();
    expect(text('viewer-position')).toBe('Tick 120 of 200 · 0:02.00 of 0:03.33');
    expect(byId('viewer-tick').getAttribute('aria-valuetext')).toBe('Tick 120 of 200, 2.00 s of 3.33 s');
  });

  it('playback: visible text follows each frame, aria-valuetext stays put until paused', () => {
    open(bundledFixtures[0], [], false);
    const before = byId('viewer-tick').getAttribute('aria-valuetext');
    btn('Play').click();
    tickFn!();
    tickFn!();
    expect(text('viewer-position')).toMatch(/^Tick 2 of /);
    expect(byId('viewer-tick').getAttribute('aria-valuetext')).toBe(before);
    btn('Pause').click();
    expect(byId('viewer-tick').getAttribute('aria-valuetext')).toMatch(/^Tick 2 of \d+, 0\.07 s of /);
  });

  it('comparison: the readout is the selected ghost\'s own tick, last tick and rate', () => {
    const slow = { ...bundledFixtures[1], runId: 'slow', runLabel: 'Run 9', tickRate: 15 };
    open(bundledFixtures[0], [slow]);
    byId('viewer-compare').click();
    const s = byId<HTMLSelectElement>('viewer-second-run');
    s.value = 'slow';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    const lastA = bundledFixtures[0].ticks.length - 1;
    const lastB = slow.ticks.length - 1;
    expect(text('viewer-position')).toBe(playbackPosition(0, lastA, 30).text);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-position')).toBe(playbackPosition(0, lastB, 15).text);
  });
});
