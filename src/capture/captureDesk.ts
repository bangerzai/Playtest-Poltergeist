import { MAX_CAPTURE_BYTES, emptyCaptureMessage, parseCapture, tooLargeMessage, unreadableCaptureMessage, type Capture } from './format';
import { matchMoment, sameShape, shapeMismatch } from './pair';
import { captureLength, describeCapture, frameIndexAt, occurrence, ordinal, positionText, seconds, stepFrame } from './timeline';
import { mountReplayMasthead, recordingPicker } from '../ui/replayDesk';
import { createReplaySound } from '../ui/replaySound';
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

/** Read a chosen or dropped file, refusing it before reading when it is too large to hold. */
export async function readCaptureFile(file: Blob): Promise<{ ok: true; capture: Capture } | { ok: false; message: string }> {
  if (file.size > MAX_CAPTURE_BYTES) return { ok: false, message: tooLargeMessage(file.size) };
  if (file.size === 0) return { ok: false, message: emptyCaptureMessage };
  let text: string;
  try {
    text = await file.text();
  } catch (err) {
    return { ok: false, message: unreadableCaptureMessage(err) };
  }
  return parseCapture(text);
}

export interface CaptureDeskHandle {
  open(slot: Slot, capture: Capture, origin: CaptureOrigin, name?: string): boolean;
  seek(t: number): void;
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
  copy.append(title, node('p', 'Choose or drop a .poltergeist.json saved by the recorder. Add a second build to see both at the same moment. Files stay in this browser.'));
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
    input.accept = '.json,application/json';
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
    fig.append(caption, img);
    fig.hidden = slot === 1;
    views.append(fig);
    return { fig, name, where, img };
  });
  const match = node('p', '', 'capture-match');
  match.id = 'capture-match';
  match.hidden = true;

  const timeline = node('div', '', 'capture-timeline');
  const markRow = node('div', '', 'capture-marks');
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
  track.append(slider, ticks, ghost);
  const readout = node('output');
  readout.id = 'capture-readout';
  const mute = node('button', '', 'replay-mute');
  mute.type = 'button';
  mute.setAttribute('aria-label', 'Mute replay sound');
  transport.append(play, track, readout, mute);
  const keys = node('p', 'On the timeline, ← and → step one frame of build A. Home and End go to the start and the end.', 'capture-keys');
  timeline.append(markRow, transport, keys);
  viewer.append(views, match, timeline);

  desk.append(head, slots, start, status, evidence, viewer);
  app.append(desk);

  const sound = createReplaySound();
  const opened: [Opened | null, Opened | null] = [null, null];
  let time = 0;
  let length = 0;
  let animation: number | null = null;
  let origin = 0;
  let startedAt = 0;
  let markButtons: { button: HTMLButtonElement; t: number }[] = [];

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

  function paint(): void {
    const a = opened[0];
    if (!a) return;
    slider.value = String(Math.round(time));
    track.style.setProperty('--progress', pct(time));
    ghost.style.left = at(time);
    const frameA = a.capture.frames[frameIndexAt(a.capture, time)];
    if (figures[0].img.getAttribute('src') !== frameA.image) figures[0].img.src = frameA.image;
    figures[0].where.textContent = positionText(a.capture, time);
    const b = opened[1];
    let valueText = seconds(time) + ' of ' + seconds(length) + ', ' + positionText(a.capture, time).split(' · ')[0];
    if (b) {
      const moment = matchMoment(a.capture, b.capture, time);
      const frameB = b.capture.frames[frameIndexAt(b.capture, moment.tB)];
      if (figures[1].img.getAttribute('src') !== frameB.image) figures[1].img.src = frameB.image;
      figures[1].where.textContent = positionText(b.capture, moment.tB);
      match.textContent = moment.sentence;
      valueText += '. ' + moment.sentence;
    }
    const shownA = frameIndexAt(a.capture, time);
    for (const mark of markButtons) mark.button.classList.toggle('at-moment', frameIndexAt(a.capture, mark.t) === shownA);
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
      button.style.left = at(mark.t);
      button.setAttribute('aria-label', `Jump to ${n > 1 ? 'the ' + ordinal(n) + ' ' : ''}'${mark.label}' at ${seconds(mark.t)}`);
      button.addEventListener('click', () => {
        seek(mark.t);
        sound.mark();
        status.textContent = sentenceAt(mark.t);
      });
      return { button, t: mark.t };
    });
    markRow.replaceChildren(...markButtons.map(m => m.button));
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

  function open(slot: Slot, capture: Capture, from: CaptureOrigin, name = ''): boolean {
    const other = opened[slot ? 0 : 1];
    if (slot === 1 && !opened[0]) { status.textContent = 'Open build A first, then I’ll pair build B with it.'; return false; }
    if (other && !sameShape(slot ? other.capture : capture, slot ? capture : other.capture)) {
      if (slot === 1) { status.textContent = shapeMismatch(other.capture, capture); return false; }
      opened[1] = null;
      figures[1].fig.hidden = true;
      match.hidden = true;
      describe(1);
      status.textContent = shapeMismatch(capture, other.capture) + ' I closed build B.';
    } else status.textContent = '';
    opened[slot] = { capture, origin: from, name };
    describe(slot);
    inputs[1].disabled = false;
    if (!opened[1]) describe(1);
    figures[1].fig.hidden = !opened[1];
    match.hidden = !opened[1];
    views.dataset.count = opened[1] ? '2' : '1';
    viewer.hidden = false;
    if (slot === 0) layout();
    pause();
    return true;
  }

  async function loadFiles(slot: Slot, files: File[]): Promise<void> {
    if (files.length === 0) return;
    const pairs: [Slot, File][] = slot === 0 && files.length > 1 ? [[0, files[0]], [1, files[1]]] : [[slot, files[0]]];
    for (const [target, file] of pairs) {
      const result = await readCaptureFile(file);
      if (!result.ok) { status.textContent = BUILD[target] + ': ' + result.message; return; }
      if (!open(target, result.capture, 'file', file.name)) return;
    }
  }

  const sampleButton = node('button', 'Open the sample pair', 'capture-sample');
  sampleButton.type = 'button';
  sampleButton.addEventListener('click', async () => {
    status.textContent = '';
    try {
      const texts = await Promise.all(SAMPLE_PAIR.map(async path => {
        const response = await fetch(base + path);
        if (!response.ok) throw new Error(String(response.status));
        return response.text();
      }));
      const parsed = texts.map(parseCapture);
      for (const [i, result] of parsed.entries()) {
        if (!result.ok) { status.textContent = 'The sample capture is damaged: ' + result.message; return; }
        open(i as Slot, result.capture, 'sample', SAMPLE_PAIR[i].split('/')[1]);
      }
      const first = opened[0]!.capture.marks[0];
      if (first) { seek(first.t); status.textContent = sentenceAt(first.t); }
      slider.focus();
    } catch {
      status.textContent = 'The sample pair slipped past me. Reload the page and choose Open the sample pair again.';
    }
  });
  start.append(' ', sampleButton);

  return {
    open,
    seek,
    get time() { return time; },
    destroy() {
      pause();
      document.removeEventListener('visibilitychange', onVisibility);
      sound.dispose();
      host.replaceChildren();
    },
  };
}
