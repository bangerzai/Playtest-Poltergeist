/** Drop-in recorder for Playtest Poltergeist. See README.md for both file formats. */
export const CAPTURE_FORMAT = 'poltergeist-capture';
export const CAPTURE_VERSION = 1;
const LEAD_IN = 0xfffff;
const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
const round = (n, places = 3) => Math.round(n * 10 ** places) / 10 ** places;
const slug = s => String(s).trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'capture';

export function paintFrameCode(ctx, width, height, index) {
  const block = Math.floor(width / 20);
  ctx.fillStyle = 'black';
  ctx.fillRect(0, height, width, 8);
  ctx.fillStyle = 'white';
  for (let i = 0; i < 20; i++) {
    if (index & (1 << i)) ctx.fillRect(i * block, height, block, 8);
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let i = 0; i < 8; i++) byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
  return byte;
});

export function crc32(bytes, previous = 0) {
  let crc = ~previous;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (~crc) >>> 0;
}

// Classic stored ZIP. Only one encoder chunk is read into an ArrayBuffer at a time.
export async function captureZip(capture, chunks) {
  const manifest = new Blob([JSON.stringify(capture)]);
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const [name, blobs] of [['capture.json', [manifest]], [capture.video.file, chunks]]) {
    const filename = new TextEncoder().encode(name);
    let crc = 0, size = 0;
    for (const blob of blobs) {
      size += blob.size;
      crc = crc32(new Uint8Array(await blob.arrayBuffer()), crc);
    }
    if (offset + 30 + filename.length + size >= 0xffffffff) throw new RangeError('This video needs ZIP64. Record a shorter session.');
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true); // 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, filename.length, true);
    parts.push(local, filename);
    for (const blob of blobs) parts.push(blob);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer, 6, 24).set(new Uint8Array(local.buffer, 4, 24));
    central.setUint32(42, offset, true);
    directory.push(central, filename);
    directorySize += 46 + filename.length;
    offset += 30 + filename.length + size;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 2, true);
  end.setUint16(10, 2, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: 'application/zip' });
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

function drainFrames() {
  return new Promise(done => {
    if (typeof requestAnimationFrame !== 'function') { setTimeout(done, 100); return; }
    // A hidden tab gets no animation frames, so never wait on them alone.
    const timer = setTimeout(done, 250);
    requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); done(); }));
  });
}

// The game can draw many times between recorded frames. Keep just its latest report.
function reportedPositions() {
  let world = { unit: 'px', yUp: false }, camera, count = 0;
  const tracks = new Map(), cameras = [], warned = new Set();
  const limit = 200_000;
  function report(name, read) {
    try { read(); }
    catch (error) {
      if (!warned.has(name)) {
        warned.add(name);
        const reason = error instanceof Error ? error.message : 'Could not read this report.';
        console.warn('[poltergeist-recorder] ' + (typeof name === 'string' ? name : '(unnamed)') + ': ' + reason);
      }
    }
  }
  function checkName(name) {
    if (typeof name !== 'string' || !name.trim() || name.length > 60)
      throw new Error('Use a non-empty track name of up to 60 characters.');
  }
  function rectangle(value, places) {
    const { x, y, width, height } = value ?? {};
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0)
      throw new Error('A rectangle needs finite coordinates and positive width and height.');
    // At very large magnitudes the float already has no fractional precision.
    const atPrecision = n => Math.abs(n) >= Number.MAX_SAFE_INTEGER ? n : round(n, places);
    return { x: atPrecision(x), y: atPrecision(y), width: Math.max(10 ** -places, atPrecision(width)),
      height: Math.max(10 ** -places, atPrecision(height)) };
  }
  function write(samples, value, t) {
    if (!value || count >= limit) return;
    const last = samples.at(-1);
    if (last && last.gone === value.gone && last.x === value.x && last.y === value.y
      && last.width === value.width && last.height === value.height && last.covered === value.covered) return;
    samples.push({ t, ...value });
    count++;
  }
  return {
    world(value) {
      report('world', () => {
        if (typeof value?.unit !== 'string' || !value.unit.trim() || typeof value.yUp !== 'boolean')
          throw new Error('Give the world a unit and a boolean yUp.');
        world = { unit: value.unit, yUp: value.yUp };
      });
    },
    camera(value) { report('camera', () => { camera = rectangle(value, 2); }); },
    track(name, value, options = {}) {
      report(name, () => {
        checkName(name);
        const space = value && 'screen' in value ? 'screen' : 'world';
        const rect = space === 'screen' ? rectangle(value.screen, 4) : rectangle(value, 2);
        const cover = options.covered;
        if (cover !== undefined) {
          if (typeof cover !== 'boolean' && (!Number.isFinite(cover) || cover < 0 || cover > 1))
            throw new Error('covered must be between 0 and 1.');
          rect.covered = round(Number(cover), 4);
        }
        if (options.trail !== undefined && typeof options.trail !== 'boolean') throw new Error('trail must be a boolean.');
        let track = tracks.get(name);
        if (!track) {
          if (tracks.size >= 64) throw new Error('A capture can hold up to 64 tracks.');
          tracks.set(name, track = { name, space, samples: [] });
        }
        if (track.space !== space) throw new Error('A track must stay in the same coordinate space.');
        if (options.trail) track.trail = true;
        track.latest = rect;
      });
    },
    untrack(name) {
      report(name, () => {
        checkName(name);
        const track = tracks.get(name);
        if (track) track.latest = { gone: true };
      });
    },
    sample(t) {
      if (count >= limit) return;
      write(cameras, camera, t);
      for (const track of tracks.values()) write(track.samples, track.latest, t);
    },
    fields() {
      const saved = Array.from(tracks.values()).filter(track => track.samples.length)
        .map(({ name, space, trail, samples }) => ({ name, space, ...(trail && { trail }), samples: samples.slice() }));
      return {
        ...((cameras.length || saved.some(track => track.space === 'world')) ? { world: { ...world } } : {}),
        ...(cameras.length ? { camera: cameras.slice() } : {}),
        ...(saved.length ? { tracks: saved } : {}),
      };
    },
    get warning() { return count >= limit ? 'I reached 200,000 reported samples. The pictures keep recording.' : null; },
  };
}

export function createRecorder(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('createRecorder needs a canvas element.');
  const requested = options.mode ?? 'auto';
  if (!['auto', 'video', 'frames'].includes(requested)) throw new TypeError('Choose auto, video or frames for mode.');
  const mimeType = requested !== 'frames' && typeof MediaRecorder !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    && types.find(type => MediaRecorder.isTypeSupported?.(type));
  if (requested === 'video' && !mimeType) throw new Error('Video recording needs MediaRecorder, canvas.captureStream and a supported WebM or MP4 encoder.');
  const video = Boolean(mimeType);
  const { game = document.title || 'game', build = 'dev', fps = video ? 30 : 4, maxSeconds = video ? 900 : 120,
    maxWidth = video ? 960 : 640, quality = 0.6, videoBitsPerSecond = 1_000_000, keyTarget = canvas, onStop,
    transparent } = options;
  if (![fps, maxSeconds, maxWidth].every(n => Number.isFinite(n) && n > 0)) throw new RangeError('fps, maxSeconds and maxWidth must be above 0.');
  if (video && maxWidth < 160) throw new RangeError('Video needs maxWidth of at least 160 pixels for the frame code.');
  const videoFile = mimeType === 'video/mp4' ? 'video.mp4' : 'video.webm';
  const name = slug(game) + '-' + slug(build) + (video ? '.poltergeist.zip' : '.poltergeist.json');
  const own = document.createElement('canvas');
  const probe = document.createElement('canvas');
  probe.width = probe.height = 8;
  let frames = [], inputs = [], marks = [], chunks = [];
  let reports = reportedPositions();
  let startedAt, origin = 0, size = { width: 0, height: 0 };
  let recording = false, manual = false, error = null, warning = null, lastMove, lastGrab, lastProbe, firstBlank, seenPicture;
  let cancelSchedule = () => {}, limitTimer, encoder, stream, requestFrame, encoderStarted, encoderStopped, stopping;
  let wipe = transparent ?? null;   // wipe the picture before each draw: only for a game with see-through parts
  const now = () => round(performance.now() - origin, 1);

  // An 8 x 8 reduction of the game's canvas: how many samples are fully transparent, and how many show colour.
  // A WebGL canvas the game has not drawn this frame reads as fully transparent.
  function look() {
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    if (!ctx?.getImageData) return null;
    ctx.clearRect(0, 0, 8, 8);
    ctx.drawImage(canvas, 0, 0, 8, 8);
    const rgba = ctx.getImageData(0, 0, 8, 8).data;
    let clear = 0, lit = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) clear++;
      else if (rgba[i] || rgba[i + 1] || rgba[i + 2]) lit++;
    }
    return { clear, lit };
  }

  // Until one picture has been seen, look once a second. A game can be showing nothing for a while, so two
  // seconds without a picture is a warning, and recording carries on.
  function checkPicture(t) {
    if (seenPicture || t - lastProbe < 1000) return;
    lastProbe = t;
    const seen = look();
    if (!seen) return;
    if (seen.lit) {
      seenPicture = true;
      warning = null;
      wipe ??= seen.clear > 0;
      return;
    }
    firstBlank ??= t;
    if (t - firstBlank < 2000 || warning) return;
    warning = 'I have seen only empty or black frames so far. A game that is not drawing reads as empty until it draws '
      + 'again. If it is showing a moving picture, call recorder.frame() straight after it draws, or create the WebGL '
      + 'context with preserveDrawingBuffer: true.';
    console.warn('[poltergeist-recorder] ' + warning);
  }

  function grab() {
    const t = now();
    if (!recording || t - lastGrab < 1000 / fps - 2) return;
    lastGrab = t;
    try {
      checkPicture(t);
      const ctx = own.getContext('2d');
      if (!ctx) throw new Error('This browser gave the recorder no 2D canvas.');
      if (video) {
        if (frames.length >= LEAD_IN) { finish('I ran out of frame codes. Save this recording and start another.'); return; }
      }
      // A frame the game did not draw reads as fully transparent, and drawing that over the last picture leaves the
      // last picture in place, which is what the player still sees. A game with see-through parts has to be wiped
      // before each draw, so there an empty read is looked for and skipped.
      const seen = video && wipe ? look() : null;
      if (!seen || seen.clear < 64) {
        if (video && wipe) { ctx.fillStyle = 'black'; ctx.fillRect(0, 0, size.width, size.height); }
        ctx.drawImage(canvas, 0, 0, size.width, size.height);
      }
      if (video) {
        paintFrameCode(ctx, size.width, size.height, encoderStarted ? frames.length : LEAD_IN);
        requestFrame();
        if (encoderStarted) frames.push({ t });
      } else {
        const image = own.toDataURL('image/jpeg', quality);
        if (!image.startsWith('data:image/jpeg')) throw new Error('This browser cannot encode JPEG frames.');
        frames.push({ t, image });
      }
      if (!video || encoderStarted) reports.sample(t);
    } catch (cause) {
      finish(cause?.name === 'SecurityError'
        ? 'The canvas is tainted by a cross-origin image, so the browser will not let the recorder read it. '
          + 'Serve images from the same origin, or load them with crossOrigin = "anonymous" from a server that sends CORS headers.'
        : 'The recorder could not read the canvas (' + (cause?.message || cause) + ').');
    }
  }

  function schedule() {
    if (manual) return;
    if (typeof ResizeObserver === 'function' && typeof requestAnimationFrame === 'function') {
      const sentinel = document.createElement('div');
      sentinel.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;contain:strict;pointer-events:none;opacity:0';
      sentinel.setAttribute('aria-hidden', 'true');
      document.body.append(sentinel);
      const observer = new ResizeObserver(() => { if (!manual) grab(); });
      observer.observe(sentinel);
      let raf;
      function flip() {
        sentinel.style.width = sentinel.style.width === '1px' ? '2px' : '1px';
        raf = requestAnimationFrame(flip);
      }
      raf = requestAnimationFrame(flip);
      cancelSchedule = () => { cancelAnimationFrame(raf); observer.disconnect(); sentinel.remove(); };
    } else {
      const timer = setInterval(grab, 1000 / fps);
      cancelSchedule = () => clearInterval(timer);
      grab();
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
    if (!event.repeat) inputs.push({ t: now(), kind: event.type, key: event.key });
  }

  function listen(on) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) canvas[method](type, pointer);
    for (const type of ['keydown', 'keyup']) keyTarget[method](type, key);
  }

  function startEncoder() {
    // captureStream may queue an initial frame of its own.
    paintFrameCode(own.getContext('2d'), size.width, size.height, LEAD_IN);
    stream = own.captureStream(0);
    try {
      const [track] = stream.getVideoTracks();
      const target = track?.requestFrame ? track : stream;
      if (!target.requestFrame) throw new Error('This browser cannot request a canvas video frame.');
      requestFrame = () => target.requestFrame();
      encoder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond, videoKeyFrameIntervalDuration: 1000 });
      encoderStarted = false;
      encoder.onstart = () => { encoderStarted = true; };
      encoder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      encoderStopped = new Promise(done => { encoder.onstop = done; });
      encoder.onerror = event => { if (recording) finish('I lost the video encoder. ' + (event.error?.message || 'Record it again.')); };
      encoder.start(1000);
    } catch (cause) {
      for (const track of stream.getTracks()) track.stop();
      throw cause;
    }
  }

  function finish(reason) {
    if (!recording) return video ? stopping ?? Promise.resolve(capture()) : capture();
    recording = false;
    cancelSchedule();
    clearTimeout(limitTimer);
    listen(false);
    if (reason !== 'stopped' && reason !== 'time limit') {
      error = reason;
      console.warn('[poltergeist-recorder] ' + reason);
    }
    const complete = () => {
      const result = capture();
      onStop?.({ reason: error ? 'error' : reason, error, capture: result });
      return result;
    };
    if (!video) return complete();
    stopping = (async () => {
      await drainFrames();
      try {
        if (encoder.state !== 'inactive') encoder.stop();
        await encoderStopped;
      } finally {
        for (const track of stream.getTracks()) track.stop();
        stopping = null;
      }
      return complete();
    })();
    return stopping;
  }

  function start() {
    if (recording || stopping) return;
    const w = canvas.width || 1, h = canvas.height || 1;
    const scale = Math.min(1, maxWidth / w);
    if (video) {
      const width = Math.max(160, Math.min(Math.floor(maxWidth / 2), Math.round(w * scale / 2)) * 2);
      size = { width, height: Math.max(2, Math.round(h * width / w / 2) * 2) };
    } else size = { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
    own.width = size.width;
    own.height = size.height + (video ? 8 : 0);
    if (video) {
      const ctx = own.getContext('2d');
      if (ctx) { ctx.fillStyle = 'black'; ctx.fillRect(0, 0, own.width, own.height); }
    }
    wipe = transparent ?? null;
    frames = []; inputs = []; marks = []; chunks = []; error = null; warning = null;
    reports = reportedPositions();
    lastGrab = lastMove = lastProbe = -Infinity;
    firstBlank = null;
    seenPicture = false;
    startedAt = new Date().toISOString();
    origin = performance.now();
    if (video) startEncoder();
    recording = true;
    listen(true);
    limitTimer = setTimeout(() => finish('time limit'), maxSeconds * 1000);
    schedule();
  }

  function capture() {
    return {
      format: CAPTURE_FORMAT, version: video ? 2 : 1, game: String(game), build: String(build),
      startedAt: startedAt || new Date().toISOString(), size: { ...size }, fps,
      ...(video && { video: { file: videoFile, mimeType, codeRows: 8, codeBits: 20 } }),
      frames: frames.slice(), inputs: inputs.map(e => ({ ...e })), marks: marks.map(m => ({ ...m })),
      ...reports.fields(),
    };
  }

  const jsonBlob = () => new Blob([JSON.stringify(capture())], { type: 'application/json' });
  async function file() {
    if (!video) return { name, blob: jsonBlob() };
    const parts = chunks;
    return { name, blob: await captureZip(await finish('stopped'), parts) };
  }

  return {
    start, stop: () => finish('stopped'), capture, file,
    world(value) { if (recording) reports.world(value); },
    camera(value) { if (recording) reports.camera(value); },
    track(name, value, options) { if (recording) reports.track(name, value, options); },
    untrack(name) { if (recording) reports.untrack(name); },
    frame() {
      if (!manual) { manual = true; cancelSchedule(); }
      grab();
    },
    mark(label) {
      if (recording && String(label).trim()) marks.push({ t: now(), label: String(label).trim() });
    },
    save(filename) {
      return video ? file().then(({ blob }) => download(filename || name, blob)) : download(filename || name, jsonBlob());
    },
    get mode() { return video ? 'video' : 'frames'; },
    get recording() { return recording; },
    get error() { return error; },
    get warning() { return reports.warning ?? warning; },
  };
}
