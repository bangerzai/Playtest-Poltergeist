/** First-visit guide: the sheet ghost walks a visitor through the Belfry replay in four short steps. */
import './ghostGuide.css';
import { GUIDE_LINES } from './ghostGuideLines';
import { isGhostVoiceMuted } from './ghostVoice';

export const GUIDE_SEEN_KEY = 'poltergeist.guide.seen';
const PHONE_WIDTH = 720;
const GAP = 12;

// ---------- storage and switches ----------

export function guideSeen(): boolean {
  try {
    return globalThis.localStorage?.getItem(GUIDE_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGuideSeen(): void {
  try {
    globalThis.localStorage?.setItem(GUIDE_SEEN_KEY, '1');
  } catch {
    // Storage can be blocked; the guide then opens again next visit.
  }
}

export interface GuideSwitches {
  search: string;
  webdriver: boolean;
  seen?: boolean;
}

export function shouldAutoOpen({ search, webdriver, seen = false }: GuideSwitches): boolean {
  const flag = new URLSearchParams(search).get('guide');
  if (flag === '1') return true;
  if (flag === '0' || webdriver) return false;
  return !seen;
}

/** Automated pages stay as they were unless `?guide=1` asks for the guide. */
export function showGuideButton({ search, webdriver }: GuideSwitches): boolean {
  return !webdriver || new URLSearchParams(search).get('guide') === '1';
}

// ---------- placement ----------

export interface Box { left: number; top: number; width: number; height: number }

const overlaps = (a: Box, b: Box, gap: number): boolean =>
  a.left < b.left + b.width + gap && a.left + a.width + gap > b.left &&
  a.top < b.top + b.height + gap && a.top + a.height + gap > b.top;

/** First of: below the targets, above them, then the four corners; the first that misses every target. */
export function placeCard(targets: Box[], card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const maxLeft = Math.max(GAP, view.width - card.width - GAP);
  const maxTop = Math.max(GAP, view.height - card.height - GAP);
  const clamp = (n: number, hi: number) => Math.min(Math.max(GAP, n), hi);
  const union = targets.length ? {
    left: Math.min(...targets.map((t) => t.left)),
    top: Math.min(...targets.map((t) => t.top)),
    right: Math.max(...targets.map((t) => t.left + t.width)),
    bottom: Math.max(...targets.map((t) => t.top + t.height)),
  } : null;
  const candidates: { left: number; top: number }[] = [];
  if (union) {
    candidates.push({ left: clamp(union.left, maxLeft), top: union.bottom + GAP * 1.5 });
    candidates.push({ left: clamp(union.left, maxLeft), top: union.top - card.height - GAP * 1.5 });
  }
  candidates.push(
    { left: maxLeft, top: maxTop }, { left: GAP, top: maxTop },
    { left: maxLeft, top: GAP }, { left: GAP, top: GAP },
  );
  const fits = (c: { left: number; top: number }) =>
    c.top >= GAP && c.top <= maxTop && !targets.some((t) => overlaps({ ...c, ...card }, t, GAP / 2));
  return candidates.find(fits) ?? candidates[candidates.length - 4];
}

/** Pixels to scroll so the lowest target sits above a card docked to the bottom edge. */
export function scrollNeeded(targets: Box[], cardHeight: number, viewHeight: number): number {
  if (!targets.length) return 0;
  const bottom = Math.max(...targets.map((t) => t.top + t.height));
  return Math.max(0, Math.ceil(bottom + GAP - (viewHeight - cardHeight)));
}

// ---------- steps ----------

interface StepPlan {
  /** Finds what the step points at, widened to the control's wrapper where one helps the ring. */
  targets: (() => HTMLElement | null)[];
  /** True when this event is the visitor doing what the step asks. */
  advance: (event: Event) => boolean;
}

const hit = (event: Event, selector: string): boolean =>
  event.target instanceof Element && !!event.target.closest(selector);

const byId = (id: string) => (): HTMLElement | null => document.getElementById(id);
const closestOf = (id: string, selector: string) => (): HTMLElement | null => document.getElementById(id)?.closest<HTMLElement>(selector) ?? null;

const PLANS: StepPlan[] = [
  { targets: [byId('belfry-play-pause'), closestOf('belfry-tick', '.replay-track')], advance: (e) => (e.type === 'click' && hit(e, '#belfry-play-pause')) || (e.type === 'input' && hit(e, '#belfry-tick')) },
  { targets: [byId('belfry-marker-takeoff'), byId('belfry-recorded-fig')], advance: (e) => e.type === 'click' && hit(e, '#belfry-marker-takeoff') },
  { targets: [byId('belfry-preview')], advance: (e) => e.type === 'click' && hit(e, '#belfry-preview') },
  { targets: [closestOf('belfry-recording', 'label')], advance: () => false },
];

const boxOf = (e: Element): Box | null => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
};

// ---------- voice ----------

export interface ClipLike {
  volume: number;
  onerror: unknown;
  play(): Promise<void> | void;
  pause(): void;
}

export interface GuideVoice {
  /** Start a step's clip. Resolves true if it started, false if muted, refused or missing. */
  play(id: string): Promise<boolean>;
  stop(): void;
}

export function createGuideVoice(
  make: (src: string) => ClipLike = (src) => new Audio(src),
  base: string = import.meta.env.BASE_URL,
): GuideVoice {
  let clip: ClipLike | undefined;
  let watch: ReturnType<typeof setInterval> | undefined;
  const stop = (): void => {
    clearInterval(watch);
    watch = undefined;
    const old = clip;
    clip = undefined;
    if (old) {
      old.onerror = null;
      try { old.pause(); } catch { /* nothing playing */ }
    }
  };
  return {
    stop,
    async play(id) {
      stop();
      if (isGhostVoiceMuted()) return false;
      let mine: ClipLike | undefined;
      try {
        mine = make(base + 'voice/' + id + '.mp3');
        mine.volume = 0.85;
        clip = mine;
        mine.onerror = () => { if (clip === mine) stop(); };
        watch = setInterval(() => { if (isGhostVoiceMuted()) stop(); }, 200);
        await mine.play();
        return clip === mine;
      } catch {
        if (mine && clip === mine) stop();
        return false;
      }
    },
  };
}

// ---------- the guide ----------

export interface GhostGuideOptions {
  search: string;
  voice?: GuideVoice;
  webdriver?: boolean;
}

export interface GhostGuideHandle {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
  destroy(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function textButton(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'ghost-guide-button ' + cls, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export function startGhostGuide(options: GhostGuideOptions): GhostGuideHandle {
  const webdriver = options.webdriver ?? (typeof navigator !== 'undefined' && navigator.webdriver === true);
  const voice = options.voice ?? createGuideVoice();
  const switches = { search: options.search, webdriver };
  let index = -1;
  let retry: (() => void) | undefined;
  let raf = 0;

  const card = el('section', 'ghost-guide');
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Ghost guide');
  card.hidden = true;
  const portrait = el('img', 'ghost-guide-portrait');
  portrait.src = import.meta.env.BASE_URL + 'art/sheet-ghost-portrait.webp';
  portrait.alt = '';
  portrait.width = 56;
  portrait.height = 56;
  const body = el('div', 'ghost-guide-body');
  const count = el('p', 'ghost-guide-count');
  const text = el('p', 'ghost-guide-text');
  text.setAttribute('aria-live', 'polite');
  text.setAttribute('aria-atomic', 'true');
  const back = textButton('Back', 'ghost-guide-back', () => { if (index > 0) show(index - 1); });
  const next = textButton('Next', 'ghost-guide-next', () => advance());
  const skip = textButton('Skip', 'ghost-guide-skip', () => finish());
  const actions = el('div', 'ghost-guide-actions');
  actions.append(back, next, skip);
  body.append(count, text, actions);
  card.append(portrait, body);

  const rings = el('div', 'ghost-guide-rings');
  rings.setAttribute('aria-hidden', 'true');

  const again = textButton('Guide me', 'ghost-guide-again', () => open());
  again.id = 'ghost-guide-again';
  if (showGuideButton(switches)) {
    const mast = document.querySelector('.replay-masthead');
    // Sits just before Record a playtest, so that button keeps its place at the end of the masthead.
    if (mast) mast.insertBefore(again, mast.querySelector('.replay-record'));
    else document.body.append(again);
  }
  document.body.append(rings, card);

  const phone = (): boolean => window.innerWidth <= PHONE_WIDTH;

  function layout(): void {
    raf = 0;
    if (index < 0) return;
    const nodes = PLANS[index].targets.map((t) => t()).filter((n): n is HTMLElement => !!n);
    let boxes = nodes.map(boxOf).filter((b): b is Box => !!b);
    const view = { width: window.innerWidth, height: window.innerHeight };
    const docked = phone();
    card.classList.toggle('is-docked', docked);
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    if (docked) {
      card.style.left = card.style.top = card.style.right = card.style.bottom = '';
      const by = scrollNeeded(boxes, size.height, view.height);
      if (by > 0) {
        window.scrollBy(0, by);
        boxes = nodes.map(boxOf).filter((b): b is Box => !!b);
      }
    } else {
      const spot = placeCard(boxes, size, view);
      card.style.left = spot.left + 'px';
      card.style.top = spot.top + 'px';
      // The stylesheet pins the card to the bottom right; release that, or it stretches between top and bottom.
      card.style.right = card.style.bottom = 'auto';
    }
    rings.replaceChildren(...boxes.map((b) => {
      const ring = el('div', 'ghost-guide-ring');
      Object.assign(ring.style, { left: b.left - 4 + 'px', top: b.top - 4 + 'px', width: b.width + 8 + 'px', height: b.height + 8 + 'px' });
      return ring;
    }));
  }
  function schedule(): void {
    if (index < 0 || raf) return;
    raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(layout) : (layout(), 0);
  }

  function clearRetry(): void {
    retry?.();
    retry = undefined;
  }

  function speak(step: number): void {
    clearRetry();
    const id = GUIDE_LINES[step].id;
    void voice.play(id).then((started) => {
      // Refused (usually autoplay) while step 1 is still showing: try once on the first press.
      if (started || step !== 0 || index !== 0 || isGhostVoiceMuted()) return;
      const onPress = (e: Event): void => {
        if (e.target instanceof Node && card.contains(e.target)) return;
        clearRetry();
        if (index === 0) void voice.play(id);
      };
      document.addEventListener('pointerdown', onPress, true);
      document.addEventListener('keydown', onPress, true);
      retry = () => {
        document.removeEventListener('pointerdown', onPress, true);
        document.removeEventListener('keydown', onPress, true);
      };
    });
  }

  function show(step: number): void {
    index = step;
    const line = GUIDE_LINES[step];
    card.hidden = false;
    card.dataset.step = line.id;
    count.textContent = 'Step ' + (step + 1) + ' of ' + GUIDE_LINES.length;
    text.textContent = line.text;
    next.textContent = step === GUIDE_LINES.length - 1 ? 'Done' : 'Next';
    back.setAttribute('aria-disabled', String(step === 0));
    const first = PLANS[step].targets[0]();
    if (first && !boxOf(first)) first.scrollIntoView?.({ block: 'nearest' });
    layout();
    speak(step);
  }

  function advance(): void {
    if (index < 0) return;
    if (index >= GUIDE_LINES.length - 1) finish();
    else show(index + 1);
  }

  function hide(): void {
    const hadFocus = card.contains(document.activeElement);
    index = -1;
    clearRetry();
    voice.stop();
    card.hidden = true;
    rings.replaceChildren();
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    raf = 0;
    if (hadFocus && again.isConnected) again.focus({ preventScroll: true });
  }

  function finish(): void {
    markGuideSeen();
    hide();
  }

  function open(): void {
    show(0);
  }

  const onEvent = (e: Event): void => {
    if (index < 0 || !PLANS[index].advance(e)) return;
    const from = index;
    // After the page's own handler has run, so the next step lays out against the updated screen.
    setTimeout(() => { if (index === from) advance(); }, 0);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && index >= 0 && !e.defaultPrevented) finish();
  };
  document.addEventListener('click', onEvent, true);
  document.addEventListener('input', onEvent, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);

  if (shouldAutoOpen({ ...switches, seen: guideSeen() })) open();

  return {
    open,
    close: finish,
    get isOpen() { return index >= 0; },
    destroy() {
      hide();
      document.removeEventListener('click', onEvent, true);
      document.removeEventListener('input', onEvent, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      card.remove();
      rings.remove();
      again.remove();
    },
  };
}
