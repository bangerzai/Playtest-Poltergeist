/** First-visit guide: the sheet ghost walks a visitor through the Belfry replay in four short steps. */
import './ghostGuide.css';
import { GUIDE_LINES, GUIDE_STEP_3_OPEN, type GuideLine } from './ghostGuideLines';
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

const unionOf = (boxes: Box[]) => boxes.length ? {
  left: Math.min(...boxes.map((t) => t.left)),
  top: Math.min(...boxes.map((t) => t.top)),
  bottom: Math.max(...boxes.map((t) => t.top + t.height)),
} : null;

/**
 * First of: below the targets, above them, below and above the `avoid` boxes, then the four corners; the first that
 * misses every target and every `avoid` box. `avoid` boxes get no ring; they are what the visitor must still see (the
 * comparison pictures). If nothing misses everything, the first position that misses the `avoid` boxes wins.
 */
export function placeCard(
  targets: Box[], card: { width: number; height: number }, view: { width: number; height: number }, avoid: Box[] = [],
): { left: number; top: number } {
  const maxLeft = Math.max(GAP, view.width - card.width - GAP);
  const maxTop = Math.max(GAP, view.height - card.height - GAP);
  const clamp = (n: number, hi: number) => Math.min(Math.max(GAP, n), hi);
  const candidates: { left: number; top: number }[] = [];
  for (const union of [unionOf(targets), unionOf(avoid)]) {
    if (!union) continue;
    candidates.push({ left: clamp(union.left, maxLeft), top: union.bottom + GAP * 1.5 });
    candidates.push({ left: clamp(union.left, maxLeft), top: union.top - card.height - GAP * 1.5 });
  }
  const corners = [
    { left: maxLeft, top: maxTop }, { left: GAP, top: maxTop },
    { left: maxLeft, top: GAP }, { left: GAP, top: GAP },
  ];
  candidates.push(...corners);
  const inView = (c: { left: number; top: number }) => c.top >= GAP && c.top <= maxTop;
  const misses = (c: { left: number; top: number }, boxes: Box[]) => !boxes.some((t) => overlaps({ ...c, ...card }, t, GAP / 2));
  return candidates.find((c) => inView(c) && misses(c, avoid) && misses(c, targets))
    ?? candidates.find((c) => inView(c) && misses(c, avoid))
    ?? corners[0];
}

/** Pixels to scroll so the lowest target sits above a card docked to the bottom edge. */
export function scrollNeeded(targets: Box[], cardHeight: number, viewHeight: number): number {
  if (!targets.length) return 0;
  const bottom = Math.max(...targets.map((t) => t.top + t.height));
  return Math.max(0, Math.ceil(bottom + GAP - (viewHeight - cardHeight)));
}

/**
 * Scroll for a docked card that keeps the targets and the `avoid` boxes above it. If that would push the highest of
 * them off the top, the `avoid` boxes alone decide: the pictures stay clear before anything else.
 */
export function dockScroll(targets: Box[], avoid: Box[], cardHeight: number, viewHeight: number): number {
  const all = [...targets, ...avoid];
  const by = scrollNeeded(all, cardHeight, viewHeight);
  if (!avoid.length || !all.length || Math.min(...all.map((b) => b.top)) - by >= 0) return by;
  return scrollNeeded(avoid, cardHeight, viewHeight);
}

/**
 * Scroll for a step that has just been shown. If a target is above the top edge, scroll up just far enough to bring the
 * highest one on screen; then, for a docked card, `dockScroll` runs on the boxes as they will be. Negative is up.
 * Only used when a step first shows, so the guide never fights someone who is scrolling.
 */
export function stepScroll(targets: Box[], avoid: Box[], cardHeight: number, viewHeight: number, docked: boolean): number {
  const up = targets.length ? Math.min(0, Math.floor(Math.min(...targets.map((t) => t.top)) - GAP)) : 0;
  if (!docked) return up;
  const shift = (b: Box): Box => ({ ...b, top: b.top - up });
  return up + dockScroll(targets.map(shift), avoid.map(shift), cardHeight, viewHeight);
}

// ---------- steps ----------

type Finder = () => HTMLElement | null;

/** What a step shows on the screen as it is now. */
export interface StepForm {
  line: GuideLine;
  /** Finds what the step points at, widened to the control's wrapper where one helps the ring. */
  targets: Finder[];
  /** What the card must not cover. No ring. */
  avoid: Finder[];
}

interface StepPlan {
  form: () => StepForm;
  /** True when this event may be the visitor doing what the step asks. */
  advance: (event: Event) => boolean;
  /** Checked after the page has handled that event: false keeps the step and shows its form again. */
  done?: () => boolean;
}

const hit = (event: Event, selector: string): boolean =>
  event.target instanceof Element && !!event.target.closest(selector);

const byId = (id: string): Finder => () => document.getElementById(id);
const closestOf = (id: string, selector: string): Finder => () => document.getElementById(id)?.closest<HTMLElement>(selector) ?? null;
const lensPictures: Finder = () => document.querySelector<HTMLElement>('#belfry-lens .lens-glass');

/** The Belfry screen marks Compare cameras pressed while the comparison is open. */
export const comparisonOpen = (): boolean => document.getElementById('belfry-preview')?.getAttribute('aria-pressed') === 'true';

const fixed = (line: GuideLine, targets: Finder[], avoid: Finder[] = []) => (): StepForm => ({ line, targets, avoid });

const PLANS: StepPlan[] = [
  {
    form: fixed(GUIDE_LINES[0], [byId('belfry-play-pause'), closestOf('belfry-tick', '.replay-track')]),
    advance: (e) => (e.type === 'click' && hit(e, '#belfry-play-pause')) || (e.type === 'input' && hit(e, '#belfry-tick')),
  },
  {
    form: fixed(GUIDE_LINES[1], [byId('belfry-marker-takeoff'), byId('belfry-recorded-fig')]),
    advance: (e) => e.type === 'click' && hit(e, '#belfry-marker-takeoff'),
  },
  {
    // With the comparison already open there is nothing to press: point at the pictures and keep the card off them.
    form: () => comparisonOpen()
      ? { line: GUIDE_STEP_3_OPEN, targets: [lensPictures], avoid: [lensPictures] }
      : { line: GUIDE_LINES[2], targets: [byId('belfry-preview')], avoid: [] },
    advance: (e) => e.type === 'click' && hit(e, '#belfry-preview'),
    // Only a press that opens the comparison moves on; one that closes it returns step 3 to its ordinary form.
    done: comparisonOpen,
  },
  {
    form: fixed(GUIDE_LINES[3], [closestOf('belfry-recording', 'label')], [lensPictures]),
    advance: () => false,
  },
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
  let form: StepForm | undefined;

  /** `fresh` is true when a step (or step 3's other form) has just been shown; only then may the page scroll up. */
  function layout(fresh = false): void {
    raf = 0;
    if (index < 0 || !form) return;
    const found = (finders: Finder[]) => finders.map((t) => t()).filter((n): n is HTMLElement => !!n);
    const measure = (nodes: HTMLElement[]) => nodes.map(boxOf).filter((b): b is Box => !!b);
    const nodes = found(form.targets), avoidNodes = found(form.avoid);
    let boxes = measure(nodes), avoidBoxes = measure(avoidNodes);
    const view = { width: window.innerWidth, height: window.innerHeight };
    const docked = phone();
    card.classList.toggle('is-docked', docked);
    if (docked) card.style.left = card.style.top = card.style.right = card.style.bottom = '';
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    const by = fresh ? stepScroll(boxes, avoidBoxes, size.height, view.height, docked)
      : docked ? dockScroll(boxes, avoidBoxes, size.height, view.height) : 0;
    if (by !== 0) {
      window.scrollBy(0, by);
      boxes = measure(nodes);
      avoidBoxes = measure(avoidNodes);
    }
    if (!docked) {
      const spot = placeCard(boxes, size, view, avoidBoxes);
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
    raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => layout()) : (layout(), 0);
  }

  function clearRetry(): void {
    retry?.();
    retry = undefined;
  }

  function speak(step: number, id: string): void {
    clearRetry();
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
    form = PLANS[step].form();
    const line = form.line;
    card.hidden = false;
    card.dataset.step = GUIDE_LINES[step].id;
    card.dataset.line = line.id;
    count.textContent = 'Step ' + (step + 1) + ' of ' + GUIDE_LINES.length;
    text.textContent = line.text;
    next.textContent = step === GUIDE_LINES.length - 1 ? 'Done' : 'Next';
    back.setAttribute('aria-disabled', String(step === 0));
    const first = form.targets[0]?.();
    if (first && !boxOf(first)) first.scrollIntoView?.({ block: 'nearest' });
    layout(true);
    speak(step, line.id);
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
    if (index < 0) return;
    const plan = PLANS[index];
    const asked = plan.advance(e);
    // Compare cameras opens or closes the lens and moves the screen under the card on any step.
    const moves = e.type === 'click' && hit(e, '#belfry-preview');
    if (!asked && !moves) return;
    const from = index;
    // After the page's own handler has run, so the next step lays out against the updated screen.
    setTimeout(() => {
      if (index !== from) return;
      if (asked && (!plan.done || plan.done())) advance();
      else if (form && plan.form().line !== form.line) show(index);
      else schedule();
    }, 0);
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
