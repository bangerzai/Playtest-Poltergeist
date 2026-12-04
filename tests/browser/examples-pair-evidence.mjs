// Scripted developer observation (not a human playtest): the first screen of "Compare two scripted examples" at
// 1366x768 without scrolling, one focused interaction check, and a narrow-screen check.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/examples-pair-<buildId>/ (result.json, laptop-1366x768.png, interaction.png, narrow-390x844.png).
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
const profile = join(root, 'evidence', '.profile-pair');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `examples-pair-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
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
});
let now = 1000;
const frame = async () => {
  now += 33.34;
  await page.evaluate((t) => window.__frame(t), now);
};
const clickText = (label) =>
  page.evaluate((l) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.startsWith(l) && !x.hidden);
    if (!b) return false;
    b.click();
    return true;
  }, label);
const pairState = () =>
  page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
    };
    const painted = (c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4 * 97) seen.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      return seen.size;
    };
    const region = document.getElementById('viewer-region-pair');
    return {
      scrollY: Math.round(window.scrollY),
      innerHeight: window.innerHeight,
      docHeight: document.documentElement.scrollHeight,
      regionVisible: !!region && !region.hidden,
      status: document.getElementById('viewer-pair-status')?.textContent ?? null,
      banner: document.getElementById('viewer-examples-banner')?.hidden ? null : document.getElementById('viewer-examples-banner')?.textContent,
      canvases: [0, 1].map((i) => {
        const c = document.getElementById(`viewer-pair-canvas-${i}`);
        return { ...rect(c), pixelW: c.width, pixelH: c.height, distinctColours: painted(c), label: c.getAttribute('aria-label') };
      }),
      captions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? null),
      captionRects: [0, 1].map((i) => rect(document.getElementById(`viewer-pair-caption-${i}`))),
      selectedFigure: [0, 1].map((i) => document.getElementById(`viewer-pair-figure-${i}`).classList.contains('is-selected')),
      ghostRadios: [0, 1].map((i) => ({ checked: document.getElementById(`viewer-ghost-${i}`).checked, bottom: rect(document.getElementById(`viewer-ghost-${i}`)).bottom })),
      inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
      jump: rect(document.getElementById('viewer-shared-location')),
      returnBtn: { hidden: document.getElementById('viewer-examples-return').hidden, text: document.getElementById('viewer-examples-return').textContent },
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });

let result;
try {
  await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
  await page.evaluate((t) => window.__frame(t), now);
  await frame();
  await page.keyboard.press('Escape');
  for (let i = 0; i < 20; i++) {
    await frame();
    if (await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'))) break;
  }
  check('own run ended and Haunt my run is offered', await clickText('Haunt my run'), null);
  const ownTick = await page.$eval('#viewer-inspector p', (p) => p.textContent);
  const single = await pairState();
  check('pair hidden in ordinary single-run replay', single.regionVisible === false, single.regionVisible);
  observed.ownTickLine = ownTick;

  // Normal entry: click the control and capture without any scrolling.
  check('Compare two scripted examples clicked', await clickText('Compare two scripted examples'), null);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame ? setTimeout(r, 50) : r()));
  const first = await pairState();
  observed.first = first;
  await page.screenshot({ path: join(outDir, 'laptop-1366x768.png') });
  check('no manual scrolling: page not scrolled and both frames fully inside 1366x768', first.scrollY === 0 && first.canvases.every((c) => c.y >= 0 && c.bottom <= 768), { scrollY: first.scrollY, canvases: first.canvases.map((c) => [c.y, c.bottom]) });
  check('both captions are inside the first screen', first.captionRects.every((c) => c.bottom <= 768), first.captionRects.map((c) => c.bottom));
  check('two canvases side by side, each about 480px wide or more', first.canvases[0].x + first.canvases[0].w <= first.canvases[1].x && first.canvases.every((c) => c.w >= 480), first.canvases.map((c) => [c.x, c.w, c.h]));
  check('each canvas uses its recording viewport and is painted', first.canvases.every((c) => c.pixelW === 640 && c.pixelH === 360 && c.distinctColours > 3), first.canvases.map((c) => [c.pixelW, c.pixelH, c.distinctColours]));
  check('captions give ghost, tick, door and key state; ticks 66 and 126', /^Ghost 1/.test(first.captions[0]) && /tick 66\b/.test(first.captions[0]) && /door /.test(first.captions[0]) && /key /.test(first.captions[0]) && /^Ghost 2/.test(first.captions[1]) && /tick 126\b/.test(first.captions[1]) && /door /.test(first.captions[1]) && /key /.test(first.captions[1]), first.captions);
  check('one scripted-example label (banner) is visible and says not your run', /^Scripted examples \(not your run, not human playtests\)/.test(first.banner ?? ''), first.banner);
  check('status states the shared world position', /^Same world position \(x \d+, y \d+\)/.test(first.status ?? ''), first.status);
  check('document has no horizontal overflow', first.overflowX === false, first.overflowX);
  observed.firstScreenLowestUsefulBottom = { ghostRadios: first.ghostRadios.map((g) => g.bottom), jump: first.jump.bottom };

  // Interaction: select Ghost 2, step it, jump back, then return.
  await page.click('#viewer-ghost-1');
  const afterSelect = await pairState();
  check('selecting Ghost 2 moves the selected mark and keeps the ticks', afterSelect.selectedFigure[1] && !afterSelect.selectedFigure[0] && /selected for inspection/.test(afterSelect.captions[1]) && /tick 126\b/.test(afterSelect.captions[1]) && /tick 66\b/.test(afterSelect.captions[0]), { sel: afterSelect.selectedFigure, caps: afterSelect.captions });
  check('inspector follows Ghost 2', /Selected tick: 126 of/.test(afterSelect.inspector[0]), afterSelect.inspector);
  await clickText('Step forward');
  const stepped = await pairState();
  check('stepping Ghost 2 changes only its frame caption and warns that the shared position is left', /tick 127\b/.test(stepped.captions[1]) && /tick 66\b/.test(stepped.captions[0]) && /^These frames have drifted off the shared spot/.test(stepped.status ?? ''), { caps: stepped.captions, status: stepped.status });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(outDir, 'interaction.png') });
  await clickText('Jump to shared location');
  const jumped = await pairState();
  check('Jump to shared location restores ticks 66 and 126', /tick 66\b/.test(jumped.captions[0]) && /tick 126\b/.test(jumped.captions[1]) && /^Same world position/.test(jumped.status ?? ''), { caps: jumped.captions, status: jumped.status });
  await clickText('Return to my run');
  const back = await pairState();
  const ownAfter = await page.$eval('#viewer-inspector p', (p) => p.textContent);
  check('Return to my run hides the pair and restores the own run tick', back.regionVisible === false && ownAfter === ownTick, { regionVisible: back.regionVisible, ownTick, ownAfter });

  // Narrow screen.
  await page.setViewport({ width: 390, height: 844 });
  await clickText('Compare two scripted examples');
  await page.evaluate(() => window.scrollTo(0, 0));
  const narrow = await pairState();
  observed.narrow = narrow;
  await page.screenshot({ path: join(outDir, 'narrow-390x844.png') });
  check('narrow: frames stack (second below first), each readable width, no horizontal overflow', narrow.canvases[1].y > narrow.canvases[0].bottom - 1 && narrow.canvases.every((c) => c.w >= 280) && narrow.overflowX === false, { rects: narrow.canvases.map((c) => [c.x, c.y, c.w, c.h]), overflowX: narrow.overflowX });
  check('narrow: first frame starts in the first screen', narrow.canvases[0].y < 844, narrow.canvases[0].y);
  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps };
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);

