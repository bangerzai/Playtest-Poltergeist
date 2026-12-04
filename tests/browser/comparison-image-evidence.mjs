// Scripted developer check (not a human playtest): "Save comparison image" on the scripted examples and on two
// imported developer runs, with the normal button and a real download. The PNG is parsed here (chunks, no
// dependencies), decoded in the page, and both frame crops are compared pixel for pixel with the pair canvases.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_DIR (default evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs; two exported runs).
// Output: evidence/comparison-image-<buildId>/ (result.json, example-scripted.png, example-developer.png)
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const root = process.cwd();
const importDir = process.env.POLTERGEIST_IMPORT_DIR ?? join(root, 'evidence', 'own-runs-pair-0.0.0-20261125T0408Z', 'inputs');
const files = readdirSync(importDir).filter((f) => f.endsWith('.json')).sort().map((f) => join(importDir, f));
const sources = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const origin = new URL(base).origin;
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `comparison-image-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
const dl = join(root, 'evidence', '.downloads-ci');
rmSync(outDir, { recursive: true, force: true });
rmSync(dl, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(dl, { recursive: true });

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

/** PNG chunks: IHDR size and tEXt entries. */
function parsePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => buf[i] === b)) return null;
  let p = 8;
  const out = { text: {}, chunks: [] };
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    out.chunks.push(type);
    if (type === 'IHDR') {
      out.width = data.readUInt32BE(0);
      out.height = data.readUInt32BE(4);
    }
    if (type === 'tEXt') {
      const z = data.indexOf(0);
      out.text[data.toString('latin1', 0, z)] = data.toString('latin1', z + 1);
    }
    p += 12 + len;
  }
  return out;
}

const waitForDownload = async (before) => {
  for (let i = 0; i < 100; i++) {
    const now = readdirSync(dl).filter((f) => f.endsWith('.png') && !before.includes(f));
    if (now.length) return now[0];
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
};

// Layout constants of composeComparison (src/ui/comparisonImage.ts): PAD 24, GAP 24, frames at y = 24+22+8+22+16.
const frameRects = (w0) => [
  { x: 24, y: 92 },
  { x: 24 + w0 + 24, y: 92 },
];

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl, browserContextId: ctx.id });
  const network = [];
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith('blob:') || u.startsWith('data:')) return;
    if (new URL(u).origin !== origin || r.method() !== 'GET') network.push(`${r.method()} ${u}`);
  });
  const pairState = () =>
    page.evaluate(() => {
      const vis = (id) => {
        const e = document.getElementById(id);
        return !!e && !e.hidden && !e.closest('[hidden]');
      };
      const r = (id) => {
        const b = document.getElementById(id)?.getBoundingClientRect();
        return b ? { top: Math.round(b.top), bottom: Math.round(b.bottom) } : null;
      };
      return {
        pair: vis('viewer-region-pair'),
        save: vis('viewer-pair-save'),
        status: document.getElementById('viewer-pair-status')?.textContent ?? '',
        captions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? ''),
        frames: [0, 1].map((i) => r(`viewer-pair-canvas-${i}`)),
        saveRect: r('viewer-pair-save'),
        afterTitle: document.getElementById('viewer-region-pair-title')?.nextElementSibling?.id ?? null,
        saveStatus: document.getElementById('viewer-pair-save-status')?.textContent ?? '',
      };
    });
  /** Decode the PNG in the page and compare both frame crops with the pair canvases, exactly. */
  const compareCrops = (b64, rects) =>
    page.evaluate(
      async (data, rects) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const x = c.getContext('2d');
        x.drawImage(bmp, 0, 0);
        return [0, 1].map((i) => {
          const src = document.getElementById(`viewer-pair-canvas-${i}`);
          const a = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
          const b = x.getImageData(rects[i].x, rects[i].y, src.width, src.height).data;
          let diff = 0;
          for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) diff++;
          return { size: [src.width, src.height], differingBytes: diff };
        });
      },
      b64,
      rects,
    );
  const save = async (name) => {
    const before = readdirSync(dl);
    await page.click('#viewer-pair-save'); // the normal button, a real pointer click
    const f = await waitForDownload(before);
    if (!f) return null;
    await new Promise((r) => setTimeout(r, 200));
    const buf = readFileSync(join(dl, f));
    copyFileSync(join(dl, f), join(outDir, name));
    return { file: f, buf, png: parsePng(buf) };
  };

  // ---------- 1. scripted examples ----------
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-inspect');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 300));
  const e0 = await pairState();
  observed.examples = e0;
  check('examples: Save is shown at the match, after both frames, with both frames still on the first screen', e0.save && e0.frames.every((f) => f.bottom <= 768) && e0.saveRect.top > e0.frames[0].bottom, { frames: e0.frames, save: e0.saveRect });
  check('examples: Back stays right after the pair heading (one Tab)', e0.afterTitle === 'viewer-examples-return', e0.afterTitle);
  const ex = await save('example-scripted.png');
  check('examples: the button downloads one PNG locally', !!ex && ex.png && ex.png.chunks.includes('tEXt'), ex && { file: ex.file, chunks: ex.png?.chunks });
  const exTicks = e0.captions.map((c) => /tick (\d+)/.exec(c)?.[1]);
  const exLabels = e0.captions.map((c) => / · (.+?) · scripted fixture/.exec(c)?.[1]);
  const exDesc = ex?.png.text.Description ?? '';
  observed.examplesDescription = exDesc;
  check('examples: image text names each run, origin, tick, build, revision, position and drawn states (from the page, not hardcoded)', exLabels.every((l, i) => exDesc.includes(`Ghost ${i + 1}: ${l} (scripted fixture)`)) && exTicks.every((t) => exDesc.includes(`Tick ${t}.`)) && /Shared world position \(x \d+, y \d+\)/.test(exDesc) && /Recording build 0\.0\.0\+\d{8}T\d{4}Z\. Room revision A\./.test(exDesc) && /drawing states the game recorded/.test(exDesc), { labels: exLabels, ticks: exTicks });
  check('examples: PNG size holds both native 640x360 frames plus captions', ex.png.width === 24 + 640 + 24 + 640 + 24 && ex.png.height > 360 + 92, [ex.png.width, ex.png.height]);
  const exCrops = await compareCrops(ex.buf.toString('base64'), frameRects(640));
  observed.examplesCrops = exCrops;
  check('examples: both frame crops equal their source canvases byte for byte', exCrops.every((c) => c.differingBytes === 0 && c.size.join('x') === '640x360'), exCrops);
  check('examples: the saved status names the file', /^Saved poltergeist-comparison-.+\.png to this device\.$/.test((await pairState()).saveStatus), (await pairState()).saveStatus);
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Step forward').click());
  const e1 = await pairState();
  check('examples: stepping away (stale) removes the action', !e1.save && /^These frames have drifted off the shared spot/.test(e1.status), { save: e1.save, status: e1.status });

  // ---------- 2. two developer runs ----------
  await page.focus('#viewer-examples-return');
  await page.keyboard.press('Enter');
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  for (const [i, f] of files.entries()) {
    const sel = i === 0 ? '#open-recording-import' : '#viewer-import';
    const pendingChooser = page.waitForFileChooser({ timeout: 5000 }).catch(() => null);
    await page.focus(sel);
    const where = await page.evaluate(() => ({ focus: document.activeElement?.id, entrance: !document.getElementById('judge-entrance')?.hidden, panel: !document.getElementById('open-recording')?.hidden, status: document.getElementById('open-recording-status')?.textContent, viewer: !!document.getElementById('viewer') }));
    await page.keyboard.press('Enter');
    const chooser = await pendingChooser;
    if (!chooser) throw new Error(`no file chooser for import ${i + 1}: ${JSON.stringify(where)}`);
    await chooser.accept([f]);
    await new Promise((r) => setTimeout(r, 400));
  }
  await page.select('#viewer-run', sources[0].runId);
  await page.focus('#viewer-compare');
  await page.keyboard.press('Enter');
  await page.select('#viewer-second-run', sources[1].runId);
  await page.focus('#viewer-shared-location');
  await page.keyboard.press('Enter');
  const d0 = await pairState();
  observed.developer = d0;
  check('developer pair: Save shown after Jump found the match', d0.pair && d0.save, d0);
  const dv = await save('example-developer.png');
  const desc = dv?.png.text.Description ?? '';
  observed.developerDescription = desc;
  const ticks = d0.captions.map((c) => Number(/tick (\d+)/.exec(c)?.[1]));
  const want = sources.map((s, i) => ({ label: s.runLabel, runId: s.runId, origin: s.origin, tick: ticks[i], key: s.ticks[ticks[i]].keyDrawingState, pos: s.ticks[ticks[i]].position, build: s.buildId, rev: s.roomRevision }));
  observed.developerExpected = want;
  check(
    'developer pair: labels, IDs, origins, ticks, build, revision and key states match the source files',
    want.every((w, i) => desc.includes(`Ghost ${i + 1}: ${w.label} (${w.origin})`) && desc.includes(`Run ID: ${w.runId}`) && desc.includes(`Tick ${w.tick}.`) && desc.includes(`Key drawing state: ${w.key}.`) && desc.includes(`Recording build ${w.build}. Room revision ${w.rev}.`)),
    want,
  );
  check('developer pair: shared position is the matched position in both source files', want[0].pos.x === want[1].pos.x && want[0].pos.y === want[1].pos.y && desc.includes(`Shared world position (x ${want[0].pos.x}, y ${want[0].pos.y})`), { a: want[0].pos, b: want[1].pos });
  // Only image chunks plus one Description; its text has no tick arrays, events or paths.
  const allowed = new Set(['IHDR', 'IDAT', 'IEND', 'tEXt', 'sRGB', 'gAMA', 'pHYs', 'cHRM', 'iCCP', 'sBIT']);
  check(
    'developer pair: the file holds image data and the caption text only (no recording data, no paths)',
    dv.png.chunks.every((c) => allowed.has(c)) && Object.keys(dv.png.text).join() === 'Description' && !/"ticks"|"events"|\\|[A-Za-z]:\/|\/Users\//.test(desc),
    { chunks: [...new Set(dv.png.chunks)], textKeys: Object.keys(dv.png.text) },
  );
  const dvCrops = await compareCrops(dv.buf.toString('base64'), frameRects(640));
  observed.developerCrops = dvCrops;
  check('developer pair: both frame crops equal their source canvases byte for byte', dvCrops.every((c) => c.differingBytes === 0), dvCrops);
  await page.click('#viewer-ghost-1');
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Step back').click());
  const d1 = await pairState();
  check('developer pair: stepping away removes the action', !d1.save, d1.status);
  // ---------- 3. custom free-text metadata (the verified 0537Z leak) ----------
  // Developer run A with only runLabel, runId and buildId replaced by ordinary custom values; kept as a test input.
  const custom = { ...sources[0], runLabel: 'Workshop / rehearsal', runId: 'rehearsal/source-a', buildId: 'local/draft/build-a' };
  const customFile = join(outDir, 'custom-metadata-input.json');
  writeFileSync(customFile, JSON.stringify(custom));
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Back to single run').click());
  {
    const pendingChooser = page.waitForFileChooser({ timeout: 5000 });
    await page.focus('#viewer-import');
    await page.keyboard.press('Enter');
    const chooser = await pendingChooser;
    await chooser.accept([customFile]);
    await new Promise((r) => setTimeout(r, 400));
  }
  const storedCustom = await page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.recordings.v1')).find((r) => r.runLabel === 'Workshop / rehearsal'));
  check('custom import accepted and stored intact (label, ID and build unchanged)', !!storedCustom && storedCustom.runId === custom.runId && storedCustom.buildId === custom.buildId, storedCustom && { runId: storedCustom.runId, buildId: storedCustom.buildId });
  await page.select('#viewer-run', custom.runId);
  await page.focus('#viewer-compare');
  await page.keyboard.press('Enter');
  await page.select('#viewer-second-run', sources[1].runId);
  await page.focus('#viewer-shared-location');
  await page.keyboard.press('Enter');
  const c0 = await pairState();
  check('private viewer still shows the original custom label', c0.save && c0.captions[0].includes('Workshop / rehearsal'), c0.captions[0]);
  const cs = await save('example-custom-metadata.png');
  const cDesc = cs?.png.text.Description ?? '';
  observed.customDescription = cDesc;
  observed.customFilename = cs?.file;
  const raw = ['Workshop', 'rehearsal', 'source-a', 'local/draft', 'build-a'];
  check('custom: no original free text in the Description, the filename or anywhere in the PNG bytes', raw.every((s) => !cDesc.includes(s) && !cs.file.includes(s) && !cs.buf.toString('latin1').includes(s)), { file: cs?.file });
  check(
    'custom: Ghost 1 reads "custom label omitted", "custom ID omitted (ref-…)" and "Recording build unknown (custom value omitted)"; Ghost 2 stays canonical',
    /Ghost 1: custom label omitted \(developer\)/.test(cDesc) && /Run ID: custom ID omitted \(ref-[0-9a-f]{8}\)/.test(cDesc) && /Recording build unknown \(custom value omitted\)\. Room revision A\./.test(cDesc) && cDesc.includes(`Ghost 2: ${sources[1].runLabel} (developer)`) && cDesc.includes(`Run ID: ${sources[1].runId}`),
    cDesc,
  );
  const ref = /ref-[0-9a-f]{8}/.exec(cDesc)?.[0];
  check('custom: filename uses the same reference and the canonical ID', !!ref && cs.file === `poltergeist-comparison-${ref}-t${/Tick (\d+)/.exec(cDesc)[1]}-${sources[1].runId}-t${[...cDesc.matchAll(/Tick (\d+)/g)][1][1]}.png`, cs.file);
  const cStatus = (await pairState()).saveStatus;
  check('custom: the private status explains what was left out and how to match it', cStatus.includes(`Ghost 1 (Workshop / rehearsal) appears as ${ref}`), cStatus);
  const cCrops = await compareCrops(cs.buf.toString('base64'), frameRects(640));
  observed.customCrops = cCrops;
  check('custom: both frame crops still equal their source canvases byte for byte', cCrops.every((c) => c.differingBytes === 0), cCrops);

  check('no request left the page origin, and none was a non-GET (downloads are local blobs)', network.length === 0, network);
  await ctx.close();

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, inputs: files.map((f) => f.slice(root.length + 1).replace(/\\/g, '/')) };
} finally {
  await browser.close();
  rmSync(dl, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
