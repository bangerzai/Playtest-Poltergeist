import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRecorder } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { JPEG } from './capture-fixture';

const rect = { x: 10.456, y: 20, width: 3, height: 4 };
const rounded = { ...rect, x: 10.46 };
const game = () => document.createElement('canvas');
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(JPEG);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage() {}, fillRect() {} })) as never);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('saves the latest rounded values only when changed at a listed frame, then starts afresh', () => {
  const r = createRecorder(game(), { mode: 'frames', fps: 4 });
  r.start();
  r.world({ unit: 'm', yUp: true });
  r.camera(rect);
  r.track('sign', { ...rect, x: 99 });
  r.track('sign', rect, { trail: true });
  const screen = { screen: { ...rect, x: .543216 } };
  r.track('hook', screen, { covered: .543216 });
  expect(r.capture()).not.toHaveProperty('tracks');
  vi.advanceTimersByTime(250);
  r.camera({ ...rect, x: 10.459 });
  r.track('sign', { ...rect, x: 10.459 });
  r.track('hook', screen, { covered: .543214 });
  vi.advanceTimersByTime(250);
  r.untrack('sign');
  vi.advanceTimersByTime(250);
  r.untrack('sign');
  r.camera({ ...rect, x: 12 });
  vi.advanceTimersByTime(250);
  r.track('sign', rect, { covered: true });
  vi.advanceTimersByTime(250);
  const saved = r.stop();
  expect(saved.world).toEqual({ unit: 'm', yUp: true });
  expect(saved.camera).toEqual([{ t: 250, ...rounded }, { t: 1000, ...rounded, x: 12 }]);
  expect(saved.tracks).toEqual([
    { name: 'sign', space: 'world', trail: true, samples: [{ t: 250, ...rounded }, { t: 750, gone: true }, { t: 1250, ...rounded, covered: 1 }] },
    { name: 'hook', space: 'screen', samples: [{ t: 250, ...rect, x: .5432, covered: .5432 }] },
  ]);
  r.start();
  r.world({ unit: 'tiles', yUp: true });
  r.track('hook', screen);
  vi.advanceTimersByTime(250);
  const next = r.stop();
  expect(next).not.toHaveProperty('world');
  expect(next).not.toHaveProperty('camera');
  expect(next.tracks).toHaveLength(1);
  r.start(); r.camera(rect); vi.advanceTimersByTime(250);
  expect(r.stop().world).toEqual({ unit: 'px', yUp: false });
});

it('records changes between omitted and explicitly clear cover even when the rectangle is stationary', () => {
  const r = createRecorder(game(), { mode: 'frames', fps: 4 });
  r.start();
  for (const covered of [undefined, 0, false, undefined, undefined, false]) {
    r.track('hook', rect, covered === undefined ? {} : { covered });
    vi.advanceTimersByTime(250);
  }
  expect(r.stop().tracks?.[0].samples).toStrictEqual([
    { t: 250, ...rounded }, { t: 500, ...rounded, covered: 0 },
    { t: 1000, ...rounded }, { t: 1500, ...rounded, covered: 0 },
  ]);
});

it('carries reports across the encoder lead-in and stamps them with the first listed video frame', async () => {
  vi.stubGlobal('requestAnimationFrame', undefined);
  const streamTrack = { requestFrame() {}, stop() {} };
  const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'captureStream');
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { configurable: true, value: () => ({
    getTracks: () => [streamTrack], getVideoTracks: () => [streamTrack],
  }) });
  class Encoder {
    static isTypeSupported() { return true; }
    onstart!: () => void;
    onstop!: () => void;
    start() { setTimeout(() => this.onstart(), 600); }
    stop() { this.onstop(); }
  }
  vi.stubGlobal('MediaRecorder', Encoder);
  try {
    const r = createRecorder(game(), { mode: 'video', fps: 4 });
    r.start();
    r.camera(rect); r.track('hook', { screen: rect });
    vi.advanceTimersByTime(500);
    expect(r.capture().frames).toEqual([]);
    expect(r.capture()).not.toHaveProperty('camera');
    expect(r.capture()).not.toHaveProperty('tracks');
    r.track('hook', { screen: { ...rect, x: .4 } });
    vi.advanceTimersByTime(500);
    const done = r.stop();
    await vi.advanceTimersByTimeAsync(150);
    const saved = await done;
    expect(saved.frames).toEqual([{ t: 750 }, { t: 1000 }]);
    expect(saved.camera).toEqual([{ t: 750, ...rounded }]);
    expect(saved.tracks?.[0].samples).toEqual([{ t: 750, ...rect, x: .4 }]);
  } finally {
    if (original) Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', original);
    else Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
  }
});

it('ignores bad calls without losing the last good value, warning once per name', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const r = createRecorder(game(), { mode: 'frames' });
  r.start(); r.camera(rect); r.track('kept', rect);
  const bad = [
    () => r.track('', rect), () => r.untrack('   '), () => r.track('x'.repeat(61), rect),
    () => r.track('nan', { ...rect, x: NaN }), () => r.track('infinite', { ...rect, y: Infinity }),
    () => r.track('flat', { ...rect, width: 0 }), () => r.track('negative', { screen: { ...rect, height: -1 } }),
    () => r.track('bad cover', rect, { covered: -.1 }), () => r.track('excess cover', rect, { covered: 1.1 }),
    () => r.track('nan cover', rect, { covered: NaN }), () => r.track('kept', { screen: rect }),
    () => r.camera({ ...rect, width: 0 }), () => r.world({ unit: '', yUp: false }),
    () => r.track('null', null as never), () => r.track('bad trail', rect, { trail: 'yes' as never }),
    () => r.track('bad options', rect, null as never), () => r.track(null as never, rect),
    () => r.track('unreadable', { get screen(): never { throw null; } }),
  ];
  for (const send of bad) { expect(send).not.toThrow(); expect(send).not.toThrow(); }
  expect(warn).toHaveBeenCalledTimes(bad.length);
  for (let i = 1; i < 64; i++) r.track('item' + i, rect);
  r.track('overflow', rect); r.track('overflow', rect);
  expect(warn).toHaveBeenCalledTimes(bad.length + 1);
  expect(warn.mock.calls.at(-1)?.[0]).toMatch(/overflow.*64/);
  vi.advanceTimersByTime(250);
  const saved = r.stop();
  expect(saved.world).toEqual({ unit: 'px', yUp: false });
  expect(saved.camera).toEqual([{ t: 250, ...rounded }]);
  expect(saved.tracks).toHaveLength(64);
  expect(saved.tracks?.[0]).toEqual({ name: 'kept', space: 'world', samples: [{ ...rounded, t: 250 }] });
});

it('stops at exactly 200,000 samples across camera and tracks and continues recording pictures', () => {
  const r = createRecorder(game(), { mode: 'frames', fps: 1000, maxSeconds: 10 });
  r.start();
  for (let x = 0; x < 3100; x++) {
    const sample = { ...rect, x };
    r.camera(sample);
    for (let i = 0; i < 64; i++) r.track(String(i), sample);
    vi.advanceTimersByTime(1);
  }
  const cap = r.stop();
  expect(cap.camera!.length + cap.tracks!.reduce((sum, t) => sum + t.samples.length, 0)).toBe(200_000);
  expect(cap.frames.at(-1)!.t).toBe(3100);
  expect(r.warning).toContain('200,000');
  r.start();
  expect(r.warning).toBeNull();
  r.stop();
});
