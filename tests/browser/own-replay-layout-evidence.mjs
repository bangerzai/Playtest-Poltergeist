// Scripted developer check (not a human playtest): the first screen of a designer's own replay after Haunt my run.
// For 390x844 (touch emulation, real touch drag on the tick slider) and then 1366x768 (keyboard scrub): measures the
// bounds of the run identity, the original frame and the scrub/play/step controls on normal arrival without
// scrolling, checks nothing covers the frame and that a scrub visibly changes it while it stays on screen.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/own-replay-layout-<buildId>/ (result.json, phone-390x844.png, laptop-1366x768.png)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(process.cwd(), 'evidence', `own-replay-layout-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const measured = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const clock = () => {
  let cb = null;
  window.requestAnimationFrame = (f) => {
    cb = f;
    return 1;
  };
  window.__now = 1000;
  window.__frame = () => {
    window.__now += 33.34;
    const f = cb;
    cb = null;
    if (f) f(window.__now);
  };
};

const measure = (page) =>
  page.evaluate(() => {
    const b = (sel) => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const c = document.getElementById('viewer-original');
    const r = c.getBoundingClientRect();
    const probes = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([fx, fy]) => document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy) === c);
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let hash = 0;
    for (let i = 0; i < d.length; i += 4 * 31) hash = (hash * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) >>> 0;
    return {
      viewport: [innerWidth, innerHeight],
      scrollY: Math.round(scrollY),
      identity: b('#viewer-run'),
      identityText: document.querySelector('#viewer-run option:checked')?.textContent ?? null,
      ending: b('#viewer-ending'),
      canvas: b('#viewer-original'),
      canvasPixels: [c.width, c.height],
      stepBack: b('#viewer-controls > button:nth-of-type(1)'),
      play: b('#viewer-controls > button:nth-of-type(2)'),
      stepForward: b('#viewer-controls > button:nth-of-type(3)'),
      slider: b('#viewer-tick'),
      tickForm: b('#viewer-tick-form'),
      compare: b('#viewer-compare'),
      examples: b('#viewer-examples'),
      filesTop: b('#viewer-region-files')?.top ?? null,
      markersTop: b('#viewer-region-timeline')?.top ?? null,
      metaTop: b('#viewer-meta')?.top ?? null,
      uncovered: probes,
      tick: document.querySelector('#viewer-inspector p')?.textContent ?? null,
      range: document.getElementById('viewer-tick').value,
      hash,
    };
  });
const onScreen = (m, keys) => keys.every((k) => m[k] && m[k].top >= 0 && m[k].bottom <= m.viewport[1] && m[k].left >= 0 && m[k].right <= m.viewport[0]);
const firstScreen = ['identity', 'canvas', 'stepBack', 'play', 'stepForward', 'slider'];

/** Play a short run (idle, then 30 ticks right) so the frame changes along the timeline, end it, open Haunt my run. */
async function arrive(page, touch) {
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  const frames = async (n) => {
    for (let i = 0; i < n; i++) await page.evaluate(() => window.__frame());
  };
  if (touch) {
    const tapSel = async (sel) => {
      const bb = await (await page.$(sel)).boundingBox();
      await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
    };
    await tapSel('#judge-play');
    await frames(3);
    await page.evaluate(() => document.getElementById('touch-right').scrollIntoView({ block: 'center' }));
    const bb = await (await page.$('#touch-right')).boundingBox();
    await page.touchscreen.touchStart(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await frames(30);
    await page.touchscreen.touchEnd();
    await frames(5);
    await page.evaluate(() => document.querySelector('#run-actions button').scrollIntoView({ block: 'center' }));
    await tapSel('#run-actions button'); // End run
    await frames(2);
    await page.evaluate(() => document.querySelector('#run-actions button:nth-child(2)').scrollIntoView({ block: 'center' }));
    await tapSel('#run-actions button:nth-child(2)'); // Haunt my run
  } else {
    await page.focus('#judge-play');
    await page.keyboard.press('Enter');
    await frames(3);
    await page.keyboard.down('ArrowRight');
    await frames(30);
    await page.keyboard.up('ArrowRight');
    await frames(5);
    await page.keyboard.press('Escape');
    await frames(2);
    await page.keyboard.press('Enter'); // Haunt my run (focused)
  }
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  // ---------- phone first ----------
  const c1 = await browser.createBrowserContext();
  const p = await c1.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument(clock);
  await arrive(p, true);
  const a = await measure(p);
  measured.phoneArrival = a;
  await p.screenshot({ path: join(outDir, 'phone-390x844.png') });
  check('phone: identity, frame and the scrub/play/step controls are all on the arrival screen', onScreen(a, firstScreen), Object.fromEntries(firstScreen.map((k) => [k, a[k]])));
  check('phone: nothing covers the frame; 16:9 at 640x360 pixels', a.uncovered.every(Boolean) && a.canvasPixels.join('x') === '640x360' && Math.abs(a.canvas.w / a.canvas.h - 16 / 9) < 0.02, { uncovered: a.uncovered, px: a.canvasPixels, css: [a.canvas.w, a.canvas.h] });
  check('phone: files, full metadata and markers are below the opening screen', a.filesTop > 844 && a.markersTop > 844 && a.metaTop > 844, { files: a.filesTop, markers: a.markersTop, meta: a.metaTop });
  // Real touch drag on the slider, from its left end to about 70 percent.
  const s = a.slider;
  const y = (s.top + s.bottom) / 2;
  await p.touchscreen.touchStart(s.left + 4, y);
  for (let i = 1; i <= 8; i++) await p.touchscreen.touchMove(s.left + 4 + ((s.w * 0.7 - 4) * i) / 8, y);
  await p.touchscreen.touchEnd();
  const a2 = await measure(p);
  measured.phoneAfterDrag = { range: a2.range, tick: a2.tick, hash: a2.hash, canvas: a2.canvas, scrollY: a2.scrollY };
  check('phone: a touch drag on the slider moves the tick and visibly changes the frame', a2.range !== a.range && Number(a2.range) > 0 && a2.hash !== a.hash && a2.tick?.startsWith(`Selected tick: ${a2.range} of`), { before: [a.range, a.hash], after: [a2.range, a2.hash], tick: a2.tick });
  check('phone: the frame stays on screen during the drag', onScreen(a2, ['canvas']) && a2.scrollY === a.scrollY, { canvas: a2.canvas, scroll: [a.scrollY, a2.scrollY] });
  await c1.close();

  // ---------- laptop ----------
  const c2 = await browser.createBrowserContext();
  const l = await c2.newPage();
  await l.setViewport({ width: 1366, height: 768 });
  await l.evaluateOnNewDocument(clock);
  await arrive(l, false);
  const b = await measure(l);
  measured.laptopArrival = b;
  await l.screenshot({ path: join(outDir, 'laptop-1366x768.png') });
  check('laptop: identity, frame and the scrub/play/step controls are all on the arrival screen', onScreen(b, firstScreen), Object.fromEntries(firstScreen.map((k) => [k, b[k]])));
  check('laptop: comparisons discoverable on the first screen', onScreen(b, ['compare', 'examples']), { compare: b.compare, examples: b.examples });
  check('laptop: nothing covers the frame; 16:9 at 640x360 pixels', b.uncovered.every(Boolean) && b.canvasPixels.join('x') === '640x360' && Math.abs(b.canvas.w / b.canvas.h - 16 / 9) < 0.02, { uncovered: b.uncovered, css: [b.canvas.w, b.canvas.h] });
  // Keyboard scrub: Tab to the slider, ArrowRight x 20.
  let reached = false;
  for (let i = 0; i < 20 && !reached; i++) {
    await l.keyboard.press('Tab');
    reached = await l.evaluate(() => document.activeElement?.id === 'viewer-tick');
  }
  for (let i = 0; i < 20; i++) await l.keyboard.press('ArrowRight');
  const b2 = await measure(l);
  measured.laptopAfterKeys = { range: b2.range, tick: b2.tick, hash: b2.hash, scrollY: b2.scrollY };
  check('laptop: Tab reaches the slider; 20 ArrowRight presses move 20 ticks and change the frame on screen', reached && Number(b2.range) === Number(b.range) + 20 && b2.hash !== b.hash && onScreen(b2, ['canvas', 'slider']), { reached, range: [b.range, b2.range], hash: [b.hash, b2.hash] });
  await c2.close();

  const failed = steps.filter((x) => !x.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, measured, steps, notChecked: ['physical touchscreen', 'screen reader speech'] };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
