import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledFixtures, Recorder, type Recording } from '../../src/recording';
import { firstKeyCoveredTransition, type Scheduler } from '../../src/replay';
import { initialState, step, type SimState } from '../../src/sim/step';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const [fixA, fixB] = bundledFixtures;

/** Reference: scan every adjacent pair directly from the saved ticks. */
function brute(r: Recording): [number, number] | null {
  for (let i = 1; i < r.ticks.length; i++) {
    const a = r.ticks[i - 1];
    const b = r.ticks[i];
    if (a.keyCollected || b.keyCollected) continue;
    if ((a.keyDrawingState === 'fully drawn' || a.keyDrawingState === 'partly drawn') && b.keyDrawingState === 'fully covered') return [i - 1, i];
  }
  return null;
}

function stationary(): Recording {
  const r = new Recorder({ origin: 'developer', buildId: 'test', runId: 'stationary-run' });
  let s: SimState = initialState();
  r.record(s);
  for (let i = 0; i < 20; i += 1) {
    s = step(s, {});
    r.record(s);
  }
  s = step(s, { endRun: true });
  r.record(s);
  return r.finish();
}

describe('firstKeyCoveredTransition', () => {
  it.each(bundledFixtures.map((r) => [r.runId, r] as const))('%s: matches a direct scan of the saved ticks', (_id, r) => {
    const t = firstKeyCoveredTransition(r);
    const b = brute(r);
    expect(t ? [t.before, t.after] : null).toEqual(b);
    if (t) {
      expect(t.after).toBe(t.before + 1);
      expect(r.ticks[t.after].keyDrawingState).toBe('fully covered');
      expect(t.beforeState).toBe(r.ticks[t.before].keyDrawingState);
    }
  });

  it('the first fixture gives 98 to 99 (derived, cross-checked here)', () => {
    expect(firstKeyCoveredTransition(fixA)).toMatchObject({ before: 98, after: 99 });
  });

  it('a stationary run has none', () => {
    expect(firstKeyCoveredTransition(stationary())).toBeNull();
  });

  it('outside the viewport, or collected, never counts as covered', () => {
    const base = stationary();
    const mk = (pairs: Array<[string | null, boolean]>): Recording => ({
      ...base,
      ticks: pairs.map(([k, c], i) => ({ ...base.ticks[0], tick: i, keyDrawingState: k as never, keyCollected: c })),
    });
    expect(firstKeyCoveredTransition(mk([['outside the viewport', false], ['fully covered', false]]))).toBeNull();
    expect(firstKeyCoveredTransition(mk([['fully drawn', false], [null, true]]))).toBeNull();
    expect(firstKeyCoveredTransition(mk([['partly drawn', false], ['fully covered', false]]))).toMatchObject({ before: 0, after: 1, beforeState: 'partly drawn' });
  });
});

describe('viewer: key-covered before/after', () => {
  let handle: ViewerHandle | null = null;
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    handle = null;
  });
  const open = (recording: Recording): ViewerHandle => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording, others: [], onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
    return handle;
  };

  it('single run: opens the same recording at the derived ticks and returns to the same tick and focus', () => {
    const h = open(fixA);
    h.update({ ...h.state(), tick: 40 });
    const btn = byId<HTMLButtonElement>('viewer-transition-open');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Inspect when the key became covered (ticks 98 to 99)');
    btn.focus();
    btn.click();
    expect(byId('viewer-region-transition').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('viewer-region-transition-title'));
    expect(byId('viewer-region-transition-title').tabIndex).toBe(-1);
    expect(byId('viewer-region-transition-title').textContent).toBe('Key became covered: ticks 98 to 99');
    expect(byId('viewer-transition-meta').textContent).toContain('origin: scripted fixture');
    expect(byId('viewer-transition-caption-0').textContent).toMatch(/^Before: tick 98, key (fully|partly) drawn, door /);
    expect(byId('viewer-transition-caption-1').textContent).toMatch(/^After: tick 99, key fully covered, door /);
    for (const i of [0, 1]) expect(byId(`viewer-transition-canvas-${i}`).hasAttribute('tabindex')).toBe(false);
    expect(byId('viewer-header').hidden).toBe(true);
    expect(byId('viewer-image-row').hidden).toBe(true);
    expect(h.state().tick).toBe(40);
    byId('viewer-transition-back').click();
    expect(byId('viewer-region-transition').hidden).toBe(true);
    expect(byId('viewer-image-row').hidden).toBe(false);
    expect(h.state().tick).toBe(40);
    expect(document.activeElement).toBe(byId('viewer-transition-open'));
  });

  it('no transition: an unobtrusive note, no button', () => {
    open(stationary());
    expect(byId('viewer-transition-open').hidden).toBe(true);
    expect(byId('viewer-transition-note').textContent).toBe('I found no frame pair where the drawn key becomes fully covered. Try another run.');
  });

  it('scripted pair: shortcut follows the selected ghost; back restores ghost and both ticks', () => {
    open(stationary());
    byId('viewer-examples').click();
    const pair = byId('viewer-region-pair');
    const bar = byId('viewer-transition-bar');
    expect(bar.parentElement).toBe(pair);
    const ticksText = (): string[] => [0, 1].map((i) => byId(`viewer-pair-caption-${i}`).textContent ?? '');
    const before = ticksText();
    const tB = firstKeyCoveredTransition(fixB);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    const btn = byId<HTMLButtonElement>('viewer-transition-open');
    if (tB) expect(btn.textContent).toBe(`Inspect when the key became covered (Ghost 2, ticks ${tB.before} to ${tB.after})`);
    else expect(byId('viewer-transition-note').textContent).toMatch(/^Ghost 2: I found no frame pair/);
    byId<HTMLInputElement>('viewer-ghost-0').click();
    expect(btn.textContent).toBe('Inspect when the key became covered (Ghost 1, ticks 98 to 99)');
    btn.focus();
    btn.click();
    expect(pair.hidden).toBe(true);
    expect(byId('viewer-region-transition-title').textContent).toBe('Key became covered: Ghost 1, ticks 98 to 99');
    byId('viewer-transition-back').click();
    expect(pair.hidden).toBe(false);
    expect(ticksText()).toEqual(before);
    expect(byId<HTMLInputElement>('viewer-ghost-0').checked).toBe(true);
    expect(document.activeElement).toBe(btn);
  });
});
