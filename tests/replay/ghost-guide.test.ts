import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGuideVoice, GUIDE_SEEN_KEY, guideSeen, markGuideSeen, placeCard, scrollNeeded, shouldAutoOpen,
  showGuideButton, startGhostGuide, type Box, type ClipLike, type GhostGuideHandle, type GuideVoice,
} from '../../src/ui/ghostGuide';
import { GUIDE_LINES } from '../../src/ui/ghostGuideLines';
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
    expect(c).toContain('Lower camera');
    expect(d).toContain('Recording');
    expect(d).toContain('Record a playtest');
  });

  it('is not matched by the existing ghost voice observer', () => {
    for (const l of GUIDE_LINES) expect(ghostLineFor(l.text)).toBeNull();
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

  it('computes how far to scroll a target above a docked card', () => {
    expect(scrollNeeded([], 150, 600)).toBe(0);
    expect(scrollNeeded([{ left: 0, top: 100, width: 10, height: 10 }], 150, 600)).toBe(0);
    expect(scrollNeeded([{ left: 0, top: 500, width: 10, height: 40 }], 150, 600)).toBe(102);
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
        <button id="belfry-preview" type="button">Compare cameras</button>
        <figure id="belfry-recorded-fig">Player’s view</figure>
      </section>`;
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
    click('#belfry-preview'); // not what step 2 asks
    await tick();
    expect(stepId()).toBe('guide-2');
    click('#belfry-marker-takeoff');
    await tick();
    expect(stepId()).toBe('guide-3');
    click('#belfry-preview');
    await tick();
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
