/** Judge entrance (?mode=judge): a title screen with two actions. It records and stores nothing itself. */
import { bundledFixtures, type Recording } from '../recording';
import { stateAt } from '../replay';
import { drawFrame } from '../render/scene';
import { resolvePresentationVersion } from '../render/version';
import { roomRevisions } from '../sim/room';
import { HOME_HREF } from './home';

export interface JudgeEntranceOptions {
  /** "Play the room": the existing play and Haunt my run flow, as a developer-tagged run. */
  onPlay: () => void;
  /** "Inspect a scripted replay": the paired scripted examples, with no recording made. */
  onInspect: () => void;
  /** Secondary: open an exported file or a recording already on this device. Omitted: no such control. */
  onOpen?: () => void;
}

export interface JudgeEntrance {
  element: HTMLElement;
  /** Show the entrance. `focus` names the action to focus (the one the judge left through), or null for none. */
  show(focus: 'play' | 'inspect' | 'open' | null): void;
  hide(): void;
}

export const JUDGE_HEADING = 'See what the player saw';
export const JUDGE_BACK_TO_START = 'Back to the start';
export const JUDGE_INTRO = 'Play a short room, then rewind your run and see exactly what was on screen at any moment.';

/**
 * Filmstrip source: the bundled scripted fixture, at its first steps, drawn by the versioned renderer.
 * The crop is in viewport pixels. At these ticks the camera is at x 0 and the player walks from x 200 to x 296
 * (y 300), so the crop holds the walk, the floor and the foot of the wall panels, and stays clear of the key
 * (x 440 and right) and the door frame (x 592 and right). A unit test checks this against the draw commands.
 */
export const FILMSTRIP = {
  runId: 'fixture-door-and-key',
  ticks: [0, 12, 24] as const,
  crop: { x: 168, y: 56, w: 176, h: 264 },
};
export const FILMSTRIP_CAPTION = 'Scripted example frames, not a player: the replayed view at ticks 0, 12 and 24.';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, id: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (id) e.id = id;
  if (text) e.textContent = text;
  return e;
}

/**
 * Static frames from the bundled fixture: each tick is drawn whole on a detached 640x360 canvas exactly as the
 * viewer draws it, then the crop is copied out. Nothing is recorded, stored or animated. Null if anything is missing.
 */
export function buildFilmstrip(fixtures: readonly Recording[] = bundledFixtures): HTMLElement | null {
  const rec = fixtures.find((r) => r.runId === FILMSTRIP.runId);
  const room = rec ? roomRevisions[rec.roomRevision] : undefined;
  if (!rec || !room) return null;
  const { crop } = FILMSTRIP;
  const full = document.createElement('canvas');
  full.width = rec.viewport.width;
  full.height = rec.viewport.height;
  let fullCtx: CanvasRenderingContext2D | null = null;
  try {
    fullCtx = full.getContext('2d');
  } catch {
    fullCtx = null;
  }
  if (!fullCtx) return null;
  const figure = el('figure', 'judge-filmstrip');
  const strip = el('div', 'judge-filmstrip-frames');
  // The figcaption is the one description; the frames themselves are hidden from assistive technology.
  strip.setAttribute('aria-hidden', 'true');
  try {
    for (const tick of FILMSTRIP.ticks) {
      drawFrame(fullCtx, stateAt(rec, tick), room, resolvePresentationVersion(rec));
      const c = document.createElement('canvas');
      c.className = 'judge-frame';
      c.width = crop.w;
      c.height = crop.h;
      c.dataset.tick = String(tick);
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(full, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      strip.append(c);
    }
  } catch {
    return null;
  }
  figure.append(strip, el('figcaption', 'judge-filmstrip-caption', FILMSTRIP_CAPTION));
  return figure;
}

export function buildJudgeEntrance(opts: JudgeEntranceOptions): JudgeEntrance {
  const section = el('section', 'judge-entrance');
  section.setAttribute('aria-labelledby', 'judge-heading');

  const eyebrow = el('p', 'judge-eyebrow', 'Judge entrance');
  const heading = el('h2', 'judge-heading', JUDGE_HEADING);
  const intro = el('p', 'judge-intro', JUDGE_INTRO);
  const local = el(
    'p',
    'judge-local',
    'No account is needed. Everything runs in this browser, and runs are kept only on this device.',
  );

  const action = (id: string, label: string, note: string, primary: boolean, onClick: () => void) => {
    const wrap = el('div', '');
    wrap.className = 'judge-action';
    const b = el('button', id, label);
    b.type = 'button';
    if (primary) b.className = 'primary';
    const p = el('p', `${id}-note`, note);
    p.className = 'judge-action-note';
    b.setAttribute('aria-describedby', p.id);
    b.addEventListener('click', onClick);
    wrap.append(b, p);
    return { wrap, button: b };
  };
  const play = action(
    'judge-play',
    'Play the room',
    'Find the brass key and leave, or choose End run to stop early. Use the keyboard or the on-screen controls, then choose Haunt my run to replay it. Your run is tagged developer.',
    true,
    () => opts.onPlay(),
  );
  const inspect = action(
    'judge-inspect',
    'Inspect a scripted replay',
    'Opens two simulator-made example runs side by side at the same spot. Nothing is recorded.',
    false,
    () => opts.onInspect(),
  );
  const actions = el('div', 'judge-actions');
  actions.append(play.wrap, inspect.wrap);
  const title = el('div', 'judge-title');
  title.append(eyebrow, heading, intro);
  const top = el('div', 'judge-top');
  top.append(title);
  const film = buildFilmstrip();
  if (film) top.append(film);
  // Secondary path under the two main choices: one quiet button, no extra controls on the entrance.
  let openBtn: HTMLButtonElement | null = null;
  const openRow = el('p', 'judge-open');
  if (opts.onOpen) {
    openBtn = el('button', 'judge-open-recording', 'Open a recording');
    openBtn.type = 'button';
    openBtn.className = 'secondary';
    const note = el('span', 'judge-open-note', 'An exported JSON file, or a run saved on this device.');
    openBtn.setAttribute('aria-describedby', note.id);
    openBtn.addEventListener('click', () => opts.onOpen!());
    openRow.append(openBtn, ' ', note);
  }
  // The way out of this earlier case, where the eye is when the three choices are not what the person wanted.
  const earlier = el('p', 'judge-earlier', 'This is the earlier foyer case. ');
  const backToStart = el('a', 'judge-back-to-start', JUDGE_BACK_TO_START);
  backToStart.href = HOME_HREF;
  earlier.append(backToStart);
  section.append(top, actions, ...(openBtn ? [openRow] : []), earlier, local);
  section.hidden = true;

  return {
    element: section,
    show(focus) {
      section.hidden = false;
      if (focus === 'play') play.button.focus();
      else if (focus === 'inspect') inspect.button.focus();
      else if (focus === 'open') openBtn?.focus();
    },
    hide() {
      section.hidden = true;
    },
  };
}
