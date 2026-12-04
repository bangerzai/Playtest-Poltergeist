import { endingKind, endingText, exportRecording, isPlaytestMode, RecordingStore, type Recording } from '../recording';
import { classifyKey } from '../render/classify';
import { toPresentationState } from '../render/presentation';
import { drawFrame } from '../render/scene';
import { roomA } from '../sim/room';
import { GameSession, InputCollector, ticksDue } from './loop';
import { buildPad } from './pad';

export interface GameOptions {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Where the controls and messages are added. */
  controls: HTMLElement;
  /** Called when the player selects "Haunt my run". */
  onHaunt: (recording: Recording) => void;
  store?: RecordingStore;
  /** Add the on-screen pad and Pick up action (judge route). Other routes keep keyboard-only controls. */
  pointerControls?: boolean;
  /**
   * Judge route: acknowledge the key pickup once (status and objective), and say how the run ended from its
   * recorded events. Other routes keep their existing text.
   */
  progressFeedback?: boolean;
}

export const PICKUP_STATUS = 'You picked up the brass key. Now leave the room.';
export const PICKUP_OBJECTIVE = 'You have the brass key. Now leave.';

export interface GameHandle {
  /** The recording of the most recently ended run, or null. */
  lastRecording(): Recording | null;
  /** Start a fresh run. */
  playAgain(): void;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

/** Wire the playable room. During a run only the live room is drawn: no trails or solutions. */
export function startGame(opts: GameOptions): GameHandle {
  const { canvas, ctx, controls, onHaunt } = opts;
  const store = opts.store ?? RecordingStore.browser();
  const input = new InputCollector();

  const instructions = document.createElement('p');
  instructions.id = 'instructions';
  instructions.textContent = opts.pointerControls
    ? 'Move: the on-screen arrows (press and hold), or arrow keys or WASD. Pick up: the Pick up button, or E or Space. End run: the End run button, or Escape or Q.'
    : 'Move: arrow keys or WASD. Pick up: E or Space. End run: Escape or Q, or use the End run button.';

  const status = document.createElement('p');
  status.id = 'run-status';
  status.setAttribute('role', 'status');

  const errorBox = document.createElement('div');
  errorBox.id = 'save-error';
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  const actions = document.createElement('div');
  actions.id = 'run-actions';

  const endBtn = button('End run', () => input.requestEndRun());
  const hauntBtn = button('Haunt my run', () => {
    if (last) onHaunt(last);
  });
  const againBtn = button('Play again', () => (playtest ? showStart() : beginRun()));
  hauntBtn.hidden = true;
  againBtn.hidden = true;
  actions.append(endBtn, hauntBtn, againBtn);

  const pad = opts.pointerControls ? buildPad({ input, isRunning: () => running }) : null;
  if (pad) controls.append(instructions, pad.element, actions, status, errorBox);
  else controls.append(instructions, actions, status, errorBox);

  const objective = document.getElementById('objective');
  const objectiveText = objective?.textContent ?? '';
  // Judge: Haunt my run is described by the status, so focus landing on it reads how the run ended.
  if (opts.progressFeedback) hauntBtn.setAttribute('aria-describedby', status.id);

  let session: GameSession;
  let last: Recording | null = null;
  /** Judge: the pickup was acknowledged in this run (once per run). */
  let pickupAcknowledged = false;
  let running = false;
  let accumulator = 0;
  let lastFrame = 0;

  const render = (): void => {
    // One version for the whole run: the same one the recorder classifies with and replay draws with.
    const version = session.presentationVersion;
    const base = toPresentationState(session.sim, roomA, null);
    const keyState = session.sim.keyCollected ? null : classifyKey(base, roomA, version);
    drawFrame(ctx, toPresentationState(session.sim, roomA, keyState), roomA, version);
  };

  const showSaveError = (rec: Recording, message: string): void => {
    errorBox.replaceChildren();
    const text = document.createElement('p');
    text.textContent = `I couldn’t save this run here (${message}). Use Export run as JSON.`;
    const exportBtn = button('Export run as JSON', () => {
      const r = exportRecording(rec);
      text.textContent = r.ok
        ? `Exported ${r.value.filename}.`
        : r.error.message;
    });
    errorBox.append(text, exportBtn);
    errorBox.hidden = false;
  };

  const endRun = (): void => {
    running = false;
    pad?.releaseAll();
    const rec = session.finish();
    last = rec;
    render();

    // Save; if the run ID collided with a stored one, pick a new one and retry.
    let toSave = rec;
    let saved = store.save(toSave);
    for (let i = 0; !saved.ok && saved.error.kind === 'duplicate-run-id' && i < 5; i++) {
      const ids = store.runIds();
      const taken = ids.ok ? ids.value : [rec.runId];
      let id = rec.runId;
      while (taken.includes(id)) id = crypto.randomUUID?.() ?? `${rec.runId}-${i + 2}`;
      toSave = { ...rec, runId: id };
      saved = store.save(toSave);
    }
    last = toSave;

    // Playtest mode and the judge route add the ending text from the recorded events. The default and reviewer
    // routes keep their text unchanged. Judge: a won run says so first, and the objective records the outcome.
    let ending = playtest ? ` ${endingText(toSave)}.` : '';
    if (opts.progressFeedback) {
      const won = endingKind(toSave) === 'exit';
      ending = won ? ` You won: ${endingText(toSave).toLowerCase()}.` : ` ${endingText(toSave)}.`;
      if (objective) objective.textContent = won ? 'You left with the brass key.' : objectiveText;
    }
    if (saved.ok) {
      status.textContent = `Run ended at tick ${toSave.ticks.length - 1}.${ending} Your run is saved on this device.`;
    } else {
      status.textContent = `Run ended at tick ${toSave.ticks.length - 1}.${ending}`;
      showSaveError(toSave, saved.error.message);
    }
    endBtn.hidden = true;
    hauntBtn.hidden = false;
    againBtn.hidden = false;
    hauntBtn.focus();
  };

  const beginRun = (): void => {
    const ids = store.runIds();
    session = new GameSession({
      search: location.search,
      takenRunIds: ids.ok ? ids.value : [],
      runNumber: (ids.ok ? ids.value.length : 0) + 1,
    });
    pad?.releaseAll();
    input.reset();
    accumulator = 0;
    lastFrame = 0;
    running = true;
    last = null;
    pickupAcknowledged = false;
    if (opts.progressFeedback && objective) objective.textContent = objectiveText;
    status.textContent = '';
    errorBox.hidden = true;
    errorBox.replaceChildren();
    hauntBtn.hidden = true;
    againBtn.hidden = true;
    endBtn.hidden = false;
    render();
    canvas.focus();
  };

  // Playtest mode: nothing starts until the player activates "Begin run".
  const playtest = isPlaytestMode(location.search);
  let loopStarted = false;
  let awaitingBegin = false;
  let panel: HTMLElement | null = null;

  const startLoop = (): void => {
    if (loopStarted) return;
    loopStarted = true;
    requestAnimationFrame(frame);
  };

  const showStart = (): void => {
    running = false;
    awaitingBegin = true;
    canvas.hidden = true;
    controls.hidden = true;
    if (objective) objective.hidden = true;
    if (!panel) return;
    panel.hidden = false;
    const beginBtn = panel.querySelector<HTMLButtonElement>('#playtest-begin')!;
    beginBtn.hidden = false;
    beginBtn.disabled = false;
    beginBtn.focus();
  };

  const onBegin = (): void => {
    if (!awaitingBegin) return; // one start per start screen
    awaitingBegin = false;
    const beginBtn = panel!.querySelector<HTMLButtonElement>('#playtest-begin')!;
    beginBtn.disabled = true;
    beginBtn.hidden = true;
    panel!.hidden = true;
    if (objective) objective.hidden = false;
    canvas.hidden = false;
    controls.hidden = false;
    beginRun(); // focuses the canvas
    startLoop();
  };

  const buildStartPanel = (): HTMLElement => {
    const el = document.createElement('section');
    el.id = 'playtest-start';
    el.setAttribute('aria-labelledby', 'playtest-start-heading');
    const h = document.createElement('h2');
    h.id = 'playtest-start-heading';
    h.textContent = 'Playtest';
    const goal = document.createElement('p');
    goal.id = 'playtest-goal';
    goal.textContent = 'Find the brass key and leave.';
    const list = document.createElement('ul');
    for (const t of [
      'Arrow keys or WASD to move',
      'E or Space to pick up',
      'Q or Escape to end your run early',
    ]) {
      const li = document.createElement('li');
      li.textContent = t;
      list.append(li);
    }
    const privacy = document.createElement('p');
    privacy.textContent =
      'Your movement and interactions are recorded anonymously and kept on this device. Exporting a recording is optional.';
    const begin = button('Begin run', onBegin);
    begin.id = 'playtest-begin';
    const beginNote = document.createElement('p');
    beginNote.id = 'playtest-begin-note';
    beginNote.textContent = 'Choosing Begin starts two minutes of play.';
    begin.setAttribute('aria-describedby', beginNote.id);
    begin.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onBegin();
      }
    });
    el.append(h, goal, list, privacy, beginNote, begin);
    return el;
  };

  const frame = (now: number): void => {
    if (running) {
      if (lastFrame === 0) lastFrame = now;
      const due = ticksDue(accumulator, now - lastFrame);
      lastFrame = now;
      accumulator = due.accumulatorMs;
      for (let i = 0; i < due.ticks && !session.ended; i++) session.advance(input.take());
      // Judge: one acknowledgment when the key actually goes from uncollected to collected. No position or tick.
      if (opts.progressFeedback && !pickupAcknowledged && session.sim.keyCollected) {
        pickupAcknowledged = true;
        status.textContent = PICKUP_STATUS;
        if (objective) objective.textContent = PICKUP_OBJECTIVE;
      }
      render();
      if (session.ended) endRun();
    }
    requestAnimationFrame(frame);
  };

  window.addEventListener('keydown', (e) => {
    if (!running || e.ctrlKey || e.altKey || e.metaKey) return;
    // Let a focused button keep Space and Enter.
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (input.keyDown(e.key)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => input.keyUp(e.key));
  window.addEventListener('blur', () => input.reset());

  canvas.tabIndex = 0;
  if (playtest) {
    panel = buildStartPanel();
    canvas.before(panel);
    showStart();
  } else {
    beginRun();
    startLoop();
  }

  return { lastRecording: () => last, playAgain: playtest ? showStart : beginRun };
}
