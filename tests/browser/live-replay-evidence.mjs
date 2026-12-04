// Scripted developer observation (not a human playtest): drives the real game loop and viewer in a
// real browser, compares live canvas frames with the viewer's Original view at identical ticks.
//
// Env: POLTERGEIST_BROWSER (path to Chrome or Edge, required), POLTERGEIST_URL (default
// http://127.0.0.1:4173), POLTERGEIST_RASTER (`software` adds --disable-accelerated-2d-canvas so every canvas
// uses the same CPU raster path; default leaves Chrome's choice). Output:
// evidence/live-replay-<buildId>/<raster>/ and evidence/.profile (ignored, removed after the run).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const root = process.cwd();
const profile = join(root, 'evidence', '.profile');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

// Build id and asset of what is actually served.
const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const raster = process.env.POLTERGEIST_RASTER === 'software' ? 'software' : 'default';
const setDir = join(root, 'evidence', `live-replay-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
const outDir = join(setDir, `raster-${raster}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: exe,
  userDataDir: profile,
  headless: true,
  args: [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    ...(raster === 'software' ? ['--disable-accelerated-2d-canvas'] : []),
  ],
});
const browserVersion = await browser.version();
const page = await browser.newPage();
await page.setViewport({ width: 1000, height: 900 });

// Controlled clock: requestAnimationFrame is held until the harness calls window.__frame(now).
// The game's own frame(), ticksDue(), session and render() run unchanged. One frame = one 30 Hz tick.
const STEP_MS = 33.34; // slightly above 1000/30 so the accumulator never rounds down to zero ticks
const WINDOW = [88, 102]; // ticks whose live frames are kept (door swings from tick 90 to 99)
await page.evaluateOnNewDocument(() => {
  let cb = null;
  window.requestAnimationFrame = (f) => {
    cb = f;
    return 1;
  };
  window.__frame = (now) => {
    const f = cb;
    cb = null;
    f(now);
  };
  window.__live = {};
  window.__capture = (tick) => {
    const c = document.getElementById('game');
    const ctx = c.getContext('2d');
    window.__live[tick] = { w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height), png: c.toDataURL('image/png') };
  };
});

await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
const banner = await page.$eval('#reviewer-mode', (e) => e.textContent);
const objective = await page.$eval('#objective', (e) => e.textContent);

let now = 1000;
let tick = 0;
await page.evaluate((t) => window.__frame(t), now); // warm-up frame: sets lastFrame, runs no tick
async function frames(n) {
  for (let i = 0; i < n; i++) {
    now += STEP_MS;
    tick += 1;
    await page.evaluate(
      (t, k, lo, hi) => {
        window.__frame(t);
        if (k >= lo && k <= hi) window.__capture(k);
      },
      now,
      tick,
      WINDOW[0],
      WINDOW[1],
    );
  }
}
async function hold(key, n) {
  await page.keyboard.down(key);
  await frames(n);
  await page.keyboard.up(key);
}

await hold('ArrowRight', 90); // x = 560: enters the door space at tick 90, the door starts swinging
await hold('ArrowLeft', 24); // back to x = 464, beside the key
await hold('ArrowUp', 6); // y = 276
await page.keyboard.down('e'); // pickup, consumed by the next tick
await frames(1);
await page.keyboard.up('e');
await hold('ArrowDown', 1);
await page.keyboard.down('ArrowRight');
for (let i = 0; i < 300; i++) {
  await frames(1);
  if (await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'))) break;
}
await page.keyboard.up('ArrowRight');
const status = await page.$eval('#run-status', (e) => e.textContent);
const framesCounted = tick;

const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.recordings.v1')));
const rec = stored[stored.length - 1];
const events = rec.events;
const stateAt = (t) => rec.ticks[t];
const afterTick = rec.ticks.findIndex((t, i) => i >= WINDOW[0] && t.keyDrawingState === 'fully covered');
const beforeTick = afterTick - 1;
const scriptChecks = {
  framesCounted,
  recordingFinalTick: rec.ticks.length - 1,
  tick90DoorOpen: stateAt(90).door.open,
  tick89DoorOpen: stateAt(89).door.open,
  tick99DoorOpen: stateAt(99).door.open,
};

// Haunt my run, on exactly this saved recording.
await page.evaluate(() => {
  [...document.querySelectorAll('#run-actions button')].find((b) => b.textContent === 'Haunt my run').click();
});
await page.waitForSelector('#viewer-original');
const selected = await page.$eval('#viewer-run', (s) => ({ value: s.value, text: s.selectedOptions[0].textContent }));

async function seek(t) {
  await page.$eval('#viewer-tick-input', (i) => (i.value = ''));
  await page.type('#viewer-tick-input', String(t));
  await page.click('#viewer-tick-form button[type=submit]');
  return page.evaluate((k) => {
    const c = document.getElementById('viewer-original');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const live = window.__live[k];
    let diff = 0;
    let maxDelta = 0;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    const same = live && live.w === c.width && live.h === c.height;
    if (same) {
      for (let i = 0; i < d.data.length; i += 4) {
        let differs = false;
        for (let j = 0; j < 4; j++) {
          const delta = Math.abs(d.data[i + j] - live.data.data[i + j]);
          if (delta > 0) differs = true;
          if (delta > maxDelta) maxDelta = delta;
        }
        if (differs) {
          diff++;
          const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width);
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
      }
    }
    let diffPng = null;
    if (diff > 0) {
      const dc = document.createElement('canvas');
      dc.width = c.width;
      dc.height = c.height;
      const dx = dc.getContext('2d');
      const img = dx.createImageData(c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        let differs = false;
        for (let j = 0; j < 4; j++) if (d.data[i + j] !== live.data.data[i + j]) differs = true;
        const g = Math.round(d.data[i] * 0.3);
        img.data.set(differs ? [255, 0, 255, 255] : [g, g, g, 255], i);
      }
      dx.putImageData(img, 0, 0);
      diffPng = dc.toDataURL('image/png');
    }
    return {
      diffPng,
      canvas: { w: c.width, h: c.height },
      liveCaptured: !!live,
      sameSize: same,
      diffPixels: diff,
      maxChannelDelta: maxDelta,
      diffBox: diff ? { x0, y0, x1, y1 } : null,
      replayPng: c.toDataURL('image/png'),
      livePng: live?.png ?? null,
      inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
    };
  }, t);
}

const order = [
  { label: 'after', tick: afterTick },
  { label: 'before', tick: beforeTick },
  { label: 'after', tick: afterTick },
];
const seeks = [];
const diffImages = [];
let save;
for (const s of order) {
  const r = await seek(s.tick);
  seeks.push({
    seek: s.label,
    tick: s.tick,
    canvas: r.canvas,
    sameSize: r.sameSize,
    diffPixels: r.diffPixels,
    maxChannelDelta: r.maxChannelDelta,
    diffBox: r.diffBox,
    inspector: r.inspector.slice(0, 4),
  });
  save = (name, url) => writeFileSync(join(outDir, name), Buffer.from(url.split(',')[1], 'base64'));
  if (r.livePng && !seeks.some((x, i) => i < seeks.length - 1 && x.seek === s.label)) {
    save(`live-${s.label}-t${s.tick}.png`, r.livePng);
    save(`replay-${s.label}-t${s.tick}.png`, r.replayPng);
  }
  if (r.diffPixels > 0) {
    const name = `diff-seek${seeks.length}-${s.label}-t${s.tick}.png`;
    save(name, r.diffPng);
    diffImages.push(name);
  }
}

const result = {
  kind: 'scripted developer observation, not a human playtest',
  buildId,
  asset,
  roomRevision: rec.roomRevision,
  runId: rec.runId,
  runLabel: rec.runLabel,
  origin: rec.origin,
  recordingBuildId: rec.buildId,
  presentationVersion: rec.presentationVersion,
  selectedRunMatchesSaved: selected.value === rec.runId,
  viewerSelectedOption: selected.text,
  reviewerBanner: banner,
  objective,
  runStatus: status,
  totalTicks: rec.ticks.length - 1,
  events: events.map((e) => ({ name: e.name, tick: e.tick, seq: e.seq })),
  keyDrawingStateAt: Object.fromEntries([beforeTick, afterTick].map((t) => [t, rec.ticks[t].keyDrawingState])),
  ticksUsed: { before: beforeTick, after: afterTick },
  seekOrder: seeks.map((s) => `${s.seek}@${s.tick}`),
  seeks,
  pixelDiff: 'count of RGBA pixels that differ between the live 640x360 canvas buffer and #viewer-original at the same tick',
  scriptChecks,
  browser: browserVersion,
  controlledClock: `requestAnimationFrame replaced by a manual stepper; one frame per tick at ${STEP_MS} ms virtual time, game loop and DOM unchanged; keyboard via CDP key events`,
  liveFramesKeptForTicks: WINDOW,
  raster: raster === 'software' ? 'software 2D canvas (--disable-accelerated-2d-canvas)' : 'browser default 2D canvas raster',
  diffImages,
};
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
writeFileSync(
  join(setDir, 'REPRODUCE.md'),
  `# Reproduce (scripted developer observation, not a human playtest)

1. \`npm run build\` then \`npx vite preview --host 127.0.0.1 --port 4173\`.
2. Set \`POLTERGEIST_BROWSER\` to a Chrome or Edge executable (and optionally \`POLTERGEIST_URL\`).
3. \`npm run evidence:browser\` (writes \`raster-default/\`), then the same command with
   \`POLTERGEIST_RASTER=software\` set (writes \`raster-software/\`).

The driver opens \`/?mode=reviewer\` in a fresh temporary profile (\`evidence/.profile\`, ignored),
steps the game loop one 30 Hz tick per frame with a manual requestAnimationFrame, sends real key
events (right x90, left x24, up x6, E, down x1, right until exit), keeps live canvas frames for
ticks ${WINDOW[0]}-${WINDOW[1]}, clicks Haunt my run, seeks after, before, after with the typed tick
control and counts differing RGBA pixels per tick. Results are written to this folder.

Why two raster modes: the harness reads the live canvas back with getImageData on every kept tick.
Chrome then moves that canvas to its CPU raster path, while the freshly created \`#viewer-original\`
canvas starts on the accelerated path until it too is read back. The two paths anti-alias curved and
slanted edges (key bow, player silhouette) differently, so the first replay draw of each tick can
differ on edge pixels only, and the same tick matches once the viewer canvas has been read back.
With \`--disable-accelerated-2d-canvas\` both canvases use the same path from the start.
`,
);
console.log(JSON.stringify(result, null, 1));
await browser.close();
rmSync(profile, { recursive: true, force: true });
