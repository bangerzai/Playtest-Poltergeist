import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFixtureRecording,
  buildSecondFixtureRecording,
  endingKind,
  endingText,
  parse,
  RecordingStore,
  serialize,
  validate,
  type Recording,
  type StorageLike,
} from '../../src/recording';
import type { SimInput } from '../../src/sim/step';
import { startGame } from '../../src/ui/game';
import { GameSession, PLAYTEST_TICK_LIMIT } from '../../src/ui/loop';
import { openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

// Recording one tick classifies the key by rasterizing the scene (about 4 ms), so a 3,600-tick run
// takes seconds. The long runs below are built once and shared.
vi.setConfig({ testTimeout: 120_000 });

const PLAYTEST = '?mode=playtest';
const IDLE: SimInput = {};

const hold = (input: SimInput, n: number): SimInput[] => Array.from({ length: n }, () => ({ ...input }));

/** Walk right through the door, back to the key, pick it up, then down and right to the exit. */
const ROUTE_TO_EXIT: SimInput[] = [
  ...hold({ right: true }, 92),
  ...hold({}, 12),
  ...hold({ left: true }, 26),
  ...hold({ up: true }, 8),
  { pickup: true },
  ...hold({}, 5),
  ...hold({ down: true }, 3),
  ...hold({ right: true }, 189),
];

function session(search = PLAYTEST, runId = 'run-1'): GameSession {
  return new GameSession({ search, runId, buildId: 'test-build', takenRunIds: [] });
}

function play(s: GameSession, inputs: readonly SimInput[]): void {
  for (const i of inputs) s.advance(i);
}

/** Ticks the route needs to reach the exit with no limit (default route). */
function exitTick(): number {
  const s = session('');
  play(s, ROUTE_TO_EXIT);
  expect(s.ended).toBe(true);
  return s.sim.tick;
}

function lazy<T>(make: () => T): () => T {
  let v: T | undefined;
  return () => (v ??= make());
}

/** Idle for the whole limit, with the state observed one tick before the limit. */
const idleTimeout = lazy(() => {
  const s = session();
  play(s, hold(IDLE, 3599));
  const before = { tick: s.sim.tick, ended: s.ended, events: s.finish().events.map((e) => e.name) };
  s.advance(IDLE);
  return { s, before, rec: s.finish() };
});
/** Exit reached at tick 3,600. */
const exitAtLimit = lazy(() => {
  const s = session();
  play(s, [...hold(IDLE, PLAYTEST_TICK_LIMIT - exitTick()), ...ROUTE_TO_EXIT]);
  return { s, rec: s.finish() };
});
/** Exit would be reached at tick 3,601: the key is collected but the limit comes first. */
const exitOneLate = lazy(() => {
  const s = session();
  play(s, [...hold(IDLE, PLAYTEST_TICK_LIMIT - exitTick() + 1), ...ROUTE_TO_EXIT]);
  return { s, rec: s.finish() };
});
/** End-run pressed on tick 3,600. */
const endRunAtLimit = lazy(() => {
  const s = session();
  play(s, hold(IDLE, 3599));
  s.advance({ endRun: true });
  return s.finish();
});

const names = (r: Recording): string[] => r.events.map((e) => `${e.name}@${e.tick}#${e.seq}`);

describe('playtest time limit', () => {
  it('is 3,600 ticks (2:00 at 30 Hz)', () => {
    expect(PLAYTEST_TICK_LIMIT).toBe(3600);
    expect(PLAYTEST_TICK_LIMIT / 30).toBe(120);
  });

  it('does not end at 3,599 and ends exactly at 3,600 with ticks 0..3600', () => {
    const { s, before, rec } = idleTimeout();
    expect(before.tick).toBe(3599);
    expect(before.ended).toBe(false);
    expect(before.events).not.toContain('time_limit_reached');

    expect(s.ended).toBe(true);
    expect(s.endedByTimeLimit).toBe(true);
    expect(rec.ticks.length).toBe(3601);
    expect(rec.ticks[3600].tick).toBe(3600);
    expect(rec.events.slice(-2)).toEqual([
      { name: 'time_limit_reached', tick: 3600, seq: 0 },
      { name: 'run_ended', tick: 3600, seq: 1 },
    ]);
    expect(rec.events.filter((e) => e.name === 'time_limit_reached').length).toBe(1);
    expect(rec.events.filter((e) => e.name === 'run_ended').length).toBe(1);
    expect(rec.origin).toBe('human');
  });

  it('validates and round-trips', () => {
    const rec = idleTimeout().rec;
    expect(validate(rec).ok).toBe(true);
    const back = parse(serialize(rec));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.value).toEqual(rec);
  });

  it('fires once even when advance is called after the end', () => {
    const { s } = idleTimeout();
    play(s, hold(IDLE, 50));
    s.advance({ pickup: true, endRun: true });
    const rec = s.finish();
    expect(s.sim.tick).toBe(3600);
    expect(rec.ticks.length).toBe(3601);
    expect(rec.events.filter((e) => e.name === 'time_limit_reached').length).toBe(1);
    expect(rec.events.filter((e) => e.name === 'run_ended').length).toBe(1);
  });

  it('an early end before the limit has no time_limit_reached', () => {
    const s = session();
    play(s, hold(IDLE, 100));
    s.advance({ endRun: true });
    play(s, hold(IDLE, 4000));
    const rec = s.finish();
    expect(rec.ticks.length).toBe(102);
    expect(rec.events.some((e) => e.name === 'time_limit_reached')).toBe(false);
    expect(rec.events.filter((e) => e.name === 'run_ended').length).toBe(1);
    expect(endingKind(rec)).toBe('early');
  });

  it('an end-run action at tick 3,600 stays an early end', () => {
    const rec = endRunAtLimit();
    expect(rec.ticks.length).toBe(3601);
    expect(names(rec).filter((n) => n.startsWith('time_limit'))).toEqual([]);
    expect(endingKind(rec)).toBe('early');
  });

  it('an exit at the limit tick wins over the timeout', () => {
    const { s, rec } = exitAtLimit();
    expect(s.sim.tick).toBe(3600);
    expect(s.sim.exitReachedTick).toBe(3600);
    expect(s.endedByTimeLimit).toBe(false);
    expect(rec.events.some((e) => e.name === 'time_limit_reached')).toBe(false);
    expect(endingKind(rec)).toBe('exit');
    expect(validate(rec).ok).toBe(true);
  });

  it('an exit one tick late is a timeout with the key collected', () => {
    const { s, rec } = exitOneLate();
    expect(s.sim.tick).toBe(3600);
    expect(s.endedByTimeLimit).toBe(true);
    expect(endingKind(rec)).toBe('time-limit');
    expect(endingText(rec)).toBe('Time limit reached (2:00); the key was collected but the exit was not reached');
    expect(validate(rec).ok).toBe(true);
  });

  it('the default route has no limit', () => {
    const s = session('');
    play(s, hold(IDLE, 4000));
    expect(s.ended).toBe(false);
    expect(s.sim.tick).toBe(4000);
    const rec = s.finish();
    expect(rec.ticks.length).toBe(4001);
    expect(rec.events.some((e) => e.name === 'time_limit_reached')).toBe(false);
  });
});

describe('endingKind and endingText', () => {
  it('classifies exit, early and time-limit (key not collected)', () => {
    const exit = session('');
    play(exit, ROUTE_TO_EXIT);
    expect(endingKind(exit.finish())).toBe('exit');
    expect(endingText(exit.finish())).toBe('Exit reached with the key');

    const early = session();
    early.advance({ endRun: true });
    expect(endingKind(early.finish())).toBe('early');
    expect(endingText(early.finish())).toBe('Ended early by the player');

    const rec = idleTimeout().rec;
    expect(endingKind(rec)).toBe('time-limit');
    expect(endingText(rec)).toBe('Time limit reached (2:00); the key was not collected');
    expect(endingText(rec)).not.toMatch(/Exit reached/);
  });

  it('old recordings: the fixtures are unchanged and valid', () => {
    const f1 = buildFixtureRecording(); // key_collected, no exit_reached, no run_ended
    expect(f1.events.map((e) => e.name)).toEqual(['room_entered', 'key_collected']);
    expect(endingKind(f1)).toBe('unknown');
    expect(endingText(f1)).toBe('Ended');
    expect(validate(f1).ok).toBe(true);
    const f2 = buildSecondFixtureRecording(); // ended early, key never picked up
    expect(endingKind(f2)).toBe('early');
    expect(validate(f2).ok).toBe(true);
    expect(endingKind({ events: [] })).toBe('unknown');
  });
});

describe('schema: time_limit_reached', () => {
  it('accepts the new event name and recordings without it', () => {
    expect(validate(idleTimeout().rec).ok).toBe(true);
    expect(validate(buildFixtureRecording()).ok).toBe(true);
  });

  it('still rejects an unknown event name', () => {
    const rec: any = structuredClone(idleTimeout().rec);
    rec.events[rec.events.length - 2].name = 'time_limit_exceeded';
    const r = validate(rec);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain('name');
  });
});

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function setupGame(search: string) {
  history.replaceState(null, '', `/${search}`);
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  const canvas = document.createElement('canvas');
  const controls = document.createElement('div');
  document.body.append(canvas, controls);
  const { ctx } = stubContext();
  const store = new RecordingStore(new MemoryStorage());
  const game = startGame({ canvas, ctx, controls, onHaunt: () => {}, store });
  let now = 1000;
  const frame = (dt: number): void => {
    now += dt;
    frames.splice(0).forEach((cb) => cb(now));
  };
  const btn = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
  return { game, store, frame, btn };
}

describe('end text', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('playtest timeout: one saved run, ending text, focus on Haunt my run', () => {
    const s = setupGame(PLAYTEST);
    s.btn('Begin run').click();
    s.frame(0); // first frame sets the clock
    for (let i = 0; i < 900 && !s.game.lastRecording(); i++) s.frame(200); // capped at 5 ticks per frame
    const rec = s.game.lastRecording()!;
    expect(rec.ticks.length).toBe(3601);
    expect(endingKind(rec)).toBe('time-limit');
    expect(document.getElementById('run-status')!.textContent).toBe(
      'Run ended at tick 3600. Time limit reached (2:00); the key was not collected. Your run is saved on this device.',
    );
    expect(s.store.runIds()).toEqual({ ok: true, value: [rec.runId] });
    expect(s.btn('Haunt my run').hidden).toBe(false);
    expect(document.activeElement).toBe(s.btn('Haunt my run'));
    s.frame(200);
    expect(s.store.runIds()).toEqual({ ok: true, value: [rec.runId] }); // stored once
  });

  it('playtest early end', () => {
    const s = setupGame(PLAYTEST);
    s.btn('Begin run').click();
    s.frame(0);
    s.frame(100);
    s.btn('End run').click();
    s.frame(100);
    const n = s.game.lastRecording()!.ticks.length - 1;
    expect(document.getElementById('run-status')!.textContent).toBe(
      `Run ended at tick ${n}. Ended early by the player. Your run is saved on this device.`,
    );
  });

  it('default route keeps the previous end text exactly', () => {
    const s = setupGame('');
    s.frame(0);
    s.frame(100);
    s.btn('End run').click();
    s.frame(100);
    const n = s.game.lastRecording()!.ticks.length - 1;
    expect(document.getElementById('run-status')!.textContent).toBe(
      `Run ended at tick ${n}. Your run is saved on this device.`,
    );
  });
});

describe('viewer ending line', () => {
  let handle: ViewerHandle | null = null;
  let host: HTMLElement;
  const open = (rec: Recording): void => {
    host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: rec, onPlayAgain: () => {} });
  };
  const ending = (): HTMLElement => document.getElementById('viewer-ending')!;
  afterEach(() => {
    handle?.destroy();
    host?.remove();
    handle = null;
  });

  it('shows the time-limit ending as plain text outside the canvases', () => {
    open(idleTimeout().rec);
    expect(ending().hidden).toBe(false);
    expect(ending().textContent).toBe('Ending: Time limit reached (2:00); the key was not collected');
    expect(ending().closest('canvas')).toBeNull();
  });

  it('leaves run list entries unchanged', () => {
    open(idleTimeout().rec);
    const options = [...document.querySelectorAll('#viewer-run option')].map((o) => o.textContent);
    expect(options[0]).toBe('Run 1 (origin: unverified self-play)');
    expect(options.join(' ')).not.toMatch(/Time limit|Ending/);
  });

  it('shows the early ending', () => {
    open(buildSecondFixtureRecording());
    expect(ending().textContent).toBe('Ending: Ended early by the player');
  });

  it('shows the exit ending for a recording without time_limit_reached', () => {
    const s = session('');
    play(s, ROUTE_TO_EXIT);
    open(s.finish());
    expect(ending().textContent).toBe('Ending: Exit reached with the key');
  });

  it('claims nothing for an old recording with no ending event', () => {
    open(buildFixtureRecording());
    expect(ending().hidden).toBe(true);
    expect(ending().textContent).toBe('');
  });
});
