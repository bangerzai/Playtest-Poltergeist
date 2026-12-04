import type { CaptureOrigin } from './captureDesk';
import type { CellCount, MarkCount, NameCount, Run, SetSummary } from './manyRuns';
import {
  MIN_SET_FILES, NO_MARKS, SET_FOOTNOTE, detailLine, laterLine, markCounts, missingMoment, momentButtonText,
  noMomentInBuild, occurrenceLine, runCaption, setHeading, setRefusal, setTrackNames, stateLine, summariseSet,
  tooFewCaptures,
} from './manyRuns';
import type { MarkRef } from './pair';
import { readCaptureFile } from './readFile';
import type { Verdict } from './reported';
import { verdictAt } from './reported';
import { pictureOverlay, stateId } from './reportFigures';
import { outlinePreference } from './reportTable';
import { frameIndexAt } from './timeline';
import { videoFigure } from './videoFigure';
import './captureSet.css';

/** A run opened in the set, with where it came from. */
export interface OpenedRun extends Run { origin: CaptureOrigin }

/** Which control changed the outline preference: the set's own toggle, or the pair viewer's. */
export type OutlineSource = 'set' | undefined;
export interface SharedOutlines {
  readonly enabled: boolean;
  toggle(source?: OutlineSource): void;
  onChange(listener: (source: OutlineSource) => void): () => void;
}

/** One outline preference shared by the pair viewer and the set; structurally a `outlinePreference()` value. */
export function sharedOutlines(preference: ReturnType<typeof outlinePreference> = outlinePreference()): SharedOutlines {
  const listeners = new Set<(source: OutlineSource) => void>();
  return {
    get enabled() { return preference.enabled; },
    toggle(source?: OutlineSource) {
      preference.toggle();
      for (const listener of [...listeners]) listener(source);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export interface CaptureSetOptions {
  base: string;
  /** The desk's viewer; the set section is inserted before it. */
  before: HTMLElement;
  outlines: SharedOutlines;
  openAs(slot: 0 | 1, run: OpenedRun): void;
}

export interface CaptureSetHandle {
  zone: HTMLElement;
  sampleButton: HTMLButtonElement;
  openRuns(runs: OpenedRun[]): void;
  close(): void;
  destroy(): void;
}

/** The same file types the build slots take. */
const ACCEPT = '.poltergeist.json,.poltergeist.zip,.json,.zip,application/json,application/zip';
const HELP = 'Open several recordings to see one moment in all of them. Files stay in this browser.';

/** The six scripted recordings `node tools/poltergeist-recorder/record-sample.mjs --set` writes, under the app base. */
export const SAMPLE_SET: readonly string[] = ['a', 'b'].flatMap(build =>
  [1, 2, 3].map(play => `captures/set/ledge-hop-${build}-${play}.poltergeist.zip`));
const SET_COMMAND = 'node tools/poltergeist-recorder/record-sample.mjs --set';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function captureSet(options: CaptureSetOptions): CaptureSetHandle {
  const zone = node('div', '', 'capture-slot capture-set-zone');
  const label = node('label', 'Many recordings of one level ');
  const input = node('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = ACCEPT;
  input.id = 'capture-set-files';
  label.append(input);
  const help = node('p', HELP, 'capture-summary');
  const status = node('p', '', 'capture-status');
  status.id = 'capture-set-status';
  status.setAttribute('role', 'status');
  zone.append(label, help, status);

  const sampleButton = node('button', 'Open the sample set', 'capture-sample');
  sampleButton.type = 'button';

  let generation = 0;
  let closed = false;
  /**
   * The open set: its runs, its section, the chosen moment, one figure per run (created once per set)
   * and what must be freed when the set goes. Null while no set is open.
   */
  let current: {
    runs: OpenedRun[]; section: HTMLElement; marks: MarkCount[]; moment: MarkRef | null;
    figures: RunFigure[]; cleanup: (() => void)[];
    /** The table body across recordings; null when no run has a track. */
    table: HTMLTableSectionElement | null;
  } | null = null;

  /** Status as one line per sentence. */
  function say(lines: readonly string[]): void {
    status.replaceChildren(...lines.flatMap((line, i) => i ? [node('br'), line] : [line]));
  }
  /** Adds one line under what the status already says. */
  function add(line: string): void {
    if (status.childNodes.length) status.append(node('br'));
    status.append(line);
  }

  /** The picture of one run, shown at the chosen moment. */
  interface RunFigure {
    figure: HTMLElement;
    /** Shows the run at time `t`, or the placeholder for `missing` when `t` is null. */
    update(t: number | null, missing: MarkRef): void;
    /** Applies the shared outline preference to this run's overlay. */
    outline(on: boolean): void;
    destroy(): void;
  }

  function runFigure(run: OpenedRun, index: number, isCurrent: () => boolean): RunFigure {
    const { capture } = run;
    const figure = node('figure', '', 'capture-set-run');
    figure.dataset.run = String(index);
    figure.dataset.build = capture.build;
    const caption = node('figcaption');
    caption.id = 'capture-set-run-' + index + '-caption';
    const picture = node('div', '', 'capture-set-picture');
    const missing = node('p', '', 'capture-set-missing');
    missing.hidden = true;
    const actions = node('div', '', 'capture-set-open');
    for (const slot of [0, 1] as const) {
      const button = node('button', 'Open as build ' + 'AB'[slot]);
      button.type = 'button';
      button.setAttribute('aria-describedby', caption.id);
      button.addEventListener('click', () => options.openAs(slot, run));
      actions.append(button);
    }
    figure.append(caption, picture, missing, actions);

    const label = run.name + ': frame recorded from ' + capture.game + ' build ' + capture.build;
    const overlay = pictureOverlay(capture);
    const tracks = capture.tracks ?? [];
    /** The time and frame index the figure should show; null while the run lacks the moment. */
    let wanted: { t: number; index: number } | null = null;
    /** The last frame the video reported, for a repeated request that the player does not seek again. */
    let lastShown: { frame: number; exact: boolean; requested: number } | null = null;

    /** Paints the verdicts at the time of the picture shown, as captureDesk.paintReport chooses it. */
    function paint(frame: number): void {
      if (!wanted) return;
      const shown = capture.frames[frame]?.t;
      if (shown === undefined) { overlay.paint(new Map()); return; }
      const pictureTime = frame === wanted.index && shown <= wanted.t ? wanted.t : shown;
      overlay.paint(new Map<string, Verdict>(tracks.map(track => [track.name, verdictAt(capture, track, pictureTime)])));
    }
    function mark(result: { frame: number; exact: boolean; requested: number }): void {
      figure.dataset.requested = String(result.requested);
      figure.dataset.frame = String(result.frame);
      figure.dataset.exact = String(result.exact);
      paint(result.frame);
    }

    let img: HTMLImageElement | null = null;
    let player: ReturnType<typeof videoFigure> | null = null;
    if (capture.version === 1) {
      img = node('img');
      img.alt = label;
      picture.append(img);
    } else {
      player = videoFigure(capture, label, ({ frame, exact }, requested) => {
        lastShown = { frame, exact, requested };
        if (wanted && isCurrent()) mark(lastShown);
      }, message => { if (isCurrent()) add(run.name + ': ' + message); });
      picture.append(player.wrapper);
    }
    picture.append(overlay.layer);

    return {
      figure,
      update(t, ref) {
        if (t === null) {
          wanted = null;
          caption.textContent = run.name + ' · build ' + capture.build;
          missing.textContent = missingMoment(ref);
          missing.hidden = false;
          picture.hidden = true;
          delete figure.dataset.frame;
          delete figure.dataset.exact;
          delete figure.dataset.requested;
          return;
        }
        const index = frameIndexAt(capture, t);
        wanted = { t, index };
        caption.textContent = runCaption(run, t);
        missing.hidden = true;
        picture.hidden = false;
        if (img && capture.version === 1) {
          const image = capture.frames[index].image;
          if (img.getAttribute('src') !== image) img.src = image;
          mark({ frame: index, exact: true, requested: index });
        } else if (player) {
          player.show(index);
          // The player does not seek again for the frame it last asked for, so restore what it reported.
          if (lastShown?.requested === index) mark(lastShown);
        }
      },
      outline(on) { overlay.layer.style.display = on ? '' : 'none'; },
      destroy() {
        player?.destroy();
        overlay.layer.remove();
        img?.removeAttribute('src');
      },
    };
  }

  async function readFiles(files: File[]): Promise<void> {
    if (closed || files.length === 0) return;
    const refusal = setRefusal(files);
    if (refusal) { say([refusal]); return; }
    const mine = ++generation;
    say([]);
    const lines: string[] = [];
    const read: OpenedRun[] = [];
    for (const file of files) {
      const result = await readCaptureFile(file);
      if (closed || mine !== generation) return;
      if (result.ok) read.push({ capture: result.capture, name: file.name, origin: 'file' });
      else lines.push('I skipped ' + file.name + ': ' + result.message);
    }
    if (read.length < MIN_SET_FILES) { say([...lines, tooFewCaptures(read.length, files.length)]); return; }
    say(lines);
    openRuns(read);
  }

  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    void readFiles(files);
    input.value = '';
  });
  zone.addEventListener('dragover', event => { event.preventDefault(); zone.dataset.over = 'true'; });
  zone.addEventListener('dragleave', () => { delete zone.dataset.over; });
  zone.addEventListener('drop', event => {
    event.preventDefault();
    delete zone.dataset.over;
    void readFiles([...(event.dataTransfer?.files ?? [])]);
  });

  /** Fetches the six sample recordings; a missing or damaged file is named and any open set stays. */
  async function openSample(): Promise<void> {
    if (closed) return;
    const mine = ++generation;
    say([]);
    const results = await Promise.all(SAMPLE_SET.map(async path => {
      const name = path.slice(path.lastIndexOf('/') + 1);
      try {
        const response = await fetch(options.base + path);
        if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return { name, missing: true as const };
        return { name, result: await readCaptureFile(await response.blob()) };
      } catch {
        return { name, missing: true as const };
      }
    }));
    if (closed || mine !== generation) return;
    const runs: OpenedRun[] = [];
    for (const entry of results) {
      if ('missing' in entry) {
        say(['I could not load ' + entry.name + ' from captures/set/. Run ' + SET_COMMAND + ' to record the sample set.']);
        return;
      }
      if (!entry.result.ok) { say(['The sample recording ' + entry.name + ' is damaged: ' + entry.result.message]); return; }
      runs.push({ capture: entry.result.capture, name: entry.name, origin: 'sample' });
    }
    openRuns(runs);
  }
  sampleButton.addEventListener('click', () => { void openSample(); });

  /**
   * Frees everything the open set holds: destroys every figure (each `videoFigure` aborts its seeks, unloads
   * and revokes its object URL; each version 1 picture loses its source), removes the overlays, unsubscribes
   * from the shared outlines, removes the section and drops the run list. Safe to call when no set is open.
   */
  function release(): void {
    const set = current;
    if (!set) return;
    current = null;
    const cleanup = set.cleanup.splice(0);
    for (const free of cleanup) free();
    set.figures = [];
    set.table = null;
    set.runs.length = 0;
    set.section.remove();
  }

  function openRuns(next: OpenedRun[]): void {
    if (closed) return;
    release();
    const runs = [...next];
    const section = node('section', '', 'capture-set');
    section.id = 'capture-set';
    const marks = markCounts(runs);
    const set: NonNullable<typeof current> = {
      runs, section, marks, moment: marks.length ? { label: marks[0].label, occurrence: 1 } : null,
      figures: [], cleanup: [], table: null,
    };
    current = set;

    const builds = summariseSet(runs, marks[0]?.label ?? '').builds;
    const heading = node('h3', setHeading(builds, runs.length));
    heading.id = 'capture-set-heading';
    section.append(heading);

    const closeButton = node('button', 'Close the set', 'capture-set-close');
    closeButton.type = 'button';
    closeButton.addEventListener('click', () => { if (current === set) close(); });

    if (!set.moment) {
      section.append(node('p', NO_MARKS, 'capture-set-empty'), closeButton);
      options.before.before(section);
      return;
    }

    const moments = node('div', '', 'capture-set-moments');
    moments.setAttribute('role', 'group');
    moments.setAttribute('aria-label', 'Moments in these recordings');
    const buttons = marks.map(mark => {
      const button = node('button', momentButtonText(mark), 'capture-set-moment');
      button.type = 'button';
      button.addEventListener('click', () => choose({ label: mark.label, occurrence: 1 }));
      return button;
    });
    moments.append(...buttons);

    // Occurrence stepper and its line: in the section only while the chosen label repeats in some run.
    const which = node('label', '', 'capture-set-occurrence');
    const whichText = document.createTextNode('');
    const stepper = node('input');
    stepper.type = 'number';
    stepper.id = 'capture-set-occurrence';
    stepper.min = '1';
    stepper.step = '1';
    which.append(whichText, stepper);
    const line = node('p');
    line.id = 'capture-set-occurrence-line';
    stepper.addEventListener('input', () => {
      const moment = set.moment;
      const mark = marks.find(m => m.label === moment?.label);
      const value = Number(stepper.value);
      if (!moment || !mark || !Number.isInteger(value) || value < 1 || value > mark.most) return;
      if (value !== moment.occurrence) choose({ label: moment.label, occurrence: value });
    });
    // Typed values out of range snap back to the chosen occurrence.
    stepper.addEventListener('change', () => { if (set.moment) stepper.value = String(set.moment.occurrence); });

    section.append(moments);

    // The outline toggle and the grid: created once per set; each moment change only updates them.
    const toggle = node('button', 'Outline what the game reported', 'capture-set-outlines');
    toggle.type = 'button';
    toggle.addEventListener('click', () => options.outlines.toggle('set'));
    const grid = node('div', '', 'capture-set-grid');
    set.figures = runs.map((run, i) => runFigure(run, i, () => current === set));
    set.cleanup.push(() => { for (const figure of set.figures) figure.destroy(); });
    grid.append(...set.figures.map(f => f.figure));
    const showOutlines = (): void => {
      toggle.setAttribute('aria-pressed', String(options.outlines.enabled));
      for (const figure of set.figures) figure.outline(options.outlines.enabled);
    };
    set.cleanup.push(options.outlines.onChange(showOutlines));
    showOutlines();
    section.append(toggle, grid);

    // The table across recordings and its footnote: only when some run has a track.
    if (setTrackNames(runs).length) {
      const scroll = node('div', '', 'capture-set-scroll');
      const table = node('table');
      table.id = 'capture-set-reported';
      const headRow = node('tr');
      const columns = ['Tracked name', ...builds.map(b => 'Build ' + b.build), ...(builds.length > 1 ? ['All'] : [])];
      for (const text of columns) {
        const th = node('th', text);
        th.scope = 'col';
        headRow.append(th);
      }
      const thead = node('thead');
      thead.append(headRow);
      set.table = node('tbody');
      table.append(node('caption', 'What the game reported, across recordings'), thead, set.table);
      scroll.append(table);
      section.append(scroll, node('p', SET_FOOTNOTE, 'capture-set-note'));
    }
    section.append(closeButton);
    options.before.before(section);

    function choose(moment: MarkRef): void {
      if (current !== set) return;
      set.moment = moment;
      render();
    }

    /** Repaints every part that depends on the chosen moment. */
    function render(): void {
      const moment = set.moment;
      if (current !== set || !moment) return;
      const summary = summariseSet(runs, moment.label, moment.occurrence);
      marks.forEach((mark, i) => buttons[i].setAttribute('aria-pressed', String(mark.label === moment.label)));
      const most = marks.find(m => m.label === moment.label)?.most ?? 1;
      if (most > 1) {
        whichText.data = "Which '" + moment.label + "' ";
        stepper.max = String(most);
        stepper.value = String(moment.occurrence);
        line.textContent = occurrenceLine(moment, summary.withMoment.length, summary.total);
        if (!which.isConnected) moments.after(which, line);
      } else {
        which.remove();
        line.remove();
      }
      showMoment(set, summary);
    }

    render();
  }

  /**
   * Shows the parts below the stepper that follow the chosen moment: the grid of pictures and
   * the table across recordings. Called after every change of moment; never called when no run has a mark.
   */
  function showMoment(set: NonNullable<typeof current>, summary: SetSummary): void {
    for (const moment of summary.runs) set.figures[moment.run]?.update(moment.t, summary.moment);
    if (set.table) set.table.replaceChildren(...summary.names.map(name => tableRow(name, summary)));
  }

  /** One tracked name across the builds, then "All" when the set has more than one build. */
  function tableRow(name: NameCount, summary: SetSummary): HTMLTableRowElement {
    const row = node('tr');
    row.dataset.name = name.name;
    const head = node('th', name.name);
    head.scope = 'row';
    row.append(head);
    name.builds.forEach((cell, i) => {
      const td = node('td');
      const build = summary.builds[i];
      td.dataset.build = build.build;
      if (build.withMoment === 0) td.append(node('p', noMomentInBuild(summary.moment, build.runs), 'capture-set-none'));
      else td.append(...cellLines(cell));
      row.append(td);
    });
    if (summary.builds.length > 1) {
      const td = node('td');
      td.dataset.all = 'true';
      if (summary.withMoment.length === 0) td.append(node('p', noMomentInBuild(summary.moment, summary.total), 'capture-set-none'));
      else td.append(...cellLines(name.all));
      row.append(td);
    }
    return row;
  }

  /** State lines, then detail lines, then later lines; every word comes from Many_Runs unchanged. */
  function cellLines(cell: CellCount): HTMLElement[] {
    const lines: HTMLElement[] = cell.states.map(count => {
      const p = node('p');
      p.dataset.state = count.state === 'not reported' ? 'not-reported' : stateId(count.state);
      p.dataset.count = String(count.count);
      p.dataset.of = String(count.of);
      p.append(node('strong', count.state), stateLine(count).slice(count.state.length));
      return p;
    });
    for (const detail of cell.outside) lines.push(node('small', detailLine(detail), 'capture-set-detail'));
    for (const later of cell.later) lines.push(node('small', laterLine(later), 'capture-set-later'));
    return lines;
  }

  function close(): void {
    release();
    input.focus();
  }

  return {
    zone,
    sampleButton,
    openRuns,
    close,
    destroy() {
      closed = true;
      ++generation;
      release();
    },
  };
}
