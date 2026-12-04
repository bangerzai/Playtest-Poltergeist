// Scripted developer observation (not a human playtest): fresh ?mode=judge&case=foyer entry at 1366x768, keyboard only.
// Checks the entrance, Inspect (focus, Return path, no storage writes), Play (developer-tagged run, examples entry
// and Return focus) and the other routes. Speech is not checked.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/judge-entry-<buildId>/ (result.json, laptop-entrance-1366x768.png, narrow-entrance-390x844.png).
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
const profile = join(root, 'evidence', '.profile-judge');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `judge-entry-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({
  executablePath: exe,
  userDataDir: profile,
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'],
});
const browserVersion = await browser.version();
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768 });
await page.evaluateOnNewDocument(() => {
  window.__ann = [];
  const watch = () => {
    const r = document.querySelector('[aria-live]');
    if (!r || r.__watched) return;
    r.__watched = true;
    new MutationObserver(() => window.__ann.push(r.textContent)).observe(r, { childList: true, characterData: true, subtree: true });
  };
  new MutationObserver(watch).observe(document, { childList: true, subtree: true });
});

const state = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    const vis = (sel) => {
      const e = document.querySelector(sel);
      return !!e && !e.hidden && !e.closest('[hidden]');
    };
    const cs = a ? getComputedStyle(a) : null;
    return {
      focus: a ? { tag: a.tagName.toLowerCase(), id: a.id || null, text: (a.textContent ?? '').slice(0, 60) } : null,
      focusRing: cs ? `${cs.outlineStyle} ${cs.outlineWidth}` : null,
      focusTop: a ? Math.round(a.getBoundingClientRect().top) : null,
      entrance: vis('#judge-entrance'),
      game: vis('#game'),
      viewer: vis('#viewer'),
      pair: vis('#viewer-region-pair'),
      captions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? null),
      storageKeys: Object.keys(localStorage),
      storageRuns: (() => {
        try {
          return JSON.parse(localStorage.getItem('poltergeist.recordings.v1') ?? '[]').map((r) => ({ origin: r.origin, finalTick: r.ticks.length - 1 }));
        } catch {
          return 'unreadable';
        }
      })(),
      liveRegions: document.querySelectorAll('[aria-live]').length,
      ann: [...window.__ann],
      inspectorTick: document.querySelector('#viewer-inspector p')?.textContent ?? null,
      reviewerBanner: vis('#reviewer-mode'),
      playtestStart: vis('#playtest-start'),
    };
  });
const tab = async (shift = false) => {
  if (shift) await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  if (shift) await page.keyboard.up('Shift');
};

let result;
try {
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  const s0 = await state();
  observed.entry = s0;
  check('fresh entry: entrance shown, room and viewer hidden', s0.entrance && !s0.game && !s0.viewer, s0);
  check('fresh entry: storage empty', s0.storageKeys.length === 0, s0.storageKeys);
  check('entry: no reviewer banner or playtest panel', !s0.reviewerBanner && !s0.playtestStart, s0);
  await page.screenshot({ path: join(outDir, 'laptop-entrance-1366x768.png') });
  const filmPixels = () =>
    page.evaluate(() => {
      const near = (d, i, [r, g, b]) => Math.abs(d[i] - r) <= 6 && Math.abs(d[i + 1] - g) <= 6 && Math.abs(d[i + 2] - b) <= 6;
      const frames = [...document.querySelectorAll('#judge-filmstrip canvas')].map((c) => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let brass = 0, leaf = 0, player = 0, sumX = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (near(d, i, [230, 180, 34])) brass++;
          if (near(d, i, [139, 90, 43])) leaf++;
          if (near(d, i, [169, 165, 184]) || near(d, i, [194, 191, 208])) {
            player++;
            sumX += (i / 4) % c.width;
          }
        }
        const r = c.getBoundingClientRect();
        return { tick: c.dataset.tick, native: [c.width, c.height], shown: [Math.round(r.width), Math.round(r.height)], bottom: Math.round(r.bottom), brass, leaf, player, playerX: player ? Math.round(sumX / player) : null };
      });
      const cap = document.getElementById('judge-filmstrip-caption');
      return { frames, caption: cap?.textContent ?? null, captionBottom: cap ? Math.round(cap.getBoundingClientRect().bottom) : null, figureAriaHidden: document.getElementById('judge-filmstrip-frames')?.getAttribute('aria-hidden') };
    });
  const film = await filmPixels();
  observed.filmLaptop = film;
  check('filmstrip: three frames at ticks 0, 12, 24, one caption naming scripted frames', film.frames.map((f) => f.tick).join() === '0,12,24' && /^Scripted example frames/.test(film.caption ?? '') && film.figureAriaHidden === 'true', film);
  check('filmstrip pixels: no key brass and no door leaf in any frame', film.frames.every((f) => f.brass === 0 && f.leaf === 0), film.frames.map((f) => [f.brass, f.leaf]));
  check('filmstrip pixels: player drawn in every frame and moving right', film.frames.every((f) => f.player > 20) && film.frames[0].playerX < film.frames[1].playerX && film.frames[1].playerX < film.frames[2].playerX, film.frames.map((f) => [f.player, f.playerX]));
  check('laptop: filmstrip and caption visible without scrolling, frames at least 120 px wide', film.frames.every((f) => f.bottom <= 768 && f.shown[0] >= 120) && film.captionBottom <= 768, film.frames.map((f) => f.shown));
  const actionsBottom = await page.evaluate(() => Math.round(document.getElementById('judge-inspect-note').getBoundingClientRect().bottom));
  check('laptop: both actions and their notes visible without scrolling', actionsBottom <= 768, actionsBottom);

  // Keyboard: the way back to the start comes first (the name, then Home), then the two actions, in order.
  await tab();
  const t0a = await state();
  await tab();
  const t0b = await state();
  check('Tab order: the name and Home lead to the start before the actions', t0a.focus?.text === 'Playtest Poltergeist' && t0b.focus?.id === 'home-link', [t0a.focus, t0b.focus]);
  await tab();
  const t1 = await state();
  await tab();
  const t2 = await state();
  check('Tab order: Play the room, then Inspect a scripted replay', t1.focus?.id === 'judge-play' && t2.focus?.id === 'judge-inspect', [t1.focus, t2.focus]);
  check('focused action shows a visible ring', /solid 3px/.test(t2.focusRing ?? ''), t2.focusRing);

  // Inspect.
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 400)); // the opening announcement is deferred by 150 ms
  const s1 = await state();
  observed.inspect = s1;
  check('Inspect: pair shown with ticks 66 and 126', s1.pair && /tick 66\b/.test(s1.captions[0]) && /tick 126\b/.test(s1.captions[1]), s1.captions);
  check('Inspect: focus on the paired-view heading, visible ring, near the top of the screen', s1.focus?.id === 'viewer-region-pair-title' && /solid 3px/.test(s1.focusRing ?? '') && s1.focusTop < 200, { focus: s1.focus, ring: s1.focusRing, top: s1.focusTop });
  check('Inspect: one live region, one opening announcement', s1.liveRegions === 1 && s1.ann.filter((t) => /^Scripted examples open, paused\./.test(t)).length === 1, { live: s1.liveRegions, ann: s1.ann });
  check('Inspect: no storage written', s1.storageKeys.length === 0, s1.storageKeys);
  await tab();
  const s2 = await state();
  check('one Tab from the heading reaches Back to the judge entrance', s2.focus?.id === 'viewer-examples-return' && s2.focus.text === 'Back to the judge entrance', s2.focus);
  // The next stops never land on the images.
  const after = [];
  for (let i = 0; i < 6; i++) {
    await tab();
    after.push((await state()).focus);
  }
  check('images are not tab stops', after.every((f) => f?.tag !== 'canvas' && !/viewer-pair-canvas/.test(f?.id ?? '')), after);
  await page.focus('#viewer-examples-return');
  await page.keyboard.press('Enter');
  const s3 = await state();
  check('Back: entrance shown, focus on Inspect a scripted replay, storage still empty', s3.entrance && !s3.viewer && s3.focus?.id === 'judge-inspect' && s3.storageKeys.length === 0, { entrance: s3.entrance, focus: s3.focus, keys: s3.storageKeys });

  // Play.
  await tab(true);
  const s4 = await state();
  check('Shift+Tab reaches Play the room', s4.focus?.id === 'judge-play', s4.focus);
  await page.keyboard.press('Enter');
  const s5 = await state();
  check('Play: room shown and focused, entrance hidden', s5.game && !s5.entrance && s5.focus?.id === 'game', { game: s5.game, focus: s5.focus });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#run-status')?.textContent.startsWith('Run ended'), { timeout: 5000 });
  const s6 = await state();
  check('own run saved once, tagged developer', Array.isArray(s6.storageRuns) && s6.storageRuns.length === 1 && s6.storageRuns[0].origin === 'developer', s6.storageRuns);
  check('focus on Haunt my run after the end', s6.focus?.text === 'Haunt my run', s6.focus);
  await page.keyboard.press('Enter');
  await page.focus('#viewer-tick-input');
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  const own = await state();
  observed.ownTick = own.inspectorTick;
  await page.focus('#viewer-examples');
  await page.keyboard.press('Enter');
  const s7 = await state();
  check('Compare two scripted examples: focus on the paired-view heading', s7.focus?.id === 'viewer-region-pair-title' && s7.pair, s7.focus);
  await tab();
  const s8 = await state();
  check('one Tab reaches Return to my run', s8.focus?.id === 'viewer-examples-return' && /^Return to my run/.test(s8.focus.text), s8.focus);
  await page.keyboard.press('Enter');
  const s9 = await state();
  check('Return: own run and tick restored, focus back on Compare two scripted examples', s9.inspectorTick === own.inspectorTick && s9.focus?.id === 'viewer-examples' && !s9.pair, { own: own.inspectorTick, now: s9.inspectorTick, focus: s9.focus });
  check('storage still holds only the one developer run', Array.isArray(s9.storageRuns) && s9.storageRuns.length === 1, s9.storageRuns);

  // Other routes, each in a fresh page with storage cleared first.
  const route = async (q) => {
    const p = await browser.newPage();
    await p.goto(`${base}/${q}`, { waitUntil: 'load' });
    const r = await p.evaluate(() => ({
      entrance: !!document.querySelector('#judge-entrance:not([hidden])'),
      lantern: !!document.getElementById('lantern-host'),
      playtestStart: !!document.querySelector('#playtest-start:not([hidden])'),
      reviewer: !!document.querySelector('#reviewer-mode'),
      game: !!document.querySelector('#game')?.getClientRects().length,
    }));
    await p.close();
    return r;
  };
  const rDefault = await route('');
  const rJudge = await route('?mode=judge');
  const rReviewer = await route('?mode=reviewer');
  const rPlaytest = await route('?mode=playtest');
  const rMixed = await route('?mode=judge&mode=playtest');
  observed.routes = { rDefault, rJudge, rReviewer, rPlaytest, rMixed };
  check('default route opens the Midnight Archive', rDefault.lantern && !rDefault.entrance && !rDefault.playtestStart, rDefault);
  check('plain judge route opens the Midnight Archive', rJudge.lantern && !rJudge.entrance && !rJudge.playtestStart, rJudge);
  check('reviewer route: no entrance, banner and room shown', !rReviewer.entrance && rReviewer.reviewer && rReviewer.game, rReviewer);
  check('playtest route: start panel, no entrance', rPlaytest.playtestStart && !rPlaytest.entrance, rPlaytest);
  check('judge+playtest: playtest wins', rMixed.playtestStart && !rMixed.entrance, rMixed);

  // Narrow entrance (layout only).
  const n = await browser.newPage();
  await n.setViewport({ width: 390, height: 844 });
  await n.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  const narrow = await n.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const frames = [...document.querySelectorAll('#judge-filmstrip canvas')].map((c) => Math.round(c.getBoundingClientRect().width));
    return { play: { y: Math.round(r('judge-play').y), w: Math.round(r('judge-play').width) }, inspect: { y: Math.round(r('judge-inspect').y) }, filmTop: Math.round(r('judge-filmstrip').top), filmBottom: Math.round(r('judge-filmstrip').bottom), frames, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  observed.narrow = narrow;
  check('narrow: filmstrip between the introduction and the actions, frames at least 90 px wide', narrow.filmBottom <= narrow.play.y && narrow.frames.length === 3 && narrow.frames.every((w) => w >= 90), narrow);
  await n.screenshot({ path: join(outDir, 'narrow-entrance-390x844.png') });
  await n.close();
  check('narrow: actions stack, no horizontal overflow', narrow.inspect.y > narrow.play.y && !narrow.overflowX, narrow);

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['screen reader speech', 'other browsers', 'real human use'] };
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
