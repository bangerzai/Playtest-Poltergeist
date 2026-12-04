// Checks what the recorder keeps while a WebGL game is not drawing.
// The page's game draws a flat colour for 1.5 s, stops drawing for 2 s, then draws another colour for 1 s.
// A WebGL canvas read in a frame the game did not draw is empty, so without care the pause records as black.
//   node paused-game-check.mjs <poltergeist-checkout>      (needs the built preview at POLTERGEIST_URL)
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [checkout] = process.argv.slice(2);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const base = process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + 'recorder-demo/webgl.html', { waitUntil: 'load' });
  const report = await page.evaluate(async () => {
    const { createRecorder } = await import('./poltergeist-recorder.js');
    document.body.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 360;
    document.body.append(canvas);
    const gl = canvas.getContext('webgl');             // default attributes: no preserveDrawingBuffer
    const wait = ms => new Promise(done => setTimeout(done, ms));
    const once = (target, type) => new Promise(done => target.addEventListener(type, done, { once: true }));
    let colour = null;                                  // null: the game is not drawing
    (function loop() {
      requestAnimationFrame(loop);
      if (!colour) return;
      gl.clearColor(colour[0], colour[1], colour[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    })();
    const recorder = createRecorder(canvas, { game: 'pause-check', build: 'a', mode: 'video' });
    colour = [0.9, 0.2, 0.1];                           // red
    recorder.start();
    await wait(2600);                                   // long enough for the encoder to start and show red
    const pauseFrom = performance.now();
    colour = null;
    recorder.mark('paused');
    await wait(2000);
    const pauseTo = performance.now();
    colour = [0.1, 0.3, 0.9];                           // blue
    recorder.mark('resumed');
    await wait(1000);
    const capture = await recorder.stop();
    const { blob } = await recorder.file();

    // Read the stored video back out of the zip (stored, so the bytes are in place) and look at frames.
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    let at = 0, videoBlob = null;
    while (view.getUint32(at, true) === 0x04034b50) {
      const size = view.getUint32(at + 18, true), nameLength = view.getUint16(at + 26, true), extra = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
      const start = at + 30 + nameLength + extra;
      if (name.startsWith('video.')) videoBlob = new Blob([bytes.subarray(start, start + size)], { type: capture.video.mimeType });
      at = start + size;
    }
    const video = document.createElement('video');
    video.muted = true; video.src = URL.createObjectURL(videoBlob);
    document.body.append(video);
    await once(video, 'loadedmetadata');
    if (!Number.isFinite(video.duration)) { video.currentTime = 1e101; await once(video, 'durationchange'); }
    const { width, height } = capture.size;
    const read = document.createElement('canvas'); read.width = width; read.height = height + 8;
    const ctx = read.getContext('2d', { willReadFrequently: true });
    const block = Math.floor(width / 20);
    const marks = Object.fromEntries(capture.marks.map(m => [m.label, m.t]));
    const samples = [];
    for (let t = capture.frames[0].t + 200; t < capture.frames[capture.frames.length - 1].t; t += 250) {
      video.currentTime = t / 1000;
      await once(video, 'seeked');
      await wait(60);
      ctx.drawImage(video, 0, 0);
      const row = ctx.getImageData(0, height + 4, width, 1).data;
      let k = 0;
      for (let i = 0; i < 20; i++) { const x = (i * block + (block >> 1)) * 4; if (row[x] + row[x + 1] + row[x + 2] > 384) k |= 1 << i; }
      const p = ctx.getImageData(width >> 1, height >> 1, 1, 1).data;
      const frameT = capture.frames[k]?.t;
      const phase = frameT === undefined ? 'unknown' : frameT < marks.paused ? 'before' : frameT < marks.resumed ? 'paused' : 'after';
      const looks = p[0] > 150 && p[2] < 90 ? 'red' : p[2] > 150 && p[0] < 90 ? 'blue' : p[0] + p[1] + p[2] < 40 ? 'black' : 'other';
      samples.push({ frame: k, phase, looks });
    }
    const tally = {};
    for (const s of samples) tally[s.phase + ':' + s.looks] = (tally[s.phase + ':' + s.looks] || 0) + 1;
    return { mode: recorder.mode, warning: recorder.warning, error: recorder.error, frames: capture.frames.length,
      pausedMs: Math.round(pauseTo - pauseFrom), framesDuringPause: capture.frames.filter(f => f.t >= marks.paused && f.t < marks.resumed).length,
      bytes: blob.size, tally };
  });
  console.log(JSON.stringify({ ...report, pageErrors: errors }));
} finally {
  await browser.close();
}
