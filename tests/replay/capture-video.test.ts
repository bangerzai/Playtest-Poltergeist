import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureZip, crc32, createRecorder, paintFrameCode, type VideoCapture as Manifest } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { parseCapture, type VideoCapture } from '../../src/capture/format';
import { readCaptureFile } from '../../src/capture/readFile';
import { createFrameSeeker, LEAD_IN, readFrameCode } from '../../src/capture/frameSeek';
import { captureLength, describeCapture, frameIndexAt, stepFrame } from '../../src/capture/timeline';
import { matchMoment, sameShape } from '../../src/capture/pair';
import { startCaptureDesk } from '../../src/capture/captureDesk';
import { makeCapture } from './capture-fixture';

const manifest: Manifest = {
  format: 'poltergeist-capture', version: 2, game: 'ledge-hop', build: 'b', startedAt: '2026-12-04T10:00:00Z',
  size: { width: 480, height: 270 }, fps: 30,
  video: { file: 'video.webm', mimeType: 'video/webm;codecs=vp9', codeBits: 20, codeRows: 8 },
  frames: [{ t: 1432 }, { t: 1472 }, { t: 1512 }], inputs: [], marks: [{ t: 800, label: 'takeoff' }],
};

describe('video archive', () => {
  it('computes the ZIP CRC-32 check value, including incremental updates', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes)).toBe(0xcbf43926);
    expect(crc32(bytes.slice(4), crc32(bytes.slice(0, 4)))).toBe(0xcbf43926);
  });

  it.each(['webm', 'mp4'] as const)('opens a stored %s from the standalone writer without reading the entire file', async ext => {
    const doc = { ...manifest, video: { ...manifest.video, file: `video.${ext}` as const, mimeType: 'video/' + ext } };
    const zip = await captureZip(doc, [new Blob(['first']), new Blob([' second'])]);
    const whole = vi.spyOn(zip, 'arrayBuffer');
    const opened = await readCaptureFile(zip);
    if (!opened.ok || opened.capture.version !== 2) throw new Error(JSON.stringify(opened));
    const { blob, ...metadata } = opened.capture;
    expect(metadata).toEqual(doc);
    expect(await blob.text()).toBe('first second');
    expect(blob.type).toBe(doc.video.mimeType);
    expect(whole).not.toHaveBeenCalled();
  });

  it.each([
    ['encryption', 8, 1, 2, /encrypted/],
    ['unknown compression', 10, 12, 2, /stored or deflated/],
    ['ZIP64', 42, 0xffffffff, 4, /ZIP64/],
    ['oversize manifest', 24, 16 * 1024 ** 2 + 1, 4, /16 MB/],
  ] as const)('refuses %s before extracting the entry', async (_, field, value, bytes, message) => {
    const archive = await captureZip(manifest, [new Blob(['x'])]);
    const buffer = await archive.arrayBuffer(), view = new DataView(buffer);
    const central = view.getUint32(buffer.byteLength - 6, true);
    if (bytes === 2) view.setUint16(central + field, value, true);
    else view.setUint32(central + field, value, true);
    if (field === 24) view.setUint16(central + 10, 8, true); // declared inflated size
    const result = await readCaptureFile(new Blob([buffer]));
    expect(!result.ok && result.message).toMatch(message);
  });

  it('reads a re-zipped archive using raw deflate', async () => {
    const { deflateRawSync } = await vi.importActual<{ deflateRawSync(bytes: Uint8Array): Uint8Array }>('node:zlib');
    // jsdom's Blob omits stream(); use the native streaming implementation for deflate.
    const { Blob: StreamingBlob } = await vi.importActual<{ Blob: typeof Blob }>('node:buffer');
    const local: Uint8Array<ArrayBuffer>[] = [], directory: Uint8Array<ArrayBuffer>[] = [];
    let offset = 0;
    for (const [name, text] of [['capture.json', JSON.stringify(manifest)], ['video.webm', 'deflated frames']]) {
      const filename = new TextEncoder().encode(name), bytes = new TextEncoder().encode(text);
      const compressed = Uint8Array.from(deflateRawSync(bytes));
      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true); header.setUint16(8, 8, true);
      header.setUint32(14, crc32(bytes), true);
      header.setUint32(18, compressed.length, true); header.setUint32(22, bytes.length, true);
      header.setUint16(26, filename.length, true);
      local.push(new Uint8Array(header.buffer), filename, compressed);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
      central.setUint32(42, offset, true);
      directory.push(new Uint8Array(central.buffer), filename);
      offset += 30 + filename.length + compressed.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 2, true); end.setUint16(10, 2, true);
    end.setUint32(12, directory.reduce((sum, p) => sum + p.length, 0), true);
    end.setUint32(16, offset, true);
    const result = await readCaptureFile(new StreamingBlob([...local, ...directory, end]));
    if (!result.ok || result.capture.version !== 2) throw new Error(JSON.stringify(result));
    expect(await result.capture.blob.text()).toBe('deflated frames');
  });

  it.each([
    ['code geometry', { video: { ...manifest.video, codeRows: 0 } }, /eight code rows/],
    ['missing file', { video: null }, /no WebM or MP4/],
    ['MIME mismatch', { video: { ...manifest.video, mimeType: 'video/mp4' } }, /matching video type/],
    ['short width', { size: { width: 80, height: 100 } }, /160 pixels/],
    ['unsorted frame codes', { frames: [{ t: 40 }, { t: 10 }] }, /times in order/],
  ])('explains invalid %s in the manifest', (_, override, message) => {
    const result = parseCapture(JSON.stringify({ ...manifest, ...override as object }), true);
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.message).toMatch(message as RegExp); expect(result.message).toMatch(/^I .*Record it again\.$/); }
  });

  it('seeks through lead-in, steps video frames, and pairs with a JPEG capture', () => {
    const video: VideoCapture = { ...manifest, blob: new Blob() };
    expect(captureLength(video)).toBe(1512);
    expect(frameIndexAt(video, 800)).toBe(0);
    expect(frameIndexAt(video, 1500)).toBe(1);
    expect(stepFrame(video, 1472, 1)).toBe(1512);
    expect(describeCapture(video)).toContain('video · 3 frames at 25 fps');
    const jpeg = makeCapture({ marks: [{ t: 250, label: 'takeoff' }] });
    expect(sameShape(jpeg, video)).toBe(true);
    expect(matchMoment(jpeg, video, 400).tB).toBe(950);
  });
});

describe('frame code', () => {
  it.each([160, 318, 480, 958])('round trips all bit positions and the spare columns at width %i', width => {
    const pixels = new Uint8ClampedArray(width * 8 * 4);
    const height = 200;
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        expect([y, h]).toEqual([height, 8]);
        for (let row = 0; row < h; row++) for (let col = x; col < x + w; col++) {
          const p = (row * width + col) * 4;
          pixels.fill(this.fillStyle === 'white' ? 230 : 15, p, p + 3);
        }
      },
    };
    for (const code of [0, 1, 2, 0x55555, 0xaaaaa, 0x80000, LEAD_IN]) {
      pixels.fill(255);
      paintFrameCode(ctx as CanvasRenderingContext2D, width, height, code);
      expect(readFrameCode(pixels, width)).toBe(code);
      if (width % 20) expect(pixels[(width - 1) * 4]).toBe(15);
    }
  });
});

describe('closed-loop video seeking', () => {
  const frames = Array.from({ length: 50 }, (_, i) => ({ t: 200 + 40 * i }));
  it('learns a constant timestamp offset and reuses it on the next seek', async () => {
    let time = 0;
    const seek = vi.fn(async (t: number) => { time = t; });
    const show = createFrameSeeker(frames, seek, () => Math.floor((time - 0.32) / 0.04));
    expect(await show(9)).toEqual({ frame: 9, exact: true });
    expect(seek).toHaveBeenCalledTimes(2);
    expect(await show(30)).toEqual({ frame: 30, exact: true });
    expect(seek).toHaveBeenCalledTimes(3);
  });
  it('advances through the lead-in', async () => {
    let time = 0;
    const seek = vi.fn(async (t: number) => { time = t; });
    const show = createFrameSeeker(frames, seek, () => time < 0.3 ? LEAD_IN : 0);
    expect(await show(0)).toEqual({ frame: 0, exact: true });
    expect(seek).toHaveBeenCalledTimes(3);
  });
  it('stops at the end of the video when the last frame was dropped, and reports the frame before it', async () => {
    const seek = vi.fn(async () => {});
    const show = createFrameSeeker(frames, seek, () => 48);
    expect(await show(49)).toEqual({ frame: 48, exact: false });
    expect(seek).toHaveBeenCalledTimes(2);
  });
  it('narrows in by halving when frames are not where their recorded times say', async () => {
    // Frame 20 is stamped 30 ms late and frame 21 on time, so frame 20 is only 10 ms wide in the video.
    const starts = frames.map((f, i) => f.t / 1000 + (i === 20 ? 0.030 : 0));
    let time = 0;
    const seek = vi.fn(async (t: number) => { time = t; });
    const read = () => { let k = -1; while (k + 1 < starts.length && starts[k + 1] <= time) k++; return k < 0 ? LEAD_IN : k; };
    const show = createFrameSeeker(frames, seek, read);
    expect(await show(20)).toEqual({ frame: 20, exact: true });
    expect(seek.mock.calls.length).toBeLessThanOrEqual(4);
    const tries = seek.mock.calls.length;
    expect(await show(20)).toEqual({ frame: 20, exact: true });
    expect(seek).toHaveBeenCalledTimes(tries + 1);           // remembered: one seek, straight to it
    expect(await show(35)).toEqual({ frame: 35, exact: true });
  });
  it('settles on the frame before a frame the encoder dropped in the middle', async () => {
    // The video holds no frame 10: frame 9 stays on screen until frame 11.
    let time = 0;
    const seek = vi.fn(async (t: number) => { time = t; });
    const read = () => { const k = Math.floor((time - 0.2) / 0.04); return k === 10 ? 9 : Math.max(0, Math.min(49, k)); };
    const show = createFrameSeeker(frames, seek, read);
    expect(await show(10)).toEqual({ frame: 9, exact: false });
    expect(seek.mock.calls.length).toBeLessThanOrEqual(9);
  });
  it('coalesces intermediate requests into the newest outstanding frame', async () => {
    let finish!: () => void;
    let code = 0;
    const seek = vi.fn(async (t: number) => {
      code = Math.floor((t - 0.2) / 0.04);
      await new Promise<void>(resolve => { finish = resolve; });
    });
    const show = createFrameSeeker(frames, seek, () => code);
    const requests = [show(1), show(2), show(19)];
    expect(seek).toHaveBeenCalledTimes(1);
    finish();
    await vi.waitFor(() => expect(seek).toHaveBeenCalledTimes(2));
    finish();
    expect(await Promise.all(requests)).toEqual(Array(3).fill({ frame: 19, exact: true }));
    expect(seek).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(['track', 'stream'])('records only indexed post-start frames using %s.requestFrame', async frameOwner => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', undefined);
  const requestFrame = vi.fn(), stopTrack = vi.fn(), onStop = vi.fn();
  const track = { stop: stopTrack, requestFrame: frameOwner === 'track' ? requestFrame : undefined };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track], requestFrame };
  const captureStream = vi.fn(() => stream);
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { configurable: true, value: captureStream });
  let encoder!: MockRecorder;
  class MockRecorder {
    static isTypeSupported(type: string) { return type === 'video/webm;codecs=vp8'; }
    onstart!: () => void;
    ondataavailable!: (event: { data: Blob }) => void;
    onstop!: () => void;
    state = 'recording';
    constructor(source: unknown, options: object) {
      expect(source).toBe(stream);
      expect(options).toEqual({ mimeType: 'video/webm;codecs=vp8', videoKeyFrameIntervalDuration: 1000, videoBitsPerSecond: 1000000 });
      encoder = this;
    }
    start(slice: number) { expect(slice).toBe(1000); }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Blob(['encoded bytes']) });
      this.onstop();
    }
  }
  vi.stubGlobal('MediaRecorder', MockRecorder);
  const ctx = { drawImage: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '',
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never);
  const canvas = document.createElement('canvas');
  canvas.width = 641; canvas.height = 359;
  canvas.getContext = vi.fn(() => { throw new Error('The game owns its context'); });
  try {
    const recorder = createRecorder(canvas, { game: 'test', build: 'b', onStop });
    expect(recorder.mode).toBe('video');
    recorder.start();
    expect(captureStream).toHaveBeenCalledWith(0);
    expect(captureStream.mock.instances[0]).not.toBe(canvas);
    vi.advanceTimersByTime(100);
    recorder.mark('early');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(recorder.capture().frames).toHaveLength(0);
    expect(requestFrame.mock.calls.length).toBeGreaterThan(1);
    encoder.onstart();
    vi.advanceTimersByTime(100);
    const result = recorder.stop();
    expect(onStop).not.toHaveBeenCalled();
    expect(result).toBeInstanceOf(Promise);
    await vi.advanceTimersByTimeAsync(100);
    const doc = await result;
    expect(doc.version).toBe(2);
    expect(doc.frames[0].t).toBeGreaterThan(100);
    expect(doc.frames[0]).not.toHaveProperty('image');
    expect(doc.marks[0].t).toBe(100);
    expect(doc.inputs[0].t).toBe(100);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    const { name, blob } = await recorder.file();
    expect(name).toBe('test-b.poltergeist.zip');
    const opened = await readCaptureFile(blob);
    if (!opened.ok || opened.capture.version !== 2) throw new Error(JSON.stringify(opened));
    expect(await opened.capture.blob.text()).toBe('encoded bytes');
    expect(opened.capture.frames).toEqual(doc.frames);
  } finally { Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream'); }
});

describe('canvas scheduling', () => {
  it('waits for resize delivery, throttles grabs, then keeps manual ownership on restart', () => {
    vi.useFakeTimers();
    let deliver!: () => void;
    const disconnect = vi.fn(), observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { deliver = cb; }
      disconnect = disconnect;
      observe = observe;
    });
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const ctx = { drawImage: vi.fn(), clearRect: vi.fn(), getImageData: () => ({ data: [0, 0, 0, 255] }) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AA==');
    const recorder = createRecorder(document.createElement('canvas'), { mode: 'frames' });
    recorder.start();
    expect(recorder.capture().frames).toHaveLength(0);
    expect(observe.mock.calls[0][0].isConnected).toBe(true);
    deliver();
    vi.advanceTimersByTime(100);
    deliver();
    expect(recorder.capture().frames).toHaveLength(1);
    vi.advanceTimersByTime(148);
    recorder.frame();
    expect(recorder.capture().frames.map(f => f.t)).toEqual([0, 248]);
    expect(disconnect).toHaveBeenCalled();
    expect(observe.mock.calls[0][0].isConnected).toBe(false);
    vi.advanceTimersByTime(300);
    deliver();
    expect(recorder.stop().frames).toHaveLength(2);
    recorder.start();
    vi.advanceTimersByTime(1000);
    expect(recorder.capture().frames).toHaveLength(0);
    recorder.frame();
    expect(recorder.stop().frames[0].t).toBe(1000);
  });

  it('warns after two seconds of blank probes, keeps recording and samples the probe at most once a second', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(256) }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
      drawImage: vi.fn(), clearRect: vi.fn(), getImageData,
    })) as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AA==');
    const recorder = createRecorder(document.createElement('canvas'), { mode: 'frames' });
    recorder.start();
    vi.advanceTimersByTime(1999);
    expect(recorder.warning).toBeNull();
    vi.advanceTimersByTime(1001);
    expect(recorder.recording).toBe(true);
    expect(recorder.error).toBeNull();
    expect(getImageData).toHaveBeenCalledTimes(4);
    expect(recorder.warning).toMatch(/recorder.frame\(\).*preserveDrawingBuffer: true/);
    getImageData.mockReturnValue({ data: new Uint8ClampedArray(256).fill(200) });
    vi.advanceTimersByTime(1000);
    expect(recorder.warning).toBeNull();
    recorder.stop();
  });
});


it('opens a video figure, resolves infinite duration, exports the cropped picture and releases both figures', async () => {
  const revoke = vi.fn();
  let nextURL = 0;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:video-' + ++nextURL; }
    static revokeObjectURL = revoke;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(2);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(480);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(278);
  const durationKnown = new WeakSet<HTMLMediaElement>();
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return durationKnown.has(this) ? 2 : Infinity;
  });
  const times = new WeakMap<HTMLMediaElement, number>();
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation(function (this: HTMLMediaElement, t) {
    if (t === 1e101) {
      durationKnown.add(this);
      queueMicrotask(() => this.dispatchEvent(new Event('durationchange')));
    } else {
      times.set(this, t);
      queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
    }
  });
  let video: HTMLVideoElement;
  const drawImage = vi.fn((source: HTMLVideoElement) => { video = source; });
  const ctx = {
    drawImage,
    getImageData() {
      const rgba = new Uint8ClampedArray(480 * 8 * 4);
      const t = times.get(video)! * 1000;
      const index = manifest.frames.filter(f => f.t <= t).length - 1;
      for (let i = 0; i < 20; i++) {
        const p = (4 * 480 + i * 24 + 12) * 4;
        if (index & (1 << i)) rgba.fill(255, p, p + 3);
      }
      return { data: rgba };
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ctx) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AA==');
  const host = document.createElement('div');
  document.body.append(host);
  const desk = startCaptureDesk(host);
  try {
    const capture = { ...manifest, blob: new Blob(['mock']) };
    desk.open(0, capture, 'file');
    const figure = host.querySelector('figure')!;
    expect(figure.hasAttribute('data-frame')).toBe(false);
    expect(figure.querySelector('video')!.muted).toBe(true);
    expect(figure.querySelector('video')!.playsInline).toBe(true);
    await vi.waitFor(() => expect(figure.dataset.frame).toBe('0'));
    desk.seek(1472);
    await vi.waitFor(() => expect(figure.dataset.frame).toBe('1'));
    expect(figure.dataset.exact).toBe('true');
    expect(durationKnown.has(figure.querySelector('video')!)).toBe(true);
    expect(desk.image(0)).toBe('data:image/jpeg;base64,AA==');
    expect(drawImage).toHaveBeenLastCalledWith(figure.querySelector('video'), 0, 0, 480, 270, 0, 0, 480, 270);
    desk.open(1, capture, 'file');
    desk.open(0, makeCapture(), 'file');
    expect(revoke).toHaveBeenCalledWith('blob:video-1');
    expect(figure.querySelector('video')).toBeNull();
    expect(figure.dataset.exact).toBe('true');
  } finally {
    desk.destroy();
    host.remove();
  }
  expect(revoke).toHaveBeenCalledWith('blob:video-2');
});
