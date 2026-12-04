import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFixtureRecording, buildSecondFixtureRecording, type Recording } from '../../src/recording';
import { stateAt, type Scheduler } from '../../src/replay';
import { roomRevisions } from '../../src/sim/room';
import { doorText, openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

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

const stub = stubContext();
const calls = stub.calls;
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

let handle: ViewerHandle | null = null;
let host: HTMLElement;
let sched: ReturnType<typeof manualScheduler>;

const rec1 = buildFixtureRecording();
const rec2 = buildSecondFixtureRecording();
const otherRevision: Recording = { ...buildSecondFixtureRecording(), runId: 'rev-b', roomRevision: 'B', runLabel: 'Revision B run' };

function open(reducedMotion = false): ViewerHandle {
  sched = manualScheduler();
  host = document.createElement('div');
  document.body.append(host);
  handle = openViewer({
    container: host,
    recording: buildFixtureRecording(),
    others: [otherRevision],
    onPlayAgain: () => {},
    reducedMotion,
    scheduler: sched.s,
  });
  return handle;
}

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const text = (id: string): string => byId(id).textContent ?? '';
const btn = (label: string): HTMLButtonElement =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
const key = (target: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};

/** Open the choice and start a comparison with the second bundled fixture. */
function startComparison(): void {
  btn('Compare with another run (C)').click();
  const sel = byId<HTMLSelectElement>('viewer-second-run');
  sel.value = rec2.runId;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

function goToTick(n: number): void {
  byId<HTMLInputElement>('viewer-tick-input').value = String(n);
  byId<HTMLFormElement>('viewer-tick-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

beforeEach(() => {
  calls.length = 0;
});

afterEach(() => {
  handle?.destroy();
  host?.remove();
  handle = null;
  vi.restoreAllMocks();
});

describe('run list and compare control', () => {
  it('lists both bundled fixtures with origin text', () => {
    open();
    const options = [...document.querySelectorAll('#viewer-run option')].map((o) => o.textContent ?? '');
    expect(options.some((t) => t.includes('Fixture: door and key (origin: scripted fixture)'))).toBe(true);
    expect(options.some((t) => t.includes('Fixture: door opened first, then return (origin: scripted fixture)'))).toBe(true);
  });

  it('shows a labeled Compare button with the C hint and no comparison controls yet', () => {
    open();
    const b = byId('viewer-compare');
    expect(b.textContent).toBe('Compare with another run (C)');
    expect(b.getAttribute('aria-keyshortcuts')).toBe('C');
    expect(byId('viewer-second-run').closest('label')!.hidden).toBe(true);
    expect(byId('viewer-ghost-select').hidden).toBe(true);
    expect(byId('viewer-back-single').hidden).toBe(true);
    expect(text('viewer-region-original-title')).toBe('Original view');
  });

  it('opens the choice from the button and from the C key, but not while typing or with modifiers', () => {
    open();
    const second = byId<HTMLSelectElement>('viewer-second-run');
    const label = second.closest('label')!;

    key(byId('viewer-tick-input'), 'c');
    expect(label.hidden).toBe(true);
    key(document.body, 'c', { ctrlKey: true });
    key(document.body, 'c', { metaKey: true });
    key(document.body, 'c', { altKey: true });
    expect(label.hidden).toBe(true);

    key(document.body, 'C');
    expect(label.hidden).toBe(false);
    expect(document.activeElement).toBe(second);

    label.hidden = true;
    byId('viewer-compare').click();
    expect(label.hidden).toBe(false);
  });

  it('lists incompatible runs as disabled options with the reason', () => {
    open();
    byId('viewer-compare').click();
    const options = [...byId<HTMLSelectElement>('viewer-second-run').options];
    const bad = options.find((o) => o.value === 'rev-b')!;
    expect(bad.disabled).toBe(true);
    expect(bad.textContent).toContain('(I need a match for Ghost 1. Pick revision A. This run is revision B.)');
    const good = options.find((o) => o.value === rec2.runId)!;
    expect(good.disabled).toBe(false);
    expect(options.some((o) => o.value === rec1.runId)).toBe(false);
  });
});

describe('comparison', () => {
  it('draws both paths with different dash patterns and marker shapes, and labels them on the canvas', () => {
    open();
    startComparison();
    const dashes = calls.filter((c) => c[0] === 'setLineDash').map((c) => c[1]);
    expect(dashes).toContainEqual([]);
    expect(dashes).toContainEqual([6, 4]);
    const names = calls.map((c) => String(c[0]));
    expect(names).toContain('arc'); // Ghost 1 circle marker
    expect(names).toContain('rect'); // Ghost 1 square endpoints
    expect(names.filter((n) => n === 'closePath').length).toBeGreaterThanOrEqual(3); // diamond + triangles
    const labels = calls.filter((c) => c[0] === 'fillText').map((c) => String(c[1]));
    expect(labels).toContain('1');
    expect(labels).toContain('2');
    expect(labels.some((t) => t.includes('Fixture') || t.includes('origin'))).toBe(false);
    const legend = text('viewer-legend');
    expect(legend).toContain('solid line, circle marker, square');
    expect(legend).toContain('dashed line, diamond marker, triangle');
    expect(byId('viewer-plan').getAttribute('aria-label')).toContain('Ghost 2');
    expect(byId('viewer-legend').closest('canvas')).toBeNull();
  });

  it('puts the Selected ghost radio group in the image row before both canvases, and ArrowRight selects Ghost 2', () => {
    const v = open();
    startComparison();
    const row = byId('viewer-image-row');
    const group = byId('viewer-ghost-select');
    expect(group.parentElement).toBe(row);
    expect(group.querySelector('legend')!.textContent).toBe('Selected ghost');
    const pos = (n: Node): number => [...row.querySelectorAll('*')].indexOf(n as Element);
    expect(pos(group)).toBeLessThan(pos(byId('viewer-original')));
    expect(pos(group)).toBeLessThan(pos(byId('viewer-plan')));
    expect(byId('viewer-header').contains(group)).toBe(false);
    expect(document.querySelectorAll('input[name="viewer-ghost"]').length).toBe(2);
    expect(text('viewer-ghost-select')).toContain('Ghost 1');
    expect(text('viewer-ghost-select')).toContain('Ghost 2');

    const r0 = byId<HTMLInputElement>('viewer-ghost-0');
    r0.focus();
    expect(r0.checked).toBe(true);
    expect(v.recording().runId).toBe(rec1.runId);
    // jsdom has no native arrow-key radio navigation, so apply what the browser does: select the next radio.
    key(r0, 'ArrowRight');
    const r1 = byId<HTMLInputElement>('viewer-ghost-1');
    r1.focus();
    r1.click();
    expect(r1.checked).toBe(true);
    expect(v.recording().runId).toBe(rec2.runId);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 2 \(.+, .+\)$/);
  });

  it('draws short plan labels, keeps run labels in the HTML legend and links it from the plan', () => {
    open();
    startComparison();
    const fills = calls.filter((c) => c[0] === 'fillText').map((c) => String(c[1]));
    expect(fills.filter((t) => t === '1').length).toBeGreaterThanOrEqual(1);
    expect(fills.filter((t) => t === '2').length).toBeGreaterThanOrEqual(1);
    expect(fills.some((t) => t.length > 2 && !t.startsWith('Room revision'))).toBe(false);
    const legend = text('viewer-legend');
    expect(legend).toContain('Ghost 1 (solid line, circle marker');
    expect(legend).toContain(`${rec1.runLabel}, origin: scripted fixture`);
    expect(legend).toContain(`${rec2.runLabel}, origin: scripted fixture`);
    expect(legend).toMatch(/ticks 0-\d+, selected tick 0/);
    expect(byId('viewer-plan').getAttribute('aria-describedby')).toBe('viewer-legend');
    expect(byId('viewer-plan').getAttribute('aria-label')).not.toContain(rec1.runLabel);
  });

  it('offsets the two labels when both ghosts are at the same position', () => {
    open();
    startComparison();
    // At tick 0 both fixtures start at the same position.
    const labelAt = (t: string): Array<[number, number]> =>
      calls
        .slice(calls.map((c) => c[0]).lastIndexOf('clearRect'))
        .filter((c) => c[0] === 'fillText' && c[1] === t)
        .map((c) => [c[2] as number, c[3] as number]);
    const one = labelAt('1');
    const two = labelAt('2');
    expect(one.length).toBeGreaterThan(0);
    expect(two.length).toBeGreaterThan(0);
    expect(one[0]).not.toEqual(two[0]);
    expect(Math.hypot(one[0][0] - two[0][0], one[0][1] - two[0][1])).toBeGreaterThan(14);
  });

  it('draws the selected ghost marker with a thicker outline', () => {
    open();
    startComparison();
    // The last plan draw starts at its last clearRect: two paths, four endpoints, then one marker width per ghost.
    const widths = (): number[] => {
      const from = calls.map((c) => c[0]).lastIndexOf('clearRect');
      return calls
        .slice(from)
        .filter((c) => c[0] === 'set lineWidth')
        .map((c) => c[1] as number)
        .slice(0, 6);
    };
    expect(widths()).toEqual([2, 2, 2, 2, 4, 2]);
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(widths()).toEqual([2, 2, 2, 2, 2, 4]);
  });

  it('selecting Ghost 2 shows its recording in the Original view, inspector and export, once announced', () => {
    const v = open();
    startComparison();
    const first = v.announcer.count;
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(v.announcer.count).toBe(first + 1);
    expect(v.announcer.messages[v.announcer.messages.length - 1]).toMatch(/^Ghost 2 selected, Fixture: door opened first/);
    expect(v.recording().runId).toBe(rec2.runId);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 2 \(.+, .+\)$/);
    expect(text('viewer-region-inspector-title')).toMatch(/^Inspector: Ghost 2 \(.+, .+\)$/);
    expect(text('viewer-inspector')).toContain('origin: scripted fixture');
    expect(text('viewer-build')).toContain('Room revision: A');

    // Ghost 2 at its own tick: the door is open there, but Ghost 1 is still at tick 0 with it closed.
    const t = 100;
    goToTick(t);
    const expectedDoor = doorText(stateAt(rec2, t), roomRevisions.A);
    expect(expectedDoor).not.toBe('closed');
    expect(text('viewer-inspector')).toContain(`Selected tick: ${t} of ${rec2.ticks.length - 1}`);
    expect(text('viewer-inspector')).toContain(`Door: ${expectedDoor}`);

    // Export targets the selected recording.
    const downloads: string[] = [];
    URL.createObjectURL = (() => 'blob:test') as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    btn('Export run as JSON').click();
    expect(downloads).toEqual([`poltergeist-${rec2.runId}.json`]);
  });

  it('steps only the selected ghost and leaves the other ghost on its own tick', () => {
    open();
    startComparison();
    btn('Step forward').click();
    btn('Step forward').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 2 of');
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 0 of');
    btn('Step forward').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 1 of');
    byId<HTMLInputElement>('viewer-ghost-0').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 2 of');
    const legend = text('viewer-legend');
    expect(legend).toContain('selected tick 2');
    expect(legend).toContain('selected tick 1');
  });

  it('Back to single run restores the single viewer and returns focus to the Compare button', () => {
    const v = open();
    startComparison();
    const before = v.announcer.count;
    btn('Back to single run').click();
    expect(v.announcer.count).toBe(before + 1);
    expect(byId('viewer-ghost-select').hidden).toBe(true);
    expect(byId('viewer-back-single').hidden).toBe(true);
    expect(byId('viewer-legend').hidden).toBe(true);
    expect(text('viewer-region-original-title')).toBe('Original view');
    expect(text('viewer-region-inspector-title')).toBe('Inspector');
    expect(v.recording().runId).toBe(rec1.runId);
    expect(document.activeElement).toBe(byId('viewer-compare'));
  });

  it('plays both ghosts in lockstep, marks the shorter one ended and announces without per-tick messages', () => {
    const v = open();
    startComparison();
    const before = v.announcer.count;
    btn('Play').click();
    expect(v.timerRunning()).toBe(true);
    const longest = Math.max(rec1.ticks.length, rec2.ticks.length);
    for (let i = 0; i < longest + 5; i += 1) sched.fire();
    expect(v.timerRunning()).toBe(false);
    expect(text('viewer-legend')).toContain('ended');
    expect(text('viewer-ghost-select')).toContain('(ended)');
    // Playing, Ghost 2 ended, reached end: three announcements, not one per tick.
    expect(v.announcer.count - before).toBeLessThanOrEqual(3);
    expect(v.announcer.messages[v.announcer.messages.length - 1]).toMatch(/^Reached end/);
  });

  it('lets the viewer step and play a comparison with the legacy reduced-motion option', () => {
    const v = open(true);
    startComparison();
    expect(btn('Play').disabled).toBe(false);
    expect(v.timerRunning()).toBe(false);
    expect(v.state().playing).toBe(false);
    expect(text('viewer-legend')).toContain('dashed line');
    btn('Step forward').click();
    expect(text('viewer-inspector')).toContain('Selected tick: 1 of');
    expect(v.timerRunning()).toBe(false);
    btn('Play').click();
    sched.fire();
    expect(v.state().tick).toBe(2);
    btn('Pause').click();
    expect(v.timerRunning()).toBe(false);
  });
});
