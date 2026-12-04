/**
 * The Midnight Archive: entrance, playable room and replay. Uses the case's model and renderer unchanged:
 * './model' (W, H, HZ, visibility, initial, advance, scripted, nearDoor, inkActive) and './render'
 * (drawPlayer, drawPlan). Local state only.
 */
import './style.css';
import { mountReplayMasthead, recordingPicker, replayTransport, replayViews } from '../ui/replayDesk';
import { ownGameNote } from '../ui/ownGame';
import { advance, H, HZ, initial, nearDoor, scripted, visibility, W, type Frame, type Layout, type Point } from './model';
import { drawPlan, drawPlayer } from './render';
import robinRecording from '../../evidence/lantern-persona-20261126/Robin/recording.json';

type Door = 'moth' | 'raven';
type Origin = 'played' | 'scripted';
type Ending = 'door' | 'ended' | 'limit';

export interface LanternRun {
  schema: 1;
  caseId: 'midnight-archive';
  runId: string;
  runLabel: string;
  origin: Origin;
  layout: Layout;
  hz: number;
  /** Every frame as the model produced it, tick 0..end. */
  frames: Frame[];
  door: Door | null;
  ending: Ending;
}

// The shared replay uses the same saved frames as the private playtest record.
const robinRun = robinRecording as LanternRun;

const STORE_KEY = 'poltergeist.lantern.v1';
const KEEP = 12;
const MAX_TICKS = 9000;
const TURN_KEYS: Record<string, -1 | 1> = { j: -1, J: -1, l: 1, L: 1 };
const MOVE_KEYS: Record<string, 'up' | 'down' | 'left' | 'right'> = {
  ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down',
  ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right',
};
const DOOR_NAME: Record<Door, string> = { moth: 'moth door', raven: 'raven door' };
function doorResult(door: Door): string {
  return door === 'moth' ? 'The moth door opens. You escape the archive.' : 'The raven door stays locked. The seal belongs to the other door.';
}
const LAYOUT_NAME: Record<Layout, string> = { original: 'Original room', remounted: 'Remounted seal', paired: 'Repeated seal' };
// ---------- small helpers ----------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(id: string, label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', id, label, cls);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
function canvas(id: string, label: string): HTMLCanvasElement {
  const c = el('canvas', id);
  c.width = W;
  c.height = H;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', label);
  return c;
}
const ctxOf = (c: HTMLCanvasElement): CanvasRenderingContext2D | null => {
  try {
    return c.getContext('2d', { willReadFrequently: true });
  } catch {
    return null;
  }
};
const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;
const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// ---------- local store ----------
function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function listRuns(): LanternRun[] {
  try {
    const v = JSON.parse(store()?.getItem(STORE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((r: LanternRun) => r && r.caseId === 'midnight-archive' && r.schema === 1
      && r.origin === 'played' && r.hz === HZ && typeof r.runId === 'string' && typeof r.runLabel === 'string'
      && Object.hasOwn(LAYOUT_NAME, r.layout) && Array.isArray(r.frames)
      && r.frames.length > 0 && r.frames.length <= MAX_TICKS + 1
      && r.frames.every((f, i) => f && f.tick === i && Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.aim))) : [];
  } catch {
    return [];
  }
}
function saveRun(r: LanternRun): boolean {
  const s = store();
  if (!s) return false;
  try {
    const existing: unknown = JSON.parse(s.getItem(STORE_KEY) ?? '[]');
    if (!Array.isArray(existing)) return false;
    s.setItem(STORE_KEY, JSON.stringify([...existing, r].slice(-KEEP)));
    return true;
  } catch {
    return false;
  }
}

/** First frame where the pillar hides the original and a complete seal is visible in the revision. */
function revealTick(frames: readonly Frame[], revision: Layout): number | null {
  const i = frames.findIndex((f) => visibility(f, 'original') === 'blocked' && visibility(f, revision) === 'readable');
  return i >= 0 ? i : null;
}

// ---------- the app ----------
export function startLantern(host: HTMLElement, search: string): void {
  const app = el('section', 'lantern');
  app.setAttribute('aria-label', 'Playtest recorder and replay');
  host.replaceChildren(app);
  const record = button('la-record-run', 'Record a playtest', () => playScreen('original'));
  mountReplayMasthead(host, record);
  let lastInspected = robinRun;
  let cleanup: (() => void) | null = null;
  const swap = (node: HTMLElement, focus?: HTMLElement | null): void => {
    cleanup?.();
    cleanup = null;
    app.replaceChildren(node);
    record.hidden = node.id === 'la-play';
    focus?.focus();
  };
  const params = (() => {
    try {
      return new URLSearchParams(search);
    } catch {
      return new URLSearchParams();
    }
  })();
  const revision = params.get('compare') === 'remounted' ? 'remounted' : 'paired';

  const scriptedRun = (): LanternRun => ({
    schema: 1,
    caseId: 'midnight-archive',
    runId: 'scripted-midnight-archive',
    runLabel: 'Scripted walk',
    origin: 'scripted',
    layout: 'original',
    hz: HZ,
    frames: scripted(),
    door: null,
    ending: 'ended',
  });

  // ---------- play ----------
  function playScreen(layout: Layout): void {
    const screen = el('div', 'la-play');
    const main = el('div', 'la-play-main');
    const goal = el('p', 'la-goal', 'Sweep the north wall when the clock glows. Open the door that matches the seal.');
    const tag = el('p', 'la-layout-tag', LAYOUT_NAME[layout]);
    tag.hidden = layout === 'original';
    const view = canvas('la-game', 'The archive room');
    view.tabIndex = 0;
    const prompt = el('p', 'la-prompt');
    prompt.setAttribute('aria-live', 'polite');
    main.append(goal, tag, view, prompt);

    const side = el('aside', 'la-side');
    const keys = el('ul', 'la-keys');
    for (const [k, t] of [
      ['WASD / arrows', 'walk'],
      ['Mouse or J / L', 'aim the lamp'],
      ['E', 'open a door you are next to'],
      ['Esc', 'end the run'],
      ['R', 'start again'],
    ]) {
      const li = el('li');
      li.append(el('kbd', '', k), ` ${t}`);
      keys.append(li);
    }
    const status = el('p', 'la-status');
    status.setAttribute('role', 'status');
    const endBtn = button('la-end', 'Finish recording', () => (endRequested = true));
    const retryBtn = button('la-retry', 'Start again (R)', () => begin());
    const hauntBtn = button('la-haunt', 'Replay my run', () => last && replay(last, 0, false, true));
    hauntBtn.hidden = true;
    hauntBtn.setAttribute('aria-describedby', status.id);
    const backBtn = button('la-back', 'Back to replay', () => replay(lastInspected, undefined, false, true));
    const runActions = el('div', 'la-run-actions');
    runActions.append(endBtn, retryBtn, hauntBtn, backBtn);

    // Touch: walk cross, lamp turn, open. Beside the room, never over it.
    const held = new Set<'up' | 'down' | 'left' | 'right'>();
    const padHeld = new Set<'up' | 'down' | 'left' | 'right'>();
    let padTurn = 0;
    let keyTurn = 0;
    let mouseAim: Point | null = null;
    let interact = false;
    let endRequested = false;
    const pad = el('div', 'la-pad');
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'On-screen controls');
    const holdBtn = (id: string, label: string, glyph: string, on: () => void, off: () => void): HTMLButtonElement => {
      const b = el('button', id, glyph);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      const release = (): void => {
        off();
        b.classList.remove('is-held');
      };
      b.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        try {
          b.setPointerCapture(e.pointerId);
        } catch {
          /* optional */
        }
        on();
        b.classList.add('is-held');
      });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(t, release);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    for (const [d, label, glyph] of [['up', 'Walk up', '\u25B2'], ['left', 'Walk left', '\u25C0'], ['right', 'Walk right', '\u25B6'], ['down', 'Walk down', '\u25BC']] as const) {
      pad.append(holdBtn(`la-pad-${d}`, label, glyph, () => padHeld.add(d), () => padHeld.delete(d)));
    }
    pad.append(
      holdBtn('la-pad-ccw', 'Turn the lamp left', '\u21BA', () => ((padTurn = -1), (mouseAim = null)), () => (padTurn = 0)),
      holdBtn('la-pad-cw', 'Turn the lamp right', '\u21BB', () => ((padTurn = 1), (mouseAim = null)), () => (padTurn = 0)),
    );
    const openBtn = el('button', 'la-pad-open', 'Open');
    openBtn.type = 'button';
    openBtn.setAttribute('aria-label', 'Open the door you are next to');
    openBtn.addEventListener('click', () => (interact = true));
    pad.append(openBtn);
    const padToggle = button('la-pad-toggle', '', () => setPad(pad.hidden !== false));
    const setPad = (shown: boolean): void => {
      pad.hidden = !shown;
      padToggle.textContent = shown ? 'Hide on-screen controls' : 'Show on-screen controls';
      padToggle.setAttribute('aria-expanded', String(shown));
      if (!shown) {
        padHeld.clear();
        padTurn = 0;
      }
    };
    setPad(coarse());
    const padWrap = el('div', 'la-pad-wrap');
    padWrap.append(padToggle, pad);
    side.append(el('h2', 'la-controls-title', 'Lamp controls'), keys, padWrap, runActions, status);
    // Last on the screen, after every control: where to read about recording another game.
    const ownGame = ownGameNote('la-own-game', search);
    if (ownGame) side.append(ownGame);
    screen.append(main, side);

    const ctx = ctxOf(view);
    let frames: Frame[] = [];
    let frame: Frame = initial();
    let running = false;
    let acc = 0;
    let lastNow = 0;
    let raf = 0;
    let last: LanternRun | null = null;
    let runLabel = '';
    const draw = (): void => {
      if (ctx) drawPlayer(ctx, frame, layout);
    };
    const setPrompt = (): void => {
      const near = running ? nearDoor(frame) : null;
      const text = near ? `Press E to try the ${DOOR_NAME[near]}.` : '';
      if (prompt.textContent !== text) prompt.textContent = text;
      openBtn.disabled = !near;
    };
    const begin = (): void => {
      held.clear();
      padHeld.clear();
      keyTurn = 0;
      padTurn = 0;
      mouseAim = null;
      interact = false;
      endRequested = false;
      frame = initial();
      frames = [frame];
      runLabel = `Run ${listRuns().length + 1}`;
      running = true;
      acc = 0;
      lastNow = 0;
      status.textContent = 'Recording your playtest.';
      hauntBtn.hidden = true;
      endBtn.hidden = false;
      draw();
      setPrompt();
      view.focus();
    };
    const finish = (ending: Ending, door: Door | null): void => {
      running = false;
      const run: LanternRun = { schema: 1, caseId: 'midnight-archive', runId: newId(), runLabel, origin: 'played', layout, hz: HZ, frames: frames.slice(), door, ending };
      last = run;
      const saved = saveRun(run);
      const what = ending === 'door' && door ? doorResult(door) : ending === 'limit' ? 'The night ran out.' : 'Run ended.';
      status.textContent = `${what} ${saved ? 'Saved on this device.' : 'Local storage blocked my save. Use Replay my run.'}`;
      endBtn.hidden = true;
      hauntBtn.hidden = false;
      setPrompt();
      hauntBtn.focus();
    };
    const tick = (): void => {
      const dirs = new Set([...held, ...padHeld]);
      const dx = (dirs.has('right') ? 1 : 0) - (dirs.has('left') ? 1 : 0);
      const dy = (dirs.has('down') ? 1 : 0) - (dirs.has('up') ? 1 : 0);
      const turn = keyTurn || padTurn;
      const input: { dx: number; dy: number; turn?: number; aim?: number } = { dx, dy };
      if (turn) input.turn = turn;
      frame = advance(frame, input);
      if (!turn && mouseAim !== null) frame.aim = Math.atan2(mouseAim.y - frame.y, mouseAim.x - frame.x);
      frames.push(frame);
      // Opening is checked against the frame just reached, so the saved frames end where the door was opened.
      if (interact) {
        interact = false;
        const near = nearDoor(frame);
        if (near) return finish('door', near);
      }
      if (endRequested) return finish('ended', null);
      if (frame.tick >= MAX_TICKS) return finish('limit', null);
    };
    const loop = (now: number): void => {
      if (running) {
        if (lastNow === 0) lastNow = now;
        acc += Math.max(0, now - lastNow);
        lastNow = now;
        const step = 1000 / HZ;
        let n = Math.floor(acc / step);
        acc -= n * step;
        if (n > 5) {
          n = 5;
          acc = 0;
        }
        for (let i = 0; i < n && running; i++) tick();
        draw();
        setPrompt();
      }
      raf = requestAnimationFrame(loop);
    };
    const onDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        e.preventDefault();
        begin();
        return;
      }
      if (!running) return;
      if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
      const m = MOVE_KEYS[e.key];
      if (m) {
        held.add(m);
        e.preventDefault();
        return;
      }
      const t = TURN_KEYS[e.key];
      if (t) {
        keyTurn = t;
        mouseAim = null;
        e.preventDefault();
        return;
      }
      if ((e.key === 'e' || e.key === 'E') && !e.repeat) {
        interact = true;
        e.preventDefault();
      } else if (e.key === 'Escape') {
        endRequested = true;
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent): void => {
      const m = MOVE_KEYS[e.key];
      if (m) held.delete(m);
      const t = TURN_KEYS[e.key];
      if (t && keyTurn === t) keyTurn = 0;
    };
    const onBlur = (): void => {
      held.clear();
      padHeld.clear();
      keyTurn = 0;
      padTurn = 0;
    };
    // Mouse aim: absolute angle from the walker to the pointer, in room coordinates.
    const onPointer = (e: PointerEvent): void => {
      if (!running || e.pointerType === 'touch') return;
      const r = view.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = ((e.clientX - r.left) / r.width) * W;
      const py = ((e.clientY - r.top) / r.height) * H;
      mouseAim = { x: px, y: py };
    };
    view.addEventListener('pointermove', onPointer);
    view.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    swap(screen);
    cleanup = () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
    begin();
    raf = requestAnimationFrame(loop);
  }

  // One replay clock drives the route, the player's view and the optional design preview.
  function replay(run: LanternRun, initialTick?: number, compare = false, focusPlay = false): void {
    lastInspected = run;
    const frames = run.frames;
    const lastTick = frames.length - 1;
    const original = run.layout;
    const revised = original === 'original' ? revision : 'original';
    const featured = run.runId === robinRun.runId;
    const scripted = run.origin === 'scripted';
    const saved = listRuns();
    if (!featured && !scripted && !saved.some(r => r.runId === run.runId)) saved.push(run);
    const defaultTick = featured ? 590 : 0;
    let comparing = compare;
    const screen = el('section', 'la-replay', '', 'replay-desk');
    const header = el('div', 'la-replay-head', '', 'replay-heading');
    const summary = el('div');
    const title = el('h2', 'la-replay-title', 'The Midnight Archive');
    const intro = el('p', 'la-intro', 'Follow a playtester’s ghost. Rewind to see what was on their screen.');
    summary.append(title, intro);
    const picker = recordingPicker('la-recording', featured ? 'robin' : scripted ? 'archive' : run.runId,
      saved.map(local => ({ value: local.runId, label: local.runLabel + ' · ' + LAYOUT_NAME[local.layout] })), value => {
        if (value === 'study') { void study(); return; }
        if (value === 'belfry') { location.assign('?mode=judge&replay=belfry'); return; }
        const next = value === 'robin' ? robinRun : value === 'archive' ? scriptedRun() : saved.find(r => r.runId === value);
        if (next) {
          replay(next);
          document.getElementById('la-recording')?.focus({ preventScroll: true });
        }
      });
    header.append(summary, picker);

    const map = canvas('la-map', 'Overhead map with the recorded position trail and sheet ghost at the selected time');
    const recorded = canvas('la-recorded', 'The game as it appeared to the player at the selected time');
    const preview = canvas('la-revised', 'Design preview on the same walk at the selected time');
    function figure(id: string, heading: string, view: HTMLCanvasElement): HTMLElement {
      const panel = el('figure', id, '', 'la-fig');
      panel.append(el('figcaption', '', heading), view);
      return panel;
    }
    const mapPanel = figure('la-fig-map', 'Ghost trail', map);
    const playerPanel = figure('la-fig-recorded', 'Player’s view', recorded);
    const previewPanel = figure('la-fig-revised', revised === 'paired' ? 'Preview · second wall mark' : 'Preview · ' + LAYOUT_NAME[revised], preview);
    const views = replayViews('la-views', mapPanel, playerPanel, previewPanel);
    // The moments row (see .kiro/steering/replay-screens.md): moments on the left, the comparison toggle on the right.
    const comparison = el('div', 'la-comparison-actions', '', 'replay-actions');
    comparison.setAttribute('aria-label', 'Replay moments and level comparison');
    const toggle = button('la-compare', 'Compare a level change', () => {
      comparing = !comparing;
      syncComparison();
      transport.refresh();
    }, 'replay-compare');
    toggle.setAttribute('aria-controls', 'la-fig-revised la-findings');
    const findings = el('div', 'la-findings', '', 'replay-camera-actions');
    const alternative = original === 'original' ? revised : original;
    const crossing = revealTick(frames, alternative);
    const explanation = el('p', 'la-change-note', alternative === 'paired'
      ? 'The revised level repeats the exit sign on the next wall panel.'
      : 'The revised level moves the exit sign one wall panel to the right.');
    const jump = button('la-mark-reveal', 'Blocked sign', () => {
      if (crossing !== null) transport.seek(crossing, true);
    }, 'replay-mark');
    jump.hidden = crossing === null;
    const trial = button('la-play-' + alternative, 'Play the changed room', () => playScreen(alternative));
    findings.append(explanation, trial, button('la-six-walks', 'Test an edit on six walks', () => void study(), 'replay-next'));
    comparison.append(jump, toggle);
    const moments = crossing === null ? [] : [{tick: crossing, label: 'Blocked sign'}];
    const transport = replayTransport('la', lastTick, run.hz, initialTick ?? defaultTick, moments, render);
    screen.append(header, transport.element, comparison, findings, views.row, views.fold);

    const mapCtx = ctxOf(map);
    const recordedCtx = ctxOf(recorded);
    const previewCtx = ctxOf(preview);
    function syncComparison(): void {
      toggle.setAttribute('aria-pressed', String(comparing));
      toggle.textContent = comparing ? 'Close comparison' : 'Compare a level change';
      views.compare(comparing);
      findings.hidden = !comparing;

    }
    function render(tick: number): void {
      const f = frames[tick];
      if (mapCtx) drawPlan(mapCtx, f, original, frames);
      if (recordedCtx) drawPlayer(recordedCtx, f, original);
      if (comparing && previewCtx) drawPlayer(previewCtx, f, revised);
      jump.classList.toggle('at-moment', tick === crossing);
    }
    syncComparison();
    swap(screen);
    cleanup = transport.dispose;
    transport.refresh();
    if (focusPlay) transport.play.focus({ preventScroll: true });
  }

  async function study() {
    const loading = el('p', 'la-load-study', 'Opening the six recorded walks…');
    swap(loading);
    try {
      const {createWalkStudy}=await import('./walkStudy');
      if (!app.contains(loading)) return;
      const locals=listRuns();
      const result=createWalkStudy(params,locals.map(r=>({value:r.runId,label:r.runLabel})), value=>{
        if(value==='belfry') { location.assign('?mode=judge&replay=belfry'); return; }
        const next=value==='robin'?robinRun:value==='archive'?scriptedRun():locals.find(r=>r.runId===value);
        if(next) replay(next);
      });
      swap(result.screen);
      cleanup=result.dispose;
    } catch {
      if (app.contains(loading)) loading.replaceChildren('Those recordings eluded me. ',button('la-retry-study','Try again',()=>void study()));
    }
  }
  if(params.get('replay')==='study') {
    void study();
  } else if (params.get('play') === '1') {
    const layout = params.get('layout');
    playScreen(layout === 'paired' || layout === 'remounted' ? layout : 'original');
  } else {
    const script = params.get('replay') === 'lantern' && params.get('walk') !== 'robin';
    const moment = params.get('tick');
    const initialTick = moment !== null && /^\d+$/.test(moment) ? Number(moment) : undefined;
    replay(script ? scriptedRun() : robinRun, initialTick, params.get('compare') === 'remounted' || params.get('compare') === 'paired');
  }
}

