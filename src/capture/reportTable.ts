import type { Capture, ReportTrack } from './format';
import { afterTime, nextFullReport, trackNames, verdictAt, type FullReport, type Verdict } from './reported';
import { pictureOverlay, reportedMap, stateId } from './reportFigures';
import { seconds } from './timeline';

const preference = 'poltergeist.capture.outlines';
interface Build { capture: Capture; picture: HTMLElement; figure: HTMLElement }

export function outlinePreference() {
  let enabled = true;
  try { enabled = localStorage.getItem(preference) !== '0'; } catch { /* session only */ }
  return {
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(preference, enabled ? '1' : '0'); } catch { /* session only */ }
    },
  };
}

export function reportTable(a: Build, b: Build | undefined, before: HTMLElement, portrait: string, outlines: ReturnType<typeof outlinePreference>) {
  const names = trackNames(a.capture, b?.capture);
  if (!names.length) return;
  const section = document.createElement('section');
  section.className = 'capture-report';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.textContent = 'Outline what the game reported';
  const scroll = document.createElement('div');
  scroll.className = 'capture-table-scroll';
  const table = document.createElement('table');
  table.id = 'capture-reported';
  table.createCaption().textContent = 'What the game reported';
  const head = table.createTHead().insertRow();
  function header(row: HTMLTableRowElement, text: string, scope: string) {
    const th = document.createElement('th');
    th.scope = scope;
    th.textContent = text;
    row.append(th);
  }
  header(head, 'Tracked name', 'col');
  const body = table.createTBody();
  const rows = names.map(name => {
    const row = body.insertRow();
    row.dataset.name = name;
    header(row, name, 'row');
    return row;
  });
  const note = document.createElement('p');
  note.textContent = 'From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the player noticed.';
  scroll.append(table);
  section.append(toggle, scroll, note);
  before.before(section);

  function column(build: Build, id: string) {
    const { capture } = build;
    header(head, 'Build ' + id.toUpperCase(), 'col');
    const overlay = pictureOverlay(capture), map = reportedMap(capture, portrait);
    build.picture.append(overlay.layer);
    if (map) build.figure.after(map.figure);
    const cells = names.map((name, i) => {
      const cell = rows[i].insertCell();
      cell.dataset.build = id;
      const track = capture.tracks?.find(track => track.name === name);
      const bold = document.createElement('strong');
      const detail = document.createTextNode(''), later = document.createElement('small');
      cell.append(bold, detail, later);
      if (!track) { cell.dataset.state = 'not-reported'; bold.textContent = 'not reported'; }
      return { cell, bold, detail, later, track };
    });
    const future = new Map<ReportTrack, { target: FullReport; from: number; next: number }>();
    const items = new Map<string, Verdict>();
    let lastSamples: unknown[] = [], lastPictureSamples: unknown[] = [], lastFacts = '';
    const tracks = capture.tracks ?? [];
    const streams = [capture.camera ?? [], ...tracks.map(track => track.samples)];
    const samplesAt = (t: number) => streams.map(stream => stream[afterTime(stream, t) - 1]);
    const different = (a: unknown[], b: unknown[]) => a.length !== b.length || a.some((s, i) => s !== b[i]);
    function paint(t: number, pictureTime: number) {
      const samples = samplesAt(t);
      const changed = different(samples, lastSamples);
      lastSamples = samples;
      if (changed) for (const track of tracks) items.set(track.name, verdictAt(capture, track, t));
      const facts: string[] = [];
      for (const [i, { track, cell, bold, detail, later }] of cells.entries()) {
        if (!track) { facts.push(names[i] + ': ' + bold.textContent); continue; }
        const v = items.get(track.name)!;
        let timing = '';
        if (v.state !== 'fully drawn' && v.state !== 'inside the view') {
          const target = v.covered === undefined ? 'fully inside the view' : 'fully drawn';
          let cached = future.get(track);
          if (!cached || cached.target !== target || t < cached.from || t >= cached.next) {
            // When scrubbing backwards, stop upon reaching the already searched interval.
            const earlier = cached?.target === target && t < cached.from ? cached : undefined;
            const delay = nextFullReport(capture, track, t, target, earlier?.from);
            cached = { target, from: t, next: delay === null ? earlier?.next ?? Infinity : t + delay };
            future.set(track, cached);
          }
          timing = Number.isFinite(cached.next) ? target + ' ' + seconds(cached.next - t) + ' later' : 'not ' + target + ' again in this capture';
        }
        if (changed) {
          cell.dataset.state = stateId(v.state);
          bold.textContent = v.state;
          detail.data = ' · ' + v.text;
        }
        if (later.textContent !== timing) later.textContent = timing;
        facts.push(track.name + ': ' + v.state + ', ' + v.text + (timing ? ', ' + timing : ''));
      }
      if (map) {
        const text = facts.join('. ');
        if (changed) map.paint(t, items, facts);
        else if (lastFacts !== text) map.figure.querySelector('title')!.textContent = text;
        lastFacts = text;
      }
      // A video seek can settle on an earlier frame. Keep its outlines on the decoded picture.
      const pictureSamples = pictureTime === t ? samples : samplesAt(pictureTime);
      if (different(pictureSamples, lastPictureSamples)) {
        const shown = pictureTime === t ? items : new Map(tracks.map(track => [track.name, verdictAt(capture, track, pictureTime)]));
        overlay.paint(shown);
        lastPictureSamples = pictureSamples;
      }
    }
    return { paint, outline(on: boolean) { overlay.layer.style.display = on ? '' : 'none'; },
      remove() { overlay.layer.remove(); map?.figure.remove(); } };
  }
  const builds = [column(a, 'a')];
  if (b) builds.push(column(b, 'b'));
  function showOutlines() {
    toggle.setAttribute('aria-pressed', String(outlines.enabled));
    builds.forEach(build => build.outline(outlines.enabled));
  }
  toggle.onclick = () => {
    outlines.toggle();
    showOutlines();
  };
  showOutlines();
  return {
    paint(slot: number, time: number, pictureTime = time) { builds[slot]?.paint(time, pictureTime); },
    remove() { section.remove(); builds.forEach(build => build.remove()); },
  };
}
