import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledFixtures, Recorder, type Recording } from '../../src/recording';
import { findSharedLocationDetailed, type Scheduler } from '../../src/replay';
import { initialState, step, type SimState } from '../../src/sim/step';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

// Ordinary runs with their own IDs, labels and origins. The saved ticks are the fixtures' (any compatible data works).
const runA: Recording = { ...bundledFixtures[0], runId: 'own-run-a', runLabel: 'Run 7', origin: 'human', buildId: 'build-a' };
const runB: Recording = { ...bundledFixtures[1], runId: 'own-run-b', runLabel: 'Run 8', origin: 'developer', buildId: 'build-b' };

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

let handle: ViewerHandle | null = null;
const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const text = (id: string): string => byId(id).textContent ?? '';
beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  handle?.destroy();
  handle = null;
});

function openWith(main: Recording, others: Recording[]): void {
  const host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({ container: host, recording: main, others, onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
}
function compareWith(runId: string): void {
  byId('viewer-compare').click();
  const s = byId<HTMLSelectElement>('viewer-second-run');
  s.value = runId;
  s.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('shared-position pair for ordinary runs', () => {
  it('Jump shows both original views with real labels and origins, keeps status truthful, and returns to the controls', () => {
    openWith(runA, [runB]);
    compareWith('own-run-b');
    expect(byId('viewer-region-pair').hidden).toBe(true); // nothing until a match is jumped to
    const loc = findSharedLocationDetailed(runA, runB);
    expect(loc.found).toBe(true);
    if (!loc.found) return;
    const jump = byId<HTMLButtonElement>('viewer-shared-location');
    jump.focus();
    jump.click();
    const pair = byId('viewer-region-pair');
    expect(pair.hidden).toBe(false);
    expect(document.activeElement).toBe(byId('viewer-region-pair-title'));
    expect(byId('viewer-region-pair-title').nextElementSibling).toBe(byId('viewer-pair-close'));
    expect(text('viewer-pair-caption-0')).toMatch(new RegExp(`^Ghost 1 · Run 7 · unverified self-play · tick ${loc.location.tickA} · door `));
    expect(text('viewer-pair-caption-0')).toContain('Recording build build-a · room revision A');
    expect(text('viewer-pair-caption-1')).toMatch(new RegExp(`^Ghost 2 · Run 8 · developer · tick ${loc.location.tickB} · door `));
    expect(text('viewer-pair-caption-1')).toContain('Recording build build-b · room revision A');
    expect(text('viewer-pair-status')).toBe(`Same world position (x ${loc.location.position.x}, y ${loc.location.position.y}), shown at each ghost's own tick.`);
    // Scripted labels stay with real scripted examples.
    expect(pair.textContent).not.toMatch(/scripted/i);
    expect(byId('viewer-examples-banner').hidden).toBe(true);
    expect(byId('viewer').classList.contains('examples-mode')).toBe(false);
    // Ghost change and a step keep the data and the status truthful.
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-pair-caption-1')).toContain('selected for inspection');
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Step forward')!.click();
    expect(text('viewer-pair-caption-1')).toContain(`tick ${loc.location.tickB + 1} `);
    expect(text('viewer-pair-caption-0')).toContain(`tick ${loc.location.tickA} `);
    expect(text('viewer-pair-status')).toMatch(/^These frames have drifted off the shared spot/);
    // Back to the ordinary controls: same runs, ghost and ticks; focus on Jump.
    byId('viewer-pair-close').click();
    expect(pair.hidden).toBe(true);
    expect(document.activeElement).toBe(jump);
    expect(byId<HTMLSelectElement>('viewer-second-run').value).toBe('own-run-b');
    expect(byId<HTMLInputElement>('viewer-ghost-1').checked).toBe(true);
    expect(handle!.state().tick).toBe(loc.location.tickB + 1);
  });

  it('no match: the reason stays, no pair, ordinary single-ghost inspection, no fixtures swapped in', () => {
    const still = stationary();
    openWith(still, [runA]);
    compareWith('own-run-a');
    const jump = byId<HTMLButtonElement>('viewer-shared-location');
    expect(jump.disabled).toBe(true);
    expect(text('viewer-shared-reason')).toMatch(/^I found no spot .+\. Inspect each ghost in turn\.$/);
    jump.click();
    expect(byId('viewer-region-pair').hidden).toBe(true);
    expect(byId('viewer-image-row').hidden).toBe(false);
    expect(text('viewer-inspector')).toContain('Selected tick: 0');
    expect(text('viewer-meta')).not.toMatch(/Fixture/);
  });
});
