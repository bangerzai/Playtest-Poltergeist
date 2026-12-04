import { afterEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording } from '../../src/recording';
import type { Scheduler } from '../../src/replay';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';

// jsdom has no canvas; the viewer skips drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

/** A scheduler the test fires by hand. */
function manualScheduler() {
  let fn: (() => void) | null = null;
  const s: Scheduler = {
    setInterval(f) {
      fn = f;
      return 1;
    },
    clearInterval() {
      fn = null;
    },
  };
  return { s, fire: (): void => fn?.(), active: (): boolean => fn !== null };
}

let handle: ViewerHandle | null = null;
let host: HTMLElement;

function open(reducedMotion = false) {
  const sched = manualScheduler();
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({
    container: host,
    recording: buildFixtureRecording(),
    onPlayAgain: () => {},
    reducedMotion,
    scheduler: sched.s,
  });
  return { v: handle, sched };
}
const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const btn = (label: string): HTMLButtonElement =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
});

describe('announcer and keyboard controls', () => {
  it('has one polite live region and a focusable inspect block outside it', () => {
    open();
    const live = document.querySelectorAll('[aria-live]');
    expect(live.length).toBe(1);
    expect(live[0].getAttribute('aria-live')).toBe('polite');
    const inspector = byId('viewer-inspector');
    expect(inspector.tabIndex).toBe(0);
    expect(live[0].contains(inspector)).toBe(false);
    expect(inspector.closest('[aria-live]')).toBeNull();
  });

  it('a step announces once with tick, door and key state', () => {
    const { v } = open();
    btn('Step forward').click();
    expect(v.announcer.count).toBe(1);
    expect(v.state().tick).toBe(1);
    expect(v.announcer.messages[0]).toMatch(/^Tick 1\. Door closed\. Key drawing state: /);
    expect(byId('viewer-live').textContent).toBe(v.announcer.messages[0]);
  });

  it('60 playback ticks announce nothing, then pause announces once', () => {
    const { v, sched } = open();
    expect(v.recording().ticks.length).toBeGreaterThan(62);
    btn('Play').click();
    expect(v.announcer.count).toBe(1); // "Playing"
    const live = byId('viewer-live').textContent;
    for (let i = 0; i < 60; i++) sched.fire();
    expect(v.state().tick).toBe(60);
    expect(v.announcer.count).toBe(1);
    expect(byId('viewer-live').textContent).toBe(live);
    expect(byId('viewer-inspector').textContent).toContain('Selected tick: 60');
    btn('Pause').click();
    expect(v.announcer.count).toBe(2);
    expect(v.announcer.messages[1]).toMatch(/^Paused\. Tick 60\./);
    expect(v.timerRunning()).toBe(false);
  });

  it('reaching the end announces once', () => {
    const { v, sched } = open();
    v.update({ ...v.state(), tick: v.state().finalTick - 3 });
    btn('Play').click();
    expect(v.announcer.count).toBe(1);
    for (let i = 0; i < 10; i++) sched.fire();
    expect(v.state().tick).toBe(v.state().finalTick);
    expect(v.state().playing).toBe(false);
    expect(v.announcer.count).toBe(2);
    expect(v.announcer.messages[1]).toMatch(/^Reached end\./);
  });

  it('an invalid typed tick shows the range error and keeps the tick and typed value', () => {
    const { v } = open();
    btn('Step forward').click();
    const before = v.announcer.count;
    const input = byId<HTMLInputElement>('viewer-tick-input');
    input.value = '99999';
    byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { cancelable: true }));
    const err = byId('viewer-error');
    expect(err.getAttribute('role')).toBe('alert');
    expect(err.textContent).toContain(`0 to ${v.state().finalTick}`);
    expect(v.state().tick).toBe(1);
    expect(input.value).toBe('99999');
    expect(v.announcer.count).toBe(before);
    for (const bad of ['abc', '1.5', '-1', '']) {
      input.value = bad;
      byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { cancelable: true }));
      expect(v.state().tick).toBe(1);
      expect(input.value).toBe(bad);
      expect(err.textContent).toContain('whole number');
    }
  });

  it('a valid typed tick seeks and announces once', () => {
    const { v } = open();
    byId<HTMLInputElement>('viewer-tick-input').value = '12';
    byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(v.state().tick).toBe(12);
    expect(v.announcer.count).toBe(1);
    expect(byId('viewer-error').textContent).toBe('');
  });

  it('range dragging is silent and the commit announces once', () => {
    const { v } = open();
    const range = byId<HTMLInputElement>('viewer-tick');
    for (const n of ['3', '4', '5']) {
      range.value = n;
      range.dispatchEvent(new Event('input'));
    }
    expect(v.state().tick).toBe(5);
    expect(v.announcer.count).toBe(0);
    range.dispatchEvent(new Event('change'));
    expect(v.announcer.count).toBe(1);
  });

  it('opens paused and honours an explicit Play even with the legacy reduced-motion option', () => {
    const { v, sched } = open(true);
    expect(v.state().tick).toBe(0);
    expect(v.state().playing).toBe(false);
    expect(v.timerRunning()).toBe(false);
    expect(sched.active()).toBe(false);
    expect(btn('Play').disabled).toBe(false);
    expect(byId('viewer-motion-note')).toBeNull();
    btn('Step forward').click();
    expect(v.state().tick).toBe(1);
    expect(v.timerRunning()).toBe(false);
    expect(v.announcer.count).toBe(1);
    btn('Play').click();
    sched.fire();
    expect(v.state().tick).toBe(2);
    btn('Pause').click();
    expect(sched.active()).toBe(false);
  });
});
