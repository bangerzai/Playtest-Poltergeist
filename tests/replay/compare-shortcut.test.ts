import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildFixtureRecording, buildSecondFixtureRecording, type Recording } from '../../src/recording';
import { NO_SHARED_LOCATION_REASON, findSharedLocation, type Scheduler } from '../../src/replay';
import { openViewer, runEntryText, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };

const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const rec1 = buildFixtureRecording();
const rec2 = buildSecondFixtureRecording();
// The finder also pairs a run with a copy of itself (it drew and covered the key at one position
// at different ticks), so the no-pair case is a copy with no stored key drawing state.
const base = buildFixtureRecording();
const copyOfRec1: Recording = {
  ...base,
  runId: 'copy-of-fixture-1',
  runLabel: 'Copy of fixture 1 (never covered)',
  ticks: base.ticks.map((t) => ({ ...t, keyDrawingState: null })),
};
const revisionB: Recording = { ...buildSecondFixtureRecording(), runId: 'rev-b', roomRevision: 'B', runLabel: 'Revision B run' };

let handle: ViewerHandle | null = null;
let host: HTMLElement;

function open(main: Recording = buildFixtureRecording(), others: Recording[] = [revisionB, copyOfRec1]): ViewerHandle {
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({ container: host, recording: main, others, onPlayAgain: () => {}, reducedMotion: false, scheduler: idleScheduler });
  return handle;
}

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const text = (id: string): string => byId(id).textContent ?? '';
const startComparison = (runId: string): void => {
  byId('viewer-compare').click();
  const sel = byId<HTMLSelectElement>('viewer-second-run');
  sel.value = runId;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
};
const typeTick = (n: string): void => {
  byId<HTMLInputElement>('viewer-tick-input').value = n;
  byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};
const shortcut = (): HTMLButtonElement => byId<HTMLButtonElement>('viewer-shared-location');

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
});

describe('Jump to shared location', () => {
  it('is hidden outside comparison mode', () => {
    open();
    expect(shortcut().hidden).toBe(true);
  });

  it('moves both ghosts to the measured pair and describes what was drawn', () => {
    const v = open();
    startComparison(rec2.runId);
    expect(shortcut().textContent).toBe('Jump to shared location');
    expect(shortcut().hidden).toBe(false);
    expect(shortcut().disabled).toBe(false);

    const expected = findSharedLocation(rec1, rec2)!;
    expect([expected.tickA, expected.tickB]).toEqual([66, 126]);

    const before = v.announcer.count;
    shortcut().click();
    const status = text('viewer-shared-status');
    expect(status).toContain('x 464, y 300');
    expect(status).toMatch(/Ghost 1 at tick 66, key fully drawn, door closed/);
    expect(status).toMatch(/Ghost 2 at tick 126, key fully covered, door open/);
    // Plain text: the Announcer's region is the only live path.
    const statusEl = byId('viewer-shared-status');
    expect(statusEl.hasAttribute('role')).toBe(false);
    expect(statusEl.hasAttribute('aria-live')).toBe(false);
    expect(statusEl.closest('[aria-live]')).toBeNull();
    expect(document.querySelectorAll('[aria-live]').length).toBe(1);
    expect(statusEl.closest('canvas')).toBeNull();
    expect(v.announcer.count).toBe(before + 1);
    expect(v.announcer.messages[v.announcer.messages.length - 1]).toBe(status);
    expect(v.timerRunning()).toBe(false);

    // Ghost 1 is selected, at its own tick and its own recording.
    expect(v.recording().runId).toBe(rec1.runId);
    expect(text('viewer-inspector')).toContain('Selected tick: 66 of');
    expect(text('viewer-inspector')).toContain(`Run: ${runEntryText(rec1)}`);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 1 \(.+, .+\)$/);

    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(v.recording().runId).toBe(rec2.runId);
    expect(text('viewer-inspector')).toContain('Selected tick: 126 of');
    expect(text('viewer-inspector')).toContain(`Run: ${runEntryText(rec2)}`);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 2 \(.+, .+\)$/);
    expect(text('viewer-legend')).toContain('selected tick 66');
    expect(text('viewer-legend')).toContain('selected tick 126');
  });

  it('pauses lockstep playback', () => {
    const v = open();
    startComparison(rec2.runId);
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Play')!.click();
    expect(v.timerRunning()).toBe(true);
    shortcut().click();
    expect(v.timerRunning()).toBe(false);
    expect(v.state().playing).toBe(false);
  });

  it('is disabled with the finder reason when no pair exists (fixture against a copy that with no key drawing state)', () => {
    open();
    startComparison(copyOfRec1.runId);
    expect(shortcut().disabled).toBe(true);
    expect(shortcut().getAttribute('aria-disabled')).toBe('true');
    const reason = byId('viewer-shared-reason');
    expect(reason.hidden).toBe(false);
    expect(reason.textContent).toContain(NO_SHARED_LOCATION_REASON);
    shortcut().click();
    expect(text('viewer-inspector')).toContain('Selected tick: 0 of');
  });
});

describe('shared-location status goes stale when ticks move', () => {
  const STALE = (a: number, b: number): string =>
    `My ghosts have drifted off the shared spot: Ghost 1 now at tick ${a}, Ghost 2 now at tick ${b}. Use Jump to shared location to return.`;
  const clickLabel = (label: string): void =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click();

  function jumped(): { v: ViewerHandle; measuredText: string } {
    const v = open();
    startComparison(rec2.runId);
    shortcut().click();
    return { v, measuredText: text('viewer-shared-status') };
  }

  it('announces the jump once and names the position and both ticks', () => {
    const v = open();
    startComparison(rec2.runId);
    const before = v.announcer.count;
    shortcut().click();
    expect(v.announcer.count).toBe(before + 1);
    expect(text('viewer-shared-status')).toMatch(/x 464, y 300.*tick 66.*tick 126/);
  });

  it('a step of the selected ghost replaces the text without announcing, and the measured ticks restore it', () => {
    const { v, measuredText } = jumped();
    const status = byId('viewer-shared-status');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-shared-status')).toBe(measuredText); // selection does not change ticks
    const count = v.announcer.count;
    clickLabel('Step forward');
    expect(status.textContent).toBe(STALE(66, 127));
    expect(status.hasAttribute('role')).toBe(false);
    expect(v.announcer.count).toBe(count + 1); // the step's own deliberate announcement only
    clickLabel('Step back');
    expect(status.textContent).toBe(measuredText);
  });

  it('typed-tick, range and marker seeks mark it stale', () => {
    const { measuredText } = jumped();
    typeTick('10');
    expect(text('viewer-shared-status')).toBe(STALE(10, 126));
    shortcut().click();
    expect(text('viewer-shared-status')).toBe(measuredText);

    const range = byId<HTMLInputElement>('viewer-tick');
    range.value = '20';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    expect(text('viewer-shared-status')).toBe(STALE(20, 126));
    shortcut().click();

    const marker = document.querySelector<HTMLButtonElement>('button.marker')!;
    marker.click();
    expect(text('viewer-shared-status')).toBe(STALE(Number(marker.dataset.tick), 126));
  });

  it('lockstep play of 30 ticks announces nothing and rewrites the status text once', () => {
    let fire: (() => void) | null = null;
    const manual: Scheduler = {
      setInterval: (fn) => {
        fire = fn;
        return 1;
      },
      clearInterval: () => {
        fire = null;
      },
    };
    host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: buildFixtureRecording(), others: [revisionB, copyOfRec1], onPlayAgain: () => {}, reducedMotion: false, scheduler: manual });
    startComparison(rec2.runId);
    shortcut().click();
    clickLabel('Play');
    expect(fire).not.toBeNull();
    const writes: string[] = [];
    const mo = new MutationObserver((records) => {
      for (const r of records) writes.push(`${r.type}:${r.attributeName ?? ''}`);
    });
    mo.observe(byId('viewer-shared-status'), { childList: true, characterData: true, subtree: true, attributes: true });
    const count = handle.announcer.count;
    for (let i = 0; i < 30; i += 1) fire!();
    writes.push(...mo.takeRecords().map((r) => `${r.type}:${r.attributeName ?? ''}`));
    mo.disconnect();
    // The only announcements allowed are the existing one-off "ghost ended" notices, never per tick or stale text.
    const added = handle.announcer.messages.slice(-(handle.announcer.count - count));
    expect(added.length).toBeLessThanOrEqual(2);
    for (const m of added) expect(m).toMatch(/ended at tick/);
    // While playing the stale text carries no tick numbers, so it is written once and then left alone.
    expect(text('viewer-shared-status')).toMatch(/^Both ghosts have drifted off the shared spot: they are playing\./);
    expect(writes.length).toBeLessThanOrEqual(1);
    clickLabel('Pause');
    expect(text('viewer-shared-status')).toMatch(/^My ghosts have drifted off the shared spot: Ghost 1 now at tick \d+, Ghost 2 now at tick \d+\./);
  });
});

describe('different durations', () => {
  it('limits typed ticks, slider and ghost list per ghost', () => {
    open();
    startComparison(rec2.runId);
    const final1 = rec1.ticks.length - 1;
    const final2 = rec2.ticks.length - 1;
    expect(final1).not.toBe(final2);

    expect(text('viewer-ghost-select')).toContain(`ticks 0-${final1}`);
    expect(text('viewer-ghost-select')).toContain(`ticks 0-${final2}`);
    expect(text('viewer-legend')).toContain(`ticks 0-${final1},`);
    expect(text('viewer-legend')).toContain(`ticks 0-${final2},`);

    expect(byId<HTMLInputElement>('viewer-tick').max).toBe(String(final1));
    typeTick(String(final1 + 1));
    expect(text('viewer-error')).toContain(`from 0 to ${final1}.`);

    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(byId<HTMLInputElement>('viewer-tick').max).toBe(String(final2));
    typeTick(String(final2 + 1));
    expect(text('viewer-error')).toContain(`from 0 to ${final2}.`);
    typeTick(String(final2));
    expect(text('viewer-inspector')).toContain(`Selected tick: ${final2} of ${final2}`);
  });
});

describe('incompatible revisions', () => {
  it('lists a revision B copy as a disabled option naming both revisions', () => {
    open();
    byId('viewer-compare').click();
    const opt = [...byId<HTMLSelectElement>('viewer-second-run').options].find((o) => o.value === 'rev-b')!;
    expect(opt.disabled).toBe(true);
    expect(opt.textContent).toContain('revision A');
    expect(opt.textContent).toContain('revision B');
  });

  it('does not offer comparison when the main selection has an unavailable revision, and still reports single-run playback unavailable', () => {
    open(revisionB, []);
    const compare = byId<HTMLButtonElement>('viewer-compare');
    expect(compare.disabled).toBe(true);
    expect(compare.getAttribute('aria-disabled')).toBe('true');
    const note = byId('viewer-compare-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain('"B"');
    expect(note.textContent).toContain('A');
    expect(text('viewer-unavailable')).toContain('I can’t play this run here.');
    expect(byId('viewer-unavailable').hidden).toBe(false);
  });
});
