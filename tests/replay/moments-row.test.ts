import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startBelfry } from '../../src/belfry/app';
import { startCaptureDesk } from '../../src/capture/captureDesk';
import { startLantern } from '../../src/lantern/app';
import { createWalkStudy } from '../../src/lantern/walkStudy';
import { startFramePair } from '../../src/ui/framePair';
import { makeCapture } from './capture-fixture';

// The rule in .kiro/steering/replay-screens.md: one moments row directly under the timeline, moment buttons
// (.replay-mark) on the left in time order, the comparison toggle (.replay-compare) on the right, nothing else.

const get = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error('missing ' + selector);
  return found;
};
const kinds = (row: Element) => [...row.children].map(child => child.id + ' ' + child.className);
const slider = (id: string) => get<HTMLInputElement>('#' + id);
const seek = (id: string, value: number) => {
  slider(id).value = String(value);
  slider(id).dispatchEvent(new Event('input'));
};
const pinTick = (controls: string, index = 0) => {
  const pin = document.querySelectorAll<HTMLElement>('#' + controls + ' .replay-pins i')[index];
  return Math.round(parseFloat(pin.style.left) * Number(slider(controls.replace('-controls', '-tick')).max) / 100);
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function host(): HTMLElement {
  document.body.innerHTML = '<main><h1>Playtest Poltergeist</h1><div id="lantern-host"></div></main>';
  return get('#lantern-host');
}

describe('Belfry replay (the reference)', () => {
  it('puts its moments row directly under the timeline', () => {
    startBelfry(host(), '?mode=judge&replay=belfry');
    const row = get('#belfry-controls').nextElementSibling!;
    expect(row.id).toBe('belfry-desk-moments');
    expect(row.className).toBe('replay-actions');
    expect(kinds(row)).toEqual(['belfry-marker-takeoff replay-mark at-moment', 'belfry-marker-visible replay-mark', 'belfry-preview replay-compare']);
  });
});

describe.each([
  ['Robin', '?mode=judge&replay=lantern&walk=robin'],
  ['the pillar crossing', '?mode=judge&replay=lantern'],
])('Archive replay of %s', (_name, search) => {
  it('puts the moments row under the timeline: Blocked sign on the left, the toggle on the right', () => {
    startLantern(host(), search);
    const row = get('#la-controls').nextElementSibling!;
    expect(row.id).toBe('la-comparison-actions');
    expect(row.className).toBe('replay-actions');
    expect(kinds(row)).toEqual(['la-mark-reveal replay-mark', 'la-compare replay-compare']);
    expect(get('#la-mark-reveal').textContent).toBe('Blocked sign');
    expect(get('#la-compare').textContent).toBe('Compare a level change');
  });

  it('shows the moment button with the comparison closed and fills it when the playhead is on the moment', () => {
    startLantern(host(), search);
    const jump = get<HTMLButtonElement>('#la-mark-reveal');
    expect(get('#la-compare').getAttribute('aria-pressed')).toBe('false');
    expect(jump.hidden).toBe(false);
    seek('la-tick', 0);
    expect(jump.classList.contains('at-moment')).toBe(false);
    jump.click();
    expect(Number(slider('la-tick').value)).toBe(pinTick('la-controls'));
    expect(jump.classList.contains('at-moment')).toBe(true);
    seek('la-tick', 1);
    expect(jump.classList.contains('at-moment')).toBe(false);
  });

  it('shows the comparison row, with its sentence, Play the changed room and six walks, only while the comparison is open', () => {
    startLantern(host(), search);
    const second = get('#la-findings');
    expect(get('#la-comparison-actions').nextElementSibling).toBe(second);
    expect(second.className).toBe('replay-camera-actions');
    expect([...second.children].map(child => child.id)).toEqual(['la-change-note', expect.stringMatching(/^la-play-/), 'la-six-walks']);
    expect(get('#la-six-walks').textContent).toBe('Test an edit on six walks');
    expect(second.hidden).toBe(true);
    get('#la-compare').click();
    expect(second.hidden).toBe(false);
    expect(get('#la-compare').textContent).toBe('Close comparison');
    expect(get('#la-compare').getAttribute('aria-pressed')).toBe('true');
    expect(get('#la-comparison-actions').querySelectorAll('button')).toHaveLength(2);
    get('#la-compare').click();
    expect(second.hidden).toBe(true);
  });
});

describe('Six walks', () => {
  function open() {
    const study = createWalkStudy(new URLSearchParams('mode=judge&replay=study'), [], () => {});
    document.body.append(study.screen);
    return study;
  }

  it('orders level edit, timeline, moments row, stage', () => {
    const study = open();
    const parts = [...study.screen.children];
    const clock = get('#study-controls').parentElement!;
    const row = get('#study-findings');
    expect(parts.indexOf(get('.study-edits'))).toBeLessThan(parts.indexOf(clock));
    expect(clock.nextElementSibling).toBe(row);
    expect(row.nextElementSibling).toBe(get('.study-stage'));
    expect(row.className).toBe('replay-actions');
    expect(kinds(row)).toEqual(['study-find-cedar replay-mark at-moment', 'study-find-robin replay-mark']);
    expect(row.textContent).toBe('Cedar loses 3.00 sRobin gains 1.10 s');
    study.dispose();
  });

  it('fills the selected finding', () => {
    const study = open();
    get('#study-find-robin').click();
    expect(get('#study-find-robin').classList.contains('at-moment')).toBe(true);
    expect(get('#study-find-robin').getAttribute('aria-pressed')).toBe('true');
    expect(get('#study-find-cedar').classList.contains('at-moment')).toBe(false);
    study.dispose();
  });
});

describe('TideWire screenshots', () => {
  it('makes the three steps the moments row, first under the heading', () => {
    startFramePair(host(), true);
    const row = get('.capture-pair > .replay-heading').nextElementSibling!;
    expect(row.className).toBe('replay-actions');
    expect(kinds(row)).toEqual(['capture-step-034 replay-mark', 'capture-step-035 replay-mark at-moment', 'capture-step-036 replay-mark']);
    expect([...row.children].map(b => b.textContent)).toEqual(['Approach', 'Tap Hook', 'Rise']);
    expect([...row.children].map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    get('#capture-step-036').click();
    expect([...row.children].map(b => b.classList.contains('at-moment'))).toEqual([false, false, true]);
    expect(get('#capture-step-036').getAttribute('aria-pressed')).toBe('true');
  });

  it('leaves the file inputs of your own screenshots out of any moments row', () => {
    startFramePair(host(), false);
    expect(document.querySelector('.replay-actions')).toBeNull();
    const controls = get('.capture-pair > .capture-controls');
    expect(get('.capture-pair > .replay-heading').nextElementSibling).toBe(controls);
    expect(controls.querySelectorAll('input[type=file]')).toHaveLength(2);
  });
});

describe('Capture screen', () => {
  it('puts the mark buttons in an ordinary moments row under the timeline, in time order', () => {
    const desk = startCaptureDesk(host());
    desk.open(0, makeCapture({ marks: [{ t: 1500, label: 'landed' }, { t: 500, label: 'takeoff' }] }), 'file');
    const row = get('#capture-controls').nextElementSibling as HTMLElement;
    expect(row.className).toBe('replay-actions');
    expect(row.hidden).toBe(false);
    const marks = [...row.children] as HTMLButtonElement[];
    expect(marks.map(b => b.textContent)).toEqual(['takeoff', 'landed']);
    expect(marks.every(b => b.classList.contains('replay-mark') && b.style.left === '')).toBe(true);
    marks[0].click();
    expect(desk.time).toBe(500);
    expect(marks.map(b => b.classList.contains('at-moment'))).toEqual([true, false]);
    desk.destroy();
  });

  it('puts the timeline before the first picture, and the report after the pictures', () => {
    const desk = startCaptureDesk(host());
    const tracked = makeCapture({ marks: [{ t: 500, label: 'takeoff' }], camera: [{ t: 0, x: 0, y: 0, width: 480, height: 270 }],
      tracks: [{ name: 'landing', space: 'world', samples: [{ t: 0, x: 290, y: 300, width: 130, height: 5, covered: 0 }] }] });
    desk.open(0, tracked, 'file');
    const viewer = get('.capture-viewer');
    expect(viewer.firstElementChild).toBe(get('.capture-timeline'));
    const order = (a: Element, b: Element) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(order(get('#capture-controls'), get('#capture-frame-a'))).toBeTruthy();
    expect(get('.capture-timeline').nextElementSibling).toBe(get('.capture-views'));
    expect(get('#capture-match').nextElementSibling).toBe(get('.capture-report'));
    desk.destroy();
  });

  it('draws one moment pin per mark of build A at its share of the track, filled at that mark', () => {
    const desk = startCaptureDesk(host());
    desk.open(0, makeCapture({ lengthMs: 2000, marks: [{ t: 1500, label: 'landed' }, { t: 500, label: 'takeoff' }] }), 'file');
    const pins = [...document.querySelectorAll<HTMLElement>('#capture-controls .replay-track .replay-pins i')];
    const marks = [...get('#capture-controls').nextElementSibling!.children] as HTMLButtonElement[];
    expect(pins).toHaveLength(marks.length);
    expect(pins.map(pin => pin.style.left)).toEqual(['25%', '75%']);
    expect(get('.replay-pins').getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelectorAll('.capture-ticks')).toHaveLength(1);
    marks[1].click();
    expect(desk.time).toBe(1500);
    expect(pins.map(pin => pin.classList.contains('at-moment'))).toEqual([false, true]);
    desk.seek(0);
    expect(pins.some(pin => pin.classList.contains('at-moment'))).toBe(false);
    desk.destroy();
  });
});
