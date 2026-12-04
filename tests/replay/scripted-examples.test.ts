import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Recorder, buildFixtureRecording, buildSecondFixtureRecording, type Recording } from '../../src/recording';
import { findSharedLocation, type Scheduler } from '../../src/replay';
import { initialState, step, type SimState } from '../../src/sim/step';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';
import indexHtml from '../../index.html?raw';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const rec1 = buildFixtureRecording();
const rec2 = buildSecondFixtureRecording();

/** A developer run that never moves and ends early at tick 217. */
function stationary(): Recording {
  const r = new Recorder({ origin: 'developer', buildId: 'test', runId: 'stationary-run' });
  let s: SimState = initialState();
  r.record(s);
  for (let i = 0; i < 216; i += 1) {
    s = step(s, {});
    r.record(s);
  }
  s = step(s, { endRun: true });
  r.record(s);
  return r.finish();
}

let handle: ViewerHandle | null = null;
let host: HTMLElement;
const main = stationary();

function open(): ViewerHandle {
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({ container: host, recording: main, others: [], onPlayAgain: () => {}, reducedMotion: false, scheduler: idleScheduler });
  return handle;
}
const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const text = (id: string): string => byId(id).textContent ?? '';
const setSelect = (id: string, value: string): void => {
  const s = byId<HTMLSelectElement>(id);
  s.value = value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
};
const goTo = (n: number): void => {
  byId<HTMLInputElement>('viewer-tick-input').value = String(n);
  byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};
const clickText = (label: string): void => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click();

beforeEach(() => {
  document.body.replaceChildren();
});
afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
});

describe('scripted examples', () => {
  it('the setup run ends at tick 217 and shares no location with the door-first fixture', () => {
    const v = open();
    expect(main.ticks.length - 1).toBe(217);
    goTo(217);
    expect(v.state().tick).toBe(217);
    byId('viewer-compare').click();
    setSelect('viewer-second-run', rec2.runId);
    const jump = byId<HTMLButtonElement>('viewer-shared-location');
    expect(jump.disabled).toBe(true);
    expect(text('viewer-shared-reason')).toContain('I found no spot where ');
    expect(text('viewer-shared-reason').length).toBeGreaterThan(40);
  });

  it('opens the two fixtures paused at the measured ticks with an origin banner', () => {
    const v = open();
    const before = v.announcer.count;
    expect(byId('viewer-examples-banner').hidden).toBe(true);
    expect(byId('viewer-examples-return').hidden).toBe(true);
    byId('viewer-examples').click();
    const found = findSharedLocation(rec1, rec2)!;
    expect([found.tickA, found.tickB]).toEqual([66, 126]);
    expect(v.announcer.count).toBe(before + 1);
    expect(v.timerRunning()).toBe(false);
    expect(v.state().playing).toBe(false);
    expect(v.recording().runId).toBe(rec1.runId);
    expect(text('viewer-inspector')).toContain('Selected tick: 66 of');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 126 of');
    byId<HTMLInputElement>('viewer-ghost-0').click();

    const banner = byId('viewer-examples-banner');
    expect(banner.hidden).toBe(false);
    expect(banner.getAttribute('role')).toBe('note');
    expect(banner.closest('canvas')).toBeNull();
    expect(banner.textContent).toBe(
      'Scripted examples (not your run, not human playtests): both recordings are scripted fixtures produced by the simulator.',
    );
    expect(text('viewer-ghost-select').match(/scripted fixture/g)?.length).toBe(2);
    expect(text('viewer-legend').match(/scripted fixture/g)?.length).toBe(2);
    expect(text('viewer-shared-status')).toContain('x 464, y 300');
    expect(text('viewer-inspector')).toContain('Key not collected');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-inspector')).toContain('Key not collected');
    expect(byId('viewer-examples-return').hidden).toBe(false);
    // Crew 14:09 (0230Z): focus used to stay on the trigger below the images. It now goes to the paired-view heading.
    expect(document.activeElement).toBe(byId('viewer-region-pair-title'));
  });

  it('Return restores the original run, tick, select and focus after changes inside the examples', () => {
    const v = open();
    goTo(217);
    byId('viewer-examples').click();
    byId<HTMLInputElement>('viewer-ghost-1').click();
    clickText('Step forward');
    clickText('Step forward');
    setSelect('viewer-second-run', rec1.runId);
    expect(byId<HTMLSelectElement>('viewer-run').disabled).toBe(true);
    expect(byId<HTMLSelectElement>('viewer-run').value).toBe(main.runId);
    expect(v.recording().runId).toBe(rec2.runId);
    expect(byId('viewer-examples-return').hidden).toBe(false);

    const before = v.announcer.count;
    byId('viewer-examples-return').click();
    expect(v.announcer.count).toBe(before + 1);
    expect(v.announcer.messages[v.announcer.messages.length - 1]).toBe(`Returned to your run ${main.runLabel}, tick 217.`);
    expect(v.recording().runId).toBe(main.runId);
    expect(v.recording()).toBe(main);
    expect(v.state().tick).toBe(217);
    expect(byId<HTMLSelectElement>('viewer-run').value).toBe(main.runId);
    expect(byId('viewer-ghost-select').hidden).toBe(true);
    expect(byId('viewer-examples-banner').hidden).toBe(true);
    expect(byId('viewer-examples-return').hidden).toBe(true);
    expect(text('viewer-inspector')).toContain('Selected tick: 217 of 217');
    expect(document.activeElement).toBe(byId('viewer-examples'));
  });

  it('labels the main select as not a ghost chooser and disables it in example mode', () => {
    open();
    const sel = byId<HTMLSelectElement>('viewer-run');
    expect(sel.disabled).toBe(false);
    expect(text('viewer-run-label')).toBe('Run');
    byId('viewer-examples').click();
    expect(sel.disabled).toBe(true);
    expect(sel.getAttribute('aria-disabled')).toBe('true');
    expect(sel.value).toBe(main.runId);
    expect(text('viewer-run-label')).toBe('Your run (not shown in examples; Return restores it)');
    expect(sel.getAttribute('aria-label')).toBe('Your run (not shown in examples; Return restores it)');
    byId('viewer-examples-return').click();
    expect(sel.disabled).toBe(false);
    expect(text('viewer-run-label')).toBe('Run');
    expect(sel.hasAttribute('aria-label')).toBe(false);
  });

  it('names each ghost by its own fixture label in headings, radios, legend and inspector', () => {
    open();
    byId('viewer-examples').click();
    const radios = text('viewer-ghost-select');
    expect(radios).toContain(rec1.runLabel);
    expect(radios).toContain(rec2.runLabel);
    expect(radios).not.toContain('Run 1');
    expect(text('viewer-legend')).toContain(rec1.runLabel);
    expect(text('viewer-legend')).toContain(rec2.runLabel);
    expect(text('viewer-region-original-title')).toBe(`Original view: Ghost 1 (${rec1.runLabel}, scripted fixture)`);
    expect(text('viewer-region-inspector-title')).toBe(`Inspector: Ghost 1 (${rec1.runLabel}, scripted fixture)`);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-region-original-title')).toBe(`Original view: Ghost 2 (${rec2.runLabel}, scripted fixture)`);
    expect(text('viewer-region-inspector-title')).toBe(`Inspector: Ghost 2 (${rec2.runLabel}, scripted fixture)`);
    expect(text('viewer-inspector')).toContain(`Run: ${rec2.runLabel} (origin: scripted fixture)`);
    expect(text('viewer-region-original-title')).not.toContain('Run 1');
  });

  it('Return label names the destination: single run, then a comparison', () => {
    const v = open();
    const ret = byId<HTMLButtonElement>('viewer-examples-return');
    byId('viewer-examples').click();
    expect(ret.textContent).toBe(`Return to my run: ${main.runLabel}`);
    expect(ret.hasAttribute('aria-label')).toBe(false);
    ret.click();

    byId('viewer-compare').click();
    setSelect('viewer-second-run', rec1.runId);
    byId('viewer-examples').click();
    expect(ret.textContent).toBe(`Return to my comparison: ${main.runLabel} and ${rec1.runLabel}`);
    ret.click();
    expect(v.announcer.messages[v.announcer.messages.length - 1]).toBe(
      `Returned to your comparison ${main.runLabel} and ${rec1.runLabel}, tick 0.`,
    );
  });

  it('Return restores a prior pair exactly after changing ghost, ticks and second run inside the examples', () => {
    const v = open();
    byId('viewer-compare').click();
    setSelect('viewer-second-run', rec1.runId);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    goTo(7);
    byId<HTMLInputElement>('viewer-ghost-0').click();
    goTo(3);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    const legendBefore = text('viewer-legend');
    const secondBefore = byId<HTMLSelectElement>('viewer-second-run').value;
    byId('viewer-examples').click();
    byId<HTMLInputElement>('viewer-ghost-0').click();
    clickText('Step forward');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    clickText('Step forward');
    setSelect('viewer-second-run', rec1.runId);
    byId('viewer-examples-return').click();
    expect(v.recording().runId).toBe(rec1.runId);
    expect(v.state().tick).toBe(7);
    expect(v.state().playing).toBe(false);
    expect(byId<HTMLInputElement>('viewer-ghost-1').checked).toBe(true);
    expect(byId<HTMLSelectElement>('viewer-run').value).toBe(main.runId);
    expect(byId<HTMLSelectElement>('viewer-second-run').value).toBe(secondBefore);
    expect(text('viewer-legend')).toBe(legendBefore);
    expect(document.activeElement).toBe(byId('viewer-examples'));
  });

  it('restores a previously open comparison with its pair, ticks and selected ghost', () => {
    const v = open();
    byId('viewer-compare').click();
    setSelect('viewer-second-run', rec1.runId);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    goTo(5);
    expect(v.state().tick).toBe(5);
    byId('viewer-examples').click();
    byId('viewer-examples-return').click();
    expect(v.recording().runId).toBe(rec1.runId);
    expect(v.state().tick).toBe(5);
    expect(byId<HTMLInputElement>('viewer-ghost-1').checked).toBe(true);
    expect(text('viewer-ghost-select')).toContain(main.runLabel);
    byId<HTMLInputElement>('viewer-ghost-0').click();
    expect(v.recording().runId).toBe(main.runId);
    expect(v.state().tick).toBe(0);
  });

  it('pressing the examples button twice keeps the original return state and re-seeks', () => {
    const v = open();
    goTo(217);
    byId('viewer-examples').click();
    clickText('Step forward');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    const before = v.announcer.count;
    byId('viewer-examples').click();
    expect(v.announcer.count).toBe(before + 1);
    expect(v.recording().runId).toBe(rec1.runId);
    expect(v.state().tick).toBe(66);
    byId('viewer-examples-return').click();
    expect(v.recording()).toBe(main);
    expect(v.state().tick).toBe(217);
  });

  it('moving a ghost after opening the examples marks the status stale without a new announcement', () => {
    const v = open();
    byId('viewer-examples').click();
    const status = byId('viewer-shared-status');
    expect(status.hasAttribute('role')).toBe(false);
    expect(document.querySelectorAll('[aria-live]').length).toBe(1);
    const opened = status.textContent;
    expect(opened).toMatch(/tick 66.*tick 126/);
    const count = v.announcer.count;
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(status.textContent).toBe(opened);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    const after = v.announcer.count;
    goTo(127);
    expect(status.textContent).toBe(
      'My ghosts have drifted off the shared spot: Ghost 1 now at tick 66, Ghost 2 now at tick 127. Use Jump to shared location to return.',
    );
    expect(v.announcer.count).toBe(after + 1);
    expect(after).toBeGreaterThanOrEqual(count);
  });

  it('does not bind Escape', () => {
    const v = open();
    byId('viewer-examples').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(byId('viewer-examples-return').hidden).toBe(false);
    expect(v.recording().runId).toBe(rec1.runId);
  });

  it('is not part of blind play: index.html and the page have none of these controls before the viewer opens', () => {
    const html = indexHtml;
    expect(html).not.toMatch(/scripted examples|viewer-examples|Return to my run/i);
    expect(document.getElementById('viewer-examples')).toBeNull();
  });
});

