import type { Capture } from './format';
import { readCaptureFile } from './readFile';
export { readCaptureFile } from './readFile';
import { videoFigure } from './videoFigure';
import { outlinePreference, reportTable } from './reportTable';
import { captureSet, sharedOutlines } from './captureSet';
import { matchMoment, sameShape, shapeMismatch } from './pair';
import { captureLength, describeCapture, frameIndexAt, occurrence, ordinal, positionText, seconds, stepFrame } from './timeline';
import { mountReplayMasthead, recordingPicker } from '../ui/replayDesk';
import { createReplaySound } from '../ui/replaySound';
import { OWN_GAME_ID } from '../ui/ownGame';
import './captureDesk.css';

/** Where a capture came from. Files carry no record of who played, so the screen says so. */
export type CaptureOrigin = 'file' | 'sample';
type Slot = 0 | 1;
interface Opened { capture: Capture; origin: CaptureOrigin; name: string }

const BUILD = ['Build A', 'Build B'] as const;
const ORIGIN: Record<CaptureOrigin, string> = {
  file: 'Capture from your game. The file does not say who played.',
  sample: 'Scripted demo capture: headless Chrome played the demo game.',
};
export const SAMPLE_PAIR = ['captures/demo-a.poltergeist.json', 'captures/demo-b.poltergeist.json'] as const;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

/** The lines a game adds to use the recorder. Every call is declared in public/recorder-demo/poltergeist-recorder.d.ts. */
export const OWN_GAME_SNIPPET = `import { createRecorder } from './poltergeist-recorder.js';

const canvas = document.querySelector('canvas');
const recorder = createRecorder(canvas, { game: 'my-game', build: 'a', keyTarget: window });

recorder.start();
recorder.mark('takeoff');   // at the moment you care about
await recorder.stop();
await recorder.save();      // downloads my-game-a.poltergeist.zip (or .json)`;

/** "How to record your own game": closed by default, quiet, after the line that offers the demo game. */
function ownGameSection(base: string): HTMLDetailsElement {
  const section = node('details', '', 'capture-own-game');
  section.id = OWN_GAME_ID;
  const summary = node('summary', 'How to record your own game');
  const intro = node('p', 'The recorder is one JavaScript file with no dependencies. It records a browser game’s canvas (2D or WebGL), the pointer events on that canvas, the keys sent to the canvas (or to a keyTarget you choose), and the moments you name. Nothing leaves the browser.');
  const steps = node('ol');
  const copyStep = node('li', 'Copy poltergeist-recorder.js beside your game. ');
  const file = node('a', 'Download poltergeist-recorder.js');
  file.id = 'capture-own-game-file';
  file.href = base + 'recorder-demo/poltergeist-recorder.js';
  file.setAttribute('download', '');
  copyStep.append(file);
  const codeStep = node('li', 'Add these lines to the game:');
  const pre = node('pre');
  pre.tabIndex = 0; // it scrolls sideways on a phone, so the keyboard can scroll it too
  pre.setAttribute('aria-label', 'Lines to add to the game');
  pre.append(node('code', OWN_GAME_SNIPPET));
  codeStep.append(pre);
  steps.append(
    copyStep,
    codeStep,
    node('li', 'Play for at least a few seconds: video recording can take a second or two to start. Saving downloads a .poltergeist.zip file with video, or a .poltergeist.json file with pictures where the browser cannot record video.'),
    node('li', 'Open the file on this screen. To compare two builds, record each with its own build name and the same mark, then open the second beside the first.'),
  );
  const limits = node('p', 'It records only the canvas: no sound, HTML overlays or CSS effects. It has been checked in Chrome only.');
  const docs = node('a', 'Full instructions on GitHub');
  docs.id = 'capture-own-game-docs';
  docs.href = 'https://github.com/bangerzai/Playtest-Poltergeist/blob/main/tools/poltergeist-recorder/README.md';
  docs.target = '_blank';
  docs.rel = 'noopener';
  const docsLine = node('p');
  docsLine.append(docs);
  section.append(summary, intro, steps, limits, docsLine);
  return section;
}

export interface CaptureDeskHandle {
  open(slot: Slot, capture: Capture, origin: CaptureOrigin, name?: string): boolean;
  seek(t: number): void;
  /** Current picture for export, cropped to the game canvas. */
  image(slot: Slot): string | null;
  readonly time: number;
  destroy(): void;
}

export function startCaptureDesk(host: HTMLElement): CaptureDeskHandle {
  const base = import.meta.env.BASE_URL;
  const app = node('section');
  app.id = 'capture-desk';
  host.replaceChildren(app);
  const demo = node('button', 'Record in the demo game');
  demo.type = 'button';
  demo.onclick = () => location.assign(base + 'recorder-demo/index.html?build=a');
  mountReplayMasthead(host, demo);

  const desk = node('section', '', 'replay-desk capture-desk');
  const head = node('div', '', 'replay-heading');
  const copy = node('div');
  const title = node('h2', 'Open a capture from your game');
  title.tabIndex = -1;
  copy.append(title, node('p', 'Choose or drop a .poltergeist.json or .poltergeist.zip saved by the recorder. Add a second build to see both at the same moment. Files stay in this browser.'));
  head.append(copy, recordingPicker('capture-recording', 'capture', [], value => {
    const query = value === 'robin' ? 'lantern&walk=robin' : value === 'archive' ? 'lantern' : value;
    location.assign('?mode=judge&replay=' + query);
  }));

  const slots = node('div', '', 'capture-slots');
  const inputs: HTMLInputElement[] = [];
  const summaries: HTMLParagraphElement[] = [];
  for (const slot of [0, 1] as Slot[]) {
    const zone = node('div', '', 'capture-slot');
    zone.dataset.slot = 'AB'[slot];
    const label = node('label', BUILD[slot] + (slot ? ' (to compare)' : ' (reference)') + ' ');
    const input = node('input');
    input.type = 'file';
    input.accept = '.poltergeist.json,.poltergeist.zip,.json,.zip,application/json,application/zip';
    input.id = 'capture-file-' + 'ab'[slot];
    input.disabled = slot === 1;
    label.append(input);
    const summary = node('p', slot ? 'Open build A first.' : 'Drop a capture here, or choose one.', 'capture-summary');
    summary.id = 'capture-summary-' + 'ab'[slot];
    zone.append(label, summary);
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      void loadFiles(slot, files);
      input.value = '';
    });
    zone.addEventListener('dragover', event => { event.preventDefault(); zone.dataset.over = 'true'; });
    zone.addEventListener('dragleave', () => { delete zone.dataset.over; });
    zone.addEventListener('drop', event => {
      event.preventDefault();
      delete zone.dataset.over;
      void loadFiles(slot, [...(event.dataTransfer?.files ?? [])]);
    });
    inputs.push(input);
    summaries.push(summary);
    slots.append(zone);
  }

  const start = node('p', '', 'capture-start');
  const demoLink = node('a', 'Record one in the demo game.');
  demoLink.href = base + 'recorder-demo/index.html?build=a';
  start.append('No capture yet? ', demoLink);
  const ownGame = ownGameSection(base);
  const status = node('p', '', 'capture-status');
  status.id = 'capture-status';
  status.setAttribute('role', 'status');
  const evidence = node('p', 'A capture shows what the game drew and which inputs reached its canvas. It does not show what the player noticed.', 'capture-source');

  const viewer = node('div', '', 'capture-viewer');
  viewer.hidden = true;
  const views = node('div', '', 'replay-views capture-views');
  const figures = [0, 1].map(slot => {
    const fig = node('figure', '', 'replay-figure');
    fig.dataset.kind = slot ? 'preview' : 'trail';
    const caption = node('figcaption');
    const name = node('span', BUILD[slot]);
    const where = node('span', '', 'replay-view-state');
    where.id = 'capture-position-' + 'ab'[slot];
    caption.append(name, where);
    const img = node('img');
    img.id = 'capture-frame-' + 'ab'[slot];
    img.alt = '';
    const picture = node('div', '', 'capture-picture');
    picture.append(img);
    fig.append(caption, picture);
    fig.hidden = slot === 1;
    const column = node('div', '', 'capture-build');
    column.dataset.build = 'ab'[slot];
    column.hidden = fig.hidden;
    column.append(fig);
    views.append(column);
    return { fig, name, where, img, picture, column };
  });
  const match = node('p', '', 'capture-match');
  match.id = 'capture-match';
  match.hidden = true;

  const timeline = node('div', '', 'capture-timeline');
  // The moments row sits directly under the timeline (.kiro/steering/replay-screens.md); a pin on the track marks each moment.
  const markRow = node('div', '', 'replay-actions');
  markRow.setAttribute('role', 'group');
  markRow.setAttribute('aria-label', 'Named moments in build A');
  const transport = node('div', '', 'replay-transport');
  transport.id = 'capture-controls';
  transport.setAttribute('role', 'group');
  transport.setAttribute('aria-label', 'Replay controls');
  const play = node('button', 'Play', 'replay-play');
  play.type = 'button';
  play.id = 'capture-play-pause';
  const track = node('div', '', 'replay-track capture-track');
  const slider = node('input');
  slider.type = 'range';
  slider.id = 'capture-time';
  slider.min = '0';
  slider.step = '1';
  slider.setAttribute('aria-label', 'Capture time');
  const ticks = node('span', '', 'capture-ticks');
  ticks.setAttribute('aria-hidden', 'true');
  const ghost = node('img', '', 'capture-ghost');
  ghost.src = base + 'art/sheet-ghost-portrait.webp';
  ghost.alt = '';
  ghost.setAttribute('aria-hidden', 'true');
  // The same moment pins as replayTransport draws (src/ui/replayDesk.ts), one per mark of build A.
  const pins = node('span', '', 'replay-pins');
  pins.setAttribute('aria-hidden', 'true');
  track.append(slider, ticks, pins, ghost);
  const readout = node('output');
  readout.id = 'capture-readout';
  const mute = node('button', '', 'replay-mute');
  mute.type = 'button';
  mute.setAttribute('aria-label', 'Mute replay sound');
  transport.append(play, track, readout, mute);
  const keys = node('p', 'On the timeline, ← and → step one frame of build A. Home and End go to the start and the end.', 'capture-keys');
  timeline.append(transport, markRow, keys);
  // As on every other replay, the timeline and its moments row come before the pictures.
  viewer.append(timeline, views, match);

  const outlines = sharedOutlines(outlinePreference());
  const set = captureSet({ base, before: viewer, outlines, openAs: (slot, run) => { ++loadGeneration; open(slot, run.capture, run.origin, run.name); } });
  desk.append(head, slots, set.zone, start, ownGame, status, evidence, viewer);
  app.append(desk);
  // A link to #capture-own-game (from the demo games and the play screens) opens the section and puts focus on it.
  const showOwnGame = (): void => {
    if (location.hash !== '#' + OWN_GAME_ID) return;
    ownGame.open = true;
    const summary = ownGame.querySelector('summary')!;
    summary.focus({ preventScroll: true });
    ownGame.scrollIntoView?.({ block: 'start' }); // jsdom has no scrollIntoView
  };
  showOwnGame();
  addEventListener('hashchange', showOwnGame);

  const sound = createReplaySound();
  const opened: [Opened | null, Opened | null] = [null, null];
  const videos: (ReturnType<typeof videoFigure> | null)[] = [null, null];
  const displayTime = [0, 0];
  let reports: ReturnType<typeof reportTable>;
  outlines.onChange(source => { if (source === 'set') { reportsChanged = true; paint(); } });
  let reportsChanged = false;
  let closed = false;
  let loadGeneration = 0;
  let time = 0;
  let length = 0;
  let animation: number | null = null;
  let origin = 0;
  let startedAt = 0;
  let markButtons: { button: HTMLButtonElement; pin: HTMLElement; t: number }[] = [];

  const pct = (t: number): string => (100 * t / Math.max(length, 1)) + '%';
  const at = (t: number): string => `calc(8px + (100% - 16px) * ${t / Math.max(length, 1)})`;

  function sentenceAt(t: number): string {
    const a = opened[0]!, b = opened[1];
    if (b) return matchMoment(a.capture, b.capture, t).sentence;
    const i = a.capture.marks.findIndex(m => m.t === t);
    if (i < 0) return `Build ${a.capture.build} after ${seconds(t)}.`;
    const n = occurrence(a.capture.marks, i);
    return `At ${n > 1 ? 'the ' + ordinal(n) + ' ' : ''}'${a.capture.marks[i].label}': build ${a.capture.build} after ${seconds(t)}.`;
  }

  function show(slot: Slot, capture: Capture, t: number) {
    const { fig, img, where } = figures[slot];
    displayTime[slot] = t;
    const index = frameIndexAt(capture, t);
    if (capture.version === 1) {
      const image = capture.frames[index].image;
      if (img.getAttribute('src') !== image) img.src = image;
      fig.dataset.frame = fig.dataset.requested = String(index);
      fig.dataset.exact = 'true';
    } else videos[slot]?.show(index);
    where.textContent = positionText(capture, t);
    if (fig.dataset.requested === String(index) && fig.dataset.exact === 'false')
      where.textContent += missedFrame(fig.dataset.frame);
    paintReport(slot, capture, t);
  }

  function paintReport(slot: Slot, capture: Capture, t: number) {
    if (!reports) return;
    const frame = Number(figures[slot].fig.dataset.frame);
    const shown = capture.frames[frame]?.t;
    const desired = frameIndexAt(capture, t);
    const pictureTime = frame === desired && shown <= t ? t : shown ?? -Infinity;
    reports.paint(slot, t, pictureTime);
  }

  function missedFrame(frame?: string) {
    return frame && Number(frame) < 0xfffff ? ' · showing recorded frame ' + (Number(frame) + 1) : ' · frame unavailable';
  }

  function paint(): void {
    const a = opened[0];
    if (!a) return;
    if (reportsChanged) {
      reports?.remove();
      const build = (slot: Slot) => ({ capture: opened[slot]!.capture, picture: figures[slot].picture, figure: figures[slot].fig });
      reports = reportTable(build(0), opened[1] ? build(1) : undefined, match, ghost.src, outlines);
      reportsChanged = false;
    }
    slider.value = String(Math.round(time));
    track.style.setProperty('--progress', pct(time));
    ghost.style.left = at(time);
    show(0, a.capture, time);
    const b = opened[1];
    let valueText = seconds(time) + ' of ' + seconds(length) + ', ' + positionText(a.capture, time).split(' · ')[0];
    if (b) {
      const moment = matchMoment(a.capture, b.capture, time);
      show(1, b.capture, moment.tB);
      match.textContent = moment.sentence;
      valueText += '. ' + moment.sentence;
    }
    const shownA = frameIndexAt(a.capture, time);
    for (const mark of markButtons) {
      const here = frameIndexAt(a.capture, mark.t) === shownA;
      mark.button.classList.toggle('at-moment', here);
      mark.pin.classList.toggle('at-moment', here);
    }
    if (animation === null) slider.setAttribute('aria-valuetext', valueText);
    readout.textContent = seconds(time) + ' / ' + seconds(length);
  }

  function pause(): void {
    if (animation !== null) cancelAnimationFrame(animation);
    animation = null;
    transport.dataset.playing = 'false';
    const ended = length > 0 && time >= length;
    transport.dataset.ended = String(ended);
    play.textContent = ended ? 'Replay' : 'Play';
    play.setAttribute('aria-label', ended ? 'Replay from start' : 'Play capture');
    paint();
  }

  function seek(t: number): void {
    const next = Math.max(0, Math.min(length, t));
    if (next < time) sound.rewind();
    time = next;
    pause();
  }

  function advance(now: number): void {
    if (animation === null) return;
    const before = time;
    time = Math.min(length, origin + Math.max(0, now - startedAt));
    if (opened[0]?.capture.marks.some(m => before < m.t && m.t <= time)) sound.mark();
    if (time >= length) { pause(); return; }
    paint();
    animation = requestAnimationFrame(advance);
  }

  play.addEventListener('click', () => {
    if (!opened[0]) return;
    if (animation !== null) { pause(); return; }
    if (time >= length) time = 0;
    origin = time;
    startedAt = performance.now();
    sound.play();
    play.textContent = 'Pause';
    play.setAttribute('aria-label', 'Pause capture');
    transport.dataset.playing = 'true';
    transport.dataset.ended = 'false';
    animation = requestAnimationFrame(advance);
    paint();
  });
  slider.addEventListener('input', () => seek(Number(slider.value)));
  slider.addEventListener('keydown', event => {
    const a = opened[0];
    if (!a) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = stepFrame(a.capture, time, 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = stepFrame(a.capture, time, -1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = length;
    if (next === null) return;
    event.preventDefault();
    seek(next);
  });
  function showMute(): void {
    mute.textContent = sound.muted ? 'Muted' : 'Sound on';
    mute.setAttribute('aria-pressed', String(sound.muted));
  }
  mute.addEventListener('click', () => { sound.setMuted(!sound.muted); showMute(); });
  showMute();
  const onVisibility = (): void => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onVisibility);

  function layout(): void {
    const a = opened[0]!;
    length = captureLength(a.capture);
    slider.max = String(Math.round(length));
    ticks.replaceChildren(...a.capture.inputs.filter(e => e.kind !== 'pointermove').map(e => {
      const tick = node('i');
      tick.dataset.kind = e.kind.startsWith('key') ? 'key' : 'pointer';
      tick.style.left = at(e.t);
      return tick;
    }));
    markButtons = a.capture.marks.map((mark, i) => {
      const n = occurrence(a.capture.marks, i);
      const button = node('button', mark.label + (n > 1 ? ' ' + n : ''), 'replay-mark capture-mark');
      button.type = 'button';
      button.setAttribute('aria-label', `Jump to ${n > 1 ? 'the ' + ordinal(n) + ' ' : ''}'${mark.label}' at ${seconds(mark.t)}`);
      button.addEventListener('click', () => {
        seek(mark.t);
        sound.mark();
        status.textContent = sentenceAt(mark.t);
      });
      // .replay-pins is inset 8 px each side, so a share of it matches at() for the ticks and the ghost playhead.
      const pin = node('i');
      pin.style.left = pct(mark.t);
      return { button, pin, t: mark.t };
    });
    markButtons.sort((x, y) => x.t - y.t);
    markRow.replaceChildren(...markButtons.map(m => m.button));
    pins.replaceChildren(...markButtons.map(m => m.pin));
    markRow.hidden = markButtons.length === 0;
    time = Math.min(time, length);
  }

  function describe(slot: Slot): void {
    const o = opened[slot];
    if (!o) { summaries[slot].textContent = slot ? 'Optional. Open a capture of another build.' : 'Drop a capture here, or choose one.'; return; }
    summaries[slot].textContent = describeCapture(o.capture) + '. ' + ORIGIN[o.origin] + (o.name ? ' File: ' + o.name + '.' : '');
    figures[slot].name.textContent = BUILD[slot] + ' · ' + o.capture.game + ' build ' + o.capture.build + (slot ? '' : ' (reference)');
    figures[slot].img.alt = `${BUILD[slot]}: frame recorded from ${o.capture.game} build ${o.capture.build}`;
  }

  function release(slot: Slot) {
    videos[slot]?.destroy();
    videos[slot] = null;
    const { fig, img } = figures[slot];
    delete fig.dataset.frame;
    delete fig.dataset.exact;
    delete fig.dataset.requested;
    img.removeAttribute('src');
    img.hidden = false;
  }

  function open(slot: Slot, capture: Capture, from: CaptureOrigin, name = ''): boolean {
    if (closed) return false;
    const other = opened[slot ? 0 : 1];
    if (slot === 1 && !opened[0]) { status.textContent = 'Open build A first, then I’ll pair build B with it.'; return false; }
    if (other && !sameShape(slot ? other.capture : capture, slot ? capture : other.capture)) {
      if (slot === 1) { status.textContent = shapeMismatch(other.capture, capture); return false; }
      release(1);
      opened[1] = null;
      figures[1].fig.hidden = true;
      match.hidden = true;
      describe(1);
      status.textContent = shapeMismatch(capture, other.capture) + ' I closed build B.';
    } else status.textContent = '';
    release(slot);
    opened[slot] = { capture, origin: from, name };
    describe(slot);
    if (capture.version === 2) {
      const { fig, img, where } = figures[slot];
      const player = videoFigure(capture, img.alt, ({ frame, exact }, requested) => {
        fig.dataset.requested = String(requested);
        fig.dataset.frame = String(frame);
        fig.dataset.exact = String(exact);
        if (requested === frameIndexAt(capture, displayTime[slot]))
          where.textContent = positionText(capture, displayTime[slot]) + (exact ? '' : missedFrame(String(frame)));
        paintReport(slot, capture, displayTime[slot]);
      }, message => { status.textContent = message; });
      videos[slot] = player;
      img.hidden = true;
      figures[slot].picture.append(player.wrapper);
    }
    inputs[1].disabled = false;
    if (!opened[1]) describe(1);
    figures[1].fig.hidden = !opened[1];
    figures[1].column.hidden = !opened[1];
    match.hidden = !opened[1];
    views.dataset.count = opened[1] ? '2' : '1';
    viewer.hidden = false;
    if (slot === 0) layout();
    reportsChanged = true;
    pause();
    return true;
  }

  async function loadFiles(slot: Slot, files: File[]): Promise<void> {
    if (files.length === 0) return;
    const generation = ++loadGeneration;
    const pairs: [Slot, File][] = slot === 0 && files.length > 1 ? [[0, files[0]], [1, files[1]]] : [[slot, files[0]]];
    for (const [target, file] of pairs) {
      const result = await readCaptureFile(file);
      if (closed || generation !== loadGeneration) return;
      if (!result.ok) { status.textContent = BUILD[target] + ': ' + result.message; return; }
      if (!open(target, result.capture, 'file', file.name)) return;
    }
  }

  function sampleButton(video: boolean) {
    const paths = video ? ['captures/webgl-a.poltergeist.zip', 'captures/webgl-b.poltergeist.zip'] : SAMPLE_PAIR;
    const button = node('button', video ? 'Open the video sample pair' : 'Open the sample pair', 'capture-sample');
    button.type = 'button';
    button.addEventListener('click', async () => {
      const generation = ++loadGeneration;
      status.textContent = '';
      try {
        const parsed = await Promise.all(paths.map(async path => {
          const response = await fetch(base + path);
          if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('Missing sample');
          return readCaptureFile(await response.blob());
        }));
        if (closed || generation !== loadGeneration) return;
        for (const [i, result] of parsed.entries()) {
          if (!result.ok) { status.textContent = 'The sample capture is damaged: ' + result.message; return; }
          if (!open(i as Slot, result.capture, 'sample', paths[i].split('/')[1])) return;
        }
        const first = opened[0]!.capture.marks[0];
        if (first) { seek(first.t); status.textContent = sentenceAt(first.t); }
        slider.focus();
      } catch {
        if (!closed && generation === loadGeneration) status.textContent = video
          ? 'I could not load the video sample pair. Check that webgl-a.poltergeist.zip and webgl-b.poltergeist.zip are in captures/.'
          : 'The sample pair slipped past me. Reload the page and choose Open the sample pair again.';
      }
    });
    return button;
  }
  start.append(' ', sampleButton(false), ' ', sampleButton(true), ' ', set.sampleButton);

  return {
    open,
    seek,
    get time() { return time; },
    image(slot) {
      if (!figures[slot].fig.hasAttribute('data-frame')) return null;
      return videos[slot]?.image() ?? figures[slot].img.getAttribute('src');
    },
    destroy() {
      closed = true;
      pause();
      reports?.remove();
      set.destroy();
      release(0); release(1);
      document.removeEventListener('visibilitychange', onVisibility);
      removeEventListener('hashchange', showOwnGame);
      sound.dispose();
      host.replaceChildren();
    },
  };
}
