// Scripted developer check (not a human playtest): import two exported developer runs with the normal file picker,
// compare them, Jump to shared location, read the side-by-side original views, return to the controls, and check a
// stationary no-match. 1366x768, keyboard for the main path.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_DIR (folder with exactly two exported run JSON files; read only).
// Output: evidence/own-runs-pair-<buildId>/ (result.json, pair-1366x768.png, inputs/<the two files as read>).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
const importDir = process.env.POLTERGEIST_IMPORT_DIR;
if (!exe || !importDir) {
  console.error('Set POLTERGEIST_BROWSER and POLTERGEIST_IMPORT_DIR.');
  process.exit(2);
}
const files = readdirSync(importDir).filter((f) => f.endsWith('.json')).sort().map((f) => join(importDir, f));
if (files.length !== 2) {
  console.error(`Expected two JSON files in POLTERGEIST_IMPORT_DIR, found ${files.length}.`);
  process.exit(2);
}
const inputs = files.map((f) => {
  const raw = readFileSync(f);
  const j = JSON.parse(raw.toString('utf8'));
  return { file: basename(f), path: f, raw, sha256: createHash('sha256').update(raw).digest('hex'), runId: j.runId, runLabel: j.runLabel, origin: j.origin, buildId: j.buildId, ticks: j.ticks.length };
});
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const root = process.cwd();
const profile = join(root, 'evidence', '.profile-ownpair');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });
const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `own-runs-pair-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'inputs'), { recursive: true });
for (const i of inputs) writeFileSync(join(outDir, 'inputs', i.file), i.raw);

const steps = [];
const observed = { inputs: inputs.map(({ raw: _raw, path: _path, ...rest }) => rest) };
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({ executablePath: exe, userDataDir: profile, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
const page = await browser.newPage();
await page.setViewport({ width: 1366, height: 768 });

const state = () =>
  page.evaluate(() => {
    const vis = (id) => {
      const e = document.getElementById(id);
      return !!e && !e.hidden && !e.closest('[hidden]');
    };
    const brass = (id) => {
      const c = document.getElementById(id);
      if (!c || !c.width || c.hidden) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 230) <= 6 && Math.abs(d[i + 1] - 180) <= 6 && Math.abs(d[i + 2] - 34) <= 6) n++;
      return n;
    };
    const rect = (id) => {
      const r = document.getElementById(id)?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) } : null;
    };
    const a = document.activeElement;
    return {
      scrollY: Math.round(scrollY),
      focus: a ? { id: a.id || null, text: (a.textContent ?? '').slice(0, 60) } : null,
      pair: vis('viewer-region-pair'),
      status: document.getElementById('viewer-pair-status')?.textContent ?? null,
      captions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? null),
      canvases: [0, 1].map((i) => ({ ...rect(`viewer-pair-canvas-${i}`), brass: brass(`viewer-pair-canvas-${i}`), size: [document.getElementById(`viewer-pair-canvas-${i}`)?.width, document.getElementById(`viewer-pair-canvas-${i}`)?.height] })),
      pairText: document.getElementById('viewer-region-pair')?.textContent ?? '',
      banner: vis('viewer-examples-banner'),
      jumpDisabled: document.getElementById('viewer-shared-location')?.disabled ?? null,
      reason: vis('viewer-shared-reason') ? document.getElementById('viewer-shared-reason').textContent : null,
      runValue: document.getElementById('viewer-run')?.value ?? null,
      secondValue: document.getElementById('viewer-second-run')?.value ?? null,
      ghostChecked: [0, 1].map((i) => document.getElementById(`viewer-ghost-${i}`)?.checked ?? null),
      inspector: document.querySelector('#viewer-inspector p')?.textContent ?? null,
      meta: document.getElementById('viewer-meta')?.textContent ?? null,
      importStatus: document.getElementById('viewer-import-status')?.textContent ?? null,
      runOptions: [...document.querySelectorAll('#viewer-run option')].map((o) => ({ value: o.value, text: o.textContent })),
    };
  });

let result;
try {
  await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('#run-status')?.textContent.startsWith('Run ended'), { timeout: 5000 });
  await page.keyboard.press('Enter'); // Haunt my run
  const ownRunId = (await state()).runValue;
  observed.ownRunId = ownRunId;

  // Normal file-picker import, one file at a time.
  const ids = [];
  for (const i of inputs) {
    await page.focus('#viewer-import');
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Enter')]);
    await chooser.accept([i.path]);
    await page.waitForFunction((prev) => (document.getElementById('viewer-import-status')?.textContent ?? '') !== prev && /^Imported /.test(document.getElementById('viewer-import-status').textContent), { timeout: 5000 }, ids.length ? (await state()).importStatus : '');
    const s = await state();
    const id = /as ([0-9a-f-]+)\./.exec(s.importStatus)?.[1] ?? null;
    ids.push(id);
    check(`imported ${i.file} with its own run ID`, id === i.runId, { status: s.importStatus });
  }
  const [idA, idB] = ids;

  // Select Run A, Compare with another run, choose Run B.
  await page.select('#viewer-run', idA);
  await page.focus('#viewer-compare');
  await page.keyboard.press('Enter');
  await page.select('#viewer-second-run', idB);
  const s0 = await state();
  check('comparison open, pair not shown before Jump, Jump enabled', !s0.pair && s0.jumpDisabled === false, { pair: s0.pair, jump: s0.jumpDisabled });

  await page.focus('#viewer-shared-location');
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.scrollTo(0, 0));
  const s1 = await state();
  observed.pair = s1;
  await page.screenshot({ path: join(outDir, 'pair-1366x768.png') });
  const labelA = inputs[0].runLabel;
  const labelB = inputs[1].runLabel;
  check('Jump shows both original views together, focus on the pair heading', s1.pair && s1.focus?.id === 'viewer-region-pair-title', { pair: s1.pair, focus: s1.focus });
  check('shared position (464, 300) at ticks 71 and 142', s1.status === "Same world position (x 464, y 300), shown at each ghost's own tick." && /· tick 71 ·/.test(s1.captions[0]) && /· tick 142 ·/.test(s1.captions[1]), { status: s1.status, captions: s1.captions });
  check('captions carry the real run label, origin, build and revision', s1.captions[0].startsWith(`Ghost 1 · ${labelA} · developer · tick 71`) && s1.captions[1].startsWith(`Ghost 2 · ${labelB} · developer · tick 142`) && s1.captions.every((c) => c.includes(`Recording build ${inputs[0].buildId} · room revision A`)), s1.captions);
  check('recorded states: Ghost 1 key fully drawn, Ghost 2 key fully covered; pixels agree', /key fully drawn/.test(s1.captions[0]) && /key fully covered/.test(s1.captions[1]) && s1.canvases[0].brass > 0 && s1.canvases[1].brass === 0, { brass: s1.canvases.map((c) => c.brass) });
  check('no scripted-example label anywhere in the pair or banner', !/scripted/i.test(s1.pairText) && !s1.banner, { banner: s1.banner });
  check('both frames in the first 768 px, drawn at the 640x360 viewport', s1.scrollY === 0 && s1.canvases.every((c) => c.bottom <= 768 && c.size[0] === 640 && c.size[1] === 360), s1.canvases);

  // Step Ghost 1 back: stale status is truthful, the other ghost is unchanged.
  await page.click('#viewer-ghost-0');
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Step back').click());
  const s2 = await state();
  check('after a step the status says the shared position was left; Ghost 2 still at 142', /^These frames have drifted off the shared spot/.test(s2.status ?? '') && /· tick 70 ·/.test(s2.captions[0]) && /· tick 142 ·/.test(s2.captions[1]), { status: s2.status, captions: s2.captions });
  await page.focus('#viewer-shared-location');
  await page.keyboard.press('Enter');

  // Keyboard back to the ordinary controls.
  await page.keyboard.press('Tab');
  const s3 = await state();
  check('one Tab from the heading reaches Back to comparison controls', s3.focus?.id === 'viewer-pair-close', s3.focus);
  await page.keyboard.press('Enter');
  const s4 = await state();
  check('back: pair hidden, focus on Jump, same runs, ghost and tick', !s4.pair && s4.focus?.id === 'viewer-shared-location' && s4.secondValue === idB && s4.ghostChecked[0] && /^Selected tick: 71 of/.test(s4.inspector ?? ''), { pair: s4.pair, focus: s4.focus, second: s4.secondValue, insp: s4.inspector });

  // Stationary no-match: own stationary run against Run A.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Back to single run').click());
  await page.select('#viewer-run', ownRunId);
  await page.focus('#viewer-compare');
  await page.keyboard.press('Enter');
  await page.select('#viewer-second-run', idA);
  const s5 = await state();
  observed.noMatch = { reason: s5.reason, jumpDisabled: s5.jumpDisabled, pair: s5.pair, meta: s5.meta };
  check('stationary vs Run A: Jump disabled with its reason, no pair, ordinary inspection of the own run', s5.jumpDisabled === true && /^I found no spot .+\. Inspect each ghost in turn\.$/.test(s5.reason ?? '') && !s5.pair && /Run ID: /.test(s5.meta ?? '') && !/Fixture/.test(s5.meta ?? ''), observed.noMatch);

  const failed = steps.filter((s) => !s.pass).length;
  result = {
    buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps,
    reproduce: 'Serve the build on port 4173, set POLTERGEIST_BROWSER and POLTERGEIST_IMPORT_DIR to a folder holding the two files in inputs/, then run node tests/browser/own-runs-pair-evidence.mjs.',
    notChecked: ['screen reader speech', 'other browsers', 'human use'],
  };
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
