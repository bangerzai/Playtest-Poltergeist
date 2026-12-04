import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startBelfry } from '../../src/belfry/app';
import {
  createGuideVoice, dockScroll, GUIDE_SEEN_KEY, guideSeen, markGuideSeen, placeCard, scrollNeeded, shouldAutoOpen,
  showGuideButton, startGhostGuide, stepScroll, type Box, type ClipLike, type GhostGuideHandle, type GuideVoice,
} from '../../src/ui/ghostGuide';
import { GUIDE_LINES, GUIDE_STEP_3_OPEN } from '../../src/ui/ghostGuideLines';
import { ghostLineFor } from '../../src/ui/ghostVoiceLines';
import { REPLAY_SOUND_MUTE_KEY } from '../../src/ui/replaySound';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe('guide lines', () => {
  it('has four ordered, filename-safe ids with text and spoken lines', () => {
    expect(GUIDE_LINES.map((l) => l.id)).toEqual(['guide-1', 'guide-2', 'guide-3', 'guide-4']);
    for (const l of GUIDE_LINES) {
      expect(l.id).toMatch(/^[a-z0-9-]+$/);
      expect(l.text.length).toBeGreaterThan(20);
      expect(l.spoken.length).toBeGreaterThan(20);
    }
  });

  it('keeps the ghost plain: no exclamation marks, no emoji, sentence case', () => {
    for (const l of GUIDE_LINES) {
      for (const s of [l.text, l.spoken]) {
        expect(s).not.toContain('!');
        expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(s[0]).toBe(s[0].toUpperCase());
      }
    }
  });

  it('names the controls the screen labels', () => {
    const [a, b, c, d] = GUIDE_LINES.map((l) => l.text);
    expect(a).toContain('Play');
    expect(a).toContain('timeline');
    expect(b).toContain('Takeoff');
    expect(b).toContain('player’s view');
    expect(c).toContain('Compare cameras');
    expect(d).toContain('Recording');
    expect(d).toContain('Record a playtest');
  });

  it('asks step 3 for one press, Compare cameras, and says the same aloud', () => {
    expect(GUIDE_LINES[2]).toEqual({
      id: 'guide-3',
      text: 'Press Compare cameras. Same ghost, same moment, one change.',
      spoken: 'Press Compare cameras. Same ghost, same moment, one change.',
    });
  });

  it('keeps the open form of step 3 beside the four lines, asking for no press', () => {
    expect(GUIDE_STEP_3_OPEN).toEqual({
      id: 'guide-3-open',
      text: 'The comparison is open. Same ghost, same moment, one change.',
      spoken: 'Same ghost, same moment, one change.',
    });
    expect(GUIDE_LINES).toHaveLength(4);
    expect(GUIDE_LINES).not.toContain(GUIDE_STEP_3_OPEN);
    expect(GUIDE_STEP_3_OPEN.text).not.toMatch(/\bpress\b/i);
    expect(GUIDE_STEP_3_OPEN.spoken).not.toMatch(/\bpress\b/i);
  });

  it('is not matched by the existing ghost voice observer', () => {
    for (const l of [...GUIDE_LINES, GUIDE_STEP_3_OPEN]) expect(ghostLineFor(l.text)).toBeNull();
  });
});

describe('guide lines against the Belfry replay screen', () => {
  afterEach(() => { document.body.replaceChildren(); localStorage.clear(); });

  /** Names a line tells the visitor to press: after "Press", "press", "then" or "Stop at", up to a comma, full stop, "and" or "then". */
  const pressed = (line: string): string[] =>
    [...line.matchAll(/\b(?:[Pp]ress|then|Stop at) ([A-Z][\w’]*(?: [\w’]+)*?)(?=[,.]| and | then |$)/g)].map((m) => m[1]);

  /** Selectors replayDesk.css hides at every width: rules outside its media queries that set display:none. */
  async function hiddenAtDesktop(): Promise<string[]> {
    const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
    const outside = readFileSync('src/styles/replayDesk.css', 'utf8').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    return [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /display\s*:\s*none/.test(body))
      .flatMap(([, selectors]) => selectors.split(',').map((s: string) => s.trim()).filter(Boolean));
  }

  /** Text of every button the Belfry replay screen shows at desktop width, with the comparison closed and open. */
  async function desktopButtons(): Promise<Set<string>> {
    const host = document.createElement('div');
    document.body.append(host);
    startBelfry(host, '?mode=judge&replay=belfry&guide=0');
    const hidden = await hiddenAtDesktop();
    const shown = (b: Element) => !b.closest('[hidden]') && !hidden.some((s) => { try { return !!b.closest(s); } catch { return false; } });
    const read = () => [...host.querySelectorAll('button')].filter(shown).map((b) => b.textContent!.trim());
    const closed = read();
    host.querySelector<HTMLButtonElement>('#belfry-preview')!.click();
    expect(host.querySelector('#belfry-preview')!.getAttribute('aria-pressed')).toBe('true');
    return new Set([...closed, ...read()]);
  }

  it('reads the phone-only switch as hidden from the stylesheet', async () => {
    expect(await hiddenAtDesktop()).toContain('.lens-switch');
  });

  it('names only controls the screen has as a button at desktop width', async () => {
    const buttons = await desktopButtons();
    expect(buttons.has('Compare cameras')).toBe(true);
    expect(buttons.has('Back to ghost trail')).toBe(true);
    // The first wording of step 3 named the Lower camera picture's caption, which is a button only at phone width.
    expect(pressed('Press Compare cameras, then Lower camera. Same ghost, same moment, one change.')).toEqual(['Compare cameras', 'Lower camera']);
    expect(buttons.has('Lower camera')).toBe(false);
    const named = [...GUIDE_LINES, GUIDE_STEP_3_OPEN].flatMap((l) => pressed(l.text));
    expect(named).toEqual(['Play', 'Takeoff', 'Compare cameras', 'Record a playtest']);
    for (const name of named) expect(buttons, name).toContain(name);
  });
});

describe('seen flag and switches', () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

  it('stores and reads the flag', () => {
    expect(guideSeen()).toBe(false);
    markGuideSeen();
    expect(localStorage.getItem(GUIDE_SEEN_KEY)).toBe('1');
    expect(guideSeen()).toBe(true);
  });

  it('treats storage that throws as not seen, and does not throw on write', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(guideSeen()).toBe(false);
    expect(() => markGuideSeen()).not.toThrow();
  });

  it.each([
    ['?mode=judge', false, false, true],
    ['?mode=judge', false, true, false],
    ['?mode=judge&guide=1', false, true, true],
    ['?mode=judge&guide=0', false, false, false],
    ['?mode=judge', true, false, false],
    ['?mode=judge&guide=1', true, true, true],
    ['?mode=judge&guide=0', true, false, false],
  ])('auto-open for %s (webdriver %s, seen %s) is %s', (search, webdriver, seen, expected) => {
    expect(shouldAutoOpen({ search, webdriver, seen })).toBe(expected);
  });

  it('adds the Guide me button except for automated pages without guide=1', () => {
    expect(showGuideButton({ search: '?mode=judge', webdriver: false })).toBe(true);
    expect(showGuideButton({ search: '?mode=judge', webdriver: true })).toBe(false);
    expect(showGuideButton({ search: '?mode=judge&guide=1', webdriver: true })).toBe(true);
  });
});

describe('placement', () => {
  const view = { width: 1200, height: 800 };
  const card = { width: 380, height: 150 };
  const hits = (a: Box, b: Box) =>
    a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

  it('puts the card below a target when there is room', () => {
    const t: Box = { left: 100, top: 100, width: 80, height: 40 };
    const p = placeCard([t], card, view);
    expect(p.top).toBeGreaterThanOrEqual(140);
  });

  it('puts the card above a target near the bottom edge', () => {
    const t: Box = { left: 100, top: 700, width: 80, height: 40 };
    const p = placeCard([t], card, view);
    expect(p.top + card.height).toBeLessThanOrEqual(700);
  });

  it('never overlaps the targets across a grid of positions', () => {
    for (let x = 0; x <= 1000; x += 125) {
      for (let y = 0; y <= 700; y += 100) {
        const targets: Box[] = [{ left: x, top: y, width: 150, height: 60 }, { left: 1000 - x, top: 700 - y, width: 120, height: 200 }];
        const p = placeCard(targets, card, view);
        for (const t of targets) expect(hits({ ...p, ...card }, t)).toBe(false);
        expect(p.left).toBeGreaterThanOrEqual(0);
        expect(p.left + card.width).toBeLessThanOrEqual(view.width);
      }
    }
  });

  it('misses the extra boxes as well as the targets across a grid of positions', () => {
    const pictures: Box = { left: 40, top: 260, width: 1120, height: 270 };
    for (let x = 0; x <= 1000; x += 125) {
      for (let y = 0; y <= 700; y += 100) {
        const target: Box = { left: x, top: y, width: 150, height: 60 };
        const p = placeCard([target], card, view, [pictures]);
        expect(hits({ ...p, ...card }, pictures)).toBe(false);
      }
    }
  });

  it('misses the extra boxes first when nothing misses everything, and still returns a position', () => {
    const everywhere: Box = { left: 0, top: 0, width: 1200, height: 800 };
    const pictures: Box = { left: 0, top: 0, width: 1200, height: 500 };
    const p = placeCard([everywhere], card, view, [pictures]);
    expect(hits({ ...p, ...card }, pictures)).toBe(false);
    const q = placeCard([everywhere], card, view, [everywhere]);
    expect(Number.isFinite(q.left) && Number.isFinite(q.top)).toBe(true);
    expect(q).toEqual({ left: view.width - card.width - 12, top: view.height - card.height - 12 });
  });

  it('computes how far to scroll a target above a docked card', () => {
    expect(scrollNeeded([], 150, 600)).toBe(0);
    expect(scrollNeeded([{ left: 0, top: 100, width: 10, height: 10 }], 150, 600)).toBe(0);
    expect(scrollNeeded([{ left: 0, top: 500, width: 10, height: 40 }], 150, 600)).toBe(102);
  });

  it('scrolls the pictures above a docked card too, and keeps them clear first when everything cannot fit', () => {
    const label: Box = { left: 0, top: 100, width: 300, height: 40 };
    const pictures: Box = { left: 0, top: 300, width: 340, height: 200 };
    expect(dockScroll([label], [], 150, 600)).toBe(0);
    expect(dockScroll([label], [pictures], 150, 600)).toBe(scrollNeeded([pictures], 150, 600));
    expect(dockScroll([label], [pictures], 150, 600)).toBe(62);
    const high: Box = { left: 0, top: 10, width: 300, height: 40 };
    expect(dockScroll([high], [pictures], 150, 600)).toBe(62);
    expect(dockScroll([pictures], [pictures], 150, 600)).toBe(62);
  });

  it('scrolls up when a step first shows with a target above the top, then keeps the pictures above a docked card', () => {
    // Measured at 375 × 812 on step 4: Recording at −35..9, the lens's pictures at about 281..430, docked card 167 tall.
    const recording: Box = { left: 12, top: -35, width: 340, height: 44 };
    const pictures: Box = { left: 12, top: 281, width: 350, height: 149 };
    const by = stepScroll([recording], [pictures], 167, 812, true);
    expect(by).toBe(-47);
    expect(recording.top - by).toBeGreaterThanOrEqual(0);
    expect(pictures.top + pictures.height - by).toBeLessThanOrEqual(812 - 167);
    // Wide: the same scroll up; no docked card to clear.
    expect(stepScroll([recording], [pictures], 167, 812, false)).toBe(-47);
    // A target on screen: nothing moves up; a covered target below still scrolls down as before.
    const low: Box = { left: 0, top: 500, width: 10, height: 40 };
    expect(stepScroll([low], [], 150, 600, true)).toBe(scrollNeeded([low], 150, 600));
    expect(stepScroll([low], [], 150, 600, false)).toBe(0);
    expect(stepScroll([], [], 150, 600, true)).toBe(0);
    // Up first, then down when the targets and pictures cannot all fit: the pictures decide.
    const tall: Box = { left: 0, top: 200, width: 300, height: 300 };
    const top: Box = { left: 0, top: -100, width: 300, height: 40 };
    expect(stepScroll([top], [tall], 150, 600, true)).toBe(-112 + scrollNeeded([{ ...tall, top: 312 }], 150, 600));
  });
});

describe('guide voice', () => {
  afterEach(() => localStorage.clear());

  function fake(play: () => Promise<void> | void = () => {}) {
    const made: string[] = [];
    const clips: (ClipLike & { paused: boolean })[] = [];
    const make = (src: string) => {
      made.push(src);
      const c = { volume: 1, onerror: null as unknown, paused: false, play: vi.fn(play), pause() { this.paused = true; } };
      clips.push(c);
      return c;
    };
    return { made, clips, voice: createGuideVoice(make, '/base/') };
  }

  it('plays the clip at BASE_URL + voice/<id>.mp3 and stops it', async () => {
    const f = fake();
    expect(await f.voice.play('guide-1')).toBe(true);
    expect(f.made).toEqual(['/base/voice/guide-1.mp3']);
    f.voice.stop();
    expect(f.clips[0].paused).toBe(true);
  });

  it('stops the previous clip when the next starts', async () => {
    const f = fake();
    await f.voice.play('guide-1');
    await f.voice.play('guide-2');
    expect(f.clips[0].paused).toBe(true);
    expect(f.clips[1].paused).toBe(false);
    f.voice.stop();
  });

  it('stays silent when muted', async () => {
    localStorage.setItem(REPLAY_SOUND_MUTE_KEY, '1');
    const f = fake();
    expect(await f.voice.play('guide-1')).toBe(false);
    expect(f.made).toEqual([]);
  });

  it('reports false when the browser refuses or the clip is missing, without throwing', async () => {
    const f = fake(() => Promise.reject(new Error('NotAllowedError')));
    expect(await f.voice.play('guide-1')).toBe(false);
    const g = createGuideVoice(() => { throw new Error('no Audio'); }, '/');
    expect(await g.play('guide-1')).toBe(false);
  });

  it('stops a playing clip when the app is muted mid-clip', async () => {
    vi.useFakeTimers();
    try {
      const f = fake();
      await f.voice.play('guide-1');
      localStorage.setItem(REPLAY_SOUND_MUTE_KEY, '1');
      vi.advanceTimersByTime(250);
      expect(f.clips[0].paused).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('guide card', () => {
  let guide: GhostGuideHandle | undefined;
  let plays: string[];
  let stops: number;
  let refuse: boolean;
  const voice: GuideVoice = {
    play: async (id) => { plays.push(id); return !refuse; },
    stop: () => { stops += 1; },
  };

  /** The slice of the Belfry replay screen the guide points at. */
  function screen() {
    document.body.innerHTML = `
      <header class="replay-masthead"><h1>Playtest Poltergeist</h1><button id="belfry-record-run" type="button">Record a playtest</button></header>
      <section id="belfry-replay" class="replay-desk">
        <label class="replay-picker">Recording<select id="belfry-recording"><option>a</option></select></label>
        <div class="replay-transport"><button id="belfry-play-pause" type="button">Play</button>
          <div class="replay-track"><input id="belfry-tick" type="range"></div></div>
        <button id="belfry-marker-takeoff" type="button">Takeoff</button>
        <button id="belfry-preview" type="button" aria-pressed="false">Compare cameras</button>
        <section id="belfry-lens" class="inspection-lens" hidden><div class="lens-glass"><figure>Player’s camera</figure><figure>Lower camera</figure></div></section>
        <figure id="belfry-recorded-fig">Player’s view</figure>
      </section>`;
    // As on the Belfry screen: the button opens and closes the comparison and says so.
    const preview = q<HTMLButtonElement>('#belfry-preview');
    preview.addEventListener('click', () => {
      const open = preview.getAttribute('aria-pressed') !== 'true';
      preview.setAttribute('aria-pressed', String(open));
      preview.textContent = open ? 'Back to ghost trail' : 'Compare cameras';
      q('#belfry-lens').hidden = !open;
    });
  }
  const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const card = () => q('.ghost-guide');
  const stepId = () => card().dataset.step;
  const click = (id: string) => q(id).click();
  const start = (search = '?mode=judge', webdriver = false) => (guide = startGhostGuide({ search, voice, webdriver }));

  beforeEach(() => {
    screen();
    plays = [];
    stops = 0;
    refuse = false;
    localStorage.clear();
  });
  afterEach(() => {
    guide?.destroy();
    guide = undefined;
    document.body.replaceChildren();
    localStorage.clear();
  });

  it('opens at step 1 on a first visit with a labelled region and a polite live step text', () => {
    start();
    expect(guide!.isOpen).toBe(true);
    expect(stepId()).toBe('guide-1');
    expect(card().getAttribute('role')).toBe('region');
    expect(card().getAttribute('aria-label')).toBeTruthy();
    const live = q('.ghost-guide-text');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe(GUIDE_LINES[0].text);
    expect(card().querySelector('img')?.getAttribute('src')).toContain('art/sheet-ghost-portrait.webp');
    expect(document.querySelector('.replay-masthead #ghost-guide-again')?.textContent).toBe('Guide me');
  });

  it('keeps the ring layer hidden from assistive technology and does not take focus', () => {
    const before = document.activeElement;
    start();
    expect(q('.ghost-guide-rings').getAttribute('aria-hidden')).toBe('true');
    expect(document.activeElement).toBe(before);
    q<HTMLButtonElement>('.ghost-guide-next').focus();
    click('.ghost-guide-next');
    expect(document.activeElement).toBe(q('.ghost-guide-next'));
  });

  it('does not open when seen, or with guide=0, or under webdriver', () => {
    localStorage.setItem(GUIDE_SEEN_KEY, '1');
    start();
    expect(guide!.isOpen).toBe(false);
    guide!.destroy();
    localStorage.clear();
    start('?mode=judge&guide=0');
    expect(guide!.isOpen).toBe(false);
    guide!.destroy();
    start('?mode=judge', true);
    expect(guide!.isOpen).toBe(false);
    expect(document.getElementById('ghost-guide-again')).toBeNull();
  });

  it('opens with guide=1 even when seen or automated', () => {
    localStorage.setItem(GUIDE_SEEN_KEY, '1');
    start('?mode=judge&guide=1', true);
    expect(guide!.isOpen).toBe(true);
  });

  it('walks through the four steps with Next and finishes with Done', () => {
    start();
    expect(q('.ghost-guide-next').textContent).toBe('Next');
    for (const id of ['guide-2', 'guide-3', 'guide-4']) {
      click('.ghost-guide-next');
      expect(stepId()).toBe(id);
    }
    expect(q('.ghost-guide-next').textContent).toBe('Done');
    click('.ghost-guide-next');
    expect(guide!.isOpen).toBe(false);
    expect(card().hidden).toBe(true);
    expect(guideSeen()).toBe(true);
  });

  it('goes back, and Back does nothing on step 1', () => {
    start();
    click('.ghost-guide-back');
    expect(stepId()).toBe('guide-1');
    expect(q('.ghost-guide-back').getAttribute('aria-disabled')).toBe('true');
    click('.ghost-guide-next');
    expect(q('.ghost-guide-back').getAttribute('aria-disabled')).toBe('false');
    click('.ghost-guide-back');
    expect(stepId()).toBe('guide-1');
  });

  it('moves on when the visitor does what the step asks', async () => {
    start();
    click('#belfry-play-pause');
    await tick();
    expect(stepId()).toBe('guide-2');
    click('#belfry-preview'); // not what step 2 asks: it opens the comparison
    await tick();
    expect(stepId()).toBe('guide-2');
    click('#belfry-preview'); // and closes it again
    await tick();
    expect(stepId()).toBe('guide-2');
    click('#belfry-marker-takeoff');
    await tick();
    expect(stepId()).toBe('guide-3');
    click('#belfry-preview');
    await tick();
    expect(stepId()).toBe('guide-4');
  });

  const rect = (b: Box) => ({ ...b, x: b.left, y: b.top, right: b.left + b.width, bottom: b.top + b.height, toJSON: () => b }) as DOMRect;
  const ringBoxes = () => [...document.querySelectorAll<HTMLElement>('.ghost-guide-ring')].map((r) => [r.style.left, r.style.top, r.style.width, r.style.height]);
  const toStep3 = () => { click('.ghost-guide-next'); click('.ghost-guide-next'); };

  it('shows step 3 in its open form when the comparison is already open, and asks for no press', async () => {
    vi.spyOn(q('#belfry-lens .lens-glass'), 'getBoundingClientRect').mockReturnValue(rect({ left: 100, top: 200, width: 600, height: 150 }));
    vi.spyOn(q('#belfry-preview'), 'getBoundingClientRect').mockReturnValue(rect({ left: 20, top: 40, width: 160, height: 40 }));
    start();
    click('#belfry-preview'); // opened during step 1: not what step 1 asks
    await tick();
    expect(stepId()).toBe('guide-1');
    toStep3();
    expect(stepId()).toBe('guide-3');
    expect(card().dataset.line).toBe('guide-3-open');
    expect(q('.ghost-guide-text').textContent).toBe('The comparison is open. Same ghost, same moment, one change.');
    expect(q('.ghost-guide-count').textContent).toBe('Step 3 of 4');
    expect(plays.at(-1)).toBe('guide-3-open');
    // The ring goes round the lens's pictures, not round the button.
    expect(ringBoxes()).toEqual([['96px', '196px', '608px', '158px']]);
    click('.ghost-guide-next');
    expect(stepId()).toBe('guide-4');
    click('.ghost-guide-back');
    expect(card().dataset.line).toBe('guide-3-open');
    vi.restoreAllMocks();
  });

  it('a press that closes the comparison during step 3 stays on step 3 and returns it to its ordinary form', async () => {
    vi.spyOn(q('#belfry-preview'), 'getBoundingClientRect').mockReturnValue(rect({ left: 20, top: 40, width: 160, height: 40 }));
    start();
    click('#belfry-preview');
    toStep3();
    expect(card().dataset.line).toBe('guide-3-open');
    click('#belfry-preview'); // Back to ghost trail
    await tick();
    expect(q('#belfry-preview').getAttribute('aria-pressed')).toBe('false');
    expect(stepId()).toBe('guide-3');
    expect(card().dataset.line).toBe('guide-3');
    expect(q('.ghost-guide-text').textContent).toBe(GUIDE_LINES[2].text);
    expect(plays.at(-1)).toBe('guide-3');
    expect(ringBoxes()).toEqual([['16px', '36px', '168px', '48px']]);
    vi.restoreAllMocks();
  });

  it('scrolls up to a target above the top only when the step first shows, never on a later scroll', async () => {
    vi.spyOn(q('label.replay-picker'), 'getBoundingClientRect').mockReturnValue(rect({ left: 12, top: -35, width: 340, height: 44 }));
    const scrolls: number[] = [];
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(((_x: number, y: number) => { scrolls.push(y); }) as typeof window.scrollBy);
    start();
    toStep3();
    expect(scrolls).toEqual([]);
    click('.ghost-guide-next');
    expect(stepId()).toBe('guide-4');
    expect(scrolls).toEqual([-47]);
    window.dispatchEvent(new Event('scroll'));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(scrolls).toEqual([-47]);
    scrollBy.mockRestore();
    vi.restoreAllMocks();
  });

  it('a press that opens the comparison during step 3 moves to step 4', async () => {
    start();
    toStep3();
    expect(card().dataset.line).toBe('guide-3');
    click('#belfry-preview');
    await tick();
    expect(q('#belfry-preview').getAttribute('aria-pressed')).toBe('true');
    expect(stepId()).toBe('guide-4');
  });

  it('moves on from step 1 when the timeline is scrubbed, once per move', async () => {
    start();
    const slider = q<HTMLInputElement>('#belfry-tick');
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(stepId()).toBe('guide-2');
  });

  it('leaves the page behaviour alone: the page handler still runs and the event is not stopped', async () => {
    const seen = vi.fn((e: Event) => e.defaultPrevented);
    q('#belfry-play-pause').addEventListener('click', seen);
    start();
    click('#belfry-play-pause');
    expect(seen).toHaveReturnedWith(false);
  });

  it('Skip closes and remembers; the guide does not reopen by itself, Guide me reopens at step 1', () => {
    start();
    click('.ghost-guide-next');
    click('.ghost-guide-skip');
    expect(guide!.isOpen).toBe(false);
    expect(localStorage.getItem(GUIDE_SEEN_KEY)).toBe('1');
    guide!.destroy();
    start();
    expect(guide!.isOpen).toBe(false);
    click('#ghost-guide-again');
    expect(guide!.isOpen).toBe(true);
    expect(stepId()).toBe('guide-1');
  });

  it('Escape closes and remembers', () => {
    start();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(guide!.isOpen).toBe(false);
    expect(guideSeen()).toBe(true);
  });

  it('moves focus to Guide me only when the focused card button disappears from view', () => {
    start();
    const skip = q<HTMLButtonElement>('.ghost-guide-skip');
    skip.focus();
    skip.click();
    expect(document.activeElement).toBe(q('#ghost-guide-again'));
    click('#ghost-guide-again');
    q<HTMLButtonElement>('#belfry-play-pause').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).toBe(q('#belfry-play-pause'));
  });

  it('works when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
      start();
      expect(guide!.isOpen).toBe(true);
      expect(() => click('.ghost-guide-skip')).not.toThrow();
      expect(guide!.isOpen).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('still shows the step when a target is missing', () => {
    document.getElementById('belfry-preview')!.remove();
    start();
    click('.ghost-guide-next');
    click('.ghost-guide-next');
    expect(stepId()).toBe('guide-3');
    expect(q('.ghost-guide-text').textContent).toBe(GUIDE_LINES[2].text);
  });

  it('plays each step clip when it appears and stops it on change and close', () => {
    start();
    expect(plays).toEqual(['guide-1']);
    const stopsAfterOpen = stops;
    click('.ghost-guide-next');
    expect(plays).toEqual(['guide-1', 'guide-2']);
    expect(stops).toBeGreaterThanOrEqual(stopsAfterOpen);
    const beforeClose = stops;
    click('.ghost-guide-skip');
    expect(stops).toBeGreaterThan(beforeClose);
  });

  it('retries a refused step 1 clip on the first press, not from the card, and only once', async () => {
    refuse = true;
    start();
    await tick();
    expect(plays).toEqual(['guide-1']);
    q('.ghost-guide-next').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(plays).toEqual(['guide-1']);
    refuse = false;
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(plays).toEqual(['guide-1', 'guide-1']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(plays).toEqual(['guide-1', 'guide-1']);
  });

  it('does not retry the refused clip once step 1 is no longer showing', async () => {
    refuse = true;
    start();
    await tick();
    click('.ghost-guide-next');
    await tick();
    plays.length = 0;
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(plays).toEqual([]);
  });

  it('removes its elements when destroyed', () => {
    start();
    guide!.destroy();
    expect(document.querySelector('.ghost-guide')).toBeNull();
    expect(document.querySelector('.ghost-guide-rings')).toBeNull();
    expect(document.getElementById('ghost-guide-again')).toBeNull();
  });
});
