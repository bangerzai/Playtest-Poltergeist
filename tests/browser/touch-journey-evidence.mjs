// Scripted developer check (not a human playtest). Two journeys from ?mode=judge&case=foyer on a fresh profile each:
//  1. 390x844 touch (mobile emulation, real CDP touch events): hold to move, single-tick taps, a hold cut by a
//     lost-focus event, Pick up, End run, Haunt my run, then Back to the judge entrance.
//  2. 1366x768 keyboard: pad hidden but revealable, arrow-key movement, nested Return to my run, Back to entrance.
// The animation clock is held by the driver (one 33.34 ms frame = one tick), so every tick is checked exactly
// against the saved recording. Game code, input handling and events are the real ones.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/touch-journey-<buildId>/ (result.json, room-390x844.png).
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
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `touch-journey-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = {};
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
const frames = async (page, n) => {
  for (let i = 0; i < n; i++) await page.evaluate(() => window.__frame());
};
const stored = (page) =>
  page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('poltergeist.recordings.v1') ?? '[]');
    return s.map((r) => ({ runId: r.runId, origin: r.origin, finalTick: r.ticks.length - 1, events: r.events.map((e) => `${e.name}@${e.tick}`), xs: r.ticks.map((t) => t.position.x), ys: r.ticks.map((t) => t.position.y), last: r.ticks[r.ticks.length - 1] }));
  });
const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && !e.closest('[hidden]'); }, sel);
const focusId = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName.toLowerCase());
const center = async (page, sel) => {
  await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel);
  const b = await (await page.$(sel)).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const tap = async (page, sel) => {
  const c = await center(page, sel);
  await page.touchscreen.tap(c.x, c.y);
};

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  // ---------- 1. touch, 390x844 ----------
  const ctx1 = await browser.createBrowserContext();
  const m = await ctx1.newPage();
  await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await m.evaluateOnNewDocument(clock);
  await m.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  observed.coarse = await m.evaluate(() => matchMedia('(any-pointer: coarse)').matches);
  await tap(m, '#judge-play');
  await frames(m, 1);
  check('touch: Play the room opens the room with the pad shown by default (coarse pointer)', (await vis(m, '#game')) && (await vis(m, '#touch-pad')) && observed.coarse, { coarse: observed.coarse });
  const instructions = await m.$eval('#instructions', (e) => e.textContent);
  check('touch: instructions name the on-screen controls', /on-screen arrows/.test(instructions), instructions);
  const layout = await m.evaluate(() => {
    const g = document.getElementById('game').getBoundingClientRect();
    const p = document.getElementById('touch-pad').getBoundingClientRect();
    return { gameBottom: Math.round(g.bottom + scrollY), padTop: Math.round(p.top + scrollY), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  check('touch: pad is below the room image, not over it; no horizontal overflow', layout.padTop >= layout.gameBottom && !layout.overflowX, layout);

  // Hold Right for 59 ticks: x 200 -> 436.
  let c = await center(m, '#touch-right');
  await m.touchscreen.touchStart(c.x, c.y);
  await frames(m, 59);
  const heldClass = await m.$eval('#touch-right', (e) => e.classList.contains('is-held'));
  await m.touchscreen.touchEnd();
  await frames(m, 2); // released: no movement
  check('touch: held button shows its held state', heldClass, heldClass);
  // Hold Left, then the window loses focus after 3 ticks: movement stops although the finger never lifted.
  c = await center(m, '#touch-left');
  await m.touchscreen.touchStart(c.x, c.y);
  await frames(m, 3);
  await m.evaluate(() => window.dispatchEvent(new Event('blur')));
  await frames(m, 4);
  await m.touchscreen.touchEnd();
  // Three single-tick taps Right bring x from 424 back to 436 (each tap is released before its tick runs).
  for (let i = 0; i < 3; i++) {
    await tap(m, '#touch-right');
    await frames(m, 1);
  }
  // Seven single-tick taps Up: y 300 -> 272, 4 px from the key (the pickup reach).
  for (let i = 0; i < 7; i++) {
    await tap(m, '#touch-up');
    await frames(m, 1);
  }
  await m.evaluate(() => window.scrollTo(0, 0));
  await m.screenshot({ path: join(outDir, 'room-390x844.png') });
  await tap(m, '#touch-pickup');
  await frames(m, 1);
  await tap(m, '#run-actions button'); // End run
  await frames(m, 3);
  const status = await m.$eval('#run-status', (e) => e.textContent);
  check('touch: End run ends and saves the run', /^Run ended at tick \d+\. Ended early by the player\. Your run is saved on this device\.$/.test(status), status);
  const runs1 = await stored(m);
  const r = runs1[0];
  observed.touchRun = r && { runId: r.runId, origin: r.origin, finalTick: r.finalTick, events: r.events, last: r.last };
  const t59 = r ? r.xs[59] : null;
  const afterBlur = r ? r.xs.slice(60, 60 + 2 + 3 + 4) : null;
  check('touch: one saved developer run', runs1.length === 1 && r.origin === 'developer', runs1.map((x) => x.origin));
  check('touch: holding moved every tick (x 436 at tick 59)', t59 === 436, { t59, xs0to3: r?.xs.slice(0, 4) });
  check('touch: release and lost focus stop movement (3 ticks left after the blur-cut hold)', r && Math.min(...r.xs.slice(60)) === 424, { afterBlur, minAfter: r && Math.min(...r.xs.slice(60)) });
  check('touch: each sub-tick tap moved exactly one tick (y 300 -> 272 in seven taps)', r && r.ys.filter((y, i) => i > 0 && y !== r.ys[i - 1]).length === 7 && r.last.position.y === 272, { last: r?.last.position });
  check('touch: Pick up collected the key', r && r.events.some((e) => e.startsWith('key_collected@')) && r.last.keyCollected === true, r?.events);

  // Haunt my run, then back to the entrance.
  await tap(m, '#run-actions button:nth-child(2)');
  const inViewer = await vis(m, '#viewer');
  const meta = await m.$eval('#viewer-meta', (e) => e.textContent);
  const insp0 = await m.$eval('#viewer-inspector p', (e) => e.textContent);
  check('touch: Haunt my run opens this saved run at tick 0', inViewer && meta.includes(r.runId) && insp0 === `Selected tick: 0 of ${r.finalTick}`, { meta, insp0 });
  // Touch seek: tap the tick field, type the final tick, tap Go.
  await tap(m, '#viewer-tick-input');
  await m.keyboard.type(String(r.finalTick));
  await tap(m, '#viewer-tick-form button[type=submit]');
  const insp = await m.evaluate(() => [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent));
  const collectedAt = r.events.find((e) => e.startsWith('key_collected@'))?.split('@')[1];
  check('touch: replay at the final tick shows the recorded collection', insp[0] === `Selected tick: ${r.finalTick} of ${r.finalTick}` && insp.includes(`Key collected at tick ${collectedAt}`), insp);
  check('touch: own replay offers Back to the judge entrance', await vis(m, '#viewer-leave'), null);
  await tap(m, '#viewer-leave');
  await frames(m, 2);
  const back = { entrance: await vis(m, '#judge-entrance'), viewer: await vis(m, '#viewer'), game: await vis(m, '#game'), focus: await focusId(m), runs: (await stored(m)).length };
  check('touch: back at the entrance with focus on Play; still exactly one saved run', back.entrance && !back.viewer && !back.game && back.focus === 'judge-play' && back.runs === 1, back);
  await ctx1.close();

  // ---------- 2. keyboard, 1366x768 ----------
  const ctx2 = await browser.createBrowserContext();
  const d = await ctx2.newPage();
  await d.setViewport({ width: 1366, height: 768 });
  await d.evaluateOnNewDocument(clock);
  await d.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await d.focus('#judge-play');
  await d.keyboard.press('Enter');
  await frames(d, 1);
  const pad = { toggle: await vis(d, '#touch-toggle'), pad: await vis(d, '#touch-pad'), focus: await focusId(d) };
  check('keyboard: pad hidden for a fine pointer, toggle visible; room focused', pad.toggle && !pad.pad && pad.focus === 'game', pad);
  await d.keyboard.down('ArrowRight');
  await frames(d, 10);
  await d.keyboard.up('ArrowRight');
  await frames(d, 1);
  await d.keyboard.press('Escape');
  await frames(d, 2);
  const runs2 = await stored(d);
  check('keyboard: arrow key moved 10 ticks (x 240), run saved', runs2.length === 1 && runs2[0].last.position.x === 240 && runs2[0].origin === 'developer', runs2.map((x) => x.last.position));
  await d.keyboard.press('Enter'); // Haunt my run (focused)
  await d.focus('#viewer-examples');
  await d.keyboard.press('Enter');
  await d.keyboard.press('Tab');
  const ret = await focusId(d);
  await d.keyboard.press('Enter');
  const nested = { ret, focus: await focusId(d), meta: await d.$eval('#viewer-meta', (e) => e.textContent) };
  check('keyboard: nested Return to my run still restores the own run', ret === 'viewer-examples-return' && nested.focus === 'viewer-examples' && nested.meta.includes(runs2[0].runId), nested);
  await d.focus('#viewer-leave');
  await d.keyboard.press('Enter');
  const back2 = { entrance: await vis(d, '#judge-entrance'), focus: await focusId(d), runs: (await stored(d)).length };
  check('keyboard: Back to the judge entrance focuses Play, no extra run', back2.entrance && back2.focus === 'judge-play' && back2.runs === 1, back2);
  await ctx2.close();

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['a physical touchscreen', 'pointercancel from the OS', 'screen reader speech', 'real-time frame pacing'] };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
