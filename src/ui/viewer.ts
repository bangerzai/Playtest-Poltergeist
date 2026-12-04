import {
  bundledFixtures,
  endingKind,
  endingText,
  exportRecording,
  importRecording,
  RecordingStore,
  type OriginTag,
  type Recording,
} from '../recording';
import {
  advance,
  advanceBoth,
  checkAvailability,
  compatibility,
  createComparison,
  createPlaybackTimer,
  doorChangeTicks,
  findSharedLocationDetailed,
  firstKeyCoveredTransition,
  sameReplayData,
  movementSummary,
  ghostLabel,
  initialViewerState,
  keyDrawingChangeTicks,
  pause,
  pauseBoth,
  play,
  playBoth,
  seek,
  selectGhost,
  stateAt,
  stepBack,
  stepForward,
  type ComparisonState,
  type KeyCoveredTransition,
  type MovementSummary,
  type PlaybackTimer,
  type Scheduler,
  type SharedLocation,
  type SharedLocationResult,
  type ViewerState,
} from '../replay';
import { emptyRecordingFile, rejectedRecording, unreadableRecordingFile } from './importMessage';
import { Announcer } from './announcer';
import { exportIdentity, SAME_DATA_TEXT, saveComparisonImage, type ComparisonSide } from './comparisonImage';
import type { PresentationState } from '../render/presentation';
import { drawFrame } from '../render/scene';
import { resolvePresentationVersion } from '../render/version';
import { doorLeafRect, roomRevisions, type RoomRevision } from '../sim/room';

export interface ViewerOptions {
  /** Where the viewer is built. */
  container: HTMLElement;
  /** The just-finished run, shown first. Null opens the bundled fixture. */
  recording: Recording | null;
  /** Other recordings to list (for example the stored runs). */
  others?: readonly Recording[];
  /** Where imported recordings are saved. Defaults to the browser store. */
  store?: RecordingStore;
  /** Called by the "Play again" button. */
  onPlayAgain: () => void;
  /** @deprecated Accepted for older callers. Explicit Play always starts the replay. */
  reducedMotion?: boolean;
  /** Playback interval source. Tests pass a manual one. */
  scheduler?: Scheduler;
  /** Open straight into the paired scripted examples (judge entrance). Nothing is recorded or saved. */
  openExamples?: boolean;
  /**
   * Where Return goes when the examples were opened with `openExamples`: replaces "Return to my run",
   * since there is no run of the viewer's own to return to.
   */
  examplesExit?: { label: string; onExit: () => void };
  /** Text of the "Play again" button. Defaults to "Play again". */
  playLabel?: string;
  /** An extra header button that leaves the viewer (judge route: "Back to the judge entrance"). */
  leave?: { label: string; onLeave: () => void };
  /** Plain text shown in the header on opening, e.g. the importer's "new local ID" explanation. */
  openNotice?: string;
}

export interface ViewerHandle {
  /** The announcer that owns the live region. */
  announcer: Announcer;
  /** True while a playback timer is running. */
  timerRunning(): boolean;
  /** Current ViewerState (a copy). */
  state(): ViewerState;
  /** The recording being shown. */
  recording(): Recording;
  /** Select a run by run ID. Returns false if it is not listed. */
  selectRun(runId: string): boolean;
  /** Redraw everything from the current ViewerState. Plug-in point for later controls. */
  render(): void;
  /** Replace the viewer state and redraw (used by controls added later). */
  update(next: ViewerState): void;
  /** The element that holds the playback controls. */
  controlsEl: HTMLElement;
  /** The element for the timeline (later task). */
  timelineEl: HTMLElement;
  destroy(): void;
}

export const ORIGIN_TEXT: Readonly<Record<OriginTag, string>> = {
  human: 'unverified self-play',
  developer: 'developer',
  'scripted-fixture': 'scripted fixture',
};

const PLAN_SCALE = 0.5;

export const RUN_LABEL_NORMAL = 'Run';
export const RUN_LABEL_EXAMPLES = 'Your run (not shown in examples; Return restores it)';
export const RUN_LABEL_JUDGE = 'Runs (not used while the scripted examples are open)';

export const EXAMPLES_BANNER_TEXT =
  'Scripted examples (not your run, not human playtests): both recordings are scripted fixtures produced by the simulator.';
const EXAMPLE_IDS = ['fixture-door-and-key', 'fixture-door-first-return'] as const;
/** Delay for the one announcement when the viewer opens directly on the examples (see openExamples). */
const OPEN_ANNOUNCE_DELAY_MS = 150;

/** What the viewer shows before the scripted examples were opened. */
interface ReturnState {
  recording: Recording;
  selectValue: string;
  vs: ViewerState;
  cmp: ComparisonState | null;
  pair: SharedLocationResult | null;
  measured: MeasuredShared | null;
  pairPinned: boolean;
}

/** The shared-location text and the two ticks it was measured at. */
interface MeasuredShared {
  ticks: [number, number];
  text: string;
}

const STALE_PLAYING_TEXT =
  'Both ghosts have drifted off the shared spot: they are playing. Pause to read their ticks. Use Jump to shared location to return.';

const staleSharedText = (a: number, b: number): string =>
  `My ghosts have drifted off the shared spot: Ghost 1 now at tick ${a}, Ghost 2 now at tick ${b}. Use Jump to shared location to return.`;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<'id' | 'textContent' | 'className', string>> = {},
  children: Node[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', { textContent: label });
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Playback position from the recording's own tick rate: current and last tick, elapsed and total recorded time.
 * Hundredths of a second up to 100 Hz and thousandths above, so adjacent ticks never read the same (validated
 * rates are 1..240 Hz). Integer arithmetic, so 59.999 s cannot print as "0:60.00".
 */
export function playbackPosition(tick: number, finalTick: number, tickRate: number): { text: string; valueText: string } {
  const ticks = `Tick ${tick} of ${finalTick}`;
  if (!Number.isInteger(tickRate) || tickRate < 1) return { text: ticks, valueText: ticks };
  const d = tickRate > 100 ? 3 : 2;
  const scale = 10 ** d;
  const parts = (t: number): { h: number; m: number; s: string; whole: number } => {
    const units = Math.round((t * scale) / tickRate); // time in 10^-d seconds
    const whole = Math.floor(units / scale);
    const frac = String(units % scale).padStart(d, '0');
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    return { h, m, s: `${String(whole % 60).padStart(2, '0')}.${frac}`, whole };
  };
  const clock = (t: number): string => {
    const p = parts(t);
    return p.h > 0 ? `${p.h}:${String(p.m).padStart(2, '0')}:${p.s}` : `${p.m}:${p.s}`;
  };
  const spoken = (t: number): string => {
    const p = parts(t);
    const sec = `${p.s.replace(/^0(?=\d\.)/, '')} s`;
    return p.h > 0 ? `${p.h} h ${p.m} min ${sec}` : p.m > 0 ? `${p.m} min ${sec}` : sec;
  };
  return {
    text: `${ticks} · ${clock(tick)} of ${clock(finalTick)}`,
    valueText: `${ticks}, ${spoken(tick)} of ${spoken(finalTick)}`,
  };
}

export function runEntryText(rec: Pick<Recording, 'runLabel' | 'origin'>): string {
  return `${rec.runLabel} (origin: ${ORIGIN_TEXT[rec.origin] ?? String(rec.origin)})`;
}

/** Door state as text: closed, open, or a swing step. */
export function doorText(ps: PresentationState, room: RoomRevision): string {
  if (ps.door.open <= 0) return 'closed';
  if (ps.door.open >= room.doorSwingTicks) return 'open';
  return `swinging (step ${ps.door.open} of ${room.doorSwingTicks})`;
}

/** Tick of the key_collected event, or the first collected tick if the event is missing. */
export function collectedTick(rec: Pick<Recording, 'events' | 'ticks'>): number | null {
  const ev = rec.events.find((e) => e.name === 'key_collected');
  if (ev) return ev.tick;
  const first = rec.ticks.find((t) => t.keyCollected);
  return first ? first.tick : null;
}

/** Collection is its own fact, separate from the drawing state. */
export function collectionText(rec: Pick<Recording, 'events' | 'ticks'>, ps: PresentationState): string {
  if (!ps.keyCollected) return 'Key not collected';
  const n = collectedTick(rec);
  return n === null ? 'Key collected' : `Key collected at tick ${n}`;
}

function ctxOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d') ?? null;
  } catch {
    return null;
  }
}

/** Room, door space, exit, key and door leaf, drawn for the given presentation state. */
function drawPlanRoom(ctx: CanvasRenderingContext2D, room: RoomRevision, ps: PresentationState): void {
  const s = PLAN_SCALE;
  const w = room.world.width * s;
  const h = room.world.height * s;
  const r = (x: number, y: number, rw: number, rh: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.fillRect(x * s, y * s, rw * s, rh * s);
  };
  ctx.clearRect(0, 0, w, h);
  r(0, 0, room.world.width, room.world.height, '#1b1b2a');
  r(room.doorSpace.x, room.doorSpace.y, room.doorSpace.w, room.doorSpace.h, '#2a2a40');
  r(room.exit.x, room.exit.y, room.exit.w, room.exit.h, '#2e7d4f');
  if (!ps.keyCollected) r(room.key.x, room.key.y, room.key.w, room.key.h, '#d4a017');
  const leaf = doorLeafRect(room, ps.door.open);
  r(leaf.x, leaf.y, leaf.w, leaf.h, '#8b5a2b');
}

type PlanShape = 'circle' | 'square' | 'diamond' | 'triangle';

/** Non-colour encodings per ghost. Colour is only a redundant cue. */
const GHOST_STYLES: ReadonlyArray<{ line: string; dash: number[]; ghost: PlanShape; end: PlanShape }> = [
  { line: '#7fb8ff', dash: [], ghost: 'circle', end: 'square' },
  { line: '#ffb86b', dash: [6, 4], ghost: 'diamond', end: 'triangle' },
];

function shapePath(ctx: CanvasRenderingContext2D, shape: PlanShape, x: number, y: number, r: number): void {
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (shape === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
  else if (shape === 'diamond') {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  } else {
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.lineTo(x - r, y + r);
    ctx.closePath();
  }
}

export interface PlanGhost {
  rec: Recording;
  ps: PresentationState;
  selected: boolean;
}

/**
 * Overhead plan with both full paths. Ghost 1: solid line, circle marker, square endpoints.
 * Ghost 2: dashed line (6 on, 4 off), diamond marker, triangle endpoints. Each ghost is drawn at its
 * own tick and labeled on the canvas. The room features follow the selected ghost's tick.
 */
function drawComparisonPlan(ctx: CanvasRenderingContext2D, room: RoomRevision, ghosts: PlanGhost[]): void {
  const s = PLAN_SCALE;
  const w = room.world.width * s;
  const featureSource = ghosts.find((g) => g.selected) ?? ghosts[0];
  drawPlanRoom(ctx, room, featureSource.ps);
  ghosts.forEach((g, i) => {
    const st = GHOST_STYLES[i];
    ctx.setLineDash(st.dash);
    ctx.strokeStyle = st.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    g.rec.ticks.forEach((t, k) => {
      const x = t.position.x * s;
      const y = t.position.y * s;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  });
  ghosts.forEach((g, i) => {
    const st = GHOST_STYLES[i];
    const first = g.rec.ticks[0].position;
    const last = g.rec.ticks[g.rec.ticks.length - 1].position;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    for (const p of [first, last]) {
      shapePath(ctx, st.end, p.x * s, p.y * s, 5);
      ctx.fill();
      ctx.stroke();
    }
  });
  ghosts.forEach((g, i) => {
    const st = GHOST_STYLES[i];
    const x = g.ps.position.x * s;
    const y = g.ps.position.y * s;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = g.selected ? 4 : 2;
    shapePath(ctx, st.ghost, x, y, 7);
    ctx.fill();
    ctx.stroke();
  });
  // Short labels ('1', '2') only. Run labels and origins are in the HTML legend, outside the canvas.
  const h = room.world.height * s;
  const markers = ghosts.map((g) => ({ x: g.ps.position.x * s, y: g.ps.position.y * s }));
  const starts = ghosts.map((g) => ({ x: g.rec.ticks[0].position.x * s, y: g.rec.ticks[0].position.y * s }));
  const markerSpots = planLabelSpots(markers, w, h);
  const startSpots = planLabelSpots(starts, w, h);
  ghosts.forEach((_g, i) => {
    drawPlanLabel(ctx, String(i + 1), markers[i], markerSpots[i]);
    // The start label is skipped when the marker label already stands at the start.
    if (Math.hypot(markers[i].x - starts[i].x, markers[i].y - starts[i].y) > PLAN_LABEL_NEAR) {
      drawPlanLabel(ctx, String(i + 1), starts[i], startSpots[i]);
    }
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.fillText(`Room revision ${room.id}`, 8, 18);
}

/** Labels closer than this (canvas px) get separate offsets. */
const PLAN_LABEL_NEAR = 14;

interface LabelSpot {
  x: number;
  y: number;
  leader: boolean;
}

/**
 * Deterministic label positions for anchors (index 0 = Ghost 1, index 1 = Ghost 2). Apart: both labels
 * sit up-right of their anchor. Within PLAN_LABEL_NEAR px: label 1 goes up-left, label 2 down-right,
 * each with a leader tick to the anchor.
 */
export function planLabelSpots(anchors: { x: number; y: number }[], w: number, h: number): LabelSpot[] {
  const close =
    anchors.length === 2 && Math.hypot(anchors[0].x - anchors[1].x, anchors[0].y - anchors[1].y) <= PLAN_LABEL_NEAR;
  const offsets = close ? [{ dx: -16, dy: -14 }, { dx: 16, dy: 16 }] : [{ dx: 12, dy: -12 }, { dx: 12, dy: -12 }];
  return anchors.map((a, i) => ({
    x: Math.max(8, Math.min(a.x + offsets[i].dx, w - 8)),
    y: Math.max(10, Math.min(a.y + offsets[i].dy, h - 10)),
    leader: close,
  }));
}

function drawPlanLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchor: { x: number; y: number },
  spot: LabelSpot,
): void {
  if (spot.leader) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(anchor.x, anchor.y);
    ctx.lineTo(spot.x, spot.y);
    ctx.stroke();
  }
  // Dark halo under white text, so it reads on any background.
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#000000';
  ctx.strokeText(text, spot.x, spot.y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, spot.x, spot.y);
}

function drawPlan(
  ctx: CanvasRenderingContext2D,
  rec: Recording,
  room: RoomRevision,
  ps: PresentationState,
): void {
  const s = PLAN_SCALE;
  drawPlanRoom(ctx, room, ps);
  // Full path, tick 0 to the final tick.
  ctx.strokeStyle = '#7fb8ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  rec.ticks.forEach((t, i) => {
    const x = t.position.x * s;
    const y = t.position.y * s;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  // Exactly one Ghost, at the selected tick.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000000';
  ctx.beginPath();
  ctx.arc(ps.position.x * s, ps.position.y * s, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Revision label as text on the plan.
  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.fillText(`Room revision ${room.id}`, 8, 18);
}

/** Build the Replay_Viewer inside `container`. */
export function openViewer(opts: ViewerOptions): ViewerHandle {
  const { container } = opts;
  const runs: Recording[] = [];
  const addRun = (r: Recording | null | undefined): void => {
    if (r && !runs.some((x) => x.runId === r.runId)) runs.push(r);
  };
  addRun(opts.recording);
  bundledFixtures.forEach(addRun);
  (opts.others ?? []).forEach(addRun);

  let rec: Recording = runs[0];
  let vs: ViewerState = initialViewerState(0);
  let message = '';
  /** Open comparison, or null for single-run viewing. `rec` and `vs` always mirror the selected ghost. */
  let cmp: ComparisonState | null = null;
  const isPlaying = (): boolean => (cmp ? cmp.playing : vs.playing);
  const announcer = new Announcer();

  // ---- structure ----
  const root = el('section', { id: 'viewer' });
  root.setAttribute('aria-label', 'Replay viewer');
  const heading = el('h2', { textContent: 'Haunt my run' });

  const select = el('select', { id: 'viewer-run' });
  const selectLabelText = el('span', { id: 'viewer-run-label', textContent: RUN_LABEL_NORMAL });
  const selectLabel = el('label', {}, [selectLabelText, document.createTextNode(' ')]);
  selectLabel.htmlFor = 'viewer-run';
  runs.forEach((r) => {
    const o = el('option', { textContent: runEntryText(r) });
    o.value = r.runId;
    select.append(o);
  });
  selectLabel.append(select);

  // Comparison controls (Requirement 15). Hidden until the designer asks for a comparison.
  const compareBtn = button('Compare with another run (C)', () => openCompareChoice());
  compareBtn.id = 'viewer-compare';
  compareBtn.setAttribute('aria-keyshortcuts', 'C');
  const examplesBtn = button('Compare two scripted examples', () => openExamples());
  examplesBtn.id = 'viewer-examples';
  const returnBtn = button('Return to my run', () => returnToRun());
  returnBtn.id = 'viewer-examples-return';
  returnBtn.hidden = true;
  const examplesBanner = el('p', { id: 'viewer-examples-banner', className: 'examples-banner', textContent: EXAMPLES_BANNER_TEXT });
  examplesBanner.setAttribute('role', 'note');
  examplesBanner.hidden = true;
  const secondSelect = el('select', { id: 'viewer-second-run' });
  const secondLabel = el('label', { textContent: 'Second run: ' });
  secondLabel.htmlFor = 'viewer-second-run';
  secondLabel.append(secondSelect);
  secondLabel.hidden = true;
  const backToSingleBtn = button('Back to single run', () => exitComparison());
  backToSingleBtn.id = 'viewer-back-single';
  backToSingleBtn.hidden = true;
  const ghostSet = el('fieldset', { id: 'viewer-ghost-select' });
  ghostSet.hidden = true;
  const ghostLegend = el('legend', { textContent: 'Selected ghost' });
  ghostSet.append(ghostLegend);
  const ghostRadios: HTMLInputElement[] = [];
  const ghostTexts: HTMLSpanElement[] = [];
  for (let i = 0; i < 2; i += 1) {
    const radio = el('input', { id: `viewer-ghost-${i}` });
    radio.type = 'radio';
    radio.name = 'viewer-ghost';
    radio.value = String(i);
    radio.addEventListener('change', () => {
      if (radio.checked) chooseGhost(i);
    });
    const text = el('span', { className: 'ghost-text' });
    const lab = el('label', { className: 'ghost-option' }, [radio, text]);
    lab.htmlFor = radio.id;
    ghostRadios.push(radio);
    ghostTexts.push(text);
    ghostSet.append(lab);
  }

  const compareNote = el('p', { id: 'viewer-compare-note' });
  compareNote.hidden = true;
  // Shared-location shortcut (Requirement 15). Shown only in comparison mode.
  const shortcutBtn = button('Jump to shared location', () => jumpToSharedLocation());
  shortcutBtn.id = 'viewer-shared-location';
  shortcutBtn.hidden = true;
  const shortcutReason = el('p', { id: 'viewer-shared-reason' });
  shortcutReason.hidden = true;
  shortcutBtn.setAttribute('aria-describedby', shortcutReason.id);
  // Plain text, not a live region: the Announcer owns the single aria-live region and announces a jump once.
  // render() rewrites it only when the text changes (measured text, or the stale message once ticks move).
  const shortcutStatus = el('p', { id: 'viewer-shared-status' });
  shortcutStatus.hidden = true;
  let measured: MeasuredShared | null = null;
  function syncSharedStatus(): void {
    const slots = cmp && cmp.slots.length === 2 ? cmp.slots : null;
    let t = '';
    if (measured && slots) {
      const [x, y] = [slots[0].viewer.tick, slots[1].viewer.tick];
      if (x === measured.ticks[0] && y === measured.ticks[1]) t = measured.text;
      else if (cmp!.playing) t = STALE_PLAYING_TEXT; // constant while playing, so no per-tick DOM writes
      else t = staleSharedText(x, y);
    }
    if (shortcutStatus.textContent !== t) shortcutStatus.textContent = t;
    const hide = t === '';
    if (shortcutStatus.hidden !== hide) shortcutStatus.hidden = hide;
  }

  const playAgainBtn = button(opts.playLabel ?? 'Play again', () => opts.onPlayAgain());
  const leaveBtn = opts.leave ? button(opts.leave.label, () => opts.leave!.onLeave()) : null;
  if (leaveBtn) leaveBtn.id = 'viewer-leave';
  const exportBtn = button('Export run as JSON', () => {
    const r = exportRecording(rec);
    notice.textContent = r.ok ? `Exported ${r.value.filename}.` : r.error.message;
  });
  const notice = el('p', { id: 'viewer-notice' });

  // Import (Req 7.3 to 7.6). The button carries the label; the native file input is hidden and not a tab stop.
  const importBtn = button('Import a recording (JSON)', () => importInput.click());
  importBtn.id = 'viewer-import';
  const importInput = el('input', { id: 'viewer-import-file' });
  importInput.type = 'file';
  importInput.accept = 'application/json,.json';
  importInput.hidden = true;
  importInput.tabIndex = -1;
  importInput.setAttribute('aria-hidden', 'true');
  // Plain text, not a live region: the Announcer announces each outcome once.
  const importStatus = el('p', { id: 'viewer-import-status' });
  const importNote = el('p', {
    id: 'viewer-import-note',
    textContent: 'Importing a recording is not consent to use it in a public demo.',
  });
  const importStore = opts.store ?? RecordingStore.browser();

  const unavailable = el('p', { id: 'viewer-unavailable' });
  unavailable.setAttribute('role', 'alert');
  unavailable.hidden = true;

  const meta = el('p', { id: 'viewer-meta' });
  // Plain text outside the canvases. Hidden when the recording has no ending event, so it claims nothing.
  const endingLine = el('p', { id: 'viewer-ending' });
  endingLine.hidden = true;
  const selfPlayNote = el('p', {
    id: 'viewer-self-play-note',
    textContent:
      'Unverified self-play is not a consented playtest and is excluded from playtest counts.',
  });

  const planCanvas = el('canvas', { id: 'viewer-plan' });
  planCanvas.setAttribute('role', 'img');
  planCanvas.setAttribute('aria-label', 'Overhead plan of the room with the run path and the ghost');
  const planNote = el('p', { id: 'viewer-plan-note' });
  // Legend as HTML text, outside the canvas, so the encodings are readable without colour.
  const legend = el('ul', { id: 'viewer-legend' });
  legend.hidden = true;
  // Movement reading for the selected ghost, from consecutive saved positions (cached per recording).
  const movementLine = el('p', { id: 'viewer-movement' });
  const movementBtn = button('', () => {
    const m = movementOf(rec);
    if (m.firstTick !== null) deliberate(seek(pause(vs), m.firstTick));
  });
  movementBtn.id = 'viewer-movement-jump';
  movementBtn.setAttribute('aria-describedby', movementLine.id);
  const movementRow = el('div', { id: 'viewer-movement-row' }, [movementLine, movementBtn]);
  // Recordings are not changed after loading, so their availability (a full gap scan) is computed once each.
  const availabilityCache = new WeakMap<Recording, ReturnType<typeof checkAvailability>>();
  const availabilityOf = (r: Recording): ReturnType<typeof checkAvailability> => {
    let a = availabilityCache.get(r);
    if (!a) availabilityCache.set(r, (a = checkAvailability(r)));
    return a;
  };
  const movementCache = new WeakMap<Recording, MovementSummary>();
  const movementOf = (r: Recording): MovementSummary => {
    let m = movementCache.get(r);
    if (!m) movementCache.set(r, (m = movementSummary(r)));
    return m;
  };

  const originalCanvas = el('canvas', { id: 'viewer-original' });
  originalCanvas.setAttribute('role', 'img');
  originalCanvas.setAttribute('aria-label', 'Original view: what the game drew at the selected tick');
  const buildLine = el('p', { id: 'viewer-build' });
  // Focusable so it can be read on demand, also during playback. Not a live region.
  const inspector = el('div', { id: 'viewer-inspector' });
  inspector.tabIndex = 0;
  inspector.setAttribute('role', 'group');
  inspector.setAttribute('aria-label', 'Inspect: selected tick, door state, key drawing state and collection');

  const controlsEl = el('div', { id: 'viewer-controls' });
  const backBtn = button('Step back', () => deliberate(stepBack(pause(vs))));
  const fwdBtn = button('Step forward', () => deliberate(stepForward(pause(vs))));
  const playBtn = button('Play', () => {
    if (cmp) {
      toggleComparisonPlay();
      return;
    }
    if (vs.playing) {
      update(pause(vs));
      announceState('paused');
    } else {
      update(play(vs.tick >= vs.finalTick ? seek(vs, 0) : vs));
      announceState('playing');
    }
  });

  // Typed tick: a form so Enter submits.
  const tickForm = el('form', { id: 'viewer-tick-form' });
  tickForm.noValidate = true;
  const tickInput = el('input', { id: 'viewer-tick-input' });
  tickInput.type = 'text';
  tickInput.inputMode = 'numeric';
  tickInput.autocomplete = 'off';
  const tickInputLabel = el('label', { textContent: 'Go to tick ' });
  tickInputLabel.htmlFor = 'viewer-tick-input';
  const goBtn = el('button', { textContent: 'Go' });
  goBtn.type = 'submit';
  tickForm.append(tickInputLabel, tickInput, goBtn);
  tickForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = tickInput.value.trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    const next = seek(pause(vs), n);
    if (next.error) {
      // Keep the tick and the typed value; only show the range error.
      setViewer({ ...vs, error: next.error });
      tickInput.setAttribute('aria-invalid', 'true');
      render();
      return;
    }
    tickInput.removeAttribute('aria-invalid');
    deliberate(next);
  });
  tickInput.addEventListener('input', () => {
    tickInput.removeAttribute('aria-invalid');
  });
  const range = el('input');
  range.type = 'range';
  range.id = 'viewer-tick';
  range.min = '0';
  range.step = '1';
  const rangeLabel = el('label', { textContent: 'Tick ' });
  rangeLabel.htmlFor = 'viewer-tick';
  rangeLabel.append(range);
  // Dragging updates the view silently. Only the commit (change) announces.
  let pausedByDrag = false;
  range.addEventListener('input', () => {
    if (isPlaying()) pausedByDrag = true;
    update(seek(pause(vs), Number(range.value)));
  });
  range.addEventListener('change', () => {
    const wasPlaying = pausedByDrag;
    pausedByDrag = false;
    announceSeek(wasPlaying);
  });
  // Playback position right under the scrubber. Plain text, not a live region and not focusable; the range carries
  // the same position as its aria-valuetext.
  const positionEl = el('p', { id: 'viewer-position' });
  // Chrome 158 and Edge 157 expose the native range's value as the bare tick and drop aria-valuetext; describing
  // the range by the visible readout puts the tick and time in its accessible description (value unchanged).
  range.setAttribute('aria-describedby', positionEl.id);
  controlsEl.append(backBtn, playBtn, fwdBtn, rangeLabel, positionEl, tickForm);
  const errorEl = el('p', { id: 'viewer-error' });
  errorEl.setAttribute('role', 'alert');

  const timelineEl = el('div', { id: 'viewer-timeline' });

  // Titled regions. DOM order is the visual order and the keyboard order.
  const region = (id: string, title: string, children: Node[]): HTMLElement => {
    const h = el('h3', { id: `${id}-title`, textContent: title });
    const s = el('section', { id, className: 'region' }, [h, ...children]);
    s.setAttribute('aria-labelledby', h.id);
    return s;
  };
  // Opening path, in DOM and visual order: identity (run and origin, ending), then the original frame with its
  // scrub, play and step controls, then comparisons. Files, full metadata and markers come after the views.
  const openNoticeEl = opts.openNotice ? el('p', { id: 'viewer-open-notice', textContent: opts.openNotice }) : null;
  const header = el('header', { id: 'viewer-header' }, [
    heading,
    ...(leaveBtn ? [leaveBtn] : []),
    selectLabel,
    ...(openNoticeEl ? [openNoticeEl] : []),
    endingLine,
    unavailable,
  ]);
  const compareRow = el('div', { id: 'viewer-compare-row' }, [
    compareBtn,
    examplesBtn,
    returnBtn,
    examplesBanner,
    secondLabel,
    backToSingleBtn,
    compareNote,
    shortcutBtn,
    shortcutReason,
    shortcutStatus,
  ]);
  compareRow.setAttribute('role', 'group');
  compareRow.setAttribute('aria-label', 'Compare');
  const filesList = el('div', { id: 'viewer-files' }, [
    playAgainBtn,
    exportBtn,
    importBtn,
    importInput,
    importStatus,
    importNote,
    notice,
    meta,
  ]);
  // Short plain-text hints (not live regions) tied to their buttons; accessible names stay unchanged.
  const exportHint = el('p', {
    id: 'viewer-export-hint',
    textContent: "Downloads the selected replay's recording as a JSON file.",
  });
  const importHint = el('p', {
    id: 'viewer-import-hint',
    textContent: 'Adds a recording to this browser only. Your current replay stays open.',
  });
  exportBtn.after(exportHint);
  importBtn.after(importHint);
  exportBtn.setAttribute('aria-describedby', exportHint.id);
  importBtn.setAttribute('aria-describedby', `${importHint.id} ${importNote.id}`);
  // The scrub, play and step controls sit directly under the frame they change (one set of real controls).
  const originalRegion = region('viewer-region-original', 'Original view', [originalCanvas, controlsEl, errorEl, buildLine]);
  const planRegion = region('viewer-region-plan', 'Overhead ghost trail', [planCanvas, planNote, movementRow, legend]);
  // Markers (door and key drawing change chips) after the views.
  const timelineRegion = region('viewer-region-timeline', 'Timeline', [timelineEl]);
  const inspectorRegion = region('viewer-region-inspector', 'Inspector', [inspector, selfPlayNote]);
  const filesRegion = region('viewer-region-files', 'Files and run details', [filesList]);
  // Beside the frame on a laptop, under its controls on a phone: comparisons first, then the plan.
  const sideColumn = el('div', { id: 'viewer-side' }, [compareRow, planRegion]);

  // Scripted-example pair: both original views side by side. Presentation only. Each frame is drawn from its own
  // recording with the same renderer, camera and viewport as the Original view; nothing here is a second model.
  const pairCanvases: HTMLCanvasElement[] = [];
  const pairCaptions: HTMLElement[] = [];
  const pairFigures = [0, 1].map((i) => {
    const canvas = el('canvas', { id: `viewer-pair-canvas-${i}` });
    canvas.setAttribute('role', 'img');
    const caption = el('figcaption', { id: `viewer-pair-caption-${i}`, className: 'pair-caption' });
    pairCanvases.push(canvas);
    pairCaptions.push(caption);
    return el('figure', { id: `viewer-pair-figure-${i}`, className: 'pair-figure' }, [canvas, caption]);
  });
  const pairStatus = el('p', { id: 'viewer-pair-status' });
  const pairRegion = region('viewer-region-pair', 'Original views at the shared position', [
    pairStatus,
    el('div', { id: 'viewer-pair-grid' }, pairFigures),
  ]);
  pairRegion.hidden = true;
  // After the comparison evidence: save both original views as one local PNG. Only at an exact shared match.
  const pairSaveBtn = button('Save comparison image', () => void savePairImage());
  pairSaveBtn.id = 'viewer-pair-save';
  pairSaveBtn.hidden = true;
  const pairSaveHint = el('p', {
    id: 'viewer-pair-save-hint',
    textContent: 'Downloads a PNG of both frames with their recorded states to this device.',
  });
  pairSaveBtn.setAttribute('aria-describedby', pairSaveHint.id);
  // Plain text, not a live region.
  const pairSaveStatus = el('p', { id: 'viewer-pair-save-status' });
  const pairSaveRow = el('div', { id: 'viewer-pair-save-row' }, [pairSaveBtn, pairSaveHint, pairSaveStatus]);
  pairSaveRow.hidden = true;
  pairRegion.querySelector('#viewer-pair-grid')!.after(pairSaveRow);
  // Focus target on entering the examples: the heading, reachable by script only (tabindex -1, not a tab stop).
  const pairTitle = pairRegion.querySelector<HTMLElement>('h3')!;
  pairTitle.tabIndex = -1;
  // The control that opened the examples, focused again when they close.
  let examplesOpener: HTMLElement | null = null;
  /** Ordinary comparison: true after Jump to shared location found an exact match, until the designer hides it. */
  let pairPinned = false;
  /** The two compared recordings replay identical saved frames and events in the same replay context. */
  let pairSameData = false;
  // The same sentence as the PNG line (SAME_DATA_TEXT in comparisonImage.ts).
  const pairSameNote = el('p', { id: 'viewer-pair-same', textContent: SAME_DATA_TEXT });
  pairSameNote.hidden = true;
  pairStatus.after(pairSameNote);
  const pairCloseBtn = button('Back to comparison controls', () => {
    pairPinned = false;
    render();
    shortcutBtn.focus();
  });
  pairCloseBtn.id = 'viewer-pair-close';
  pairCloseBtn.hidden = true;

  // Key-covered shortcut for the selected recording, and its compact before/after view (one recording, two
  // adjacent saved frames). Kept visually distinct from the shared-position pair, which spans two recordings.
  const transitionBtn = button('', () => openTransition());
  transitionBtn.id = 'viewer-transition-open';
  const transitionNote = el('p', { id: 'viewer-transition-note' });
  const transitionBar = el('div', { id: 'viewer-transition-bar' }, [transitionBtn, transitionNote]);
  const transitionBack = button('Back to the replay', () => closeTransition(true));
  transitionBack.id = 'viewer-transition-back';
  const transitionMeta = el('p', { id: 'viewer-transition-meta' });
  const transitionCanvases: HTMLCanvasElement[] = [];
  const transitionCaptions: HTMLElement[] = [];
  const transitionFigures = [0, 1].map((i) => {
    const canvas = el('canvas', { id: `viewer-transition-canvas-${i}` });
    canvas.setAttribute('role', 'img');
    const caption = el('figcaption', { id: `viewer-transition-caption-${i}`, className: 'transition-caption' });
    transitionCanvases.push(canvas);
    transitionCaptions.push(caption);
    return el('figure', { className: 'transition-figure' }, [canvas, caption]);
  });
  const transitionCaveat = el('p', {
    id: 'viewer-transition-caveat',
    textContent: 'Recorded key drawing states for each saved frame. They describe what the game drew, not what the player noticed.',
  });
  const transitionRegion = region('viewer-region-transition', 'Key became covered', [
    transitionBack,
    transitionMeta,
    el('div', { id: 'viewer-transition-grid' }, transitionFigures),
    transitionCaveat,
  ]);
  transitionRegion.hidden = true;
  const transitionTitle = transitionRegion.querySelector<HTMLElement>('h3')!;
  transitionTitle.tabIndex = -1;
  /** Open before/after view; null when closed. The replay state itself is left untouched while it is open. */
  let transition: { opener: HTMLElement } | null = null;
  const coveredCache = new WeakMap<Recording, KeyCoveredTransition | null>();
  const coveredOf = (r: Recording): KeyCoveredTransition | null => {
    if (!coveredCache.has(r)) coveredCache.set(r, firstKeyCoveredTransition(r));
    return coveredCache.get(r)!;
  };

  // Image row: the ghost switch sits directly above the Original view and the plan.
  const imageRow = el('div', { id: 'viewer-image-row' }, [ghostSet, originalRegion, sideColumn]);
  legend.before(transitionBar); // single-run place: with the plan's movement reading
  // The pair is before the header: it is hidden except in the scripted examples, where the frames come first.
  root.append(transitionRegion, pairRegion, header, imageRow, timelineRegion, inspectorRegion, filesRegion, announcer.region);
  container.replaceChildren(root);

  /** True while the two bundled scripted examples are open as a comparison. */
  function inExamplePair(): boolean {
    return (
      examples !== null &&
      cmp !== null &&
      cmp.slots.length === 2 &&
      cmp.slots[0].recording.runId === EXAMPLE_IDS[0] &&
      cmp.slots[1].recording.runId === EXAMPLE_IDS[1]
    );
  }

  /** Shortcut text and place for the selected recording: beside the paired captions, or above the Original view. */
  function syncTransitionUi(): void {
    if (!pairRegion.hidden) {
      if (transitionBar.parentElement !== pairRegion) pairRegion.append(transitionBar);
    } else if (transitionBar.nextElementSibling !== legend) {
      legend.before(transitionBar);
    }
    const usable = availabilityOf(rec).available && roomRevisions[rec.roomRevision] !== undefined;
    const tr = usable ? coveredOf(rec) : null;
    const who = cmp ? `${ghostLabel(cmp.selected)}, ` : '';
    if (tr) {
      setText(transitionBtn, `Inspect when the key became covered (${who}ticks ${tr.before} to ${tr.after})`);
      setText(transitionNote, '');
    } else {
      setText(
        transitionNote,
        usable
          ? `${cmp ? `${ghostLabel(cmp.selected)}: ` : ''}I found no frame pair where the drawn key becomes fully covered. Try another run.`
          : '',
      );
    }
    if (transitionBtn.hidden === !!tr) transitionBtn.hidden = !tr;
    const noteHidden = transitionNote.textContent === '';
    if (transitionNote.hidden !== noteHidden) transitionNote.hidden = noteHidden;
    const barHidden = transitionBtn.hidden && noteHidden;
    if (transitionBar.hidden !== barHidden) transitionBar.hidden = barHidden;
  }

  /** Open the before/after view for the selected recording. Pauses playback; ticks and ghost stay as they are. */
  function openTransition(): void {
    const tr = coveredOf(rec);
    const room: RoomRevision | undefined = roomRevisions[rec.roomRevision];
    if (!tr || !room || !availabilityOf(rec).available || transition) return;
    let states: PresentationState[];
    try {
      states = [stateAt(rec, tr.before), stateAt(rec, tr.after)];
    } catch {
      return;
    }
    if (isPlaying()) {
      if (cmp) {
        cmp = pauseBoth(cmp);
        vs = cmp.slots[cmp.selected].viewer;
      } else vs = pause(vs);
      stopTimer();
    }
    const who = cmp ? `${ghostLabel(cmp.selected)}, ` : '';
    transitionTitle.textContent = `Key became covered: ${who}ticks ${tr.before} to ${tr.after}`;
    transitionMeta.textContent = `One recording, two adjacent saved frames. ${runEntryText(rec)}. Build: ${rec.buildId || 'unknown'}. Room revision: ${rec.roomRevision}.`;
    states.forEach((ps, i) => {
      const c = transitionCanvases[i];
      c.width = rec.viewport.width;
      c.height = rec.viewport.height;
      const ctx = ctxOf(c);
      if (ctx) drawFrame(ctx, ps, room, resolvePresentationVersion(rec));
      const when = i === 0 ? 'Before' : 'After';
      const text = `${when}: tick ${ps.tick}, key ${ps.keyDrawingState}, door ${doorText(ps, room)}`;
      transitionCaptions[i].textContent = text;
      c.setAttribute('aria-label', `Original view at tick ${ps.tick} (${when.toLowerCase()}): what the game drew`);
    });
    transition = { opener: transitionBtn };
    for (const part of [header, pairRegion, imageRow, timelineRegion, inspectorRegion, filesRegion]) part.hidden = true;
    transitionRegion.hidden = false;
    transitionTitle.focus();
    announcer.announceText(
      `Key became covered in ${who}${rec.runLabel}: tick ${tr.before} key ${tr.beforeState}, tick ${tr.after} key fully covered.`,
    );
  }

  /** Back to the replay exactly as it was left (view, ghost, ticks), with focus on the shortcut. */
  function closeTransition(restoreFocus: boolean): void {
    if (!transition) return;
    const { opener } = transition;
    transition = null;
    transitionRegion.hidden = true;
    for (const part of [header, imageRow, timelineRegion, inspectorRegion, filesRegion]) part.hidden = false;
    render(); // also decides whether the pair shows again
    if (!restoreFocus) return;
    (opener.isConnected && !opener.hidden ? opener : select).focus();
    announcer.announceText(`Back to the replay. ${cmp ? ghostTicksText() : `Tick ${vs.tick}`}.`);
  }

  /**
   * The pair shows for the scripted examples, or for any two-run comparison after Jump to shared location found an
   * exact match (pairPinned). The compact examples layout and the scripted banner stay confined to real examples.
   */
  function pairVisible(): boolean {
    if (transition || !cmp || cmp.slots.length !== 2) return false;
    return inExamplePair() || (pairPinned && pair !== null && pair.found);
  }

  /** Draw both original views, each at its own ghost's tick, with short captions. */
  function renderPair(): void {
    const show = pairVisible();
    const compact = show && inExamplePair();
    if (root.classList.contains('examples-mode') !== compact) root.classList.toggle('examples-mode', compact);
    if (pairRegion.hidden === show) pairRegion.hidden = !show;
    // Ordinary runs: a way back to the comparison controls. Real examples keep their own Return.
    const closeHidden = !show || inExamplePair();
    if (pairCloseBtn.hidden !== closeHidden) pairCloseBtn.hidden = closeHidden;
    if (!closeHidden && pairCloseBtn.previousElementSibling !== pairTitle) pairTitle.after(pairCloseBtn);
    if (!show || !cmp) return;
    let atShared = false;
    cmp.slots.forEach((s, i) => {
      const r = s.recording;
      const room: RoomRevision | undefined = roomRevisions[r.roomRevision];
      const canvas = pairCanvases[i];
      const caption = pairCaptions[i];
      let ps: PresentationState | null = null;
      try {
        ps = room ? stateAt(r, s.viewer.tick) : null;
      } catch {
        ps = null;
      }
      const name = el('strong', { className: 'pair-ghost', textContent: ghostLabel(i) });
      // The recording's own label and origin (human data keeps "unverified self-play"), then build and revision.
      const who = ` \u00b7 ${r.runLabel} \u00b7 ${ORIGIN_TEXT[r.origin] ?? String(r.origin)}`;
      const source = el('span', {
        className: 'pair-source',
        textContent: `Recording build ${r.buildId || 'unknown'} \u00b7 room revision ${r.roomRevision || 'unknown'}`,
      });
      pairFigures[i].classList.toggle('is-selected', cmp!.selected === i);
      if (!room || !ps) {
        canvas.hidden = true;
        caption.replaceChildren(name, `${who} \u00b7 tick ${s.viewer.tick} \u00b7 I can’t draw this view. Try another tick.`, source);
        return;
      }
      canvas.hidden = false;
      // Same size as the recording's viewport, so the camera maps one to one. CSS scales it down.
      if (canvas.width !== r.viewport.width) canvas.width = r.viewport.width;
      if (canvas.height !== r.viewport.height) canvas.height = r.viewport.height;
      const ctx = ctxOf(canvas);
      if (ctx) drawFrame(ctx, ps, room, resolvePresentationVersion(r));
      const key = ps.keyCollected ? 'key collected' : `key ${ps.keyDrawingState ?? 'unknown'}`;
      const facts = `${who} \u00b7 tick ${ps.tick} \u00b7 door ${doorText(ps, room)} \u00b7 ${key}`;
      const selected = cmp!.selected === i ? ' \u00b7 selected for inspection' : '';
      const same = pairSameData
        ? [el('span', { className: 'pair-same', textContent: `Same recorded data as ${ghostLabel(1 - i)}.` })]
        : [];
      caption.replaceChildren(name, `${facts}${selected}`, source, ...same);
      canvas.setAttribute('aria-label', `Original view of ${ghostLabel(i)} (${r.runLabel}) at tick ${ps.tick}: what the game drew`);
    });
    if (pairSameNote.hidden === pairSameData) pairSameNote.hidden = !pairSameData;
    if (pair && pair.found) {
      const loc = pair.location;
      atShared = cmp.slots[0].viewer.tick === loc.tickA && cmp.slots[1].viewer.tick === loc.tickB;
      setText(
        pairStatus,
        atShared
          ? `Same world position (x ${loc.position.x}, y ${loc.position.y}), shown at each ghost's own tick.`
          : `These frames have drifted off the shared spot (x ${loc.position.x}, y ${loc.position.y} is at ticks ${loc.tickA} and ${loc.tickB}). Use Jump to shared location to return.`,
      );
    } else {
      setText(
        pairStatus,
        `${pair ? pair.reason : 'I found no shared position'}. Inspect each ghost at its own tick and position.`,
      );
    }
    pairStatus.classList.toggle('is-warning', !atShared);
    // No save action for a missing or stale match.
    const canSave = atShared && pair !== null && pair.found;
    if (pairSaveRow.hidden === canSave) {
      pairSaveRow.hidden = !canSave;
      pairSaveBtn.hidden = !canSave;
      if (!canSave) setText(pairSaveStatus, '');
    }
  }

  /** The two sides at the exact shared match, or null when the match is missing or stale. */
  function pairSidesAtMatch(): { sides: ComparisonSide[]; position: { x: number; y: number } } | null {
    if (!cmp || cmp.slots.length !== 2 || !pair || !pair.found) return null;
    const loc = pair.location;
    const ticks = [loc.tickA, loc.tickB];
    if (cmp.slots.some((s, i) => s.viewer.tick !== ticks[i])) return null;
    const sides: ComparisonSide[] = [];
    for (let i = 0; i < 2; i++) {
      const r = cmp.slots[i].recording;
      const room: RoomRevision | undefined = roomRevisions[r.roomRevision];
      if (!room || !availabilityOf(r).available) return null;
      let ps: PresentationState;
      try {
        ps = stateAt(r, ticks[i]);
      } catch {
        return null;
      }
      sides.push({ ghost: ghostLabel(i), recording: r, state: ps, room, originText: ORIGIN_TEXT[r.origin] ?? String(r.origin), doorText: doorText(ps, room) });
    }
    return { sides, position: loc.position };
  }

  async function savePairImage(): Promise<void> {
    const at = pairSidesAtMatch();
    if (!at) return;
    const r = await saveComparisonImage(at.sides, at.position, pairSameData);
    if (!r.ok) {
      setText(pairSaveStatus, r.message);
      return;
    }
    // Private viewer only: say what was left out of the file and how to match its references to these runs.
    const notes = at.sides
      .map((s) => ({ s, id: exportIdentity(s.recording) }))
      .filter(({ id }) => id.omitted)
      .map(({ s, id }) => `${s.ghost} (${s.recording.runLabel}) appears as ${id.fileRef === s.recording.runId ? 'its run ID' : id.fileRef}`);
    setText(
      pairSaveStatus,
      `Saved ${r.filename} to this device.${notes.length ? ` Custom labels, IDs or builds were left out of the image. ${notes.join('; ')}.` : ''}`,
    );
  }

  // ---- playback ----
  let timer: PlaybackTimer | null = null;
  const stopTimer = (): void => {
    timer?.stop();
    timer = null;
  };
  const syncTimer = (): void => {
    if (isPlaying() && !timer) {
      timer = createPlaybackTimer(
        (cmp ? cmp.slots[0].recording : rec).tickRate,
        () => {
          if (cmp) return tickComparison();
          // Per-tick work only redraws. It never touches the live region.
          vs = advance(vs);
          render();
          if (!vs.playing) {
            stopTimer();
            announceState('reached end');
          }
          return vs.playing;
        },
        opts.scheduler,
      );
      timer.start();
    } else if (!isPlaying()) {
      stopTimer();
    }
  };

  /** Store a viewer state for the selected ghost without changing lockstep playback. */
  function setViewer(next: ViewerState): void {
    vs = next;
    if (!cmp) return;
    const sel = cmp.selected;
    cmp = {
      ...cmp,
      slots: cmp.slots.map((s, i) =>
        i === sel ? { ...s, viewer: next, ended: s.ended && next.tick >= next.finalTick } : s,
      ),
    };
  }

  function update(next: ViewerState): void {
    if (cmp) {
      // Seek and step act on the selected ghost only. Anything that is not playing pauses both.
      setViewer(next);
      cmp = next.playing ? playBoth(cmp!) : pauseBoth(cmp!);
      vs = cmp.slots[cmp.selected].viewer;
    } else {
      vs = next;
    }
    render();
    syncTimer();
  }

  // ---- comparison ----

  const ghostName = (i: number): string => {
    const r = cmp!.slots[i].recording;
    return `${ghostLabel(i)}: ${runEntryText(r)}`;
  };

  function ghostTicksText(): string {
    return cmp!.slots.map((s, i) => `${ghostLabel(i)} at tick ${s.viewer.tick}`).join('. ');
  }

  /** One lockstep timer firing. Redraws only; announces just when a ghost first ends and at the end. */
  function tickComparison(): boolean {
    const before = cmp!.slots.map((s) => s.ended);
    cmp = advanceBoth(cmp!);
    vs = cmp.slots[cmp.selected].viewer;
    render();
    if (!cmp.playing) {
      stopTimer();
      announceState('reached end');
    } else {
      cmp.slots.forEach((s, i) => {
        if (s.ended && !before[i]) {
          announcer.announceText(`${ghostLabel(i)} ended at tick ${s.viewer.tick}. The other ghost keeps playing.`);
        }
      });
    }
    return cmp.playing;
  }

  function toggleComparisonPlay(): void {
    if (cmp!.playing) {
      cmp = pauseBoth(cmp!);
      vs = cmp.slots[cmp.selected].viewer;
      render();
      syncTimer();
      announceState('paused');
      return;
    }
    let c = cmp!;
    if (c.slots.every((s) => s.viewer.tick >= s.viewer.finalTick)) {
      c = {
        ...c,
        slots: c.slots.map((s) => ({ ...s, ended: false, viewer: { ...s.viewer, tick: 0, error: null } })),
      };
    }
    cmp = playBoth(c);
    vs = cmp.slots[cmp.selected].viewer;
    render();
    syncTimer();
    announceState('playing');
  }

  /** The recording the second-run choice compares against: Ghost 1. */
  const baseRecording = (): Recording => (cmp ? cmp.slots[0].recording : rec);

  function populateSecond(): void {
    const base = baseRecording();
    const placeholder = el('option', { textContent: 'Choose a run to compare' });
    placeholder.value = '';
    const options = runs
      .filter((r) => r.runId !== base.runId)
      .map((r) => {
        const c = compatibility(base, r);
        const o = el('option', {
          textContent: c.ok ? runEntryText(r) : `${runEntryText(r)} (${c.message})`,
        });
        o.value = r.runId;
        o.disabled = !c.ok;
        return o;
      });
    secondSelect.replaceChildren(placeholder, ...options);
    secondSelect.value = cmp?.slots[1] ? cmp.slots[1].recording.runId : '';
  }

  function openCompareChoice(): void {
    if (compareBtn.disabled) return;
    populateSecond();
    secondLabel.hidden = false;
    secondSelect.focus();
  }

  /** Show or hide the comparison controls and refresh the ghost radio text. */
  function syncCompareUi(): void {
    const on = cmp !== null && cmp.slots.length === 2;
    backToSingleBtn.hidden = !on;
    ghostSet.hidden = !on;
    shortcutBtn.hidden = !on;
    const pairFound = on && pair !== null && pair.found;
    shortcutBtn.disabled = !pairFound;
    shortcutBtn.setAttribute('aria-disabled', String(!pairFound));
    shortcutReason.hidden = !on || pairFound;
    shortcutReason.textContent = on && pair && !pair.found ? `${pair.reason}. Inspect each ghost in turn.` : '';
    syncSharedStatus();
    if (!on) {
      secondLabel.hidden = true;
      return;
    }
    secondLabel.hidden = false;
    cmp!.slots.forEach((s, i) => {
      const r = s.recording;
      const detail = el('span', {
        className: 'ghost-detail',
        textContent: `${r.runLabel}, ${ORIGIN_TEXT[r.origin] ?? String(r.origin)}, ticks 0-${s.viewer.finalTick}${s.ended ? ' (ended)' : ''}${pairSameData ? `, same recorded data as ${ghostLabel(1 - i)}` : ''}`,
      });
      ghostTexts[i].replaceChildren(el('strong', { className: 'ghost-name', textContent: ghostLabel(i) }), ' ', detail);
      ghostRadios[i].checked = cmp!.selected === i;
    });
  }

  /** Finder result for the open pair, measured from the saved data when the comparison opens. */
  let pair: SharedLocationResult | null = null;

  function startComparison(base: Recording, second: Recording, announce = true): void {
    stopTimer();
    pair = findSharedLocationDetailed(base, second);
    // Once per pair selection (not per frame): do both replay exactly the same saved data?
    pairSameData = sameReplayData(base, second);
    pairPinned = false;
    measured = null;
    cmp = createComparison(base, second);
    rec = base;
    vs = cmp.slots[0].viewer;
    renderTimeline();
    tickInput.value = '';
    tickInput.removeAttribute('aria-invalid');
    notice.textContent = '';
    message = '';
    populateSecond();
    syncCompareUi();
    render();
    if (announce) {
      announcer.announceText(
        `Comparison open. ${ghostName(0)}. ${ghostName(1)}. ${ghostLabel(0)} selected. Paused.`,
      );
    }
  }

  // ---- scripted examples (Requirement 16) ----

  /** Return state, saved once when the examples open and cleared by "Return to my run". */
  let examples: ReturnState | null = null;
  /** Judge entrance: Return leaves the viewer instead of restoring a run. */
  const exitInstead = opts.openExamples ? opts.examplesExit ?? null : null;

  const exampleFixtures = (): [Recording, Recording] | null => {
    const a = bundledFixtures.find((r) => r.runId === EXAMPLE_IDS[0]);
    const b = bundledFixtures.find((r) => r.runId === EXAMPLE_IDS[1]);
    if (!a || !b) return null;
    if (!checkAvailability(a).available || !checkAvailability(b).available) return null;
    if (!roomRevisions[a.roomRevision] || !roomRevisions[b.roomRevision]) return null;
    return compatibility(a, b).ok ? [a, b] : null;
  };
  const fixturesOk = exampleFixtures() !== null;
  examplesBtn.disabled = !fixturesOk;
  examplesBtn.setAttribute('aria-disabled', String(!fixturesOk));

  function syncExamplesUi(): void {
    returnBtn.hidden = examples === null;
    // In example mode the main select is not a ghost chooser: it keeps its value for Return and is disabled.
    const inExamples = examples !== null;
    // Judge entrance: there is no own run, so the label does not promise one.
    const examplesLabel = exitInstead ? RUN_LABEL_JUDGE : RUN_LABEL_EXAMPLES;
    setText(selectLabelText, inExamples ? examplesLabel : RUN_LABEL_NORMAL);
    select.disabled = inExamples;
    select.setAttribute('aria-disabled', String(inExamples));
    if (inExamples) select.setAttribute('aria-label', examplesLabel);
    else select.removeAttribute('aria-label');
    examplesBanner.hidden = !inExamplePair();
    // Short path out: while the pair shows, Return is the first control after the pair heading.
    // Moved only when the place changes, so a focused Return keeps focus during redraws.
    if (inExamplePair()) {
      if (pairTitle.nextElementSibling !== returnBtn) pairTitle.after(returnBtn);
    } else if (examplesBtn.nextElementSibling !== returnBtn) {
      examplesBtn.after(returnBtn);
    }
  }

  function openExamples(opener: HTMLElement | null = examplesBtn, atOpen = false): void {
    const fx = exampleFixtures();
    if (!fx) return;
    // When the viewer itself opens on the examples, its live region was inserted in this same task. Assistive
    // technology may ignore a change made as a region is inserted, so the one announcement waits briefly.
    const say = (text: string): void => {
      if (!atOpen) {
        announcer.announceText(text);
        return;
      }
      setTimeout(() => {
        if (root.isConnected) announcer.announceText(text);
      }, OPEN_ANNOUNCE_DELAY_MS);
    };
    if (!examples) {
      examplesOpener = opener;
      examples = {
        recording: cmp ? cmp.slots[0].recording : rec,
        selectValue: select.value,
        vs: { ...vs },
        cmp,
        pair,
        measured,
        pairPinned,
      };
      if (exitInstead) {
        returnBtn.textContent = exitInstead.label;
      } else {
        const text = returnDestinationText(examples);
        returnBtn.textContent = `Return to my ${text.kind}: ${text.names}`;
      }
    }
    const [a, b] = fx;
    startComparison(a, b, false);
    const found = pair;
    if (found && found.found) {
      const loc = found.location;
      const ticks = [loc.tickA, loc.tickB];
      cmp = pauseBoth({
        ...cmp!,
        slots: cmp!.slots.map((s, i) => {
          const v = seek(pause(s.viewer), ticks[i]);
          return { ...s, viewer: v, ended: s.ended && v.tick >= v.finalTick };
        }),
      });
      vs = cmp.slots[cmp.selected].viewer;
      const text = sharedLocationText(a, b, loc);
      measured = { ticks: [loc.tickA, loc.tickB], text };
      syncCompareUi();
      render();
      say(`Scripted examples open, paused. ${text}`);
    } else {
      const why = found && !found.found ? found.reason : 'I found no shared position';
      say(`Scripted examples open, paused. ${why}. Inspect each ghost in turn.`);
    }
    // Focus the paired-view heading (above the images), not the old trigger below them.
    if (!pairRegion.hidden) pairTitle.focus();
    else examplesBtn.focus();
  }

  /** Where Return goes: a single run, or the comparison that was open before the examples. */
  function returnDestinationText(saved: ReturnState): { kind: 'run' | 'comparison'; names: string } {
    if (saved.cmp && saved.cmp.slots.length === 2) {
      return { kind: 'comparison', names: `${saved.cmp.slots[0].recording.runLabel} and ${saved.cmp.slots[1].recording.runLabel}` };
    }
    return { kind: 'run', names: saved.recording.runLabel };
  }

  function returnToRun(): void {
    const saved = examples;
    if (!saved) return;
    if (exitInstead) {
      // Judge entrance: no own run to restore. The host closes the viewer and restores its focus.
      stopTimer();
      exitInstead.onExit();
      return;
    }
    const dest = returnDestinationText(saved);
    examples = null;
    stopTimer();
    select.value = saved.selectValue;
    cmp = saved.cmp;
    pair = saved.pair;
    measured = saved.measured;
    pairPinned = saved.pairPinned;
    pairSameData = cmp !== null && cmp.slots.length === 2 && sameReplayData(cmp.slots[0].recording, cmp.slots[1].recording);
    vs = { ...saved.vs };
    rec = cmp ? cmp.slots[cmp.selected].recording : saved.recording;
    renderTimeline();
    tickInput.value = '';
    tickInput.removeAttribute('aria-invalid');
    notice.textContent = '';
    message = '';
    if (cmp) populateSecond();
    syncCompareUi();
    render();
    syncTimer();
    announcer.announceText(`Returned to your ${dest.kind} ${dest.names}, tick ${vs.tick}.`);
    // Back to the control that opened the examples.
    const opener = examplesOpener;
    examplesOpener = null;
    (opener && opener.isConnected && !opener.hidden ? opener : examplesBtn.isConnected ? examplesBtn : select).focus();
  }

  function sharedLocationText(a: Recording, b: Recording, loc: SharedLocation): string {
    const ticks = [loc.tickA, loc.tickB];
    const part = (i: number, r: Recording, state: string): string =>
      `${ghostLabel(i)} at tick ${ticks[i]}, key ${state}, door ${doorText(stateAt(r, ticks[i]), roomRevisions[r.roomRevision])}`;
    return `Shared location (x ${loc.position.x}, y ${loc.position.y}): ${part(0, a, loc.stateA)}; ${part(1, b, loc.stateB)}.`;
  }

  function exitComparison(): void {
    if (!cmp) return;
    stopTimer();
    const first = cmp.slots[0];
    cmp = null;
    pair = null;
    measured = null;
    pairPinned = false;
    pairSameData = false;
    rec = first.recording;
    select.value = rec.runId;
    vs = { ...first.viewer, playing: false };
    renderTimeline();
    syncCompareUi();
    render();
    announcer.announceText(`Back to single run. ${runEntryText(rec)}.`);
    compareBtn.focus();
  }

  /** Move both ghosts to the measured pair, paused, and describe what was drawn there. */
  function jumpToSharedLocation(): void {
    if (!cmp || cmp.slots.length !== 2 || shortcutBtn.disabled) return;
    const a = cmp.slots[0].recording;
    const b = cmp.slots[1].recording;
    const found = findSharedLocationDetailed(a, b);
    pair = found;
    if (!found.found) {
      pairPinned = false;
      syncCompareUi();
      render();
      return;
    }
    const loc = found.location;
    const ticks = [loc.tickA, loc.tickB];
    cmp = pauseBoth({
      ...cmp,
      slots: cmp.slots.map((s, i) => {
        const v = seek(pause(s.viewer), ticks[i]);
        return { ...s, viewer: v, ended: s.ended && v.tick >= v.finalTick };
      }),
    });
    vs = cmp.slots[cmp.selected].viewer;
    const text = sharedLocationText(a, b, loc);
    measured = { ticks: [loc.tickA, loc.tickB], text };
    // An exact match: show both original views together, then move focus above them (same convention as the
    // examples). "Back to comparison controls" is the next tab stop.
    pairPinned = true;
    syncTimer();
    render();
    announcer.announceText(text);
    if (!pairRegion.hidden) pairTitle.focus();
  }

  function chooseGhost(i: number): void {
    if (!cmp) return;
    const next = selectGhost(cmp, i);
    if (next === cmp) return;
    cmp = next;
    rec = cmp.slots[i].recording;
    vs = cmp.slots[i].viewer;
    renderTimeline();
    tickInput.value = '';
    tickInput.removeAttribute('aria-invalid');
    notice.textContent = '';
    render();
    const s = summary();
    announcer.announceText(
      `${ghostLabel(i)} selected, ${rec.runLabel}, origin ${ORIGIN_TEXT[rec.origin] ?? String(rec.origin)}${s ? `. Tick ${s.tick}. Door ${s.door}. ${s.key}` : ''}.`,
    );
  }

  secondSelect.addEventListener('change', () => {
    const next = runs.find((r) => r.runId === secondSelect.value);
    if (!next) return;
    const base = baseRecording();
    if (!compatibility(base, next).ok) return;
    startComparison(base, next);
  });

  // The C shortcut. Ignored while typing and with ctrl, alt or meta held.
  const onKeydown = (e: KeyboardEvent): void => {
    if (e.key !== 'c' && e.key !== 'C') return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.repeat) return;
    if (!root.isConnected || container.hidden || transition) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.closest('input, select, textarea') || t.isContentEditable)) return;
    e.preventDefault();
    openCompareChoice();
  };
  document.addEventListener('keydown', onKeydown);

  /** Tick, door state and key fact for the current tick, or null when unavailable. */
  function summary(): { tick: number; door: string; key: string } | null {
    const room: RoomRevision | undefined = roomRevisions[rec.roomRevision];
    if (!room || !availabilityOf(rec).available) return null;
    try {
      const ps = stateAt(rec, vs.tick);
      const key = ps.keyCollected
        ? collectionText(rec, ps)
        : `Key drawing state: ${ps.keyDrawingState ?? 'unknown'}`;
      return { tick: ps.tick, door: doorText(ps, room), key };
    } catch {
      return null;
    }
  }

  /** A deliberate step or seek: update, then announce once. */
  function deliberate(next: ViewerState): void {
    update(next);
    announceSeek(false);
  }

  /** One announcement for a committed seek. `pausedPlayback` adds the pause that the drag caused. */
  function announceSeek(pausedPlayback: boolean): void {
    if (pausedPlayback) announceState('paused');
    else {
      const s = summary();
      if (!s) return;
      if (cmp) announcer.announceText(`${ghostLabel(cmp.selected)}. Tick ${s.tick}. Door ${s.door}. ${s.key}.`);
      else announcer.announce(s.tick, s.door, s.key);
    }
  }

  function announceState(state: 'playing' | 'paused' | 'reached end'): void {
    if (cmp) {
      const detail =
        state === 'reached end'
          ? cmp.slots.map((s, i) => `${ghostLabel(i)} ended at tick ${s.viewer.tick}`).join('. ') + '.'
          : `${ghostTicksText()}.`;
      announcer.announceState(state, detail);
      return;
    }
    const s = summary();
    announcer.announceState(state, s ? `Tick ${s.tick}. Door ${s.door}. ${s.key}.` : '');
  }

  /** Set text only when it changed, so a persistent alert is not re-announced every tick. */
  function setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text;
  }

  function render(): void {
    syncExamplesUi();
    syncSharedStatus();
    renderPair();
    syncTransitionUi();
    const avail = availabilityOf(rec);
    const room: RoomRevision | undefined = roomRevisions[rec.roomRevision];
    const usable = avail.available && room !== undefined;
    const shown = cmp ? `${ghostLabel(cmp.selected)} shown. ` : '';
    meta.textContent = `${shown}${runEntryText(rec)}. Run ID: ${rec.runId}. Room revision: ${rec.roomRevision || 'unknown'}. Build: ${rec.buildId || 'unknown'}.`;
    // In a comparison two builds can appear; say which one this is (the recording's, not the running app's).
    buildLine.textContent = `${cmp ? 'Recording build' : 'Build'}: ${rec.buildId || 'unknown'}. Room revision: ${rec.roomRevision || 'unknown'}.`;
    const hasEnding = endingKind(rec) !== 'unknown';
    setText(endingLine, hasEnding ? `Ending: ${endingText(rec)}` : '');
    if (endingLine.hidden === hasEnding) endingLine.hidden = !hasEnding;

    for (const b of [backBtn, fwdBtn]) b.disabled = !usable;
    playBtn.disabled = !usable;
    range.disabled = !usable;
    tickInput.disabled = !usable;
    goBtn.disabled = !usable;
    playBtn.textContent = isPlaying() ? 'Pause' : 'Play';
    exportBtn.disabled = false;
    updateComparisonTitles();
    if (!cmp) {
      // Comparison is not offered for a run this build cannot play back.
      compareBtn.disabled = !usable;
      compareBtn.setAttribute('aria-disabled', String(!usable));
      compareNote.hidden = usable;
      compareNote.textContent = usable
        ? ''
        : `I can’t compare this run (room revision "${rec.roomRevision}"). Pick a complete run from this build’s revisions: ${Object.keys(roomRevisions).join(', ')}.`;
    } else {
      compareNote.hidden = true;
    }

    if (!usable) {
      stopTimer();
      unavailable.hidden = false;
      setText(
        unavailable,
        avail.available
          ? `I can’t play this run here. Open it in a build with room revision "${rec.roomRevision}".`
          : avail.message,
      );
      planCanvas.hidden = true;
      originalCanvas.hidden = true;
      planNote.textContent = '';
      movementRow.hidden = true;
      setText(positionEl, '');
      range.removeAttribute('aria-valuetext');
      inspector.replaceChildren();
      setText(errorEl, '');
      return;
    }

    unavailable.hidden = true;
    unavailable.textContent = '';
    planCanvas.hidden = false;
    originalCanvas.hidden = false;
    range.max = String(vs.finalTick);
    range.value = String(vs.tick);
    // From the selected recording's own tick rate and final tick. Visible text follows every render, including
    // playback; the range's aria-valuetext is refreshed only when not playing, so playback stays quiet.
    const pos = playbackPosition(vs.tick, vs.finalTick, rec.tickRate);
    setText(positionEl, pos.text);
    if (!isPlaying() && range.getAttribute('aria-valuetext') !== pos.valueText) range.setAttribute('aria-valuetext', pos.valueText);

    // The Original_View uses the recording's viewport; the saved camera is in the state.
    originalCanvas.width = rec.viewport.width;
    originalCanvas.height = rec.viewport.height;
    planCanvas.width = room.world.width * PLAN_SCALE;
    planCanvas.height = room.world.height * PLAN_SCALE;
    planNote.textContent = cmp
      ? `Overhead plan of room revision ${room.id}: both full paths, each ghost at its own selected tick. Door and key on the plan follow ${ghostLabel(cmp.selected)}.`
      : `Overhead plan of room revision ${room.id}: full path from tick 0 to tick ${vs.finalTick}, ghost at tick ${vs.tick}.`;
    syncMovement();

    let ps: PresentationState | null = null;
    try {
      ps = stateAt(rec, vs.tick);
    } catch {
      ps = null;
    }
    const octx = ctxOf(originalCanvas);
    if (!ps) {
      octx?.clearRect(0, 0, originalCanvas.width, originalCanvas.height);
      setText(errorEl, `I can’t draw tick ${vs.tick}. Your run is still here. Try another tick.`);
      inspector.replaceChildren();
      return;
    }
    setText(errorEl, vs.error ?? message);
    if (octx) drawFrame(octx, ps, room, resolvePresentationVersion(rec));
    const pctx = ctxOf(planCanvas);
    if (cmp) {
      const ghosts: PlanGhost[] = [];
      cmp.slots.forEach((s, i) => {
        try {
          ghosts.push({
            rec: s.recording,
            ps: i === cmp!.selected ? ps! : stateAt(s.recording, s.viewer.tick),
            selected: i === cmp!.selected,
          });
        } catch {
          /* a ghost whose tick cannot be rendered is left off the plan */
        }
      });
      if (pctx && ghosts.length > 0) drawComparisonPlan(pctx, room, ghosts);
      renderLegend();
    } else if (pctx) drawPlan(pctx, rec, room, ps);

    const lines = [
      `Selected tick: ${ps.tick} of ${vs.finalTick}`,
      `Door: ${doorText(ps, room)}`,
    ];
    // Drawing state only while the key is uncollected; collection is a separate fact.
    if (!ps.keyCollected && ps.keyDrawingState) lines.push(`Key drawing state: ${ps.keyDrawingState}`);
    lines.push(collectionText(rec, ps));
    if (cmp) {
      lines.push(`Run: ${runEntryText(rec)}`);
      lines.push(`Recording build: ${rec.buildId || 'unknown'}. Room revision: ${rec.roomRevision || 'unknown'}.`);
    }
    lines.push('These lines describe what the game drew on screen. They do not say what the player noticed.');
    // Presentation only: mark the marker chips that sit on the selected tick.
    timelineEl.querySelectorAll<HTMLElement>('button.marker').forEach((m) => {
      m.classList.toggle('is-selected', m.dataset.tick === String(vs.tick));
    });
    inspector.replaceChildren(
      ...lines.map((t, i) =>
        el('p', {
          textContent: t,
          className: i === 0 ? 'tick-line' : t.startsWith('Key drawing') ? 'key-drawing-line' : t.startsWith('Key ') ? 'key-collection-line' : t.startsWith('These') ? 'inspector-caveat' : '',
        }),
      ),
    );
  }

  /**
   * One factual line about the selected ghost's saved positions, plus Jump to first movement when there is one.
   * Reads the cached summary, so playback frames do not rescan; text and button change only when they differ.
   */
  function syncMovement(): void {
    const m = movementOf(rec);
    const who = cmp ? `${ghostLabel(cmp.selected)}: ` : '';
    const total = Math.max(rec.ticks.length - 1, 0);
    let text: string;
    if (m.firstTick === null) {
      const at = m.start ? ` at (${m.start.x}, ${m.start.y})` : '';
      text = `${who}I saw no movement${at} in all ${total} ticks. Try another run.`;
    } else {
      text = `${who}Recorded movement on ${m.movedTicks} of ${total} ticks, ${m.distance} world px in total. First movement at tick ${m.firstTick}.`;
    }
    setText(movementLine, text);
    const hasMove = m.firstTick !== null;
    if (movementBtn.hidden === hasMove) movementBtn.hidden = !hasMove;
    if (hasMove) setText(movementBtn, `Jump to first movement (tick ${m.firstTick})`);
    if (movementRow.hidden) movementRow.hidden = false;
  }

  /** Legend under the plan, as HTML text: line, marker and endpoint encodings, tick and ended state. */
  function renderLegend(): void {
    if (!cmp) {
      legend.hidden = true;
      legend.replaceChildren();
      planCanvas.removeAttribute('aria-describedby');
      return;
    }
    const enc = [
      'solid line, circle marker, square at path start and end',
      'dashed line, diamond marker, triangle at path start and end',
    ];
    const items = cmp.slots.map((s, i) =>
      el('li', {
        textContent: `${ghostLabel(i)} (${enc[i]}): ${s.recording.runLabel}, origin: ${ORIGIN_TEXT[s.recording.origin] ?? String(s.recording.origin)}, ticks 0-${s.viewer.finalTick}, selected tick ${s.viewer.tick}${s.ended ? ', ended' : ''}.${i === cmp!.selected ? ' Selected: thicker marker outline.' : ''}`,
      }),
    );
    legend.replaceChildren(...items);
    legend.hidden = false;
    planCanvas.setAttribute('aria-describedby', legend.id);
  }

  /** Headings, accessible names and notes that name the ghost being shown. */
  function updateComparisonTitles(): void {
    const set = (id: string, text: string): void => {
      const h = root.querySelector(`#${id}`);
      if (h && h.textContent !== text) h.textContent = text;
    };
    if (cmp) {
      const gl = ghostLabel(cmp.selected);
      const gt = `${gl} (${rec.runLabel}, ${ORIGIN_TEXT[rec.origin] ?? String(rec.origin)})`;
      set('viewer-region-original-title', `Original view: ${gt}`);
      set('viewer-region-plan-title', 'Overhead ghost trails: Ghost 1 and Ghost 2');
      set('viewer-region-timeline-title', `Timeline: ${gl}`);
      set('viewer-region-inspector-title', `Inspector: ${gt}`);
      originalCanvas.setAttribute('aria-label', `Original view of ${gt}: what the game drew at its selected tick`);
      planCanvas.setAttribute(
        'aria-label',
        'Overhead plan of the room with two paths. Ghost 1 is labeled 1, solid line, circle marker. Ghost 2 is labeled 2, dashed line, diamond marker. Run names and origins are in the legend.',
      );
      selfPlayNote.hidden = rec.origin !== 'human';
      syncCompareUi();
    } else {
      set('viewer-region-original-title', 'Original view');
      set('viewer-region-plan-title', 'Overhead ghost trail');
      set('viewer-region-timeline-title', 'Timeline');
      set('viewer-region-inspector-title', 'Inspector');
      originalCanvas.setAttribute('aria-label', 'Original view: what the game drew at the selected tick');
      planCanvas.setAttribute('aria-label', 'Overhead plan of the room with the run path and the ghost');
      selfPlayNote.hidden = false;
      renderLegend();
    }
  }

  /** Marker buttons under the tick range: door changes and key drawing changes. */
  function renderTimeline(): void {
    const room: RoomRevision | undefined = roomRevisions[rec.roomRevision];
    if (!availabilityOf(rec).available || !room) {
      timelineEl.replaceChildren();
      return;
    }
    const doorWord = (open: number): string =>
      open <= 0 ? 'closed' : open >= room.doorSwingTicks ? 'open' : `swinging (step ${open} of ${room.doorSwingTicks})`;
    const keyWord = (s: string | null | undefined): string => s ?? 'not drawn (collected)';
    const marker = (glyph: string, short: string, tick: number, label: string, cls: string): HTMLButtonElement => {
      const b = el('button', { textContent: `${glyph} ${short} ${tick}`, className: `marker ${cls}` });
      b.type = 'button';
      b.dataset.tick = String(tick);
      b.title = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => deliberate(seek(pause(vs), tick)));
      return b;
    };
    const doorRow = el('div', { className: 'marker-row' });
    doorRow.setAttribute('role', 'group');
    doorRow.setAttribute('aria-label', 'Door change markers');
    doorRow.append(el('span', { textContent: 'Door: ' }));
    for (const t of doorChangeTicks(rec)) {
      const from = doorWord(rec.ticks[t - 1].door.open);
      const to = doorWord(rec.ticks[t].door.open);
      doorRow.append(marker('\u25B2', 'Door', t, `Door changes at tick ${t}: ${from} to ${to}`, 'marker-door'));
    }
    const keyRow = el('div', { className: 'marker-row' });
    keyRow.setAttribute('role', 'group');
    keyRow.setAttribute('aria-label', 'Key drawing change markers');
    keyRow.append(el('span', { textContent: 'Key drawing: ' }));
    for (const t of keyDrawingChangeTicks(rec)) {
      const from = keyWord(rec.ticks[t - 1].keyDrawingState);
      const to = keyWord(rec.ticks[t].keyDrawingState);
      keyRow.append(
        marker('\u25C6', 'Key', t, `Key drawing state changes at tick ${t}: ${from} to ${to}`, 'marker-key'),
      );
    }
    // An empty marker row says so in plain text. Rows with markers are unchanged.
    for (const row of [doorRow, keyRow]) {
      if (!row.querySelector('button')) row.append(el('span', { className: 'marker-none', textContent: 'Nothing stirred' }));
    }
    timelineEl.replaceChildren(doorRow, keyRow);
  }

  function loadRun(next: Recording): void {
    closeTransition(false);
    stopTimer();
    const wasComparing = cmp !== null;
    cmp = null;
    syncCompareUi();
    secondLabel.hidden = true;
    if (wasComparing) announcer.announceText(`Comparison closed. Showing ${runEntryText(next)}.`);
    rec = next;
    renderTimeline();
    const final = Math.max(rec.ticks.length - 1, 0);
    vs = initialViewerState(final);
    message = '';
    tickInput.value = '';
    tickInput.removeAttribute('aria-invalid');
    notice.textContent = '';
    render();
  }

  select.addEventListener('change', () => {
    const next = runs.find((r) => r.runId === select.value);
    if (next) loadRun(next);
  });

  function finishImport(text: string): void {
    importStatus.textContent = text;
    announcer.announceText(text);
    importBtn.focus();
  }

  async function readFile(file: File): Promise<string> {
    if (typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result ?? ''));
      fr.onerror = () => reject(fr.error ?? new Error('read failed'));
      fr.readAsText(file);
    });
  }

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) {
      importBtn.focus();
      return;
    }
    void (async () => {
      let text: string;
      try {
        text = await readFile(file);
      } catch (e) {
        importInput.value = '';
        finishImport(unreadableRecordingFile(e));
        return;
      }
      importInput.value = '';
      if (!root.isConnected) return;
      if (text.trim() === '') {
        finishImport(emptyRecordingFile);
        return;
      }
      // Bundled examples and every listed run keep their IDs; an imported copy gets a new local ID.
      const result = importRecording(importStore, text, runs.map((r) => r.runId));
      if (!result.ok) {
        finishImport(rejectedRecording(result.error));
        return;
      }
      const imported = result.value.recording;
      runs.push(imported);
      const o = el('option', { textContent: runEntryText(imported) });
      o.value = imported.runId;
      select.append(o);
      if (!secondLabel.hidden) populateSecond();
      let msg = `Imported ${imported.runLabel} (${ORIGIN_TEXT[imported.origin] ?? String(imported.origin)}) as ${imported.runId}. Select it in the run list.`;
      if (result.value.runIdReassigned) msg += " The file's run ID was already in use, so it has a new local ID.";
      if (!result.value.playbackAvailable) msg += ` To play it, use a build with room revision ${imported.roomRevision}.`;
      finishImport(msg);
    })();
  });

  loadRun(rec);
  if (opts.openExamples) openExamples(null, true);

  return {
    announcer,
    timerRunning: () => timer?.running ?? false,
    state: () => ({ ...vs }),
    recording: () => rec,
    selectRun(runId) {
      const next = runs.find((r) => r.runId === runId);
      if (!next) return false;
      select.value = runId;
      loadRun(next);
      return true;
    },
    render,
    update,
    controlsEl,
    timelineEl,
    destroy() {
      stopTimer();
      document.removeEventListener('keydown', onKeydown);
      container.replaceChildren();
    },
  };
}
