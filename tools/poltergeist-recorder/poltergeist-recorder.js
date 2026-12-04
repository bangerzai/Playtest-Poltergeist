/**
 * Poltergeist recorder: records what a canvas game drew, for Playtest Poltergeist.
 * One dependency-free ES module. Nothing leaves the browser; save() downloads a file.
 * Format: poltergeist-capture version 1 (see README.md beside this file).
 */
export const CAPTURE_FORMAT = 'poltergeist-capture';
export const CAPTURE_VERSION = 1;

const round = (n, places = 3) => Math.round(n * 10 ** places) / 10 ** places;
const slug = (s) => String(s).trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'capture';

export function createRecorder(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('createRecorder needs a canvas element.');
  const { game = document.title || 'game', build = 'dev', fps = 4, maxSeconds = 120, maxWidth = 640,
    quality = 0.6, keyTarget = canvas, onStop } = options;
  if (!(fps > 0) || !(maxSeconds > 0) || !(maxWidth > 0)) throw new RangeError('fps, maxSeconds and maxWidth must be above 0.');
  let frames = [], inputs = [], marks = [];
  let startedAt = null, origin = 0, size = { width: 0, height: 0 };
  let recording = false, error = null, frameTimer = 0, limitTimer = 0, lastMove = -Infinity;
  const offscreen = document.createElement('canvas');
  const now = () => round(performance.now() - origin, 1);

  function grab() {
    try {
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('This browser gave the recorder no 2D canvas.');
      ctx.drawImage(canvas, 0, 0, size.width, size.height);
      const image = offscreen.toDataURL('image/jpeg', quality);
      if (!image.startsWith('data:image/jpeg')) throw new Error('This browser cannot encode JPEG frames.');
      frames.push({ t: now(), image });
    } catch (cause) {
      const tainted = cause && cause.name === 'SecurityError';
      finish(tainted
        ? 'The canvas is tainted by a cross-origin image, so the browser will not let the recorder read it. '
          + 'Serve images from the same origin, or load them with crossOrigin = "anonymous" from a server that sends CORS headers.'
        : 'The recorder could not read the canvas (' + (cause && cause.message || cause) + ').');
    }
  }

  function pointer(event) {
    const t = now();
    if (event.type === 'pointermove') {
      if (t - lastMove < 50) return;
      lastMove = t;
    }
    const box = canvas.getBoundingClientRect();
    const x = box.width ? (event.clientX - box.left) / box.width : 0;
    const y = box.height ? (event.clientY - box.top) / box.height : 0;
    inputs.push({ t, kind: event.type, x: round(Math.min(1, Math.max(0, x))), y: round(Math.min(1, Math.max(0, y))) });
  }

  function key(event) {
    if (event.repeat) return;
    inputs.push({ t: now(), kind: event.type, key: event.key });
  }

  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup'];
  const keyEvents = ['keydown', 'keyup'];

  function listen(on) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    for (const type of pointerEvents) canvas[method](type, pointer);
    for (const type of keyEvents) keyTarget[method](type, key);
  }

  function finish(reason) {
    if (!recording) return capture();
    recording = false;
    clearInterval(frameTimer);
    clearTimeout(limitTimer);
    listen(false);
    if (reason && reason !== 'stopped' && reason !== 'time limit') {
      error = reason;
      console.warn('[poltergeist-recorder] ' + reason);
    }
    const result = capture();
    if (typeof onStop === 'function') onStop({ reason: error ? 'error' : reason, error, capture: result });
    return result;
  }

  function start() {
    if (recording) return;
    const scale = Math.min(1, maxWidth / (canvas.width || 1));
    size = { width: Math.max(1, Math.round((canvas.width || 1) * scale)), height: Math.max(1, Math.round((canvas.height || 1) * scale)) };
    offscreen.width = size.width;
    offscreen.height = size.height;
    frames = []; inputs = []; marks = []; error = null; lastMove = -Infinity;
    startedAt = new Date().toISOString();
    origin = performance.now();
    recording = true;
    listen(true);
    grab();
    if (!recording) return;
    frameTimer = setInterval(grab, 1000 / fps);
    limitTimer = setTimeout(() => finish('time limit'), maxSeconds * 1000);
  }

  function capture() {
    return {
      format: CAPTURE_FORMAT, version: CAPTURE_VERSION, game: String(game), build: String(build),
      startedAt: startedAt || new Date().toISOString(), size: { ...size }, fps,
      frames: frames.slice(), inputs: inputs.map(e => ({ ...e })), marks: marks.map(m => ({ ...m })),
    };
  }

  return {
    start,
    stop: () => finish('stopped'),
    mark(label) {
      if (recording && String(label).trim()) marks.push({ t: now(), label: String(label).trim() });
    },
    capture,
    save(filename) {
      const name = filename || slug(game) + '-' + slug(build) + '.poltergeist.json';
      const url = URL.createObjectURL(new Blob([JSON.stringify(capture())], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.style.display = 'none';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return name;
    },
    get recording() { return recording; },
    /** Why the recorder stopped itself, or null. */
    get error() { return error; },
  };
}
