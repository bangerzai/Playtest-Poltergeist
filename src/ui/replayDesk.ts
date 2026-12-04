import { playbackPosition } from './viewer';
import { createReplaySound } from './replaySound';
import '../styles/replayDesk.css';

export interface ReplayMoment { tick: number; label: string }
type Choice = { value: string; label: string };

export function recordingPicker(id: string, value: string, saved: Choice[], change: (value: string) => void): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'replay-picker';
  label.append('Recording');
  const select = document.createElement('select');
  select.id = id;
  for (const choice of [
    { value: 'study', label: 'Archive · test a sign edit (6 walks)' },
    { value: 'robin', label: 'Archive · Robin (AI playtest)' },
    { value: 'belfry', label: 'Belfry · missed jump (scripted)' },
    { value: 'tidewire', label: 'TideWire · missed hook (touch)' },
    { value: 'frames', label: 'Open your own game screenshots…' },
    { value: 'capture', label: 'Open a capture from your own game…' },
    { value: 'archive', label: 'Archive · pillar crossing (scripted)' },
    ...saved,
  ]) select.add(new Option(choice.label, choice.value));
  select.value = value;
  select.addEventListener('change', () => {
    if (select.value === 'tidewire' || select.value === 'frames' || select.value === 'capture') {
      location.assign('?mode=judge&replay=' + select.value);
    } else change(select.value);
  });
  label.append(select);
  return label;
}

export function mountReplayMasthead(host: HTMLElement, record: HTMLButtonElement): void {
  const mast = document.createElement('header');
  mast.className = 'replay-masthead';
  // The name and the Home link beside it (src/ui/home.ts) move together; without Home, the name alone.
  const main = host.closest('main');
  const name = main?.querySelector('.home-bar') ?? main?.querySelector('h1');
  if (name) {
    name.before(mast);
    mast.append(name);
  } else host.prepend(mast);
  record.classList.add('replay-record');
  mast.append(record);
}

/** Both cases use the same two large views. During comparison the route remains available below them. */
export function replayViews(id: string, map: HTMLElement, recorded: HTMLElement, preview: HTMLElement) {
  const row = document.createElement('div');
  row.id = id;
  row.className = 'replay-views';
  for (const panel of [map, recorded, preview]) panel.classList.add('replay-figure');
  map.dataset.kind = 'trail';
  preview.dataset.kind = 'preview';
  const fold = document.createElement('details');
  fold.className = 'replay-map-fold';
  const title = document.createElement('summary');
  title.textContent = 'Ghost trail';
  fold.append(title);
  row.append(map, recorded, preview);
  function compare(show: boolean): void {
    preview.hidden = !show;
    fold.hidden = !show;
    if (show) fold.append(map);
    else {
      row.prepend(map);
      fold.open = false;
    }
  }
  compare(false);
  return { row, fold, compare };
}

function clock(tick: number, rate: number): string {
  const tenth = Math.floor(tick * 10 / rate);
  return Math.floor(tenth / 600) + ':' + String(Math.floor(tenth / 10) % 60).padStart(2, '0') + '.' + tenth % 10;
}

/** Each inspection has exactly one clock. Every canvas and every cue uses that clock's recording tick. */
export function replayTransport(prefix: string, last: number, rate: number, initial: number,
  moments: ReplayMoment[], draw: (tick: number) => void) {
  const sound = createReplaySound();
  const element = document.createElement('div');
  element.id = prefix + '-controls';
  element.className = 'replay-transport';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Replay controls');
  const play = document.createElement('button');
  play.type = 'button';
  play.id = prefix + '-play-pause';
  play.className = 'replay-play';
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.id = prefix + '-mute';
  mute.className = 'replay-mute';
  mute.setAttribute('aria-label', 'Mute replay sound');
  const track = document.createElement('div');
  track.className = 'replay-track';
  const slider = document.createElement('input');
  slider.id = prefix + '-tick';
  slider.type = 'range';
  slider.min = '0';
  slider.max = String(last);
  slider.step = '1';
  slider.setAttribute('aria-label', 'Replay time');
  track.append(slider);
  const pins = document.createElement('span');
  pins.className = 'replay-pins';
  pins.setAttribute('aria-hidden', 'true');
  const momentPins: HTMLElement[] = [];
  for (const moment of moments) {
    const pin = document.createElement('i');
    pin.style.left = (100 * moment.tick / Math.max(last, 1)) + '%';
    pins.append(pin);
    momentPins.push(pin);
  }
  track.append(pins);
  const readout = document.createElement('output');
  readout.id = prefix + '-position';
  readout.setAttribute('aria-live', 'off');
  element.append(play, track, readout, mute);
  let tick = Math.max(0, Math.min(last, initial));
  let animation: number | null = null;
  let origin = tick;
  let startedAt = 0;
  let disposed = false;
  const duration = clock(last, rate);
  function paint(): void {
    slider.value = String(tick);
    track.style.setProperty('--progress', (100 * tick / Math.max(last, 1)) + '%');
    moments.forEach((m, i) => momentPins[i].classList.toggle('at-moment', m.tick === tick));
    const time = clock(tick, rate) + ' / ' + duration;
    if (readout.textContent !== time) readout.textContent = time;
    if (animation === null) slider.setAttribute('aria-valuetext', playbackPosition(tick, last, rate).valueText);
    draw(tick);
  }
  function stop(): void {
    if (animation !== null) cancelAnimationFrame(animation);
    animation = null;
    element.dataset.playing = 'false';
    const ended = last > 0 && tick === last;
    element.dataset.ended = String(ended);
    play.textContent = ended ? 'Replay' : 'Play';
    play.setAttribute('aria-label', ended ? 'Replay from start' : 'Play replay');
    slider.setAttribute('aria-valuetext', playbackPosition(tick, last, rate).valueText);
  }
  function seek(value: number, ring = false): void {
    const next = Math.max(0, Math.min(last, Math.round(value)));
    const backward = next < tick;
    tick = next;
    stop();
    if (ring) sound.mark();
    else if (backward) sound.rewind();
    paint();
  }
  function follow(value: number, arrived?: () => void): void {
    stop();
    const destination = Math.max(0, Math.min(last, Math.round(value)));
    const from = tick;
    const start = performance.now();
    const durationMs = Math.min(850, Math.max(320, Math.abs(from - destination) * 10));
    if (from === destination) {
      seek(destination, true);
      arrived?.();
      return;
    }
    if (from > destination) sound.rewind();
    else sound.play();
    element.dataset.playing = 'true';
    play.textContent = 'Pause';
    play.setAttribute('aria-label', 'Pause replay');
    function step(now: number): void {
      if (disposed || animation === null) return;
      const t = Math.max(0, Math.min(1, (now - start) / durationMs));
      tick = Math.round(from + (destination - from) * (1 - (1 - t) ** 2));
      paint();
      if (t < 1) animation = requestAnimationFrame(step);
      else {
        stop();
        sound.mark();
        arrived?.();
      }
    }
    animation = requestAnimationFrame(step);
  }
  function advance(now: number): void {
    if (disposed || animation === null) return;
    const next = Math.min(last, origin + Math.floor(Math.max(0, now - startedAt) * rate / 1000));
    if (next !== tick) {
      if (moments.some(m => tick < m.tick && m.tick <= next)) sound.mark();
      tick = next;
      paint();
    }
    if (tick === last) stop();
    else animation = requestAnimationFrame(advance);
  }
  play.addEventListener('click', () => {
    if (animation !== null) { stop(); return; }
    if (tick === last) tick = 0;
    origin = tick;
    startedAt = performance.now();
    sound.play();
    play.textContent = 'Pause';
    play.setAttribute('aria-label', 'Pause replay');
    element.dataset.playing = 'true';
    element.dataset.ended = 'false';
    animation = requestAnimationFrame(advance);
    paint();
  });
  slider.addEventListener('input', () => seek(Number(slider.value)));
  function showMute(): void {
    mute.textContent = sound.muted ? 'Muted' : 'Sound on';
    mute.setAttribute('aria-pressed', String(sound.muted));
    mute.title = sound.muted ? 'Turn replay sounds on' : 'Mute replay sounds';
  }
  mute.addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    showMute();
  });
  function onVisibility(): void { if (document.hidden) stop(); }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('storage', showMute);
  stop();
  showMute();
  return {
    element, play, seek, follow, refresh: paint, pause: stop,
    get tick() { return tick; },
    dispose() {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', showMute);
      sound.dispose();
    },
  };
}
