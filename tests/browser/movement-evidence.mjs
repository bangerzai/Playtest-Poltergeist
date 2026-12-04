// Scripted developer check (not a human playtest): a mostly stationary judge run, its movement line beside the
// overhead plan, and Jump to first movement by keyboard. 1366x768, driver-stepped frames.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/movement-<buildId>/ (result.json, movement-1366x768.png)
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
const outDir = join(process.cwd(), 'evidence', `movement-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const steps = [];
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  await page.evaluateOnNewDocument(() => {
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
  });
  const frames = async (n) => {
    for (let i = 0; i < n; i++) await page.evaluate(() => window.__frame());
  };
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-play');
  await page.keyboard.press('Enter');
  await frames(21); // ticks 1-20 idle (the first frame only sets the clock)
  await page.keyboard.down('ArrowRight');
  await frames(3); // three movement ticks
  await page.keyboard.up('ArrowRight');
  await frames(10);
  await page.keyboard.press('Escape');
  await frames(2);
  const rec = await page.evaluate(() => {
    const r = JSON.parse(localStorage.getItem('poltergeist.recordings.v1'))[0];
    let moved = 0;
    let first = null;
    for (let i = 1; i < r.ticks.length; i++) {
      const a = r.ticks[i - 1].position;
      const b = r.ticks[i].position;
      if (a.x !== b.x || a.y !== b.y) {
        moved++;
        if (first === null) first = i;
      }
    }
    return { finalTick: r.ticks.length - 1, moved, first };
  });
  await page.keyboard.press('Enter'); // Haunt my run
  const line = await page.$eval('#viewer-movement', (e) => e.textContent);
  check('movement line matches the saved positions', line === `Recorded movement on ${rec.moved} of ${rec.finalTick} ticks, ${rec.moved * 4} world px in total. First movement at tick ${rec.first}.` && rec.moved === 3, { line, rec });
  // Keyboard: Tab forward from the run list until the Jump button.
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.id === 'viewer-movement-jump');
  }
  check('Jump to first movement is reachable with Tab', reached, null);
  await page.keyboard.press('Enter');
  const after = await page.evaluate(() => ({ tick: document.querySelector('#viewer-inspector p')?.textContent, range: document.getElementById('viewer-tick').value, focus: document.activeElement?.id }));
  check('Enter seeks to the first movement tick; focus stays on the button', after.tick === `Selected tick: ${rec.first} of ${rec.finalTick}` && after.range === String(rec.first) && after.focus === 'viewer-movement-jump', after);
  await page.evaluate(() => document.getElementById('viewer-region-plan').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: join(outDir, 'movement-1366x768.png') });
  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, recorded: rec, steps };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
