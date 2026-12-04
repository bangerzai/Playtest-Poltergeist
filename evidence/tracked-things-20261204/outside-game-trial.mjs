// Records a short scripted flight of an outside WebGL game with the Poltergeist recorder, without changing
// the game's code: the recorder module is injected into the running page from this script.
//
//   node outside-game-trial.mjs <poltergeist-checkout> <game-url> <build-label> <out-dir> [seconds]
//
// The game here is TideWire (three.js, no preserveDrawingBuffer). It is flown with the keyboard:
// W A S D move, E and Q lift and lower, Space hooks. Marks: "pressed Hook" on Space, "attached" when
// window.tidewire.state().gameplay.attachedId first becomes set.
// Where the recorder has track(), the hook and the nearest roof are reported every frame as positions on the
// canvas, projected here from the camera the game exposes. Cover is not reported: nothing outside the game
// knows what is in front of the hook.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [checkout, gameUrl, build = 'main', outDir = '.', secondsArg = '14'] = process.argv.slice(2);
if (!checkout || !gameUrl) throw new Error('usage: node outside-game-trial.mjs <poltergeist-checkout> <game-url> <build-label> <out-dir> [seconds]');
const seconds = Number(secondsArg);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const source = await readFile(resolve(checkout, 'tools/poltergeist-recorder/poltergeist-recorder.js'), 'utf8');
await mkdir(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: process.env.HEADED ? false : true,
  args: ['--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required'],
});
const wait = ms => new Promise(done => setTimeout(done, ms));
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1280, height: 720 });
  await page.goto(gameUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => window.tidewire && window.tidewire.ready, { timeout: 60000 });
  await wait(1500);

  // Some builds open on a mode menu and do not draw until a rescue is chosen.
  const menu = await page.evaluate(() => {
    const dialog = document.querySelector('dialog[open]');
    if (!dialog) return null;
    const option = [...dialog.querySelectorAll('button')].find(b => /^Practice/i.test(b.innerText.trim()));
    option?.click();
    return option ? 'Practice' : 'no Practice option';
  });
  if (menu) {
    await wait(300);
    await page.click('#modes-start');
    await page.waitForFunction(() => window.tidewire.state().paused === false, { timeout: 15000 });
    await wait(1500);
  }

  const started = await page.evaluate(async (recorderSource, buildLabel) => {
    const url = URL.createObjectURL(new Blob([recorderSource], { type: 'text/javascript' }));
    const { createRecorder } = await import(url);
    const canvas = document.querySelector('canvas');
    const recorder = createRecorder(canvas, { game: 'tidewire', build: buildLabel, keyTarget: window });
    window.__recorder = recorder;
    window.addEventListener('keydown', event => {
      if (event.code === 'Space' && !event.repeat) recorder.mark('pressed Hook');
    });
    // Where a world point lands on the canvas, 0 to 1 across it, worked out from outside the game: the camera's
    // position and direction come from window.tidewire.state(), and the 54 degree field of view from its source.
    // The camera does not roll. Nothing here knows what is in front of the point, so cover is not reported.
    const tanHalf = Math.tan((54 * Math.PI / 180) / 2);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = a => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
    function onCanvas(point, halfSize, state) {
      const forward = unit(state.cameraForward);
      const right = unit(cross(forward, [0, 1, 0]));
      const up = cross(right, forward);
      const d = sub(point, state.camera);
      const depth = dot(d, forward);
      if (depth <= 0.25) return null;                      // behind the camera
      const aspect = canvas.width / canvas.height;
      const x = (dot(d, right) / (depth * tanHalf * aspect) + 1) / 2;
      const y = (1 - dot(d, up) / (depth * tanHalf)) / 2;
      const w = halfSize / (depth * tanHalf * aspect), h = halfSize / (depth * tanHalf);
      return { x: x - w / 2, y: y - h / 2, width: w, height: h };
    }
    let attached = false;
    const watch = () => {
      if (!recorder.recording) return;
      const state = window.tidewire.state();
      const play = state?.gameplay;
      const id = play?.attachedId;
      if (id && !attached) recorder.mark('attached');
      attached = Boolean(id);
      if (typeof recorder.track === 'function' && play) {
        const hook = play.hookPosition && onCanvas(play.hookPosition, 0.8, state);
        if (hook) recorder.track('hook', { screen: hook });
        const roof = play.pickup?.position && onCanvas(play.pickup.position, 3, state);
        if (roof) recorder.track('nearest roof', { screen: roof });
      }
      requestAnimationFrame(watch);
    };
    recorder.start();
    requestAnimationFrame(watch);
    return { mode: recorder.mode, canvas: [canvas.width, canvas.height] };
  }, source, build);

  // A short scripted flight. Holds are in milliseconds.
  const hold = async (code, ms) => { await page.keyboard.down(code); await wait(ms); await page.keyboard.up(code); };
  const scale = seconds / 14;
  await wait(1500 * scale);
  await hold('KeyW', 2200 * scale);
  await hold('KeyQ', 1800 * scale);
  await page.keyboard.press('Space');
  await wait(1200 * scale);
  await hold('KeyD', 1500 * scale);
  await hold('KeyQ', 1500 * scale);
  await page.keyboard.press('Space');
  await wait(1200 * scale);
  await hold('KeyE', 1800 * scale);
  await wait(1300 * scale);

  const summary = await page.evaluate(async () => {
    const recorder = window.__recorder;
    const capture = await recorder.stop();
    const { name, blob } = await recorder.file();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const last = list => (list.length ? list[list.length - 1].t : 0);
    return {
      name, base64: btoa(binary), bytes: bytes.length, error: recorder.error, warning: recorder.warning, version: capture.version,
      size: capture.size, frames: capture.frames.length, firstFrameMs: capture.frames[0]?.t ?? null,
      seconds: Math.round(last(capture.frames) / 100) / 10, inputs: capture.inputs.length,
      marks: capture.marks.map(m => m.label + '@' + Math.round(m.t)), video: capture.video || null,
      tracks: (capture.tracks || []).map(track => track.name + ' (' + track.space + ', ' + track.samples.length + ' samples)'),
      gameplay: window.tidewire.state()?.gameplay ? { attachedId: window.tidewire.state().gameplay.attachedId ?? null } : null,
    };
  });
  const { base64, ...report } = summary;
  const file = join(outDir, summary.name.replace('tidewire-', 'tidewire-'));
  await writeFile(file, Buffer.from(base64, 'base64'));
  console.log(JSON.stringify({ menu, ...started, ...report, file, pageErrors: errors }));
} finally {
  await browser.close();
}
