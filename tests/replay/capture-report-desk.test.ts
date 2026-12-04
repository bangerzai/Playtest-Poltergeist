import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCaptureDesk, type CaptureDeskHandle } from '../../src/capture/captureDesk';
import type { ReportTrack } from '../../src/capture/format';
import { makeCapture } from './capture-fixture';

const view = { t: 0, x: 0, y: 0, width: 480, height: 270 };
const landing: ReportTrack = { name: 'landing', space: 'world', samples: [{ t: 0, x: 290, y: 300, width: 130, height: 5, covered: 0 }] };
const player: ReportTrack = { name: 'player', space: 'world', trail: true, samples: [
  { t: 0, x: 10, y: 20, width: 10, height: 20 }, { t: 250, x: 20, y: 20, width: 10, height: 20 },
  { t: 500, gone: true }, { t: 750, x: 100, y: 20, width: 10, height: 20 }, { t: 900, x: 120, y: 10, width: 10, height: 20 },
] };
const a = makeCapture({ camera: [view, { ...view, y: 80, t: 900 }], tracks: [landing, player], marks: [{ t: 1000, label: 'jump' }] });
const hook: ReportTrack = { name: 'hook', space: 'screen', samples: [{ t: 0, x: .5, y: .4, width: .2, height: .3, covered: 1 }] };
const b = makeCapture({ build: 'b', camera: [{ ...view, y: 80 }], tracks: [landing, hook], marks: [{ t: 250, label: 'jump' }] });
const get = (selector: string) => document.querySelector<HTMLElement>(selector);
const cell = (name: string, build = 'a') => get('#capture-reported [data-name="' + name + '"] td[data-build="' + build + '"]');
const toggle = () => get('.capture-report button')!;
let desk: CaptureDeskHandle;
beforeEach(() => {
  document.body.innerHTML = '<main><h1>Playtest Poltergeist</h1><div id="lantern-host"></div></main>';
  desk = startCaptureDesk(get('#lantern-host')!);
});
afterEach(() => { desk.destroy(); vi.restoreAllMocks(); localStorage.clear(); document.body.replaceChildren(); });

it('reports one build, its next fully drawn time, labelled outline, edge arrow, map and split trail', () => {
  desk.open(0, a, 'file');
  expect(get('#capture-reported caption')?.textContent).toBe('What the game reported');
  expect([...document.querySelectorAll('#capture-reported tbody tr')].map(row => row.getAttribute('data-name'))).toEqual(['landing', 'player']);
  expect(cell('player')?.dataset.state).toBe('in-view');
  expect(cell('player')?.querySelector('strong')?.textContent).toBe('inside the view');
  expect(cell('player')?.textContent).toBe('inside the view · cover not reported');
  expect(get('.capture-report p')?.textContent).toBe('From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the player noticed.');
  expect(cell('landing')?.dataset.state).toBe('outside');
  expect(cell('landing')?.querySelector('strong')?.textContent).toBe('outside the view');
  expect(cell('landing')?.textContent).toContain('30 px below the screen');
  expect(cell('landing')?.querySelector('small')?.textContent).toBe('fully drawn 0.9 s later');
  expect(cell('landing', 'b')).toBeNull();
  expect(get('#capture-summary-a')?.textContent).toContain(', 2 tracked.');
  const picture = get('.capture-picture')!;
  expect(picture.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(picture.querySelector('[data-kind=edge-arrow] text')?.textContent).toBe('landing ↓ 30 px');
  expect(picture.querySelector('[data-kind=outline] text')?.textContent).toBe('player');
  const map = get('.capture-reported-map')!;
  expect(map.querySelector('figcaption')?.textContent).toBe('Map from what the game reported · build a');
  expect(map.querySelector('title')?.textContent).toContain('landing: outside the view, 30 px below the screen, fully drawn 0.9 s later');
  expect(map.querySelector('rect[aria-label="Recorded view"]')).toBeTruthy();
  expect(map.querySelector('image')?.getAttribute('href')).toContain('sheet-ghost-portrait.webp');
  expect(map.querySelectorAll('.trail-future')).toHaveLength(2);
  desk.seek(500);
  expect(cell('player')?.dataset.state).toBe('absent');
  expect(map.querySelector('image')).toBeNull();
  expect(map.querySelector('.capture-trail path:nth-child(2)')?.getAttribute('stroke-dasharray')).toBe('1 2');
  desk.seek(900);
  expect(cell('landing')?.dataset.state).toBe('fully-drawn');
  expect(picture.querySelector('[data-kind=outline][data-name=landing]')).toBeTruthy();
  expect(map.querySelector('.capture-map-camera rect')?.getAttribute('y')).toBe('80');
  expect(map.querySelector('image')).toBeTruthy();
});

it('uses matched build times and the union of names, keeping missing reports distinct from absence', () => {
  const reap = { ...hook, samples: [...hook.samples, { t: 300, gone: true as const }] };
  desk.open(0, a, 'file'); desk.open(1, { ...b, tracks: [landing, reap] }, 'file');
  expect([...document.querySelectorAll('#capture-reported thead th')].map(el => el.textContent)).toEqual(['Tracked name', 'Build A', 'Build B']);
  expect(cell('hook')?.dataset.state).toBe('not-reported');
  expect(cell('player', 'b')?.textContent).toBe('not reported');
  expect(cell('landing', 'b')?.dataset.state).toBe('fully-drawn');
  desk.seek(1000); // Build B is at its first jump, 250 ms.
  expect(cell('hook', 'b')?.dataset.state).toBe('fully-covered');
  expect(cell('hook', 'b')?.textContent).toContain('not fully drawn again in this capture');
  expect(get('.capture-build[data-build=b] .capture-outlines [data-state=fully-covered] rect')).toBeTruthy();
  desk.seek(1050);
  expect(cell('hook', 'b')?.dataset.state).toBe('absent');
  expect(document.querySelectorAll('.capture-reported-map')).toHaveLength(2);
});

it('handles missing cameras, partial screen tracks, and removes reports when a file is replaced', () => {
  desk.open(0, makeCapture({ tracks: [landing, { ...hook, samples: [{ t: 0, x: -.1, y: .1, width: .2, height: .2 }] }] }), 'file');
  expect(cell('landing')?.dataset.state).toBe('unknown');
  expect(cell('hook')?.dataset.state).toBe('partly-in-view');
  expect(cell('hook')?.querySelector('strong')?.textContent).toBe('partly inside the view');
  expect(cell('hook')?.querySelector('small')?.textContent).toBe('not fully inside the view again in this capture');
  expect(get('.capture-outlines [data-state=partly-in-view] rect')).toBeTruthy();
  expect(get('.capture-reported-map')).toBeNull();
  desk.open(0, makeCapture({ camera: [view] }), 'file');
  expect(get('#capture-reported, .capture-report, .capture-outlines, .capture-reported-map')).toBeNull();
});

it('maps a y-up camera, rectangle and trail centre to the same SVG coordinates', () => {
  desk.open(0, { ...a, world: { unit: 'm', yUp: true } }, 'file');
  expect(get('.capture-map-camera rect')?.getAttribute('y')).toBe('-270');
  expect(get('.capture-reported-map [data-name=player] rect')?.getAttribute('y')).toBe('-40');
  expect(get('.capture-trail path')?.getAttribute('d')).toBe('M15 -30L25 -30');
});

it('uses the current cover report for timing and keeps the map title in step when scrubbing', () => {
  const outside = { x: 20, y: 300, width: 10, height: 10 };
  const track: ReportTrack = { name: 'hook', space: 'world', samples: [
    { ...outside, t: 0 }, { ...outside, covered: 0, t: 250 }, { ...outside, y: 265, t: 500 },
    { ...outside, y: 20, covered: 1, t: 900 }, { ...outside, y: 20, t: 1000 }, { ...outside, y: 20, covered: 0, t: 1250 },
  ] };
  desk.open(0, makeCapture({ camera: [view], tracks: [track] }), 'file');
  function check(t: number, state: string, detail: string, later: string) {
    desk.seek(t);
    expect(cell('hook')?.querySelector('strong')?.textContent).toBe(state);
    expect(cell('hook')?.childNodes[1].textContent).toBe(' · ' + detail);
    expect(cell('hook')?.querySelector('small')?.textContent).toBe(later);
    expect(get('.capture-reported-map title')?.textContent).toBe(['hook: ' + state, detail, later].filter(Boolean).join(', '));
  }
  check(0, 'outside the view', '30 px below the screen', 'fully inside the view 0.9 s later');
  check(250, 'outside the view', '30 px below the screen', 'fully drawn 1.0 s later');
  check(500, 'partly inside the view', '50% inside the view, the rest below the screen · cover not reported', 'fully inside the view 0.4 s later');
  check(600, 'partly inside the view', '50% inside the view, the rest below the screen · cover not reported', 'fully inside the view 0.3 s later');
  check(900, 'fully covered', 'covered on screen', 'fully drawn 0.4 s later');
  check(1000, 'inside the view', 'cover not reported', '');
  check(1250, 'fully drawn', 'on screen', '');
  check(0, 'outside the view', '30 px below the screen', 'fully inside the view 0.9 s later');
});

it('styles position-only states and backs both outline shapes and labels', async () => {
  const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
  const style = document.createElement('style');
  style.textContent = readFileSync('src/styles/replayDesk.css', 'utf8') + readFileSync('src/capture/captureDesk.css', 'utf8');
  document.body.append(style);
  const partial: ReportTrack = { name: 'hook', space: 'screen', samples: [{ t: 0, x: -.1, y: .1, width: .2, height: .2 }] };
  desk.open(0, { ...a, tracks: [landing, player, partial] }, 'file');
  const overlay = get('.capture-outlines')!;
  for (const [name, shape] of [['landing', 'path'], ['player', 'rect'], ['hook', 'rect']]) {
    const group = overlay.querySelector('[data-name="' + name + '"]')!;
    const [back, front, label] = [...group.children];
    expect([back.tagName, front.tagName, label.tagName]).toEqual([shape, shape, 'text']);
    expect(back.classList.contains('capture-stroke-backing')).toBe(true);
    expect(getComputedStyle(back).strokeWidth).toBe('4.5px');
    expect(getComputedStyle(label).getPropertyValue('paint-order')).toBe('stroke');
    expect(getComputedStyle(label).strokeWidth).toBe('3px');
    expect(getComputedStyle(label).strokeLinejoin).toBe('round');
    expect(getComputedStyle(label).stroke).toBe(getComputedStyle(back).stroke);
    for (const stroke of [back, front]) {
      expect(getComputedStyle(stroke).strokeDasharray === '4 3').toBe(name === 'hook');
    }
  }
  const palette = getComputedStyle(document.body);
  expect(getComputedStyle(cell('player')!).getPropertyValue('--report-color')).toBe(palette.getPropertyValue('--desk-mint'));
  expect(getComputedStyle(cell('hook')!).getPropertyValue('--report-color')).toBe(palette.getPropertyValue('--desk-brass'));
});

it('toggles both overlays and remembers the choice when the capture desk reopens', () => {
  desk.open(0, a, 'file'); desk.open(1, b, 'file');
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  toggle().click();
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
  expect([...document.querySelectorAll<SVGElement>('.capture-outlines')].map(svg => svg.style.display)).toEqual(['none', 'none']);
  expect(get('.capture-map-camera rect')).toBeTruthy();
  desk.destroy(); desk = startCaptureDesk(get('#lantern-host')!); desk.open(0, a, 'file');
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
});

it('still outlines and toggles when storage rejects reads and writes', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  desk.open(0, a, 'file');
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  toggle().click();
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
  desk.open(1, b, 'file');
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
});
