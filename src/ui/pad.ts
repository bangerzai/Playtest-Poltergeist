/**
 * On-screen controls for touch and mouse: a four-direction pad and a labeled Pick up action. They sit in the
 * controls area beside the room (never over its image) and feed the same InputCollector as the keyboard.
 * Shown by default for coarse pointers; a mouse user can reveal them with one button.
 */
import type { Direction, InputCollector } from './loop';

export interface PadOptions {
  input: InputCollector;
  /** Movement and pickup only count while a run is in progress. */
  isRunning: () => boolean;
  /** Default visibility. Tests pass a value; otherwise (any-pointer: coarse) decides. */
  showByDefault?: boolean;
}

export interface PadHandle {
  element: HTMLElement;
  /** Release every held pad direction (for example when a run ends). */
  releaseAll(): void;
}

const DIRS: ReadonlyArray<{ dir: Direction; label: string; glyph: string }> = [
  { dir: 'up', label: 'Move up', glyph: '\u25B2' },
  { dir: 'left', label: 'Move left', glyph: '\u25C0' },
  { dir: 'right', label: 'Move right', glyph: '\u25B6' },
  { dir: 'down', label: 'Move down', glyph: '\u25BC' },
];

function coarsePointer(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(any-pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function buildPad(opts: PadOptions): PadHandle {
  const { input, isRunning } = opts;
  const wrap = document.createElement('div');
  wrap.id = 'touch-controls';

  const panel = document.createElement('div');
  panel.id = 'touch-pad';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'On-screen controls');

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'touch-toggle';
  toggle.setAttribute('aria-controls', panel.id);
  const setShown = (shown: boolean): void => {
    panel.hidden = !shown;
    toggle.textContent = shown ? 'Hide on-screen controls' : 'Show on-screen controls';
    toggle.setAttribute('aria-expanded', String(shown));
    if (!shown) releaseAll();
  };

  const held = new Map<number, Direction>();
  const releaseAll = (): void => {
    for (const d of held.values()) input.pointerUp(d);
    held.clear();
    for (const b of panel.querySelectorAll('.pad-dir')) b.classList.remove('is-held');
  };

  const dirs = document.createElement('div');
  dirs.id = 'touch-dirs';
  for (const { dir, label, glyph } of DIRS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `touch-${dir}`;
    b.className = `pad-dir pad-${dir}`;
    b.textContent = glyph;
    b.setAttribute('aria-label', label);
    const release = (e: PointerEvent): void => {
      if (held.get(e.pointerId) !== dir) return;
      held.delete(e.pointerId);
      input.pointerUp(dir);
      if (![...held.values()].includes(dir)) b.classList.remove('is-held');
    };
    b.addEventListener('pointerdown', (e) => {
      if (!isRunning() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); // keep focus on the room and avoid text selection or emulated mouse events
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        // capture is optional; release still arrives through pointerup or pointercancel
      }
      held.set(e.pointerId, dir);
      input.pointerDown(dir);
      b.classList.add('is-held');
    });
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    b.addEventListener('lostpointercapture', release);
    // Keyboard activation of a focused pad button (Enter or Space) moves one tick. Pointer clicks are already counted.
    b.addEventListener('click', (e) => {
      if (e.detail === 0 && isRunning()) input.tap(dir);
    });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    dirs.append(b);
  }

  const pickup = document.createElement('button');
  pickup.type = 'button';
  pickup.id = 'touch-pickup';
  pickup.className = 'pad-pickup';
  pickup.textContent = 'Pick up';
  pickup.addEventListener('click', () => {
    if (isRunning()) input.requestPickup();
  });

  panel.append(dirs, pickup);
  toggle.addEventListener('click', () => setShown(panel.hidden !== false));
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });
  wrap.append(toggle, panel);
  setShown(opts.showByDefault ?? coarsePointer());
  return { element: wrap, releaseAll };
}
