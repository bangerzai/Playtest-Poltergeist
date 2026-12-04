// Scripted developer observation (not a human playtest): the "Inspect when the key became covered" shortcut at
// 1366x768 on the real bundled fixture pair (from ?mode=judge&case=foyer Inspect) and on a no-transition stationary run.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/key-covered-<buildId>/ (result.json, transition-1366x768.png, return-1366x768.png, no-transition-1366x768.png).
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
const profile = join(root, 'evidence', '.profile-keycovered');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `key-covered-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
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

const state = () =>
  page.evaluate(() => {
    const vis = (id) => {
      const e = document.getElementById(id);
      return !!e && !e.hidden && !e.closest('[hidden]');
    };
    const rect = (id) => {
      const e = document.getElementById(id);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) };
    };
    const brass = (id) => {
      const c = document.getElementById(id);
      if (!c || !c.width) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 230) <= 6 && Math.abs(d[i + 1] - 180) <= 6 && Math.abs(d[i + 2] - 34) <= 6) n++;
      return n;
    };
    const a = document.activeElement;
    return {
      scrollY: Math.round(scrollY),
      focus: a ? { id: a.id || null, tag: a.tagName.toLowerCase(), text: (a.textContent ?? '').slice(0, 90) } : null,
      focusRing: a ? getComputedStyle(a).outlineStyle + ' ' + getComputedStyle(a).outlineWidth : null,
      pair: vis('viewer-region-pair'),
      transition: vis('viewer-region-transition'),
      header: vis('viewer-header'),
      shortcutVisible: vis('viewer-transition-open'),
      shortcutText: document.getElementById('viewer-transition-open')?.textContent ?? null,
      shortcutRect: rect('viewer-transition-open'),
      note: vis('viewer-transition-note') ? document.getElementById('viewer-transition-note').textContent : null,
      pairCaptions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? null),
      ghostChecked: [0, 1].map((i) => document.getElementById(`viewer-ghost-${i}`)?.checked ?? null),
      title: document.getElementById('viewer-region-transition-title')?.textContent ?? null,
      meta: document.getElementById('viewer-transition-meta')?.textContent ?? null,
      captions: [0, 1].map((i) => document.getElementById(`viewer-transition-caption-${i}`)?.textContent ?? null),
      frames: [0, 1].map((i) => ({ ...rect(`viewer-transition-canvas-${i}`), brass: brass(`viewer-transition-canvas-${i}`), tabindex: document.getElementById(`viewer-transition-canvas-${i}`)?.getAttribute('tabindex') ?? null })),
      caveatBottom: rect('viewer-transition-caveat')?.bottom ?? null,
      inspectorTick: document.querySelector('#viewer-inspector p')?.textContent ?? null,
      storageKeys: Object.keys(localStorage),
      live: document.querySelector('[aria-live]')?.textContent ?? null,
    };
  });

let result;
try {
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-inspect');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 300));
  const s0 = await state();
  observed.pairEntry = s0;
  check('pair open at 66/126 with Ghost 1 selected', s0.pair && /tick 66\b/.test(s0.pairCaptions[0]) && /tick 126\b/.test(s0.pairCaptions[1]) && s0.ghostChecked[0], s0.pairCaptions);
  check('shortcut beside the paired captions, on the first screen, named for Ghost 1 with derived ticks', s0.shortcutVisible && /^Inspect when the key became covered \(Ghost 1, ticks \d+ to \d+\)$/.test(s0.shortcutText) && s0.shortcutRect.bottom <= 768, { text: s0.shortcutText, rect: s0.shortcutRect });
  const [b1, a1] = /ticks (\d+) to (\d+)/.exec(s0.shortcutText).slice(1).map(Number);
  observed.ghost1Ticks = [b1, a1];
  check('first fixture transition is 98 to 99', b1 === 98 && a1 === 99, [b1, a1]);

  // Ghost 2's own result, then back to Ghost 1.
  await page.click('#viewer-ghost-1');
  const g2 = await state();
  observed.ghost2 = { shortcut: g2.shortcutVisible ? g2.shortcutText : null, note: g2.note };
  check('shortcut follows the selected ghost (Ghost 2 shows its own result)', (g2.shortcutVisible && /\(Ghost 2, ticks \d+ to \d+\)$/.test(g2.shortcutText)) || /^Ghost 2: I found no frame pair/.test(g2.note ?? ''), observed.ghost2);
  await page.click('#viewer-ghost-0');
  await page.evaluate(() => window.scrollTo(0, 0));
  const leftAt = await state();

  // Open by keyboard.
  await page.focus('#viewer-transition-open');
  await page.keyboard.press('Enter');
  const s1 = await state();
  observed.transition = s1;
  await page.screenshot({ path: join(outDir, 'transition-1366x768.png') });
  check('before/after view open, pair and replay hidden', s1.transition && !s1.pair && !s1.header, { transition: s1.transition, pair: s1.pair, header: s1.header });
  check('focus on the view heading with a visible ring', s1.focus?.id === 'viewer-region-transition-title' && /solid 3px/.test(s1.focusRing ?? ''), { focus: s1.focus, ring: s1.focusRing });
  check('title and meta: same recording, ticks, origin', s1.title === `Key became covered: Ghost 1, ticks ${b1} to ${a1}` && /^One recording, two adjacent saved frames\. Fixture: door and key \(origin: scripted fixture\)\./.test(s1.meta ?? ''), { title: s1.title, meta: s1.meta });
  check('captions give recorded ticks and drawing states', new RegExp(`^Before: tick ${b1}, key (fully|partly) drawn, door `).test(s1.captions[0]) && new RegExp(`^After: tick ${a1}, key fully covered, door `).test(s1.captions[1]), s1.captions);
  check('pixels agree with the recorded states: brass key drawn before, none after', s1.frames[0].brass > 0 && s1.frames[1].brass === 0, s1.frames.map((f) => f.brass));
  check('both frames and the caveat fit 1366x768 unscrolled; frames are not tab stops', s1.scrollY === 0 && s1.frames.every((f) => f.bottom <= 768 && f.tabindex === null) && s1.caveatBottom <= 768, { frames: s1.frames, caveat: s1.caveatBottom });
  await page.keyboard.press('Tab');
  const s2 = await state();
  check('one Tab reaches Back to the replay', s2.focus?.id === 'viewer-transition-back', s2.focus);
  await page.keyboard.press('Enter');
  const s3 = await state();
  observed.back = s3;
  await page.screenshot({ path: join(outDir, 'return-1366x768.png') });
  check('back: pair restored with the same ticks and Ghost 1 selected', s3.pair && !s3.transition && JSON.stringify(s3.pairCaptions) === JSON.stringify(leftAt.pairCaptions) && s3.ghostChecked[0] && s3.inspectorTick === leftAt.inspectorTick, { before: leftAt.pairCaptions, after: s3.pairCaptions, insp: [leftAt.inspectorTick, s3.inspectorTick] });
  check('back: focus on the shortcut', s3.focus?.id === 'viewer-transition-open', s3.focus);
  check('no storage written', s3.storageKeys.length === 0, s3.storageKeys);

  // No-transition recording: a stationary developer run.
  await page.focus('#viewer-examples-return');
  await page.keyboard.press('Enter');
  await page.focus('#judge-play');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#run-status')?.textContent.startsWith('Run ended'), { timeout: 5000 });
  await page.keyboard.press('Enter'); // Haunt my run (focused)
  await page.evaluate(() => window.scrollTo(0, 0));
  const s4 = await state();
  observed.noTransition = s4;
  await page.screenshot({ path: join(outDir, 'no-transition-1366x768.png') });
  check('no-transition run: no shortcut, one plain note', !s4.shortcutVisible && s4.note === 'I found no frame pair where the drawn key becomes fully covered. Try another run.', { shortcut: s4.shortcutVisible, note: s4.note });

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['screen reader speech', 'other browsers', 'human use'] };
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
