// Scripted developer check (not a human playtest): identical recorded data flagged in the pair and the PNG.
// Positive: the supplied Run 1 opened twice (second copy rekeyed to -imp2). Negative: Run 1 vs Run 2.
// Control: Run 1 with one saved tick's facing changed (same declared run ID, so also rekeyed).
// Real file choosers and real downloads, 1366x768.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_DIR (default evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs; Run 1 and Run 2).
// Output: evidence/same-data-<buildId>/ (result.json, example-identical.png, control-input.json)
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
const [fileA, fileB] = readdirSync(importDir).filter((f) => f.endsWith('.json')).sort().map((f) => join(importDir, f));
const A = JSON.parse(readFileSync(fileA, 'utf8'));
const B = JSON.parse(readFileSync(fileB, 'utf8'));
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const origin = new URL(base).origin;
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `same-data-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
const dl = join(root, 'evidence', '.downloads-sd');
rmSync(outDir, { recursive: true, force: true });
rmSync(dl, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(dl, { recursive: true });
// Control: Run 1 with one saved tick's facing changed at tick 40 (not one of the matched ticks).
const control = { ...A, ticks: A.ticks.map((t, i) => (i === 40 ? { ...t, facing: t.facing === 'up' ? 'down' : 'up' } : t)) };
const controlFile = join(outDir, 'control-input.json');
writeFileSync(controlFile, JSON.stringify(control));

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};
const parsePng = (buf) => {
  let p = 8;
  const text = {};
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    if (type === 'tEXt') {
      const d = buf.subarray(p + 8, p + 8 + len);
      const z = d.indexOf(0);
      text[d.toString('latin1', 0, z)] = d.toString('latin1', z + 1);
    }
    p += 12 + len;
  }
  return text;
};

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
  const choose = async (sel, f) => {
    await page.focus(sel);
    await page.evaluate(() => document.activeElement?.id);
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Enter')]);
    await chooser.accept([f]);
    await new Promise((r) => setTimeout(r, 400));
  };
  const runIds = () => page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.recordings.v1') ?? '[]').map((r) => r.runId));
  const pairState = () =>
    page.evaluate(() => {
      const vis = (id) => {
        const e = document.getElementById(id);
        return !!e && !e.hidden && !e.closest('[hidden]');
      };
      return {
        pair: vis('viewer-region-pair'),
        sameNote: vis('viewer-pair-same') ? document.getElementById('viewer-pair-same').textContent : null,
        captions: [0, 1].map((i) => document.getElementById(`viewer-pair-caption-${i}`)?.textContent ?? ''),
        ghosts: document.getElementById('viewer-ghost-select')?.textContent ?? '',
        save: vis('viewer-pair-save'),
      };
    });
  const comparePair = async (idA, idB) => {
    if (await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Back to single run' && !b.hidden))) {
      await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Back to single run').click());
    }
    await page.select('#viewer-run', idA);
    await page.focus('#viewer-compare');
    await page.keyboard.press('Enter');
    await page.select('#viewer-second-run', idB);
    await page.focus('#viewer-shared-location');
    await page.keyboard.press('Enter');
    return pairState();
  };
  const save = async (keep) => {
    const before = readdirSync(dl);
    await page.click('#viewer-pair-save');
    for (let i = 0; i < 100; i++) {
      const f = readdirSync(dl).filter((x) => x.endsWith('.png') && !before.includes(x))[0];
      if (f) {
        await new Promise((r) => setTimeout(r, 200));
        const buf = readFileSync(join(dl, f));
        if (keep) copyFileSync(join(dl, f), join(outDir, keep));
        return { file: f, buf, text: parsePng(buf) };
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  };
  const cropsMatch = (b64) =>
    page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const x = c.getContext('2d');
      x.drawImage(bmp, 0, 0);
      return [0, 1].map((i) => {
        const src = document.getElementById(`viewer-pair-canvas-${i}`);
        const a = src.getContext('2d').getImageData(0, 0, 640, 360).data;
        const b = x.getImageData(i === 0 ? 24 : 688, 92, 640, 360).data;
        let d = 0;
        for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) d++;
        return d;
      });
    }, b64);

  // Open Run 1 from the judge entrance, back, and open the same file again: the second copy is rekeyed.
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  await choose('#open-recording-import', fileA);
  const firstNotice = await page.evaluate(() => document.getElementById('viewer-open-notice')?.textContent ?? null);
  check('first open of Run 1: no rekey notice', firstNotice === null, firstNotice);
  await page.focus('#viewer-leave');
  await page.keyboard.press('Enter');
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  await choose('#open-recording-import', fileA);
  const notice = await page.evaluate(() => {
    const e = document.getElementById('viewer-open-notice');
    const r = e?.getBoundingClientRect();
    return e ? { text: e.textContent, inHeader: !!e.closest('#viewer-header'), top: Math.round(r.top), bottom: Math.round(r.bottom) } : null;
  });
  const rekeyed = `${A.runId}-imp2`;
  observed.rekeyNotice = notice;
  check('second open from the judge entrance: the existing new-local-ID explanation is shown in the header', notice && notice.inHeader && notice.bottom <= 768 && notice.text === `Imported ${A.runLabel} (developer) as ${rekeyed}. The file's run ID was already in use, so it has a new local ID.`, notice);
  check('both stored copies are kept (requirement 7.13)', JSON.stringify(await runIds()) === JSON.stringify([A.runId, rekeyed]), await runIds());

  // Positive.
  const p = await comparePair(A.runId, rekeyed);
  observed.positive = p;
  check('positive: pair shown at the matched ticks 71 and 135; captions say Recording build', p.pair && /· tick 71 ·/.test(p.captions[0]) && /· tick 135 ·/.test(p.captions[1]) && p.captions.every((c) => /Recording build 0\.0\.0\+\d{8}T\d{4}Z · room revision A/.test(c)), p.captions);
  check('positive: notice, both captions and the ghost choices say the recorded data is identical', p.sameNote === 'Both views use identical recorded frames and events.' && p.captions[0].includes('Same recorded data as Ghost 2.') && p.captions[1].includes('Same recorded data as Ghost 1.') && /same recorded data as Ghost 2/.test(p.ghosts), { note: p.sameNote, ghosts: p.ghosts });
  const ps = await save('example-identical.png');
  observed.positiveFile = ps?.file;
  check('positive PNG: filename keeps both full IDs, including the -imp2 suffix', ps?.file === `poltergeist-comparison-${A.runId}-t71-${rekeyed}-t135.png`, ps?.file);
  observed.positiveDescription = ps?.text.Description;
  check('positive PNG: the embedded text carries the identical-data line', (ps?.text.Description ?? '').split('\n').includes('Both views use identical recorded frames and events.') && (ps?.text.Description ?? '').includes('Recording build 0.0.0+') && !/Only their stored run IDs differ|(^|[^g] )Build 0/.test(ps?.text.Description ?? ''), ps?.text.Description);
  check('positive PNG: frames are the original pixels (0 differing bytes)', (await cropsMatch(ps.buf.toString('base64'))).every((d) => d === 0), null);

  // Negative: genuine Run 2.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Back to single run').click());
  await choose('#viewer-import', fileB);
  const n = await comparePair(A.runId, B.runId);
  observed.negative = n;
  const ns = await save(null);
  check('negative (Run 1 vs Run 2): pair shown, no identical-data flag in the viewer or the PNG', n.pair && n.sameNote === null && !n.captions.some((c) => /Same recorded data/.test(c)) && !/same recorded data/i.test(n.ghosts) && ns?.text.Description?.includes('Ghost 2:') && !ns.text.Description.includes('Both views use identical'), { note: n.sameNote, desc: ns?.text.Description?.slice(0, 80) });

  // Control: one changed saved state, same declared run ID.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Back to single run').click());
  await choose('#viewer-import', controlFile);
  const ctlId = (await runIds()).find((id) => id !== A.runId && id !== rekeyed && id !== B.runId);
  const c = await comparePair(A.runId, ctlId);
  observed.control = { id: ctlId, ...c };
  const cs = await save(null);
  check('control (one facing changed at tick 40): pair shown at a match, no identical-data flag', c.pair && c.sameNote === null && !c.captions.some((x) => /Same recorded data/.test(x)) && cs?.text.Description?.includes('Ghost 2:') && !cs.text.Description.includes('Both views use identical'), { id: ctlId, note: c.sameNote });
  check('no request left the page origin', network.length === 0, network);
  check('stored copies all kept: Run 1, Run 1 -imp2, Run 2, control', (await runIds()).length === 4, await runIds());
  await ctx.close();

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, inputs: [fileA, fileB].map((f) => f.slice(root.length + 1).replace(/\\/g, '/')).concat('control-input.json') };
} finally {
  await browser.close();
  rmSync(dl, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
