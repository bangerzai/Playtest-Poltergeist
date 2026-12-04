import { inspectionLens, type Crop } from './inspectionLens';
import { mountReplayMasthead, recordingPicker } from './replayDesk';

interface Moment { step: string; frame: number; label: string; observation: string }
const sizeMismatch = 'I can’t line these up. Choose screenshots with the same width and height in pixels.';
const canalMoments: Moment[] = [
  { step: '034', frame: 1683, label: 'Approach', observation: 'The cable appears to cross the roof before the tap.' },
  { step: '035', frame: 1689, label: 'Tap Hook', observation: 'The hook misses. The revised control tells the pilot to move over the roof.' },
  { step: '036', frame: 1724, label: 'Rise', observation: 'The hook rises empty. The direction remains beside the control.' },
];

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function decoded(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => img);
}

function cropAt(width: number, height: number, x: number, y: number, fraction: number): Crop {
  const w = Math.min(width * fraction, height * 560 / 264);
  const h = w * 264 / 560;
  return { x: Math.round(Math.max(0, Math.min(width - w, x - w / 2))),
    y: Math.round(Math.max(0, Math.min(height - h, y - h / 2))), w, h };
}

export function startFramePair(host: HTMLElement, sample: boolean): void {
  const app = node('section');
  app.id = 'lantern';
  host.replaceChildren(app);
  const switchCase = node('button', sample ? 'Open your screenshots' : 'Try the TideWire example');
  switchCase.type = 'button';
  switchCase.onclick = () => location.assign('?mode=judge&replay=' + (sample ? 'frames' : 'tidewire'));
  mountReplayMasthead(host, switchCase);
  const desk = node('section'); desk.className = 'replay-desk capture-pair';
  const head = node('div'); head.className = 'replay-heading';
  const copy = node('div');
  const title = sample ? 'TideWire · The missed hook' : 'Compare your game screenshots';
  copy.append(node('h2', title), node('p', sample
    ? 'A playtester tapped Hook when the cable appeared to touch a roof. Rewind the tap to see what the pilot saw.'
    : 'Choose an original and a revised screenshot of the same moment. Both stay in this browser.'));
  head.append(copy, recordingPicker('capture-recording', sample ? 'tidewire' : 'frames', [], value => {
    const query = value === 'robin' ? 'lantern&walk=robin' : value === 'archive' ? 'lantern' : value;
    location.assign('?mode=judge&replay=' + query);
  }));
  // TideWire's steps are its moments row, first under the heading (.kiro/steering/replay-screens.md). The file inputs are not moments.
  const controls = node('div'); controls.className = sample ? 'replay-actions' : 'capture-controls';
  if (sample) controls.setAttribute('aria-label', 'Moments in Nia’s touch inputs');
  const status = node('p'); status.setAttribute('role', 'status');
  const original = 'Original screen', revised = sample ? 'With hook feedback' : 'Revised screen';
  const full = node('details');
  const summary = node('summary', 'Full frames and inspection point');
  const note = node('p', 'Select a point on either image to magnify the same area in both. With a keyboard, use the arrow keys on an image.');
  const views = node('div'); views.className = 'replay-views';
  full.append(summary, note, views);
  let point = { x: 0.5, y: 0.5 };
  let current: [HTMLImageElement, HTMLImageElement] | null = null;
  let selected = canalMoments[1];
  let files: [string, string] = ['', ''];
  let generation = 0;
  const observation = node('input');
  observation.type = 'text'; observation.maxLength = 140; observation.placeholder = 'What changed on screen?';
  const finding = node('label', 'Finding for the exported image '); finding.className = 'capture-note'; finding.append(observation);
  const lens = inspectionLens('capture-lens', [original, revised], () => ({
    title: sample ? title : 'Game screenshot comparison',
    result: sample ? selected.observation : (observation.value.trim() || 'Both views show the selected area.'),
    source: sample ? 'Canal Wave · Nia’s touch inputs · step ' + selected.step + ' · rerun frame ' + selected.frame
      : files.join('  /  '),
    file: sample ? 'poltergeist-tidewire-touch-' + selected.step + '.png' : 'poltergeist-game-comparison.png'
  }));
  lens.element.hidden = full.hidden = true;
  function draw(): void {
    if (!current) return;
    const { naturalWidth: w, naturalHeight: h } = current[0];
    lens.draw(current, cropAt(w, h, w * point.x, h * point.y, sample && selected.step !== '034' ? .28 : .42));
  }
  function display(images: [HTMLImageElement, HTMLImageElement]): void {
    if (images[0].naturalWidth !== images[1].naturalWidth || images[0].naturalHeight !== images[1].naturalHeight)
      throw Error(sizeMismatch);
    current = images;
    views.replaceChildren();
    for (const [i, img] of images.entries()) {
      const fig = node('figure'); fig.className = 'replay-figure';
      const button = node('button'); button.type = 'button'; button.className = 'capture-full';
      const label = i ? revised : original;
      button.setAttribute('aria-label', 'Move the inspection point on ' + label.toLowerCase());
      img.alt = label;
      button.append(img);
      button.onclick = event => {
        if (event.detail === 0) return;
        const rect = img.getBoundingClientRect();
        point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
        draw();
      };
      button.onkeydown = event => {
        const moves: Record<string, [number, number]> = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        point = { x: Math.max(0, Math.min(1, point.x + move[0] * .04)), y: Math.max(0, Math.min(1, point.y + move[1] * .04)) };
        draw();
      };
      fig.append(node('figcaption', label), button); views.append(fig);
    }
    lens.element.hidden = full.hidden = false;
    lens.clearStatus(); draw(); lens.reveal();
  }
  function reset(): void {
    generation++; current = null; lens.element.hidden = full.hidden = true; status.textContent = '';
  }
  desk.append(head, controls, status, lens.element, full);
  app.append(desk);
  if (sample) {
    const stepButtons = canalMoments.map(moment => {
      const b = node('button', moment.label); b.type = 'button'; b.id = 'capture-step-' + moment.step; b.className = 'replay-mark';
      b.onclick = () => { void loadMoment(moment); }; controls.append(b); return b;
    });
    const provenance = node('p', 'These three moments replay Nia’s original touch inputs in both builds.');
    provenance.className = 'capture-source';
    const followup = node('details');
    const firstMiss = node('a', 'See Lark’s first miss');
    firstMiss.href = import.meta.env.BASE_URL + 'cases/tidewire/lark-first-miss.jpg';
    const nextInput = node('a', 'See the next gesture');
    nextInput.href = import.meta.env.BASE_URL + 'cases/tidewire/lark-lower.jpg';
    const choice = node('p', 'Lark read “Lower the hook” and held Lower on the next gesture. ');
    choice.append(firstMiss, ' · ', nextInput);
    followup.append(node('summary', 'What did six first-time players do?'), choice,
      node('p', 'All three revised-build players named the new ready prompt before attaching. All three original-build players also attached using the existing green signals. On both builds, nobody attached within eight gestures of their first miss. All six were blind AI touch playtests.'));
    desk.append(provenance, followup);
    async function loadMoment(moment: Moment): Promise<void> {
      reset(); const ticket = generation;
      selected = moment; point = moment.step === '034' ? { x: .53, y: .51 } : { x: .89, y: .87 };
      stepButtons.forEach((b,i) => { b.setAttribute('aria-pressed',String(canalMoments[i] === moment)); b.classList.toggle('at-moment', canalMoments[i] === moment); });
      try {
        const base = import.meta.env.BASE_URL + 'cases/tidewire/';
        const images = await Promise.all([decoded(base + 'old-' + moment.step + '.jpg'), decoded(base + 'new-' + moment.step + '.jpg')]);
        if (ticket !== generation) return;
        display(images); status.textContent = 'Step ' + moment.step + ' · ' + moment.observation;
      } catch { if (ticket === generation) status.textContent = `Those frames eluded me. Select ${moment.label} to try again.`; }
    }
    void loadMoment(selected);
  } else {
    const inputs = [original, revised].map(label => {
      const wrap = node('label', label + ' '), input = node('input');
      input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp'; wrap.append(input); controls.append(wrap); return input;
    });
    controls.after(finding);
    inputs.forEach(input => input.addEventListener('change', async () => {
      reset(); const ticket = generation;
      const a = inputs[0].files?.[0], b = inputs[1].files?.[0];
      if (!a || !b) return;
      if ([a,b].some(f => !['image/png','image/jpeg','image/webp'].includes(f.type))) {
        status.textContent = 'I read PNG, JPEG or WebP. Pick one of those.'; return;
      }
      const urls = [URL.createObjectURL(a), URL.createObjectURL(b)];
      try {
        const pair = await Promise.all([decoded(urls[0]), decoded(urls[1])]);
        if (ticket !== generation) return;
        files = [a.name, b.name]; point = {x:.5,y:.5};
        display(pair); full.open = true; status.textContent = 'Choose the area to inspect in either full frame.';
      } catch (err) { if (ticket === generation) status.textContent = err instanceof Error && err.message === sizeMismatch ? sizeMismatch : 'One image eludes me. Pick another pair.'; }
      finally { urls.forEach(url => URL.revokeObjectURL(url)); }
    }));
  }
}
