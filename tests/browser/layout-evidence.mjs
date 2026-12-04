// Scripted developer observation (not a human playtest): layout of the scripted-examples comparison at two laptop
// viewports in a real browser (Requirement 17). Ordinary page screenshots of the visible viewport only.
//
// Env: POLTERGEIST_BROWSER (path to Chrome or Edge, required), POLTERGEIST_URL (default
// http://127.0.0.1:4173). Output: evidence/layout-<buildId>/ (result.json, REPRODUCE.md, six PNGs) and
// evidence/.profile (ignored, removed after the run).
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

const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `layout-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1280, height: 924 },
];
const steps = [];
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

// Measured in the page. Rects are viewport-relative CSS px.
const measure = () =>
  page.evaluate(() => {
    const r = (e) => {
      const b = e.getBoundingClientRect();
      return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1) };
    };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const inView = (b) => b.top >= 0 && b.left >= 0 && b.bottom <= vh && b.right <= vw;
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const orig = r(document.querySelector('#viewer-original'));
    const plan = r(document.querySelector('#viewer-plan'));
    const tl = document.querySelector('#viewer-region-timeline');
    const timeline = r(tl);
    const positions = [];
    for (let e = tl; e && e !== document.documentElement; e = e.parentElement) positions.push(getComputedStyle(e).position);
    const visFrac = (b) => Math.max(0, Math.min(b.bottom, vh) - Math.max(b.top, 0)) / b.h;
    return {
      scrollY: Math.round(window.scrollY),
      maxScrollY: document.documentElement.scrollHeight - vh,
      viewport: { w: vw, h: vh },
      original: orig,
      plan,
      timeline,
      timelineIntersectsOriginal: hit(timeline, orig),
      timelineIntersectsPlan: hit(timeline, plan),
      timelinePositionChain: positions,
      timelineStickyOrFixed: positions.some((p) => p === 'sticky' || p === 'fixed'),
      originalFullyInViewport: inView(orig),
      planFullyInViewport: inView(plan),
      originalVisibleFraction: +visFrac(orig).toFixed(2),
      planVisibleFraction: +visFrac(plan).toFixed(2),
    };
  });

const snap = () =>
  page.evaluate(() => ({
    focus: document.activeElement ? { tag: document.activeElement.tagName.toLowerCase(), id: document.activeElement.id || null, type: document.activeElement.type ?? null, checked: document.activeElement.checked ?? null } : null,
    checked: [0, 1].map((i) => document.querySelector(`#viewer-ghost-${i}`)?.checked ?? null),
    titles: ['viewer-region-original-title', 'viewer-region-inspector-title'].map((id) => document.getElementById(id)?.textContent ?? null),
    inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
    ghostLabels: [0, 1].map((i) => document.querySelector(`#viewer-ghost-${i}`)?.closest('label')?.textContent ?? null),
    switchRect: (() => { const b = document.querySelector('#viewer-ghost-select')?.getBoundingClientRect(); return b ? { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1) } : null; })(),
    switchInImageRow: !!document.querySelector('#viewer-image-row #viewer-ghost-select'),
    legend: [...document.querySelectorAll('#viewer-legend li')].map((li) => li.textContent),
  }));

const planLabels = () =>
  page.evaluate(() => {
    const calls = window.__fill.filter((c) => c.canvas === 'viewer-plan');
    const ends = calls.map((c, i) => (c.text.startsWith('Room revision') ? i : -1)).filter((i) => i >= 0);
    const lastStart = ends.length >= 2 ? ends[ends.length - 2] + 1 : 0;
    const batch = calls.slice(lastStart);
    return { renders: ends.length, lastRender: batch.map((c) => ({ text: c.text, x: +c.x.toFixed(1), y: +c.y.toFixed(1) })) };
  });

const hasLine = (lines, re) => lines.some((l) => re.test(l));
let page;
const perViewport = [];
try {
  for (const vp of VIEWPORTS) {
    const tag = `${vp.width}x${vp.height}`;
    page = await browser.newPage();
    await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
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
      // Records every fillText call with its canvas id (the drawing itself is unchanged).
      window.__fill = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
        window.__fill.push({ canvas: this.canvas.id, text: String(text), x, y });
        return orig.call(this, text, x, y, ...rest);
      };
    });
    const tabTo = async (test) => {
      for (let i = 0; i < 60; i++) {
        if (await page.evaluate(test)) return true;
        await page.keyboard.press('Tab');
      }
      return page.evaluate(test);
    };
    const vpResult = { viewport: tag };
    await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
    let now = 1000;
    const frame = async () => {
      now += 33.34;
      await page.evaluate((t) => window.__frame(t), now);
    };
    await page.evaluate((t) => window.__frame(t), now);
    await frame();
    await page.keyboard.press('Escape');
    let ended = false;
    for (let i = 0; i < 20 && !ended; i++) {
      await frame();
      ended = await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'));
    }
    check(`${tag}: Escape ends the run`, ended, await page.$eval('#run-status', (e) => e.textContent));
    await page.keyboard.press('Enter'); // focused Haunt my run
    await page.waitForSelector('#viewer');
    const reached = await tabTo(() => document.activeElement?.id === 'viewer-examples');
    check(`${tag}: Tab reaches Compare two scripted examples`, reached, null);
    await page.evaluate(() => (window.__fill.length = 0));
    await page.keyboard.press('Enter');
    await page.waitForSelector('#viewer-image-row #viewer-ghost-select:not([hidden])');

    const open1 = await snap();
    check(`${tag}: examples open at Ghost 1 tick 66 and Ghost 2 tick 126`, hasLine(open1.inspector, /^Selected tick: 66 of /), open1.inspector);
    vpResult.switchInImageRow = open1.switchInImageRow;
    check(`${tag}: ghost switch is inside #viewer-image-row`, open1.switchInImageRow, null);

    // a. scroll positions
    const positions = [
      ['scrollTo-0', () => window.scrollTo(0, 0)],
      ['image-row-scrollIntoView-start', () => document.querySelector('#viewer-image-row').scrollIntoView({ block: 'start' })],
      ['scrollTo-300', () => window.scrollTo(0, 300)],
      ['scrolled-bottom', () => window.scrollTo(0, document.documentElement.scrollHeight)],
    ];
    const scrolls = [];
    for (const [name, fn] of positions) {
      await page.evaluate(fn);
      await new Promise((r) => setTimeout(r, 100));
      const m = await measure();
      scrolls.push({ name, ...m });
      check(`${tag} ${name} (scrollY ${m.scrollY}): Timeline does not intersect either canvas`, !m.timelineIntersectsOriginal && !m.timelineIntersectsPlan, { timeline: m.timeline, original: m.original, plan: m.plan });
      check(`${tag} ${name}: Timeline is not sticky or fixed`, !m.timelineStickyOrFixed, m.timelinePositionChain);
    }
    // Best position: both canvases fully visible if any, else max of the smaller visible fraction, then the sum.
    const score = (s) => (s.originalFullyInViewport && s.planFullyInViewport ? 10 : 0) + Math.min(s.originalVisibleFraction, s.planVisibleFraction) + (s.originalVisibleFraction + s.planVisibleFraction) / 100;
    const best = scrolls.reduce((a, b) => (score(b) > score(a) ? b : a));
    vpResult.scrollPositions = scrolls;
    vpResult.bestScroll = { name: best.name, scrollY: best.scrollY, bothFullyInViewport: best.originalFullyInViewport && best.planFullyInViewport, originalFullyInViewport: best.originalFullyInViewport, planFullyInViewport: best.planFullyInViewport, originalVisibleFraction: best.originalVisibleFraction, planVisibleFraction: best.planVisibleFraction };
    vpResult.canvasCssSize = { original: { w: best.original.w, h: best.original.h }, plan: { w: best.plan.w, h: best.plan.h } };

    // d. intrinsic sizes, CSS-scaled only
    vpResult.originalIntrinsic = await page.$eval('#viewer-original', (c) => ({ widthAttr: c.width, heightAttr: c.height, inlineStyle: c.getAttribute('style'), cssW: c.getBoundingClientRect().width, cssH: c.getBoundingClientRect().height }));
    check(`${tag}: #viewer-original is still 640x360 and has no inline size`, vpResult.originalIntrinsic.widthAttr === 640 && vpResult.originalIntrinsic.heightAttr === 360 && vpResult.originalIntrinsic.inlineStyle === null, vpResult.originalIntrinsic);

    // c. plan labels at the open (Ghost 1 tick 66, Ghost 2 tick 126)
    const labels = await planLabels();
    const pl = labels.lastRender;
    const l1 = pl.filter((c) => c.text === '1');
    const l2 = pl.filter((c) => c.text === '2');
    const allPlanTexts = pl.map((c) => c.text);
    const distinctSpots = l1.length > 0 && l2.length > 0 && l1.every((a) => l2.every((b) => a.x !== b.x || a.y !== b.y));
    vpResult.planLabels = { ...labels, texts: allPlanTexts, legend: open1.legend };
    check(`${tag}: plan canvas draws only '1', '2' and the room revision text`, allPlanTexts.every((t) => t === '1' || t === '2' || t.startsWith('Room revision')) && l1.length > 0 && l2.length > 0, allPlanTexts);
    check(`${tag}: plan labels '1' and '2' are at different coordinates`, distinctSpots, { l1, l2 });
    check(`${tag}: legend names the recordings (full names are in the legend, not on the canvas)`, open1.legend.length >= 2 && open1.legend.some((t) => /door and key/i.test(t)), open1.legend);

    // b. Ghost 1 shot at best scroll, then keyboard switch
    await page.evaluate(
      (name) => {
        if (name === 'scrollTo-0') window.scrollTo(0, 0);
        else if (name === 'scrollTo-300') window.scrollTo(0, 300);
        else if (name === 'scrolled-bottom') window.scrollTo(0, document.documentElement.scrollHeight);
        else document.querySelector('#viewer-image-row').scrollIntoView({ block: 'start' });
      },
      best.name,
    );
    const onRadio = await tabTo(() => {
      const a = document.activeElement;
      return a?.type === 'radio' && a.checked && !!a.closest('#viewer-image-row');
    });
    check(`${tag}: Tab reaches the checked ghost radio inside #viewer-image-row`, onRadio, await snap().then((s) => s.focus));
    // Focusing scrolls the page to the radio; put the page back at the best position (focus stays on the radio).
    await page.evaluate(() => document.querySelector('#viewer-image-row').scrollIntoView({ block: 'start' }));
    await new Promise((r) => setTimeout(r, 100));
    const g1 = await snap();
    const g1Scroll = await measure();
    // Sub-pixel tolerance on the switch top: scrollIntoView lands on whole pixels while the row may start at a fraction.
    check(`${tag}: at the Ghost 1 screenshot both canvases and the switch are fully in the viewport`, g1Scroll.originalFullyInViewport && g1Scroll.planFullyInViewport && g1.switchRect.top > -1, { scrollY: g1Scroll.scrollY, switchRect: g1.switchRect, original: g1Scroll.originalFullyInViewport, plan: g1Scroll.planFullyInViewport, rects: g1Scroll });
    vpResult.ghost1 = { ...g1, scrollY: g1Scroll.scrollY, originalFullyInViewport: g1Scroll.originalFullyInViewport, planFullyInViewport: g1Scroll.planFullyInViewport };
    await page.screenshot({ path: join(outDir, `${tag}-ghost1-t66.png`) });
    check(`${tag}: Ghost 1 at tick 66, door closed, key fully drawn`, g1.checked[0] && hasLine(g1.inspector, /^Selected tick: 66 of /) && hasLine(g1.inspector, /^Door: closed$/) && hasLine(g1.inspector, /^Key drawing state: fully drawn$/), g1.inspector);

    await page.evaluate(() => (window.__fill.length = 0));
    await page.keyboard.press('ArrowRight');
    const g2 = await snap();
    const g2Scroll = await measure();
    vpResult.ghost2 = { ...g2, scrollY: g2Scroll.scrollY, originalFullyInViewport: g2Scroll.originalFullyInViewport, planFullyInViewport: g2Scroll.planFullyInViewport, timelineIntersectsAnyCanvas: g2Scroll.timelineIntersectsOriginal || g2Scroll.timelineIntersectsPlan };
    await page.screenshot({ path: join(outDir, `${tag}-ghost2-t126.png`) });
    check(`${tag}: at the Ghost 2 screenshot both canvases are still fully in the viewport`, g2Scroll.originalFullyInViewport && g2Scroll.planFullyInViewport, { scrollY: g2Scroll.scrollY });
    check(`${tag}: ONE ArrowRight selects Ghost 2`, g2.checked[1] && !g2.checked[0], g2.checked);
    check(`${tag}: Ghost 2 heading names the fixture label`, /Ghost 2 \(Fixture: door opened first, then return, scripted fixture\)/.test(g2.titles[0] ?? ''), g2.titles);
    check(`${tag}: Ghost 2 inspector tick 126, door open, key fully covered`, hasLine(g2.inspector, /^Selected tick: 126 of /) && hasLine(g2.inspector, /^Door: open$/) && hasLine(g2.inspector, /^Key drawing state: fully covered$/), g2.inspector);
    vpResult.focusAfterArrowRight = g2.focus;
    vpResult.planLabelsAfterGhost2 = await planLabels();

    await page.keyboard.press('ArrowLeft');
    const back = await snap();
    check(`${tag}: ONE ArrowLeft returns to Ghost 1 (tick 66, closed, fully drawn): the switch shows the difference in two presses`, back.checked[0] && hasLine(back.inspector, /^Selected tick: 66 of /) && hasLine(back.inspector, /^Door: closed$/) && hasLine(back.inspector, /^Key drawing state: fully drawn$/), back.inspector);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await new Promise((r) => setTimeout(r, 100));
    await page.screenshot({ path: join(outDir, `${tag}-scrolled-bottom.png`) });
    const bottom = await measure();
    vpResult.scrolledBottomFinal = bottom;
    perViewport.push(vpResult);
    await page.close();
  }
} catch (err) {
  check('layout run completed without an error', false, String(err?.stack ?? err));
}

const failed = steps.filter((s) => !s.pass).length;
const result = {
  kind: 'scripted developer observation, not a human playtest',
  buildId,
  asset,
  browser: browserVersion,
  viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
  deviceScaleFactor: 1,
  screenshots: 'ordinary page.screenshot of the visible viewport (not canvas data URLs)',
  notChecked: 'headless Chrome only; no screen reader, no Edge, no real display pacing; no pixel assertions on canvases',
  passed: steps.length - failed,
  failed,
  total: steps.length,
  perViewport,
  steps,
};
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
writeFileSync(
  join(outDir, 'REPRODUCE.md'),
  `# Reproduce (scripted developer observation, not a human playtest)

1. \`npm run build\` then \`npx vite preview --host 127.0.0.1 --port 4173\`.
2. Set \`POLTERGEIST_BROWSER\` to a Chrome or Edge executable (and optionally \`POLTERGEIST_URL\`).
3. \`npm run evidence:layout\`.

For viewports 1366x768 and 1280x924 (device scale factor 1) the driver opens \`/?mode=reviewer\` in a fresh
temporary profile (\`evidence/.profile\`, ignored), steps the game loop with a manual requestAnimationFrame and sends
real key events:

1. Escape ends the run early, Enter on Haunt my run, Tab to Compare two scripted examples, Enter (Ghost 1 tick 66,
   Ghost 2 tick 126).
2. At scroll positions 0, image row scrolled into view, 300 and bottom it measures the bounding rectangles of both
   canvases and the Timeline section, asserts they do not intersect, and reads the computed position of the Timeline
   and its ancestors (not sticky or fixed).
3. At the best scroll position it takes a viewport screenshot, Tabs to the checked ghost radio inside
   \`#viewer-image-row\`, presses ArrowRight (one press selects Ghost 2), takes a second screenshot, presses ArrowLeft,
   scrolls to the bottom and takes a third.
4. A fillText spy injected before the page loads records the plan canvas labels ('1', '2', room revision) and their
   coordinates. The recording names are in the HTML legend.

\`result.json\` holds the rectangles for every scroll position, tick and inspector texts and the label observations.
Not checked: any screen reader, any browser other than the one named in \`result.json\`.
`,
);
console.log(JSON.stringify({ buildId, asset, browser: browserVersion, passed: result.passed, failed, total: result.total, best: perViewport.map((v) => [v.viewport, v.bestScroll]) }, null, 1));
await browser.close();
rmSync(profile, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
