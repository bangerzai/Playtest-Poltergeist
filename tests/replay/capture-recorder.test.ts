import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { parseCapture } from '../../src/capture/format';
import { verdictAt } from '../../src/capture/reported';
import { JPEG } from './capture-fixture';

let toDataURL: ReturnType<typeof vi.fn>;
let drawImage: ReturnType<typeof vi.fn>;

function gameCanvas(width = 960, height = 540): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 480, height: 270, right: 490, bottom: 290, x: 10, y: 20, toJSON() {} });
  document.body.append(canvas);
  return canvas;
}

function pointer(target: EventTarget, type: string, clientX: number, clientY: number): void {
  target.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  drawImage = vi.fn();
  toDataURL = vi.fn(() => JPEG);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURL as never);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('poltergeist recorder', () => {
  it('stores scaled JPEG frames at the requested rate', async () => {
    const canvas = gameCanvas();
    const recorder = createRecorder(canvas, { game: 'ledge-hop', build: 'a', fps: 4, maxWidth: 480, quality: 0.5 });
    recorder.start();
    vi.advanceTimersByTime(1000);
    const capture = await recorder.stop();
    expect(capture.size).toEqual({ width: 480, height: 270 });
    expect(capture.frames.map(f => f.t)).toEqual([0, 250, 500, 750, 1000]);
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0, 480, 270);
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.5);
    vi.advanceTimersByTime(1000);
    expect(recorder.capture().frames).toHaveLength(5);
  });

  it('keeps a canvas narrower than maxWidth at its own size', async () => {
    const recorder = createRecorder(gameCanvas(320, 200), { game: 'g', build: 'b' });
    recorder.start();
    expect((await recorder.stop()).size).toEqual({ width: 320, height: 200 });
  });

  it('records pointer and key events with times and canvas fractions, and named marks', async () => {
    const canvas = gameCanvas();
    const recorder = createRecorder(canvas, { game: 'g', build: 'b' });
    pointer(canvas, 'pointerdown', 0, 0); // before start: ignored
    recorder.start();
    vi.advanceTimersByTime(100);
    pointer(canvas, 'pointerdown', 130, 155);
    pointer(canvas, 'pointermove', 140, 155); // within 50 ms of nothing: kept
    vi.advanceTimersByTime(10);
    pointer(canvas, 'pointermove', 150, 155); // throttled
    vi.advanceTimersByTime(90);
    pointer(canvas, 'pointerup', 900, 155); // outside: clamped
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    recorder.mark('takeoff');
    recorder.mark('  ');
    canvas.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    const capture = await recorder.stop();
    expect(capture.inputs).toEqual([
      { t: 100, kind: 'pointerdown', x: 0.25, y: 0.5 },
      { t: 100, kind: 'pointermove', x: 0.271, y: 0.5 },
      { t: 200, kind: 'pointerup', x: 1, y: 0.5 },
      { t: 200, kind: 'keydown', key: ' ' },
      { t: 200, kind: 'keyup', key: ' ' },
    ]);
    expect(capture.marks).toEqual([{ t: 200, label: 'takeoff' }]);
    recorder.mark('after stop');
    expect(recorder.capture().marks).toHaveLength(1);
  });

  it('hears keys on another target when asked', async () => {
    const canvas = gameCanvas();
    const recorder = createRecorder(canvas, { game: 'g', build: 'b', keyTarget: window });
    recorder.start();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect((await recorder.stop()).inputs).toEqual([{ t: 0, kind: 'keydown', key: 'ArrowRight' }]);
  });

  it('stops by itself at maxSeconds', () => {
    const onStop = vi.fn();
    const recorder = createRecorder(gameCanvas(), { game: 'g', build: 'b', fps: 2, maxSeconds: 3, onStop });
    recorder.start();
    vi.advanceTimersByTime(10_000);
    expect(recorder.recording).toBe(false);
    expect(Math.max(...recorder.capture().frames.map(f => f.t))).toBeLessThanOrEqual(3000);
    expect(onStop).toHaveBeenCalledWith(expect.objectContaining({ reason: 'time limit', error: null }));
  });

  it('stops and says why when a cross-origin image has tainted the canvas', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onStop = vi.fn();
    const recorder = createRecorder(gameCanvas(), { game: 'g', build: 'b', onStop });
    recorder.start();
    vi.advanceTimersByTime(500);
    toDataURL.mockImplementation(() => { throw new DOMException('Tainted canvases may not be exported.', 'SecurityError'); });
    vi.advanceTimersByTime(250);
    expect(recorder.recording).toBe(false);
    expect(recorder.error).toMatch(/tainted by a cross-origin image/);
    expect(onStop).toHaveBeenCalledWith(expect.objectContaining({ reason: 'error' }));
    expect(recorder.capture().frames).toHaveLength(3);
  });

  it('writes a capture Poltergeist opens', () => {
    const recorder = createRecorder(gameCanvas(), { game: 'ledge-hop', build: 'b' });
    recorder.start();
    vi.advanceTimersByTime(600);
    recorder.mark('takeoff');
    const parsed = parseCapture(JSON.stringify(recorder.stop()));
    expect(parsed.ok).toBe(true);
  });

  it('downloads <game>-<build>.poltergeist.json without a network request', () => {
    const create = vi.fn(() => 'blob:capture');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const recorder = createRecorder(gameCanvas(), { game: 'Ledge Hop', build: 'b' });
    recorder.start();
    recorder.stop();
    expect(recorder.save()).toBe('Ledge-Hop-b.poltergeist.json');
    expect(click).toHaveBeenCalledTimes(1);
    expect(recorder.save('mine.json')).toBe('mine.json');
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledWith('blob:capture');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ships the demo game the same recorder the README documents', async () => {
    const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
    for (const file of ['poltergeist-recorder.js', 'poltergeist-recorder.d.ts']) {
      expect(readFileSync('public/recorder-demo/' + file, 'utf8')).toBe(readFileSync('tools/poltergeist-recorder/' + file, 'utf8'));
    }
    const demo = readFileSync('public/recorder-demo/index.html', 'utf8');
    expect(demo).toContain("import { createRecorder } from './poltergeist-recorder.js';");
    expect(demo).toContain("recorder.mark('takeoff')");
    expect(demo.split('\n').length).toBeLessThan(200);
  });

  it.each([
    [0, 'outside the view', '30 px below the screen'],
    [80, 'fully drawn', 'on screen'],
  ] as const)('records the demo player and landing with known cover at camera y=%i', async (cameraY, state, text) => {
    document.body.innerHTML = '<p id="build-note"></p><a id="other-demo"></a><p id="status"></p>'
      + '<button id="start"></button><button id="stop"></button><button id="save"></button>';
    const { play } = await vi.importActual<{
      play(canvas: HTMLCanvasElement, recorder: ReturnType<typeof createRecorder>, draw: () => void, cameraY: number): void;
    }>('../../public/recorder-demo/ledge-hop.js');
    const canvas = gameCanvas();
    const recorder = createRecorder(canvas, { mode: 'frames' });
    const frames = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
    vi.spyOn(window, 'addEventListener').mockImplementation(() => {});
    play(canvas, recorder, () => {}, cameraY);
    try {
      recorder.start();
      frames.mock.calls[0][0](performance.now());
      vi.advanceTimersByTime(250);
      const saved = recorder.stop();
      expect(saved.tracks?.map(track => [track.name, track.samples[0]])).toEqual([
        ['player', expect.objectContaining({ covered: 0 })], ['landing', expect.objectContaining({ covered: 0 })],
      ]);
      expect(verdictAt(saved, saved.tracks![1], 250)).toMatchObject({ state, text });
    } finally {
      Reflect.deleteProperty(window, 'ledgeHop');
    }
  });
});
