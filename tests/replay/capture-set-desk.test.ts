import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startCaptureDesk, type CaptureDeskHandle } from '../../src/capture/captureDesk';
import type { FramesCapture, ReportTrack } from '../../src/capture/format';
import { NO_MARKS, SET_FOOTNOTE, SET_STATE_ORDER, setRefusal, tooFewCaptures } from '../../src/capture/manyRuns';
import { verdictAt } from '../../src/capture/reported';
import { stateId } from '../../src/capture/reportFigures';
import { JPEG, makeCapture } from './capture-fixture';

// Feature: across-recordings — opening a set on the capture screen (task 2.3).
// Fixtures are scripted test captures built with makeCapture, not human playtests.

const takeoff = [{ t: 500, label: 'takeoff' }];
const runA = makeCapture({ marks: takeoff });
const runB = makeCapture({ build: 'b', marks: takeoff });
const json = (name: string, capture = runA) => new File([JSON.stringify(capture)], name, { type: 'application/json' });
const notCapture = (name: string) => new File(['{"format":"x"}'], name, { type: 'application/json' });

const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const zone = () => get('.capture-set-zone')!;
const input = () => get<HTMLInputElement>('#capture-set-files')!;
const status = () => get('#capture-set-status')!;
const heading = () => get('#capture-set-heading')?.textContent;

function choose(files: File[]): void {
  Object.defineProperty(input(), 'files', { value: files, configurable: true });
  input().dispatchEvent(new Event('change'));
}
function drop(files: File[]): Event {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files } });
  zone().dispatchEvent(event);
  return event;
}
/** Spies on every way readCaptureFile touches a file's bytes. */
function watchReads() {
  return [vi.spyOn(Blob.prototype, 'slice'), vi.spyOn(Blob.prototype, 'text'), vi.spyOn(Blob.prototype, 'arrayBuffer')];
}
/** Lets pending file reads settle. */
const settle = () => new Promise(resolve => setTimeout(resolve, 30));

let desk: CaptureDeskHandle;
beforeEach(() => {
  document.body.innerHTML = '<main><h1>Playtest Poltergeist</h1><div id="lantern-host"></div></main>';
  desk = startCaptureDesk(get('#lantern-host')!);
});
afterEach(() => { desk.destroy(); vi.restoreAllMocks(); localStorage.clear(); document.body.replaceChildren(); });

it('shows the set zone below the build slots and nothing of a set before one opens', () => {
  expect(get('#capture-set')).toBeNull();
  expect(get('.capture-set, #capture-set-heading, .capture-set-moment')).toBeNull();
  expect(get('.capture-slots')?.nextElementSibling).toBe(zone());
  expect(zone().classList.contains('capture-slot')).toBe(true);
  const label = zone().querySelector('label')!;
  expect(label.textContent).toBe('Many recordings of one level ');
  expect(label.querySelector('input')).toBe(input());
  expect(input().type).toBe('file');
  expect(input().multiple).toBe(true);
  expect(input().accept).toBe(get<HTMLInputElement>('#capture-file-a')!.accept);
  expect(input().accept).toBe('.poltergeist.json,.poltergeist.zip,.json,.zip,application/json,application/zip');
  expect(zone().querySelector('p.capture-summary')?.textContent)
    .toBe('Open several recordings to see one moment in all of them. Files stay in this browser.');
  expect(status().getAttribute('role')).toBe('status');
  expect(status().textContent).toBe('');
});

it('opens chosen files as a set between the set zone and the viewer', async () => {
  choose([json('ledge-hop-a-1.poltergeist.json'), json('ledge-hop-b-1.poltergeist.json', runB)]);
  await vi.waitFor(() => expect(get('#capture-set')).toBeTruthy());
  expect(heading()).toBe('2 recordings · 1 of build a, 1 of build b');
  expect(get('#capture-set')?.nextElementSibling).toBe(get('.capture-viewer'));
  expect(zone().compareDocumentPosition(get('#capture-set')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(status().textContent).toBe('');
});

it('opens dropped files as a set the same way', async () => {
  const event = drop([json('one.poltergeist.json'), json('two.poltergeist.json'), json('three.poltergeist.json', runB)]);
  expect(event.defaultPrevented).toBe(true);
  await vi.waitFor(() => expect(heading()).toBe('3 recordings · 2 of build a, 1 of build b'));
  expect(zone().dataset.over).toBeUndefined();
});

it('refuses 1 file, 25 files and over 1 GB without reading any file', async () => {
  const reads = watchReads();
  choose([json('only.poltergeist.json')]);
  await settle();
  expect(status().textContent).toBe(setRefusal([{ size: 1 }]));
  expect(status().textContent).toContain('build A');

  const many = Array.from({ length: 25 }, (_, i) => json('run-' + i + '.poltergeist.json'));
  drop(many);
  await settle();
  expect(status().textContent).toBe('That is 25 recordings. I line up at most 24 at once. Open 24 or fewer.');

  const heavy = [json('big-1.poltergeist.zip'), json('big-2.poltergeist.zip')];
  for (const file of heavy) Object.defineProperty(file, 'size', { value: 600 * 1024 ** 2 });
  choose(heavy);
  await settle();
  expect(status().textContent).toBe('Those recordings weigh 1.2 GB together. I hold up to 1 GB for a set. Open fewer or shorter recordings.');

  for (const spy of reads) expect(spy).not.toHaveBeenCalled();
  expect(get('#capture-set')).toBeNull();

  // The spies do see reads: an accepted set is read.
  choose([json('a-1.poltergeist.json'), json('b-1.poltergeist.json', runB)]);
  await vi.waitFor(() => expect(get('#capture-set')).toBeTruthy());
  expect(reads[0]).toHaveBeenCalled();
  expect(reads[1]).toHaveBeenCalled();
});

it('names and skips a file that is not a capture and opens the rest', async () => {
  choose([json('a-1.poltergeist.json'), notCapture('notes.json'), json('b-1.poltergeist.json', runB)]);
  await vi.waitFor(() => expect(get('#capture-set')).toBeTruthy());
  expect(heading()).toBe('2 recordings · 1 of build a, 1 of build b');
  expect(status().textContent).toMatch(/^I skipped notes\.json: This isn’t one of my captures\./);
});

it('keeps the open set when fewer than two files are captures', async () => {
  choose([json('a-1.poltergeist.json'), json('b-1.poltergeist.json', runB)]);
  await vi.waitFor(() => expect(get('#capture-set')).toBeTruthy());
  const open = get('#capture-set');
  choose([json('a-2.poltergeist.json'), notCapture('notes.json')]);
  await vi.waitFor(() => expect(status().textContent).toContain(tooFewCaptures(1, 2)));
  expect(status().textContent).toMatch(/^I skipped notes\.json: This isn’t one of my captures\./);
  expect(status().textContent).toMatch(/Only 1 of those 2 files is a capture, so I have nothing to line up\.$/);
  expect(status().querySelectorAll('br')).toHaveLength(1);
  expect(tooFewCaptures(1, 2)).toBe('Only 1 of those 2 files is a capture, so I have nothing to line up.');
  expect(get('#capture-set')).toBe(open);
  expect(heading()).toBe('2 recordings · 1 of build a, 1 of build b');
  expect(document.querySelectorAll('#capture-set')).toHaveLength(1);
});

it('replaces an open set with a newer one', async () => {
  choose([json('a-1.poltergeist.json'), json('b-1.poltergeist.json', runB)]);
  await vi.waitFor(() => expect(get('#capture-set')).toBeTruthy());
  const first = get('#capture-set');
  drop([json('a-1.poltergeist.json'), json('a-2.poltergeist.json'), json('a-3.poltergeist.json')]);
  await vi.waitFor(() => expect(heading()).toBe('3 recordings · 3 of build a'));
  expect(first?.isConnected).toBe(false);
  expect(document.querySelectorAll('#capture-set')).toHaveLength(1);
});

it('discards an older read that finishes after a newer read started', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = json('slow-a.poltergeist.json');
  const text = slow.text.bind(slow);
  Object.defineProperty(slow, 'text', { value: () => gate.then(text) });
  choose([slow, json('slow-b.poltergeist.json', runB)]);
  drop([json('new-a-1.poltergeist.json'), json('new-a-2.poltergeist.json')]);
  await vi.waitFor(() => expect(heading()).toBe('2 recordings · 2 of build a'));
  const newer = get('#capture-set');
  release();
  await settle();
  expect(get('#capture-set')).toBe(newer);
  expect(heading()).toBe('2 recordings · 2 of build a');
  expect(document.querySelectorAll('#capture-set')).toHaveLength(1);
});

// Feature: across-recordings — the set view (task 3.5).
// Three scripted fixtures: two of build a, one of build b. Each frame carries its own image so `src` names the frame.

const view = { t: 0, x: 0, y: 0, width: 480, height: 270 };
const landing: ReportTrack = { name: 'landing', space: 'world', samples: [{ t: 0, x: 290, y: 300, width: 130, height: 5, covered: 0 }] };
const hook: ReportTrack = { name: 'hook', space: 'screen', samples: [{ t: 0, x: .5, y: .4, width: .2, height: .3, covered: 1 }] };
const numbered = (capture: FramesCapture): FramesCapture =>
  ({ ...capture, frames: capture.frames.map((frame, i) => ({ ...frame, image: JPEG.slice(0, -2) + 'A'.repeat(i + 1) + '==' })) });
/** Build a: the camera drops 80 px at 1 s, so the landing is fully drawn 0.5 s after takeoff. */
const s1 = numbered(makeCapture({ camera: [view, { ...view, y: 80, t: 1000 }], tracks: [landing],
  marks: [{ t: 500, label: 'takeoff' }, { t: 1500, label: 'landed' }] }));
/** Build a: the camera never moves; a second takeoff and no landing. */
const s2 = numbered(makeCapture({ camera: [view], tracks: [landing, hook],
  marks: [{ t: 500, label: 'takeoff' }, { t: 1250, label: 'takeoff' }] }));
/** Build b: the camera sits 80 px lower, so the landing is on screen. */
const s3 = numbered(makeCapture({ build: 'b', camera: [{ ...view, y: 80 }], tracks: [landing],
  marks: [{ t: 250, label: 'takeoff' }, { t: 1000, label: 'landed' }] }));
const NAMES = ['a-1.poltergeist.json', 'a-2.poltergeist.json', 'b-1.poltergeist.json'];

async function openSet(captures: FramesCapture[] = [s1, s2, s3], names = NAMES): Promise<HTMLElement> {
  const before = get('#capture-set');
  choose(captures.map((capture, i) => json(names[i], capture)));
  await vi.waitFor(() => expect(get('#capture-set') && get('#capture-set') !== before).toBe(true));
  return get('#capture-set')!;
}
const all = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => [...root.querySelectorAll<T>(selector)] as T[];
const moments = () => all<HTMLButtonElement>('#capture-set .capture-set-moment');
const pressed = () => moments().map(button => button.getAttribute('aria-pressed'));
const occurrenceLine = () => get('#capture-set-occurrence-line')?.textContent;
const figures = () => all('#capture-set figure.capture-set-run');
const captions = () => figures().map(figure => figure.querySelector('figcaption')?.textContent);
const setCell = (name: string, build: string) => get('#capture-set-reported tr[data-name="' + name + '"] td[data-build="' + build + '"]')!;
const allCell = (name: string) => get('#capture-set-reported tr[data-name="' + name + '"] td[data-all="true"]')!;
const texts = (cell: Element) => [...cell.children].map(el => el.textContent);
const states = (cell: Element) => all('p[data-state]', cell).map(p => [p.dataset.state, p.dataset.count, p.dataset.of]);
const button = (figure: Element, text: string) => all<HTMLButtonElement>('button', figure).find(b => b.textContent === text)!;

it('heads the set, lists its moments most first and steps through a repeated label', async () => {
  await openSet();
  expect(heading()).toBe('3 recordings · 2 of build a, 1 of build b');
  const group = get('#capture-set .capture-set-moments')!;
  expect(group.getAttribute('role')).toBe('group');
  expect(group.getAttribute('aria-label')).toBe('Moments in these recordings');
  expect(moments().map(b => b.textContent)).toEqual(['takeoff · 3 of 3', 'landed · 2 of 3']);
  expect(moments().every(b => b.type === 'button')).toBe(true);
  expect(pressed()).toEqual(['true', 'false']);

  // takeoff occurs twice in a-2, so the stepper shows from 1 to 2.
  const stepper = get<HTMLInputElement>('#capture-set-occurrence')!;
  expect([stepper.type, stepper.min, stepper.max, stepper.value]).toEqual(['number', '1', '2', '1']);
  expect(stepper.closest('label')?.textContent).toBe("Which 'takeoff' ");
  expect(occurrenceLine()).toBe("1st 'takeoff' in 3 of 3 recordings");

  stepper.value = '2';
  stepper.dispatchEvent(new Event('input'));
  expect(occurrenceLine()).toBe("2nd 'takeoff' in 1 of 3 recordings");
  expect(captions()).toEqual(['a-1.poltergeist.json · build a', 'a-2.poltergeist.json · build a · after 1.3 s', 'b-1.poltergeist.json · build b']);
  expect(figures().map(f => f.querySelector<HTMLElement>('.capture-set-missing')!.hidden)).toEqual([false, true, false]);
  expect(figures()[0].querySelector('.capture-set-missing')?.textContent).toBe("no 2nd 'takeoff' in this recording");
  expect(figures()[1].dataset.frame).toBe('5');
  expect(texts(setCell('landing', 'b'))).toEqual(["2nd 'takeoff' in 0 of 1 recording"]);
  expect(setCell('landing', 'b').querySelector('[data-state]')).toBeNull();
  expect(states(setCell('landing', 'a'))).toEqual([['outside', '1', '1']]);

  // A typed value out of range changes nothing and snaps back.
  stepper.value = '5';
  stepper.dispatchEvent(new Event('input'));
  stepper.dispatchEvent(new Event('change'));
  expect(stepper.value).toBe('2');
  expect(occurrenceLine()).toBe("2nd 'takeoff' in 1 of 3 recordings");

  // landed occurs at most once per run: no stepper.
  moments()[1].click();
  expect(pressed()).toEqual(['false', 'true']);
  expect(get('#capture-set-occurrence')).toBeNull();
  expect(get('#capture-set-occurrence-line')).toBeNull();
  expect(captions()).toEqual(['a-1.poltergeist.json · build a · after 1.5 s', 'a-2.poltergeist.json · build a', 'b-1.poltergeist.json · build b · after 1.0 s']);
  expect(figures()[1].querySelector('.capture-set-missing')?.textContent).toBe("no 'landed' in this recording");

  // Back to takeoff: occurrence 1 again.
  moments()[0].click();
  expect(pressed()).toEqual(['true', 'false']);
  expect(get<HTMLInputElement>('#capture-set-occurrence')?.value).toBe('1');
  expect(occurrenceLine()).toBe("1st 'takeoff' in 3 of 3 recordings");
});

it('shows every recording at the moment, with its frame, caption and placeholder', async () => {
  await openSet();
  const grid = get('#capture-set .capture-set-grid')!;
  expect(figures()).toHaveLength(3);
  expect(figures().every(f => f.parentElement === grid)).toBe(true);
  expect(figures().map(f => [f.dataset.run, f.dataset.build])).toEqual([['0', 'a'], ['1', 'a'], ['2', 'b']]);
  const imgs = figures().map(f => f.querySelector<HTMLImageElement>('.capture-set-picture img')!);
  expect(imgs.map(img => img.getAttribute('src'))).toEqual([s1.frames[2].image, s2.frames[2].image, s3.frames[1].image]);
  expect(imgs[2].alt).toBe('b-1.poltergeist.json: frame recorded from ledge-hop build b');
  expect(figures().map(f => [f.dataset.frame, f.dataset.exact, f.dataset.requested])).toEqual([['2', 'true', '2'], ['2', 'true', '2'], ['1', 'true', '1']]);
  expect(captions()).toEqual(['a-1.poltergeist.json · build a · after 0.5 s', 'a-2.poltergeist.json · build a · after 0.5 s', 'b-1.poltergeist.json · build b · after 0.3 s']);
  for (const figure of figures()) {
    expect(all('.capture-set-open button', figure).map(b => b.textContent)).toEqual(['Open as build A', 'Open as build B']);
    expect(all('.capture-set-open button', figure).every(b => b.getAttribute('aria-describedby') === figure.querySelector('figcaption')!.id)).toBe(true);
  }
  // Each overlay is painted with the verdicts at the picture's time.
  expect(figures()[0].querySelector('.capture-outlines [data-kind=edge-arrow][data-name=landing]')).toBeTruthy();
  expect(figures()[2].querySelector('.capture-outlines [data-kind=outline][data-name=landing][data-state=fully-drawn]')).toBeTruthy();

  const before = figures();
  moments()[1].click();
  expect(figures()).toEqual(before);
  expect(imgs[0].getAttribute('src')).toBe(s1.frames[6].image);
  expect(figures()[0].dataset.frame).toBe('6');
  expect(figures()[0].querySelector('.capture-outlines [data-kind=outline][data-state=fully-drawn]')).toBeTruthy();
  const missing = figures()[1];
  expect(missing.querySelector<HTMLElement>('.capture-set-picture')!.hidden).toBe(true);
  expect(missing.querySelector<HTMLElement>('.capture-set-missing')!.hidden).toBe(false);
  expect(missing.querySelector('.capture-set-missing')?.textContent).toBe("no 'landed' in this recording");
  for (const key of ['frame', 'exact', 'requested']) expect(missing.dataset[key]).toBeUndefined();
});

it('keeps the set outlines and the pair viewer outlines on one setting', async () => {
  await openSet();
  button(figures()[0], 'Open as build A').click();
  const setToggle = get<HTMLButtonElement>('#capture-set .capture-set-outlines')!;
  const pairToggle = () => get<HTMLButtonElement>('.capture-report button')!;
  const setLayers = () => all<SVGElement>('#capture-set .capture-outlines').map(svg => svg.style.display);
  const pairLayers = () => all<SVGElement>('.capture-viewer .capture-outlines').map(svg => svg.style.display);
  expect(setToggle.textContent).toBe('Outline what the game reported');
  expect(setToggle.type).toBe('button');
  expect([setToggle.getAttribute('aria-pressed'), pairToggle().getAttribute('aria-pressed')]).toEqual(['true', 'true']);
  expect(setLayers()).toEqual(['', '', '']);
  expect(pairLayers()).toEqual(['']);

  setToggle.click();
  expect([setToggle.getAttribute('aria-pressed'), pairToggle().getAttribute('aria-pressed')]).toEqual(['false', 'false']);
  expect(setLayers()).toEqual(['none', 'none', 'none']);
  expect(pairLayers()).toEqual(['none']);

  pairToggle().click();
  expect([setToggle.getAttribute('aria-pressed'), pairToggle().getAttribute('aria-pressed')]).toEqual(['true', 'true']);
  expect(setLayers()).toEqual(['', '', '']);
  expect(pairLayers()).toEqual(['']);
});

it('counts each state per tracked name and build, with denominators, details and later lines', async () => {
  await openSet();
  const table = get<HTMLTableElement>('#capture-set #capture-set-reported')!;
  expect(table.parentElement?.className).toBe('capture-set-scroll');
  expect(table.caption?.textContent).toBe('What the game reported, across recordings');
  expect(all<HTMLTableCellElement>('thead th', table).map(th => [th.textContent, th.scope]))
    .toEqual([['Tracked name', 'col'], ['Build a', 'col'], ['Build b', 'col'], ['All', 'col']]);
  expect(all('tbody tr', table).map(row => row.dataset.name)).toEqual(['landing', 'hook']);
  expect(all<HTMLTableCellElement>('tbody th', table).map(th => [th.textContent, th.scope])).toEqual([['landing', 'row'], ['hook', 'row']]);
  for (const row of all('tbody tr', table)) {
    expect(all('td', row).map(td => td.dataset.build ?? 'all:' + td.dataset.all)).toEqual(['a', 'b', 'all:true']);
  }

  expect(states(setCell('landing', 'a'))).toEqual([['outside', '2', '2']]);
  expect(texts(setCell('landing', 'a'))).toEqual(['outside the view · 2 of 2', '30 px below the screen in 2 of 2',
    'fully drawn later in 1 of 2, after 0.5 s · not again in 1 of 2']);
  expect(setCell('landing', 'a').querySelector('small.capture-set-detail')?.textContent).toBe('30 px below the screen in 2 of 2');
  expect(setCell('landing', 'a').querySelector('small.capture-set-later')?.textContent).toBe('fully drawn later in 1 of 2, after 0.5 s · not again in 1 of 2');
  expect(texts(setCell('landing', 'b'))).toEqual(['fully drawn · 1 of 1']);
  expect(states(allCell('landing'))).toEqual([['fully-drawn', '1', '3'], ['outside', '2', '3']]);
  expect(texts(allCell('landing'))).toEqual(['fully drawn · 1 of 3', 'outside the view · 2 of 3', '30 px below the screen in 2 of 3',
    'fully drawn later in 1 of 2, after 0.5 s · not again in 1 of 2']);
  expect(states(setCell('hook', 'a'))).toEqual([['fully-covered', '1', '2'], ['not-reported', '1', '2']]);
  expect(texts(setCell('hook', 'a'))).toEqual(['fully covered · 1 of 2', 'not reported · 1 of 2', 'not fully drawn again in 1 of 1']);
  expect(texts(setCell('hook', 'b'))).toEqual(['not reported · 1 of 1']);
  expect(texts(allCell('hook'))).toEqual(['fully covered · 1 of 3', 'not reported · 2 of 3', 'not fully drawn again in 1 of 1']);

  // The bold words are the states verdictAt gives each run of the build at its takeoff, unchanged.
  const runs = [{ capture: s1, t: 500 }, { capture: s2, t: 500 }, { capture: s3, t: 250 }];
  for (const name of ['landing', 'hook']) for (const build of ['a', 'b']) {
    const seen = runs.filter(run => run.capture.build === build).map(({ capture, t }) => {
      const track = capture.tracks?.find(tr => tr.name === name);
      return track ? verdictAt(capture, track, t).state : 'not reported';
    });
    const cell = setCell(name, build);
    expect(all('p[data-state] strong', cell).map(strong => strong.textContent)).toEqual(SET_STATE_ORDER.filter(state => seen.includes(state)));
    for (const p of all('p[data-state]', cell)) {
      const word = p.querySelector('strong')!.textContent!;
      expect(p.dataset.state).toBe(word === 'not reported' ? 'not-reported' : stateId(word as Parameters<typeof stateId>[0]));
    }
  }

  const note = get('#capture-set .capture-set-note')!;
  expect(note.textContent).toBe(SET_FOOTNOTE);
  expect(note.previousElementSibling).toBe(table.parentElement);

  // At landed, a-2 lacks the moment: build a counts one run.
  moments()[1].click();
  expect(states(setCell('landing', 'a'))).toEqual([['fully-drawn', '1', '1']]);
  expect(states(allCell('landing'))).toEqual([['fully-drawn', '2', '2']]);
  expect(texts(setCell('hook', 'a'))).toEqual(['not reported · 1 of 1']);
});

it('drops the All column for one build, the table without tracks and everything but the sentence without marks', async () => {
  await openSet([s1, s2], ['a-1.poltergeist.json', 'a-2.poltergeist.json']);
  expect(all('#capture-set-reported thead th').map(th => th.textContent)).toEqual(['Tracked name', 'Build a']);
  expect(get('#capture-set-reported td[data-all]')).toBeNull();

  const untracked = makeCapture({ marks: takeoff });
  await openSet([untracked, untracked], ['u-1.poltergeist.json', 'u-2.poltergeist.json']);
  expect(figures()).toHaveLength(2);
  expect(get('#capture-set-reported, #capture-set .capture-set-scroll, #capture-set .capture-set-note')).toBeNull();

  const unmarked = makeCapture({ tracks: [landing] });
  const section = await openSet([unmarked, { ...unmarked, build: 'b' }], ['n-1.poltergeist.json', 'n-2.poltergeist.json']);
  expect(heading()).toBe('2 recordings · 1 of build a, 1 of build b');
  expect(section.querySelector('p.capture-set-empty')?.textContent).toBe(NO_MARKS);
  expect(section.querySelector('.capture-set-moments, .capture-set-moment, #capture-set-occurrence, .capture-set-outlines, .capture-set-grid, figure, table, .capture-set-note')).toBeNull();
  expect(section.querySelector('button.capture-set-close')?.textContent).toBe('Close the set');
});

it('opens a run as build A or B through the desk and closes the set without touching the pair viewer', async () => {
  await openSet();
  const summaryA = () => get('#capture-summary-a')!.textContent;
  const summaryB = () => get('#capture-summary-b')!.textContent;
  const deskStatus = () => get('#capture-status')!.textContent;
  expect(summaryB()).toBe('Open build A first.');

  button(figures()[2], 'Open as build B').click();
  expect(deskStatus()).toBe('Open build A first, then I’ll pair build B with it.');
  expect(summaryB()).toBe('Open build A first.');
  expect(get('.capture-viewer')!.hidden).toBe(true);

  button(figures()[0], 'Open as build A').click();
  expect(summaryA()).toContain('Capture from your game. The file does not say who played. File: a-1.poltergeist.json.');
  button(figures()[2], 'Open as build B').click();
  expect(summaryB()).toContain('File: b-1.poltergeist.json.');
  expect(get('.capture-viewer')!.hidden).toBe(false);
  expect(get('#capture-set')).toBeTruthy();

  desk.seek(750);
  const kept = [summaryA(), summaryB(), deskStatus(), get('#capture-frame-a')!.getAttribute('src'), get('#capture-frame-b')!.getAttribute('src')];
  const imgs = all<HTMLImageElement>('#capture-set .capture-set-picture img');
  const close = get<HTMLButtonElement>('#capture-set button.capture-set-close')!;
  expect(close.textContent).toBe('Close the set');
  expect(close.type).toBe('button');
  close.click();
  expect(get('#capture-set')).toBeNull();
  expect(imgs.every(img => img.getAttribute('src') === null)).toBe(true);
  expect(document.activeElement).toBe(input());
  expect(desk.time).toBe(750);
  expect([summaryA(), summaryB(), deskStatus(), get('#capture-frame-a')!.getAttribute('src'), get('#capture-frame-b')!.getAttribute('src')]).toEqual(kept);
  expect(get('.capture-viewer')!.hidden).toBe(false);
  expect(get('#capture-reported')).toBeTruthy();
});

// Feature: across-recordings — layout rules and cleanup (task 4.3).

const CSS_NAMED_COLOURS = ('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood '
  + 'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey '
  + 'darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey '
  + 'darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite '
  + 'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon '
  + 'lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue '
  + 'lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid '
  + 'mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin '
  + 'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff '
  + 'peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver '
  + 'skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow '
  + 'yellowgreen transparent').split(' ');

it('lays out the set with the desk colours only, one column on a narrow screen and a table that scrolls in its own box', async () => {
  const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
  const css = readFileSync('src/capture/captureSet.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).not.toMatch(/#[0-9a-f]{3,8}(?![\w-])/i);
  expect(css).not.toMatch(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
  // Every declaration value, with custom property names taken out, holds no named colour.
  const values = [...css.matchAll(/\{([^{}]*)\}/g)].flatMap(([, block]) => block.split(';'))
    .map(declaration => declaration.slice(declaration.indexOf(':') + 1).replace(/--[\w-]+/g, '').toLowerCase());
  expect(values.length).toBeGreaterThan(30);
  const named = values.flatMap(value => value.match(/[a-z]+/g) ?? []).filter(word => CSS_NAMED_COLOURS.includes(word));
  expect(named).toEqual([]);
  expect(css).toMatch(/var\(--desk-mint\)/);

  expect(css).toMatch(/@media\s*\(max-width:\s*720px\)\s*\{[^{}]*\.capture-set-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  expect(css).toMatch(/\.capture-set-grid\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*15rem\),\s*1fr\)\)/);
  expect(css).toMatch(/\.capture-set-scroll\s*\{[^}]*overflow-x:\s*auto/);
  expect(css).toMatch(/\.capture-set-scroll\s*\{[^}]*max-width:\s*100%/);
  expect(readFileSync('src/capture/captureSet.ts', 'utf8')).toMatch(/import '\.\/captureSet\.css';/);
});

/** The capture screen without the set zone: every id, the text and the order of the desk's parts. */
function pairViewer() {
  const host = get('#lantern-host')!;
  const outside = all('[id]', host).filter(el => !el.closest('.capture-set-zone'));
  const copy = host.cloneNode(true) as HTMLElement;
  copy.querySelector('.capture-set-zone')?.remove();
  return {
    ids: outside.map(el => el.id),
    text: copy.textContent,
    parts: [...get('.capture-desk')!.children].map(el => el.className),
  };
}

it('leaves the pair viewer ids and text as they were while no set is open', async () => {
  const before = pairViewer();
  expect(before.ids).toEqual(['capture-desk', 'capture-recording', 'capture-file-a', 'capture-summary-a', 'capture-file-b', 'capture-summary-b',
    // How to record your own game: closed, after the line that offers the demo game.
    'capture-own-game', 'capture-own-game-file', 'capture-own-game-docs',
    // The timeline comes before the pictures, as on every replay screen (.kiro/steering/replay-screens.md).
    'capture-status', 'capture-controls', 'capture-play-pause', 'capture-time', 'capture-readout',
    'capture-position-a', 'capture-frame-a', 'capture-position-b', 'capture-frame-b', 'capture-match']);
  expect(before.ids.some(id => id.startsWith('capture-set'))).toBe(false);
  expect(before.parts).toEqual(['replay-heading', 'capture-slots', 'capture-slot capture-set-zone', 'capture-start', 'capture-own-game', 'capture-status',
    'capture-source', 'capture-viewer']);
  expect(before.text).not.toMatch(/Many recordings|recordings ·/);

  await openSet();
  get<HTMLButtonElement>('#capture-set button.capture-set-close')!.click();
  expect(pairViewer()).toEqual(before);
});

it('mounts nothing when a set read finishes after the desk is destroyed', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = json('late-a.poltergeist.json');
  const text = slow.text.bind(slow);
  Object.defineProperty(slow, 'text', { value: () => gate.then(text) });
  const viewer = get('.capture-viewer')!;
  choose([slow, json('late-b.poltergeist.json', runB)]);
  desk.destroy();
  // Keep the detached viewer in the page, so a late mount before it would show.
  const holder = document.createElement('div');
  holder.append(viewer);
  document.body.append(holder);
  release();
  await settle();
  expect(get('#capture-set')).toBeNull();
  expect([...holder.children]).toEqual([viewer]);
  expect(get('#lantern-host')!.children).toHaveLength(0);
});

// Task 5: "Open the sample set", with fetch stubbed to serve scripted version 1 fixtures for the six files.
const sampleButton = () => [...document.querySelectorAll<HTMLButtonElement>('button.capture-sample')]
  .find(b => b.textContent === 'Open the sample set')!;
const SAMPLE_FILES = ['a', 'b'].flatMap(b => [1, 2, 3].map(n => `ledge-hop-${b}-${n}.poltergeist.zip`));
/** Serves a fixture for every sample file, except `missing` (404) and `damaged` (not a capture). */
function stubSample({ missing = '', damaged = '' } = {}) {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    fetched.push(url);
    const name = url.slice(url.lastIndexOf('/') + 1);
    if (name === missing) return new Response('', { status: 404 });
    if (name === damaged) return new Response('{"format":"x"}', { headers: { 'content-type': 'application/json' } });
    const build = name.split('-')[2];
    const marks = name.endsWith('3.poltergeist.zip') ? [{ t: 500, label: 'takeoff' }, { t: 1000, label: 'fell' }]
      : [{ t: 500, label: 'takeoff' }, { t: 1000, label: 'landed' }];
    return new Response(JSON.stringify(makeCapture({ build, marks })), { headers: { 'content-type': 'application/json' } });
  }));
  return fetched;
}

it('opens the six sample recordings as a scripted set from beside the two sample buttons', async () => {
  const fetched = stubSample();
  const samples = [...document.querySelectorAll('button.capture-sample')].map(b => b.textContent);
  expect(samples).toEqual(['Open the sample pair', 'Open the video sample pair', 'Open the sample set']);
  expect(sampleButton().type).toBe('button');
  sampleButton().click();
  await vi.waitFor(() => expect(heading()).toBe('6 recordings · 3 of build a, 3 of build b'));
  expect(fetched.map(url => url.replace(/^.*?captures\//, 'captures/')))
    .toEqual(SAMPLE_FILES.map(name => 'captures/set/' + name));
  expect(fetched.every(url => url.startsWith(import.meta.env.BASE_URL))).toBe(true);
  expect(moments().map(b => b.textContent)).toEqual(['takeoff · 6 of 6', 'landed · 4 of 6', 'fell · 2 of 6']);
  expect(captions().map(c => c?.split(' · ')[0])).toEqual(SAMPLE_FILES);
  expect(status().textContent).toBe('');
  button(figures()[0], 'Open as build A').click();
  expect(get('#capture-summary-a')!.textContent)
    .toContain('Scripted demo capture: headless Chrome played the demo game. File: ledge-hop-a-1.poltergeist.zip.');
  vi.unstubAllGlobals();
});

it('names a missing or damaged sample file, gives the --set command and keeps the open set', async () => {
  await openSet();
  const open = get('#capture-set');
  stubSample({ missing: 'ledge-hop-b-2.poltergeist.zip' });
  sampleButton().click();
  await vi.waitFor(() => expect(status().textContent).toBe('I could not load ledge-hop-b-2.poltergeist.zip from captures/set/. '
    + 'Run node tools/poltergeist-recorder/record-sample.mjs --set to record the sample set.'));
  expect(get('#capture-set')).toBe(open);
  expect(heading()).toBe('3 recordings · 2 of build a, 1 of build b');

  stubSample({ damaged: 'ledge-hop-a-3.poltergeist.zip' });
  sampleButton().click();
  await vi.waitFor(() => expect(status().textContent).toMatch(/^The sample recording ledge-hop-a-3\.poltergeist\.zip is damaged: \S/));
  expect(get('#capture-set')).toBe(open);
  vi.unstubAllGlobals();
});
