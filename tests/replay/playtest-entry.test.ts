import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecordingStore, isPlaytestMode, isReviewerMode, type StorageLike } from '../../src/recording';
import { startGame } from '../../src/ui/game';
import { stubContext } from './live-capture';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

describe('isPlaytestMode', () => {
  it('is true only for the exact value', () => {
    expect(isPlaytestMode('?mode=playtest')).toBe(true);
    expect(isPlaytestMode('?x=1&mode=playtest')).toBe(true);
    expect(isPlaytestMode('')).toBe(false);
    expect(isPlaytestMode('?mode=reviewer')).toBe(false);
    expect(isPlaytestMode('?mode=Playtest')).toBe(false);
    expect(isPlaytestMode('?mode=playtest2')).toBe(false);
    expect(isPlaytestMode('?playtest')).toBe(false);
  });

  it('wins entry gating over reviewer but the origin stays human', async () => {
    const both = '?mode=reviewer&mode=playtest';
    expect(isPlaytestMode(both)).toBe(true);
    expect(isReviewerMode(both)).toBe(true);
    const { defaultOrigin } = await import('../../src/recording/recorder');
    expect(defaultOrigin(both)).toBe('human');
    expect(defaultOrigin('?mode=playtest')).toBe('human');
    expect(defaultOrigin('?mode=reviewer')).toBe('developer');
    expect(defaultOrigin('')).toBe('human');
  });
});

function setup(search: string) {
  history.replaceState(null, '', `/${search}`);
  const frames: FrameRequestCallback[] = [];
  const raf = vi.fn((cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('requestAnimationFrame', raf);
  const objective = document.createElement('p');
  objective.id = 'objective';
  objective.textContent = 'Find the brass key and leave.';
  const canvas = document.createElement('canvas');
  const controls = document.createElement('div');
  document.body.append(objective, canvas, controls);
  const { ctx, calls } = stubContext();
  const storage = new MemoryStorage();
  const store = new RecordingStore(storage);
  const game = startGame({ canvas, ctx, controls, onHaunt: () => {}, store });
  const runFrames = (t: number): void => {
    const f = frames.splice(0);
    f.forEach((cb) => cb(t));
  };
  const btn = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  return { frames, raf, objective, canvas, controls, calls, storage, store, game, runFrames, btn };
}

const press = (key: string, target: EventTarget = window): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

describe('playtest entry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('shows only the start panel at load: no room, no loop, no recording', () => {
    const s = setup('?mode=playtest');
    const panel = document.getElementById('playtest-start')!;
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('h2')!.textContent).toBe('Playtest');
    expect(panel.textContent).toContain('Find the brass key and leave.');
    expect(panel.textContent).toContain('Arrow keys or WASD to move');
    expect(panel.textContent).toContain('E or Space to pick up');
    expect(panel.textContent).toContain('Q or Escape to end your run early');
    expect(panel.textContent).toContain(
      'Your movement and interactions are recorded anonymously and kept on this device. Exporting a recording is optional.',
    );
    expect(panel.textContent).toContain('Choosing Begin starts two minutes of play.');
    const beginEl = document.getElementById('playtest-begin')!;
    const noteEl = document.getElementById(beginEl.getAttribute('aria-describedby')!)!;
    expect(noteEl.textContent).toBe('Choosing Begin starts two minutes of play.');
    expect(beginEl.textContent).toBe('Begin run');
    const spoilerCheck = panel.textContent!.replace('Find the brass key and leave.', '');
    expect(spoilerCheck).not.toMatch(/door|\bkey\b|key location|ghost|replay|haunt|import|compare/i);
    // One goal text only: the header objective is hidden until Begin.
    expect(s.objective.hidden).toBe(true);
    expect(s.canvas.hidden).toBe(true);
    expect(s.controls.hidden).toBe(true);
    expect(s.calls.length).toBe(0);
    expect(s.raf).not.toHaveBeenCalled();
    s.runFrames(5000);
    expect(s.storage.data.size).toBe(0);
    expect(document.getElementById('reviewer-mode')).toBeNull();
    const labels = [...document.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent);
    expect(labels).toContain('Begin run');
    expect(labels).not.toContain('Haunt my run');
    expect(document.activeElement).toBe(document.getElementById('playtest-begin'));
  });

  it('ignores game keys before Begin', () => {
    const s = setup('?mode=playtest');
    for (const k of ['ArrowRight', 'd', 'e', ' ', 'q', 'Escape']) {
      const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      window.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    }
    s.runFrames(5000);
    expect(s.storage.data.size).toBe(0);
    expect(s.calls.length).toBe(0);
    expect(s.game.lastRecording()).toBeNull();
  });

  it.each([
    ['click', () => document.getElementById('playtest-begin')!.click()],
    ['Enter', () => press('Enter', document.getElementById('playtest-begin')!)],
    [' ', () => press(' ', document.getElementById('playtest-begin')!)],
  ])('Begin via %s starts exactly one session', (_n, activate) => {
    const s = setup('?mode=playtest');
    activate();
    activate(); // a second activation does nothing
    expect(s.raf).toHaveBeenCalledTimes(1);
    expect(s.canvas.hidden).toBe(false);
    expect(s.controls.hidden).toBe(false);
    expect(s.objective.hidden).toBe(false);
    expect(document.getElementById('playtest-start')!.hidden).toBe(true);
    expect(document.activeElement).toBe(s.canvas);
    expect(s.calls.length).toBeGreaterThan(0);
    s.runFrames(1000);
    s.runFrames(1000 + 200);
    s.btn('End run')!.click();
    s.runFrames(1000 + 400);
    const rec = s.game.lastRecording()!;
    expect(rec.origin).toBe('human');
    expect(rec.ticks[0].tick).toBe(0);
    expect(s.store.runIds()).toEqual({ ok: true, value: [rec.runId] });
  });

  it('Play again returns to the start panel and needs Begin again', () => {
    const s = setup('?mode=playtest');
    document.getElementById('playtest-begin')!.click();
    s.runFrames(1000);
    s.btn('End run')!.click();
    s.runFrames(1400);
    expect(s.btn('Haunt my run')!.hidden).toBe(false);
    s.btn('Play again')!.click();
    expect(document.getElementById('playtest-start')!.hidden).toBe(false);
    expect(s.canvas.hidden).toBe(true);
    expect(s.controls.hidden).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('playtest-begin'));
    const n = (s.store.runIds() as { value: string[] }).value.length;
    s.runFrames(5000);
    press('e');
    s.runFrames(6000);
    expect((s.store.runIds() as { value: string[] }).value.length).toBe(n);
    document.getElementById('playtest-begin')!.click();
    expect(s.canvas.hidden).toBe(false);
    expect(s.game.lastRecording()).toBeNull();
  });

  it.each(['', '?mode=reviewer'])('route "%s" still starts the run at load', (search) => {
    const s = setup(search);
    expect(document.getElementById('playtest-start')).toBeNull();
    expect(s.calls.length).toBeGreaterThan(0);
    expect(s.raf).toHaveBeenCalledTimes(1);
    expect(s.canvas.hidden).toBe(false);
    s.runFrames(1000);
    s.btn('End run')!.click();
    s.runFrames(1400);
    expect(s.game.lastRecording()!.origin).toBe(search ? 'developer' : 'human');
  });
});
