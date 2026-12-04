/** The Belfry Drop: entrance, playable crossing and its replay. Self-contained; local state only. */
import { ticksDue } from '../ui/loop';
import { ORIGIN_TEXT } from '../ui/viewer';
import { mountReplayMasthead, recordingPicker, replayTransport, replayViews, type ReplayMoment } from '../ui/replayDesk';
import { analyseBelfry, detailText, headlineText, landingInView, proposedCamera } from './analysis';
import { PROPOSED_CAMERA_DROP, VIEWPORT } from './level';
import { createVeil, veilPreference } from './veil';
import { inspectionLens } from '../ui/inspectionLens';
import { belfryFixture, BelfryRun, frameOf, listBelfryRuns, newRunId, originFor, saveBelfryRun, type BelfryRecording } from './recording';
import { BACKDROP_URL, drawFrame, drawMap, loadBackdrop } from './render';
import type { BelfryInput } from './sim';
import { isJudgeMode, isPlaytestMode } from '../recording';
import { startGhostGuide } from '../ui/ghostGuide';
import { setHomeCurrent } from '../ui/home';
import { ownGameNote } from '../ui/ownGame';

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
  c.width = VIEWPORT.width;
  c.height = VIEWPORT.height;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', label);
  return c;
}
const ctxOf = (c: HTMLCanvasElement): CanvasRenderingContext2D | null => {
  try {
    return c.getContext('2d');
  } catch {
    return null;
  }
};
const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;

/** Keyboard and on-screen input. Holds are tracked per source; a jump press is latched until the next tick. */
class Input {
  private keys = new Set<'left' | 'right'>();
  private pads = new Set<'left' | 'right'>();
  private jump = false;
  private end = false;
  key(dir: 'left' | 'right', down: boolean): void {
    if (down) this.keys.add(dir);
    else this.keys.delete(dir);
  }
  pad(dir: 'left' | 'right', down: boolean): void {
    if (down) this.pads.add(dir);
    else this.pads.delete(dir);
  }
  pressJump(): void {
    this.jump = true;
  }
  requestEnd(): void {
    this.end = true;
  }
  take(): BelfryInput {
    const i: BelfryInput = {
      left: this.keys.has('left') || this.pads.has('left'),
      right: this.keys.has('right') || this.pads.has('right'),
      jump: this.jump,
      endRun: this.end,
    };
    this.jump = false;
    this.end = false;
    return i;
  }
  reset(): void {
    this.keys.clear();
    this.pads.clear();
    this.jump = false;
    this.end = false;
  }
}

export function startBelfry(host: HTMLElement, search: string): void {
  const app = el('section', 'belfry');
  app.setAttribute('aria-label', 'The Belfry Drop');
  host.replaceChildren(app);
  loadBackdrop();
  const origin = originFor(search);
  const params = new URLSearchParams(search);
  const veilPref = veilPreference(search);
  const record = button('belfry-record-run', 'Record a playtest', () => playScreen(0));
  mountReplayMasthead(host, record);
  let cleanup: (() => void) | null = null;
  /** `atStart`: the scripted replay is the start, so Home is marked as the current page; other screens clear it. */
  const swap = (node: HTMLElement, focus?: HTMLElement | null, atStart = false): void => {
    cleanup?.();
    cleanup = null;
    app.replaceChildren(node);
    record.hidden = node.id !== 'belfry-replay';
    setHomeCurrent(atStart);
    focus?.focus();
  };

  // ---------- entrance ----------
  function entrance(focusId: 'play' | 'inspect' | null = null): void {
    const card = el('div', 'belfry-entrance');
    card.style.setProperty('--backdrop', `url("${new URL(BACKDROP_URL, document.baseURI).href}")`);
    const eyebrow = el('p', 'belfry-eyebrow', 'Level case');
    const h = el('h2', 'belfry-title', 'The Belfry Drop');
    const intro = el('p', 'belfry-intro', 'One jump to a lower landing. Play it, then rewind what the camera showed.');
    const play = button('belfry-play', 'Play the crossing', () => playScreen(), 'primary');
    const inspect = button('belfry-inspect', 'Inspect the scripted replay', () => replay(belfryFixture(), 'scripted', 'inspect'));
    const playNote = el('p', 'belfry-play-note', 'Arrows or A/D to move, Space to jump. Touch controls on phones.');
    const inspectNote = el('p', 'belfry-inspect-note', 'A simulator-made attempt, opened at takeoff. Nothing is recorded.');
    play.setAttribute('aria-describedby', playNote.id);
    inspect.setAttribute('aria-describedby', inspectNote.id);
    const actions = el('div', 'belfry-actions');
    const a1 = el('div', '', '', 'belfry-action');
    a1.append(play, playNote);
    const a2 = el('div', '', '', 'belfry-action');
    a2.append(inspect, inspectNote);
    actions.append(a1, a2);
    const archive = el('p', 'belfry-archive');
    const link = el('a', 'belfry-archive-link', 'Earlier case: the foyer key (archive)');
    link.href = `?mode=judge&case=foyer`;
    const lantern = el('a', 'belfry-lantern-link', 'The Midnight Archive · flashlight case');
    lantern.href = '?mode=judge&case=lantern';
    archive.append(lantern, ' · ', link);
    const local = el('p', 'belfry-local', 'No account needed. Runs stay in this browser.');
    card.append(eyebrow, h, intro, actions, archive, local);
    swap(card, focusId === 'play' ? play : focusId === 'inspect' ? inspect : null);
  }

  // ---------- play ----------
  /** Play the crossing. cameraDrop 0 is the case's camera; PROPOSED_CAMERA_DROP plays the proposed camera. */
  function playScreen(cameraDrop = 0): void {
    const screen = el('div', 'belfry-play-screen');
    const goal = el('p', 'belfry-goal', 'Reach the lower landing.');
    const cameraTag = el('p', 'belfry-camera-tag', cameraDrop > 0 ? `Proposed camera: ${cameraDrop} px lower than the case's camera. This run is recorded with it.` : '');
    cameraTag.hidden = cameraDrop === 0;
    const view = canvas('belfry-game', 'The Belfry Drop, game view');
    view.tabIndex = 0;
    const status = el('p', 'belfry-status');
    status.setAttribute('role', 'status');
    const hint = el('p', 'belfry-hint', 'Move: arrows or A/D. Jump: Space, W or Up. End: Esc. Retry: R.');
    const endBtn = button('belfry-end', 'End run', () => input.requestEnd());
    const retryBtn = button('belfry-retry', 'Retry (R)', () => begin()); // retries with the same camera
    const hauntBtn = button('belfry-haunt', 'Haunt my run', () => last && replay(last, 'own', null));
    hauntBtn.setAttribute('aria-describedby', status.id);
    hauntBtn.hidden = true;
    const backBtn = button('belfry-back', 'Back to the entrance', () => entrance('play'));
    const actions = el('div', 'belfry-play-actions');
    actions.append(endBtn, retryBtn, hauntBtn, backBtn);

    // On-screen controls, beside the room (below it), never over the frame.
    const input = new Input();
    const pad = el('div', 'belfry-pad');
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'On-screen controls');
    const toggle = button('belfry-pad-toggle', '', () => setPad(pad.hidden !== false));
    const setPad = (shown: boolean): void => {
      pad.hidden = !shown;
      toggle.textContent = shown ? 'Hide on-screen controls' : 'Show on-screen controls';
      toggle.setAttribute('aria-expanded', String(shown));
      if (!shown) input.pad('left', false), input.pad('right', false);
    };
    const hold = (id: string, label: string, glyph: string, dir: 'left' | 'right'): HTMLButtonElement => {
      const b = el('button', id, glyph, 'belfry-pad-dir');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      const off = (): void => {
        input.pad(dir, false);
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
        input.pad(dir, true);
        b.classList.add('is-held');
      });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(t, off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };
    const jumpBtn = el('button', 'belfry-pad-jump', 'Jump', 'belfry-pad-jump');
    jumpBtn.type = 'button';
    jumpBtn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      input.pressJump();
    });
    jumpBtn.addEventListener('click', (e) => {
      if (e.detail === 0) input.pressJump(); // keyboard activation of the on-screen button
    });
    pad.append(hold('belfry-pad-left', 'Move left', '\u25C0', 'left'), hold('belfry-pad-right', 'Move right', '\u25B6', 'right'), jumpBtn);
    setPad(coarse());
    const padWrap = el('div', 'belfry-pad-wrap');
    padWrap.append(toggle, pad);

    screen.append(goal, cameraTag, view, hint, padWrap, actions, status);
    // Last on the screen, after every control: where to read about recording another game.
    const ownGame = ownGameNote('belfry-own-game', search);
    if (ownGame) screen.append(ownGame);
    const ctx = ctxOf(view);
    let run: BelfryRun;
    let last: BelfryRecording | null = null;
    let running = false;
    let acc = 0;
    let lastFrame = 0;
    let raf = 0;
    const draw = (): void => {
      if (ctx) drawFrame(ctx, frameOf(run.state)); // the same frame the recorder saves for this tick
    };
    const begin = (): void => {
      input.reset();
      run = new BelfryRun({ runId: newRunId(), runLabel: `Run ${listBelfryRuns().length + 1}`, origin, cameraDrop });
      running = true;
      acc = 0;
      lastFrame = 0;
      status.textContent = '';
      hauntBtn.hidden = true;
      endBtn.hidden = false;
      goal.textContent = 'Reach the lower landing.';
      draw();
      view.focus();
    };
    const finish = (): void => {
      running = false;
      const rec = run.finish();
      last = rec;
      const saved = saveBelfryRun(rec);
      const f = analyseBelfry(rec);
      const what = f.outcome.kind === 'landed' ? 'Landed.' : f.outcome.kind === 'missed' ? 'Missed the landing.' : f.outcome.kind === 'ended' ? 'Run ended early.' : 'Run stopped.';
      goal.textContent = f.outcome.kind === 'landed' ? 'You reached the lower landing.' : 'Reach the lower landing.';
      status.textContent = `${what} ${saved.ok ? 'Saved on this device.' : `My save slipped (${saved.message}). Try Haunt my run.`}`;
      endBtn.hidden = true;
      hauntBtn.hidden = false;
      hauntBtn.focus();
    };
    const frame = (now: number): void => {
      if (running) {
        if (lastFrame === 0) lastFrame = now;
        const due = ticksDue(acc, now - lastFrame);
        lastFrame = now;
        acc = due.accumulatorMs;
        for (let i = 0; i < due.ticks && !run.ended; i++) run.advance(input.take());
        draw();
        if (run.ended) finish();
      }
      raf = requestAnimationFrame(frame);
    };
    const keyMap: Record<string, 'left' | 'right'> = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
    const onDown = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        e.preventDefault();
        begin();
        return;
      }
      if (!running) return;
      if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
      const dir = keyMap[e.key];
      if (dir) {
        input.key(dir, true);
        e.preventDefault();
      } else if ((e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') && !e.repeat) {
        input.pressJump();
        e.preventDefault();
      } else if (e.key === 'Escape' || e.key === 'q' || e.key === 'Q') {
        input.requestEnd();
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent): void => {
      const dir = keyMap[e.key];
      if (dir) input.key(dir, false);
    };
    const onBlur = (): void => input.reset();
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
    loadBackdrop(() => run && draw());
    begin();
    raf = requestAnimationFrame(frame);
  }

  // ---------- replay ----------
  function replay(rec: BelfryRecording, kind: 'own' | 'scripted', from: 'inspect' | null): void {
    const f = analyseBelfry(rec);
    const last = rec.ticks.length - 1;
    // A run played with the proposed camera already stores the camera it showed; it gets no second preview.
    const playedLower = (rec.cameraDrop ?? 0) > 0;
    const suppliedTick = kind === 'scripted' ? params.get('tick') : null;
    const initialTick = suppliedTick && /^\d+$/.test(suppliedTick) ? Number(suppliedTick) : f.takeoff?.tick ?? 0;
    let preview = kind === 'scripted' && params.get('compare') === 'camera' && !playedLower;
    const screen = el('section', 'belfry-replay', '', 'replay-desk');
    const head = el('div', 'belfry-desk-heading', '', 'replay-heading');
    const titleBlock = el('div');
    const title = el('h2', 'belfry-replay-title', 'The Belfry Drop');
    title.tabIndex = -1;
    const intro = el('p', '', f.takeoff ? 'Rewind the jump. Could the player see where to land?' : 'This run ended before liftoff. Follow my trail or choose Record a playtest.');
    titleBlock.append(title, intro);
    const locals = listBelfryRuns();
    if (kind === 'own' && !locals.some(r => r.runId === rec.runId)) locals.push(rec);
    const picker = recordingPicker('belfry-recording', kind === 'scripted' ? 'belfry' : rec.runId,
      locals.map(r => ({ value: r.runId, label: 'Belfry · ' + r.runLabel })), value => {
        if (value === 'study') { location.assign('?mode=judge&replay=study'); return; }
        if (value === 'robin' || value === 'archive') {
          location.assign('?mode=judge&replay=lantern' + (value === 'robin' ? '&walk=robin' : ''));
          return;
        }
        const chosen = locals.find(r => r.runId === value);
        if (value === 'belfry') replay(belfryFixture(), 'scripted', 'inspect');
        else if (chosen) replay(chosen, 'own', null);
        document.getElementById('belfry-recording')?.focus({ preventScroll: true });
      });
    head.append(titleBlock, picker);

    const recCanvas = canvas('belfry-recorded', 'Original player view at the selected time');
    const propCanvas = canvas('belfry-proposed', 'Lower camera preview of the same movement');
    const mapCanvas = canvas('belfry-map', 'Ghost following the recorded route across the belfry');
    const rctx = ctxOf(recCanvas), pctx = ctxOf(propCanvas), mctx = ctxOf(mapCanvas);
    const badge = (id: string) => el('span', id, '', 'replay-view-state');
    const originalState = badge('belfry-original-state'), previewState = badge('belfry-preview-state');
    function figure(id: string, name: string, image: HTMLCanvasElement, state?: HTMLElement): HTMLElement {
      const panel = el('figure', id);
      const caption = el('figcaption');
      caption.append(name);
      if (state) caption.append(state);
      panel.append(caption, image);
      return panel;
    }
    let lensTick=initialTick;
    const lens=inspectionLens('belfry-lens', ['Player’s camera','Lower camera'],()=>{
      const frame=rec.ticks[lensTick], original=landingInView(frame.camera), revised=landingInView(proposedCamera(frame.camera));
      const where=lensTick===f.takeoff?.tick?'at takeoff':'at this frame';
      const result=!original.visible&&revised.visible?'The lower camera shows the landing '+where+'.':
        'Landing '+(original.visible?'visible':'out of view')+' in the original and '+(revised.visible?'visible':'out of view')+' in the preview.';
      return {title:'The Belfry Drop · camera comparison',source:(kind==='scripted'?'Scripted missed jump':rec.runLabel)+' · frame '+lensTick+' at '+rec.tickRate+' Hz · camera lowered '+PROPOSED_CAMERA_DROP+' pixels',
        result,file:'poltergeist-belfry-camera-t'+lensTick+'.png'};
    });
    const veil = createVeil(veilPref);
    const mapFigure = figure('belfry-map-fig', 'Ghost trail', mapCanvas);
    veil.mount(mapFigure, mapCanvas);
    const views = replayViews('belfry-desk-views',
      mapFigure,
      figure('belfry-recorded-fig', 'Player’s view', recCanvas, originalState),
      figure('belfry-proposed-fig', 'Lower camera preview', propCanvas, previewState));

    const marks = el('div', 'belfry-desk-moments', '', 'replay-actions');
    marks.setAttribute('aria-label', 'Replay moments and camera comparison');
    const moments: ReplayMoment[] = [];
    const markButtons = new Map<HTMLButtonElement, number>();
    function addMoment(id: string, label: string, tick: number): void {
      moments.push({tick, label});
      const btn = button(id, label, () => transport.seek(tick, true), 'replay-mark');
      markButtons.set(btn, tick);
      marks.append(btn);
    }
    if (f.takeoff) addMoment('belfry-marker-takeoff', 'Takeoff', f.takeoff.tick);
    if (f.landingVisible !== null && f.landingVisible !== f.takeoff?.tick) {
      addMoment('belfry-marker-visible', 'Landing appears', f.landingVisible);
    }
    const change = button('belfry-preview', 'Compare cameras', () => {
      preview = !preview;
      syncComparison();
      transport.refresh();
    }, 'replay-compare');
    change.setAttribute('aria-controls', 'belfry-proposed-fig belfry-camera-actions');
    if (!playedLower) marks.append(change);

    const changes = el('div', 'belfry-camera-actions', '', 'replay-camera-actions');
    const cameraSummary = el('p', '', 'Same jump, with the camera ' + PROPOSED_CAMERA_DROP + ' pixels lower.');
    const tryCamera = button('belfry-try-camera', 'Try this camera', () => playScreen(PROPOSED_CAMERA_DROP));
    const nextCase=el('a','belfry-next-case','Test a sign edit on six walks →');
    nextCase.href='?mode=judge&replay=study';
    changes.append(cameraSummary, tryCamera,nextCase);
    const details = el('details', 'belfry-frame-details', '', 'replay-details');
    const information = el('div', '', '', 'replay-details-body');
    const kindLabel = el('strong', 'belfry-replay-kind', kind === 'scripted' ? 'Scripted replay' : 'Haunt my run');
    const who = el('p', 'belfry-replay-who', kind === 'scripted' ? 'The simulator recorded this jump.'
      : rec.runLabel + ' (origin: ' + (ORIGIN_TEXT[rec.origin] ?? rec.origin) + ')' + (playedLower ? ' · played with the proposed camera, ' + rec.cameraDrop + ' px lower' : ''));
    const measured = el('p', 'belfry-finding', headlineText(f));
    const finding = el('p', 'belfry-detail', detailText(f, rec.tickRate));
    const recCaption = el('p', 'belfry-recorded-caption');
    const propCaption = el('p', 'belfry-proposed-caption');
    const steps = el('div', '', '', 'replay-step-buttons');
    steps.append(button('belfry-step-back', 'Step back', () => transport.seek(transport.tick - 1)),
      button('belfry-step-forward', 'Step forward', () => transport.seek(transport.tick + 1)));
    const back = button('belfry-replay-back', 'Back to the entrance', () => entrance(from ?? 'play'));
    const retry = button('belfry-replay-retry', 'Play the crossing', () => playScreen(0));
    steps.append(retry, back);
    information.append(kindLabel, who, measured, finding, recCaption, propCaption, steps);
    details.append(el('summary', '', 'Frame details'), information);

    const transport = replayTransport('belfry', last, rec.tickRate, initialTick, moments, render);
    function syncComparison(): void {
      views.compare(preview);
      lens.element.hidden=!preview;
      if(preview) lens.reveal();
      changes.hidden = !preview;
      propCaption.hidden = !preview;
      change.setAttribute('aria-pressed', String(preview));
      change.textContent = preview ? 'Back to ghost trail' : 'Compare cameras';
    }
    function render(tick: number): void {
      const fr = rec.ticks[tick];
      lensTick=tick;
      const prop = proposedCamera(fr.camera);
      if (rctx) drawFrame(rctx, fr);
      if (mctx && (!preview || views.fold.open)) drawMap(mctx, { frames: rec.ticks, tick, takeoffTick: f.takeoff?.tick ?? null, proposed: preview ? prop : null });
      if (preview && pctx) drawFrame(pctx, fr, prop);
      veil.update(fr.camera, preview ? prop : null);
      if(preview && rctx && pctx) lens.draw([recCanvas,propCanvas],{x:360,y:228,w:280,h:132});
      function describe(cam: {x: number; y: number}, tag: HTMLElement): string {
        const state = landingInView(cam);
        tag.textContent = state.visible ? 'Landing visible' : 'Landing out of view';
        tag.dataset.visible = String(state.visible);
        return 'camera (' + cam.x + ', ' + cam.y + ') · ' + (state.visible ? 'landing in view'
          : state.belowBy > 0 ? 'landing out of view (' + state.belowBy + ' px below)' : 'landing out of view');
      }
      recCaption.textContent = 'Tick ' + tick + ' · ' + describe(fr.camera, originalState);
      if (preview) propCaption.textContent = 'Same tick and motion · ' + describe(prop, previewState);
      for (const [btn, moment] of markButtons) btn.classList.toggle('at-moment', tick === moment);
    }
    views.fold.addEventListener('toggle', () => { if (views.fold.open) transport.refresh(); });
    screen.append(head, transport.element, marks, lens.element, changes, views.row, views.fold, details);
    syncComparison();
    swap(screen, title, kind === 'scripted');
    cleanup = () => { veil.dispose(); transport.dispose(); };
    loadBackdrop(() => { if (screen.isConnected) transport.refresh(); });
    transport.refresh();
  }

  // Direct link to the scripted takeoff: ?mode=judge&replay=belfry (any route that opens this case).
  let direct = false;
  try {
    direct = new URLSearchParams(search).getAll('replay').includes('belfry');
  } catch {
    direct = false;
  }
  const linkParams=new URLSearchParams(search);
  if (direct || (!linkParams.has('case') && !linkParams.has('replay'))) {
    replay(belfryFixture(), 'scripted', 'inspect');
    if (isJudgeMode(search) && !isPlaytestMode(search)) startGhostGuide({ search });
    return;
  }
  entrance(null);
}
