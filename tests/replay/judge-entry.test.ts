import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledFixtures, defaultOrigin, isJudgeMode, isPlaytestMode, isReviewerMode, RecordingStore } from '../../src/recording';
import { stateAt, type Scheduler } from '../../src/replay';
import { buildScene, type DrawCommand } from '../../src/render/scene';
import { resolvePresentationVersion } from '../../src/render/version';
import { roomRevisions } from '../../src/sim/room';
import { buildJudgeEntrance, FILMSTRIP, FILMSTRIP_CAPTION, JUDGE_HEADING, JUDGE_INTRO } from '../../src/ui/judge';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

/** In-memory storage that counts writes. */
function memoryStorage() {
  const m = new Map<string, string>();
  let writes = 0;
  return {
    storage: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        writes += 1;
        m.set(k, v);
      },
      removeItem: (k: string) => {
        writes += 1;
        m.delete(k);
      },
    },
    writes: () => writes,
    size: () => m.size,
  };
}

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

let handle: ViewerHandle | null = null;
beforeEach(() => document.body.replaceChildren());
afterEach(() => {
  handle?.destroy();
  handle = null;
});

describe('judge mode routing', () => {
  it('is opt-in, playtest takes precedence and a judge run is tagged developer', () => {
    expect(isJudgeMode('')).toBe(false);
    expect(isJudgeMode('?mode=judge')).toBe(true);
    expect(isJudgeMode('?mode=judge&mode=reviewer')).toBe(true);
    expect(isJudgeMode('?mode=judge&mode=playtest')).toBe(false);
    expect(isJudgeMode('?mode=playtest&mode=judge')).toBe(false);
    expect(isJudgeMode('?mode=judges')).toBe(false);
    expect(defaultOrigin('?mode=judge')).toBe('developer');
    expect(defaultOrigin('?mode=judge&mode=playtest')).toBe('human');
    // Unchanged routes.
    expect(defaultOrigin('')).toBe('human');
    expect(defaultOrigin('?mode=reviewer')).toBe('developer');
    expect(defaultOrigin('?mode=playtest&mode=reviewer')).toBe('human');
    expect(isPlaytestMode('?mode=judge')).toBe(false);
    expect(isReviewerMode('?mode=judge')).toBe(false);
  });
});

describe('judge entrance', () => {
  it('has a heading, a plain explanation and two labeled, described buttons in order', () => {
    const e = buildJudgeEntrance({ onPlay: () => {}, onInspect: () => {} });
    document.body.append(e.element);
    e.show(null);
    expect(byId('judge-heading').textContent).toBe(JUDGE_HEADING);
    const buttons = [...e.element.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Play the room', 'Inspect a scripted replay']);
    for (const b of buttons) {
      expect(b.type).toBe('button');
      expect(byId(b.getAttribute('aria-describedby')!).textContent).not.toBe('');
    }
    expect(document.activeElement).toBe(document.body);
    e.show('inspect');
    expect(document.activeElement).toBe(byId('judge-inspect'));
  });
});

describe('entrance filmstrip', () => {
  const rec = bundledFixtures.find((r) => r.runId === FILMSTRIP.runId)!;
  const room = roomRevisions[rec.roomRevision];
  const { crop } = FILMSTRIP;
  const intersects = (x: number, y: number, w: number, h: number): boolean =>
    x < crop.x + crop.w && x + w > crop.x && y < crop.y + crop.h && y + h > crop.y;
  /** Bounding box of one draw command in viewport pixels. */
  const box = (c: DrawCommand): { x: number; y: number; w: number; h: number } | null => {
    if (c.kind === 'rect') return c;
    if (c.kind === 'circle') return { x: c.cx - c.r, y: c.cy - c.r, w: c.r * 2, h: c.r * 2 };
    if (c.kind === 'polygon') {
      const xs = c.points.map((p) => p.x);
      const ys = c.points.map((p) => p.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    return null;
  };

  it.each(FILMSTRIP.ticks)('tick %i: player inside the crop, key, door and exit outside it', (tick) => {
    const ps = stateAt(rec, tick);
    expect(ps.camera.x).toBe(0);
    const cmds = buildScene(ps, room, resolvePresentationVersion(rec));
    const idOf = (c: DrawCommand): string | null => ('id' in c ? c.id : null);
    const player = cmds.filter((c) => idOf(c) === 'player').map(box);
    expect(player.length).toBeGreaterThan(0);
    for (const b of player) {
      expect(b!.x).toBeGreaterThanOrEqual(crop.x + 4);
      expect(b!.x + b!.w).toBeLessThanOrEqual(crop.x + crop.w - 4);
      expect(b!.y + b!.h).toBeLessThanOrEqual(crop.y + crop.h - 4);
    }
    for (const c of cmds.filter((c) => ['key', 'key-hole', 'door-leaf', 'door-space', 'exit'].includes(idOf(c) ?? ''))) {
      const b = box(c)!;
      expect(intersects(b.x, b.y, b.w, b.h)).toBe(false);
    }
  });

  it('the player moves right across the three frames', () => {
    const xs = FILMSTRIP.ticks.map((t) => stateAt(rec, t).position.x);
    expect(xs).toEqual([200, 248, 296]);
  });

  it('has one caption naming scripted frames; the frames are hidden from assistive technology and not focusable', () => {
    const e = buildJudgeEntrance({ onPlay: () => {}, onInspect: () => {} });
    document.body.append(e.element);
    e.show(null);
    const fig = byId('judge-filmstrip');
    expect(fig.tagName).toBe('FIGURE');
    expect(fig.querySelectorAll('figcaption').length).toBe(1);
    expect(byId('judge-filmstrip-caption').textContent).toBe(FILMSTRIP_CAPTION);
    expect(byId('judge-filmstrip-frames').getAttribute('aria-hidden')).toBe('true');
    const frames = [...fig.querySelectorAll('canvas')];
    expect(frames.map((c) => c.dataset.tick)).toEqual(['0', '12', '24']);
    for (const c of frames) expect(c.hasAttribute('tabindex')).toBe(false);
    // The two actions are still the only buttons, in order.
    expect([...e.element.querySelectorAll('button')].map((b) => b.id)).toEqual(['judge-play', 'judge-inspect']);
    // The introduction does not give away the mechanism.
    expect(JUDGE_INTRO).not.toMatch(/door|key|hid/i);
  });
});

describe('Inspect a scripted replay', () => {
  it('opens the paired examples with focus on the pair heading, writes nothing, and exits to the opener', async () => {
    const mem = memoryStorage();
    const store = new RecordingStore(mem.storage);
    const host = document.createElement('div');
    document.body.append(host);
    let exited = 0;
    handle = openViewer({
      container: host,
      recording: null,
      others: [],
      store,
      onPlayAgain: () => {},
      reducedMotion: true,
      scheduler: idleScheduler,
      openExamples: true,
      playLabel: 'Play the room',
      examplesExit: { label: 'Back to the judge entrance', onExit: () => (exited += 1) },
    });
    expect(byId('viewer-region-pair').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('viewer-region-pair-title'));
    // Programmatic focus target, not a tab stop; the images are not tab stops either.
    expect(byId('viewer-region-pair-title').tabIndex).toBe(-1);
    for (const i of [0, 1]) expect(byId(`viewer-pair-canvas-${i}`).hasAttribute('tabindex')).toBe(false);
    // Return is the first control after the heading.
    const ret = byId<HTMLButtonElement>('viewer-examples-return');
    expect(byId('viewer-region-pair-title').nextElementSibling).toBe(ret);
    expect(ret.textContent).toBe('Back to the judge entrance');
    expect(byId('viewer-pair-caption-0').textContent).toContain('tick 66');
    expect(byId('viewer-pair-caption-1').textContent).toContain('tick 126');
    // One live region. Its one announcement waits until the region is in the page, then arrives once.
    expect(document.querySelectorAll('[aria-live]').length).toBe(1);
    expect(handle.announcer.count).toBe(0);
    await new Promise((r) => setTimeout(r, 200));
    expect(handle.announcer.messages.filter((m) => m.startsWith('Scripted examples open, paused.')).length).toBe(1);
    expect(handle.announcer.count).toBe(1);
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Play the room')).toBe(true);
    ret.click();
    expect(exited).toBe(1);
    expect(mem.writes()).toBe(0);
    expect(mem.size()).toBe(0);
  });
});

describe('Compare two scripted examples from a run', () => {
  it('focuses the pair heading on entry and the trigger on Return', () => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: null, others: [], onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
    const trigger = byId<HTMLButtonElement>('viewer-examples');
    trigger.focus();
    trigger.click();
    expect(document.activeElement).toBe(byId('viewer-region-pair-title'));
    expect(byId('viewer-region-pair-title').nextElementSibling).toBe(byId('viewer-examples-return'));
    byId('viewer-examples-return').click();
    expect(document.activeElement).toBe(trigger);
    // Return goes back to its place in the header.
    expect(trigger.nextElementSibling).toBe(byId('viewer-examples-return'));
  });
});
