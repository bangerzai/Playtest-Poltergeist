// Scripted developer check (not a human playtest) of The Belfry Drop on the development preview.
// 1366x768 keyboard: entrance, one-click scripted replay with markers and the camera-fix preview, a landed run,
// a missed run with fast retry, a no-takeoff early end. 390x844 touch: play to a landing, Haunt my run.
// Routes, backdrop fallback (image blocked), and no off-origin requests. The driver steps the frame clock.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/belfry-<buildId>/ (result.json, entrance-1366x768.png, replay-takeoff-1366x768.png,
//         replay-preview-1366x768.png, phone-replay-390x844.png)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const origin = new URL(base).origin;
const html = await (await fetch(`${base}/`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const backdropStatus = (await fetch(`${base}/art/belfry-backdrop.png`)).status;
const outDir = join(process.cwd(), 'evidence', `belfry-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = { backdropStatus };
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};
const clock = () => {
  let cbs = [];
  window.requestAnimationFrame = (f) => {
    cbs.push(f);
    return cbs.length;
  };
  window.cancelAnimationFrame = () => {};
  window.__now = 1000;
  window.__frame = () => {
    window.__now += 33.34;
    const run = cbs;
    cbs = [];
    for (const f of run) f(window.__now);
  };
};
// Independent geometry (level B1): landing top y 460 spanning x 860..1100, viewport 640x360.
const landingVisible = (cam) => cam.x < 1100 && cam.x + 640 > 860 && 460 >= cam.y && 460 < cam.y + 360;

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  // ---------- laptop, keyboard ----------
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  await page.evaluateOnNewDocument(clock);
  const net = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('blob:') && !u.startsWith('data:') && (new URL(u).origin !== origin || r.method() !== 'GET')) net.push(`${r.method()} ${u}`);
  });
  const frames = async (n) => {
    for (let i = 0; i < n; i++) await page.evaluate(() => window.__frame());
  };
  const text = (id) => page.evaluate((i) => document.getElementById(i)?.textContent ?? null, id);
  const vis = (id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && !e.hidden && !e.closest('[hidden]'); }, id);
  const hash = (id) =>
    page.evaluate((i) => {
      const c = document.getElementById(i);
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let h = 0;
      for (let k = 0; k < d.length; k += 4 * 13) h = (h * 31 + d[k] + d[k + 1] * 3 + d[k + 2] * 7) >>> 0;
      return h;
    }, id);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.belfry.v1') ?? '[]'));

  await page.goto(`${base}/?case=belfry`, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 300));
  const ent = await page.evaluate(() => ({
    title: document.getElementById('belfry-title')?.textContent,
    play: document.getElementById('belfry-play')?.textContent,
    inspect: document.getElementById('belfry-inspect')?.textContent,
    archive: document.getElementById('belfry-archive-link')?.getAttribute('href'),
    foyerVisible: !document.getElementById('game')?.hidden || !document.getElementById('objective')?.hidden,
    bg: getComputedStyle(document.getElementById('belfry-entrance')).backgroundImage,
    bottom: Math.round(document.getElementById('belfry-inspect').getBoundingClientRect().bottom),
  }));
  observed.entrance = ent;
  await page.screenshot({ path: join(outDir, 'entrance-1366x768.png') });
  check('Belfry case link opens The Belfry Drop entrance (foyer hidden), both actions on the first screen', ent.title === 'The Belfry Drop' && ent.play === 'Play the crossing' && ent.inspect === 'Inspect the scripted replay' && !ent.foyerVisible && ent.bottom <= 768, ent);
  check('entrance uses /art/belfry-backdrop.png (served 200) and links the foyer archive', backdropStatus === 200 && ent.bg.includes('/art/belfry-backdrop.png') && ent.archive === '?mode=judge&case=foyer', { status: backdropStatus, archive: ent.archive });

  // One click: scripted replay at takeoff.
  await page.click('#belfry-inspect');
  await new Promise((r) => setTimeout(r, 200));
  const bounds = () =>
    page.evaluate(() => {
      const r = (id) => {
        const e = document.getElementById(id);
        if (!e || !e.checkVisibility()) return null;
        const b = e.getBoundingClientRect();
        return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width) };
      };
      return { scrollY: Math.round(scrollY), markers: r('belfry-desk-moments'), preview: r('belfry-preview'), recorded: r('belfry-recorded'), proposed: r('belfry-proposed'), map: r('belfry-map'), selector: r('belfry-view-select') };
    });
  const s0 = {
    kind: await text('belfry-replay-kind'),
    headline: await text('belfry-finding'),
    who: await text('belfry-replay-who'),
    detail: await text('belfry-detail'),
    caption: await text('belfry-recorded-caption'),
    markers: await page.evaluate(() => [...document.querySelectorAll('#belfry-desk-moments button')].map((b) => b.textContent)),
    focus: await page.evaluate(() => document.activeElement?.id),
    bounds: await bounds(),
  };
  observed.scripted = s0;
  await page.screenshot({ path: join(outDir, 'replay-takeoff-1366x768.png') });
  check('scripted replay: labelled as simulator inputs, opens at takeoff tick 125 with focus on its heading', s0.kind === 'Scripted replay' && s0.who === 'The simulator recorded this jump.' && s0.caption.startsWith('Tick 125 · camera (300, 40) · landing out of view (60 px below)') && s0.focus === 'belfry-replay-title', s0);
  check('scripted replay: headline is the measured finding; detail line holds the numbers', s0.headline === 'Landing hidden at takeoff, in view 44 ticks later' && s0.detail === 'Takeoff tick 125 · landing top 60 px below the frame · first in view tick 169 (1.47 s later) · missed, tick 197', s0);
  check('markers and camera comparison are named in plain language', s0.markers.join('|') === 'Takeoff|Landing appears|Compare cameras', s0.markers);
  const b0 = s0.bounds;
  check('1366x768: ghost trail and recorded view lead the replay, camera preview optional', b0.scrollY === 0 && b0.recorded && b0.map && !b0.proposed && b0.preview.bottom <= b0.map.top && Math.abs(b0.map.top - b0.recorded.top) <= 2 && b0.map.right <= b0.recorded.left && !b0.selector, b0);
  const recAt125 = await hash('belfry-recorded');
  await page.click('#belfry-marker-visible');
  const s1 = await text('belfry-recorded-caption');
  check('Landing marker seeks to tick 169, where the landing is in the recorded view', s1.startsWith('Tick 169 · ') && s1.endsWith('landing in view'), s1);
  await page.focus('#belfry-tick');
  await page.keyboard.press('ArrowLeft');
  const s2 = await text('belfry-recorded-caption');
  check('keyboard scrub: one ArrowLeft goes to tick 168 (landing still out of view)', s2.startsWith('Tick 168 · ') && /landing out of view/.test(s2), s2);
  await page.click('#belfry-marker-takeoff');
  // The optional lower-camera preview starts closed.
  const off = { shown: await vis('belfry-proposed-fig'), pressed: await page.$eval('#belfry-preview', (b) => b.getAttribute('aria-pressed')) };
  check('only the recorded view and route are shown before requesting the preview', !off.shown && off.pressed === 'false', off);
  await page.click('#belfry-preview');
  const p0 = { shown: await vis('belfry-proposed-fig'), caption: await text('belfry-proposed-caption'), pressed: await page.$eval('#belfry-preview', (b) => b.getAttribute('aria-pressed')), rec: await hash('belfry-recorded'), prop: await hash('belfry-proposed'), recCaption: await text('belfry-recorded-caption') };
  observed.preview = p0;
  await page.screenshot({ path: join(outDir, 'replay-preview-1366x768.png') });
  check('camera-fix preview at the same frozen tick: proposed, labelled, landing in view; recorded frame unchanged', p0.shown && p0.pressed === 'true' && p0.caption === 'Same tick and motion · camera (300, 140) · landing in view' && p0.rec === recAt125 && p0.prop !== p0.rec && p0.recCaption.startsWith('Tick 125 · camera (300, 40)'), p0);
  check('the changed camera is explicitly labelled as a preview', (await page.evaluate(() => document.querySelector('#belfry-proposed-fig figcaption')?.firstChild?.textContent)) === 'Lower camera preview', null);

  // Play: a landed run (jump at tick 140).
  await page.click('#belfry-record-run');
  await frames(1); // sets the clock
  await page.keyboard.down('ArrowRight');
  await frames(139);
  await page.keyboard.press('Space');
  await frames(70);
  await page.keyboard.up('ArrowRight');
  await frames(5);
  const l0 = { status: await text('belfry-status'), goal: await text('belfry-goal'), focus: await page.evaluate(() => document.activeElement?.id) };
  const runs1 = await stored();
  const r1 = runs1.at(-1);
  const take1 = r1?.events.find((e) => e.name === 'takeoff')?.tick;
  const vis1 = r1 ? r1.ticks.findIndex((f, i) => i >= take1 && landingVisible(f.camera)) : null;
  observed.landed = { ...l0, takeoff: take1, visible: vis1, landed: r1?.events.find((e) => e.name === 'landed')?.tick, origin: r1?.origin, ticks: r1?.ticks.length };
  check('keyboard run: landed, saved, focus on Haunt my run', l0.status === 'Landed. Saved on this device.' && l0.goal === 'You reached the lower landing.' && l0.focus === 'belfry-haunt' && r1?.outcome === 'landed', observed.landed);
  await page.keyboard.press('Enter');
  const h1 = { kind: await text('belfry-replay-kind'), headline: await text('belfry-finding'), who: await text('belfry-replay-who'), detail: await text('belfry-detail') };
  check('Haunt my run opens the actual attempt; headline and detail match an independent read of its saved ticks', h1.kind === 'Haunt my run' && h1.who === 'Run 1 (origin: unverified self-play)' && h1.headline === `Landing hidden at takeoff, in view ${vis1 - take1} ticks later` && h1.detail.startsWith(`Takeoff tick ${take1} · `) && h1.detail.includes(`first in view tick ${vis1}`), { h1, take1, vis1 });

  // Missed run, then fast retry with R.
  await page.click('#belfry-record-run');
  await frames(1);
  await page.keyboard.down('ArrowRight');
  await frames(210);
  await page.keyboard.up('ArrowRight');
  const m0 = await text('belfry-status');
  check('walking off without a jump: missed, saved', m0 === 'Missed the landing. Saved on this device.' && (await stored()).at(-1)?.outcome === 'missed', m0);
  await page.keyboard.press('r');
  await frames(2);
  const rt = { status: await text('belfry-status'), endVisible: await vis('belfry-end'), hauntVisible: await vis('belfry-haunt') };
  check('R retries at once: new run running, no status, End run offered', rt.status === '' && rt.endVisible && !rt.hauntVisible, rt);
  // No takeoff: end early.
  await page.keyboard.press('Escape');
  await frames(2);
  const e0 = await text('belfry-status');
  await page.focus('#belfry-haunt');
  await page.keyboard.press('Enter');
  const e1 = { headline: await text('belfry-finding'), detail: await text('belfry-detail'), markers: await page.evaluate(() => [...document.querySelectorAll('#belfry-desk-moments > *')].map((b) => b.textContent)) };
  check('early end with no takeoff: says so truthfully, no takeoff markers', e0 === 'Run ended early. Saved on this device.' && e1.headline === 'No takeoff recorded' && /^ended early, tick \d+$/.test(e1.detail) && !e1.markers.some((m) => /^Takeoff|^Landing/.test(m)), e1);
  check('three attempts stored locally (landed, missed, ended)', (await stored()).map((r) => r.outcome).join() === 'landed,missed,ended', (await stored()).map((r) => r.outcome));

  // Try this camera: from the scripted replay, play the same early jump (tick 125) with the proposed camera.
  await page.goto(`${base}/?mode=judge&replay=belfry`, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 200));
  const d0 = { kind: await text('belfry-replay-kind'), headline: await text('belfry-finding'), caption: await text('belfry-recorded-caption'), focus: await page.evaluate(() => document.activeElement?.id) };
  check('direct link /?mode=judge&replay=belfry opens the scripted takeoff', d0.kind === 'Scripted replay' && d0.headline === 'Landing hidden at takeoff, in view 44 ticks later' && d0.caption.startsWith('Tick 125 · camera (300, 40)') && d0.focus === 'belfry-replay-title', d0);
  await page.click('#belfry-preview');
  await page.click('#belfry-try-camera');
  await frames(1);
  const tag = await text('belfry-camera-tag');
  await page.keyboard.down('ArrowRight');
  await frames(124);
  await page.keyboard.press('Space');
  await frames(90);
  await page.keyboard.up('ArrowRight');
  const runs2 = await stored();
  const pr = runs2.at(-1);
  observed.tryCamera = { tag, outcome: pr?.outcome, cameraDrop: pr?.cameraDrop, takeoff: pr?.events.find((e) => e.name === 'takeoff')?.tick, cam125: pr?.ticks[125]?.camera };
  check('Try this camera: labelled on the play screen; saved with cameraDrop 100 and the shown camera per frame', /^Proposed camera: 100 px lower/.test(tag ?? '') && pr?.cameraDrop === 100 && pr?.ticks[125]?.camera?.y === 140 && pr?.ticks[125]?.camera?.x === 300, observed.tryCamera);
  await page.focus('#belfry-haunt');
  await page.keyboard.press('Enter');
  const t2 = { who: await text('belfry-replay-who'), headline: await text('belfry-finding'), caption: await text('belfry-recorded-caption'), preview: await page.evaluate(() => !!document.getElementById('belfry-preview')?.isConnected), proposedShown: await vis('belfry-proposed-fig') };
  observed.tryCameraReplay = t2;
  check('its replay: labelled as the proposed camera, landing in view at takeoff, camera (300, 140) not shifted again, no second preview', /played with the proposed camera, 100 px lower$/.test(t2.who) && t2.headline === 'Landing in view at takeoff' && t2.caption.startsWith('Tick 125 · camera (300, 140) · landing in view') && !t2.preview && !t2.proposedShown, t2);
  check('no request left the page origin', net.length === 0, net);
  await ctx.close();

  // ---------- phone, touch ----------
  const ctx2 = await browser.createBrowserContext();
  const m = await ctx2.newPage();
  await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await m.evaluateOnNewDocument(clock);
  await m.goto(`${base}/?mode=judge&case=belfry`, { waitUntil: 'load' });
  const mf = async (n) => {
    for (let i = 0; i < n; i++) await m.evaluate(() => window.__frame());
  };
  const center = async (sel) => {
    const b = await (await m.$(sel)).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  let c = await center('#belfry-play');
  await m.touchscreen.tap(c.x, c.y);
  await mf(1);
  const padShown = await m.evaluate(() => !document.getElementById('belfry-pad').hidden);
  const layout = await m.evaluate(() => ({ game: Math.round(document.getElementById('belfry-game').getBoundingClientRect().bottom), pad: Math.round(document.getElementById('belfry-pad').getBoundingClientRect().top), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
  check('Belfry case on a phone, pad shown by default below the frame, no overflow', padShown && layout.pad >= layout.game && !layout.overflow, layout);
  c = await center('#belfry-pad-right');
  await m.touchscreen.touchStart(c.x, c.y);
  await mf(139);
  const j = await center('#belfry-pad-jump');
  // Between two ticks (the clock is held): lift Right, tap Jump (latched on pointerdown), press Right again.
  await m.touchscreen.touchEnd();
  await m.touchscreen.tap(j.x, j.y);
  await m.touchscreen.touchStart(c.x, c.y);
  await mf(60);
  await m.touchscreen.touchEnd();
  await mf(20);
  const t0 = await m.evaluate(() => ({ status: document.getElementById('belfry-status').textContent, runs: JSON.parse(localStorage.getItem('poltergeist.belfry.v1') ?? '[]').map((r) => ({ outcome: r.outcome, origin: r.origin, takeoff: r.events.find((e) => e.name === 'takeoff')?.tick })) }));
  observed.touch = t0;
  check('touch: hold Right, tap Jump: landed and saved as a developer run (judge route)', t0.status === 'Landed. Saved on this device.' && t0.runs.length === 1 && t0.runs[0].outcome === 'landed' && t0.runs[0].origin === 'developer', t0);
  await new Promise((r) => setTimeout(r, 1500));
  c = await center('#belfry-haunt');
  await m.touchscreen.tap(c.x, c.y);
  await new Promise((r) => setTimeout(r, 300));
  await m.evaluate(() => window.scrollTo(0, 0));
  await m.screenshot({ path: join(outDir, 'phone-replay-390x844.png') });
  const t1 = { kind: await m.evaluate(() => document.getElementById('belfry-replay-kind')?.textContent), who: await m.evaluate(() => document.getElementById('belfry-replay-who')?.textContent) };
  check('touch: Haunt my run opens the touch attempt', t1.kind === 'Haunt my run' && t1.who === 'Run 1 (origin: developer)', t1);
  // The phone stacks both cameras without losing the selected recording tick.
  const shownFigs = () => m.evaluate(() => ({
    recorded: document.querySelector('#belfry-recorded').checkVisibility(),
    proposed: document.querySelector('#belfry-proposed').checkVisibility(),
    map: document.querySelector('#belfry-map').checkVisibility(),
    tick: +document.querySelector('#belfry-tick').value,
    overflow: document.documentElement.scrollWidth > innerWidth,
  }));
  const v0 = await shownFigs();
  await m.click('#belfry-preview');
  const v1 = await shownFigs();
  await m.click('.replay-map-fold summary');
  const v2 = await shownFigs();
  observed.phoneComparison = { v0, v1, v2 };
  check('phone: original and preview share one tick and the ghost trail reopens in place',
    v0.recorded && v0.map && !v0.proposed && v1.recorded && v1.proposed && !v1.map
    && v2.map && v1.tick === v0.tick && v2.tick === v0.tick && !v2.overflow, observed.phoneComparison);
  await ctx2.close();

  // ---------- routes and fallback ----------
  const route = async (q) => {
    const p = await browser.newPage();
    await p.goto(`${base}/${q}`, { waitUntil: 'load' });
    const r = await p.evaluate(() => ({ belfry: !!document.getElementById('belfry'), judgeEntrance: !!document.querySelector('#judge-entrance:not([hidden])'), playtest: !!document.querySelector('#playtest-start:not([hidden])'), reviewer: !!document.getElementById('reviewer-mode'), foyerGame: !document.getElementById('game').hidden }));
    await p.close();
    return r;
  };
  const routes = { judge: await route('?mode=judge&case=belfry'), archive: await route('?mode=judge&case=foyer'), reviewer: await route('?mode=reviewer'), playtest: await route('?mode=playtest') };
  observed.routes = routes;
  check('routes: ?mode=judge&case=belfry is Belfry; ?mode=judge&case=foyer is the foyer judge entrance; reviewer and playtest unchanged', routes.judge.belfry && !routes.archive.belfry && routes.archive.judgeEntrance && !routes.reviewer.belfry && routes.reviewer.reviewer && routes.reviewer.foyerGame && !routes.playtest.belfry && routes.playtest.playtest, routes);
  const fb = await browser.newPage();
  await fb.setRequestInterception(true);
  fb.on('request', (r) => (r.url().endsWith('/art/belfry-backdrop.png') ? r.abort() : r.continue()));
  await fb.goto(`${base}/?case=belfry`, { waitUntil: 'load' });
  await fb.click('#belfry-inspect');
  await new Promise((r) => setTimeout(r, 300));
  const fallback = await fb.evaluate(() => {
    const c = document.getElementById('belfry-recorded');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colours = new Set();
    for (let k = 0; k < d.length; k += 4 * 97) colours.add(`${d[k]},${d[k + 1]},${d[k + 2]}`);
    return { colours: colours.size, caption: document.getElementById('belfry-recorded-caption')?.textContent };
  });
  await fb.close();
  check('backdrop blocked: replay still draws (fallback sky) with the same measured caption', fallback.colours > 5 && fallback.caption?.startsWith('Tick 125 · camera (300, 40)'), fallback);

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['physical touchscreen', 'screen reader speech', 'real-time frame pacing', 'human players'] };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
