// Scripted developer check (not a human playtest): ?mode=judge&case=foyer → Open a recording, with the real file chooser.
// Cancel, an invalid file, one exported developer run, Back, reload, reopen from this device. Also checks the
// empty-profile landing at 1366x768 and 390x844, storage counts, and that no request leaves the page's origin.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_FILE (default: the first file in evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs).
// Output: evidence/open-recording-<buildId>/ (result.json, landing-1366x768.png, open-panel-1366x768.png)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const root = process.cwd();
const inputsDir = join(root, 'evidence', 'own-runs-pair-0.0.0-20261125T0408Z', 'inputs');
const importFile = resolve(process.env.POLTERGEIST_IMPORT_FILE ?? join(inputsDir, readdirSync(inputsDir).filter((f) => f.endsWith('.json')).sort()[0]));
const source = JSON.parse(readFileSync(importFile, 'utf8'));
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const origin = new URL(base).origin;
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `open-recording-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const invalidFile = join(outDir, 'invalid-input.json');
writeFileSync(invalidFile, '{"schemaVersion": 99, "ticks": []}\n');
const profile = join(root, 'evidence', '.profile-open');
rmSync(profile, { recursive: true, force: true });

const steps = [];
const observed = { importFile: importFile.slice(root.length + 1).replace(/\\/g, '/'), source: { runId: source.runId, runLabel: source.runLabel, origin: source.origin, ticks: source.ticks.length } };
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({ executablePath: exe, userDataDir: profile, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  const offOrigin = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== origin || r.method() !== 'GET') offOrigin.push(`${r.method()} ${r.url()}`);
  });
  await page.evaluateOnNewDocument(() => {
    const set = Storage.prototype.setItem;
    window.__writes = 0;
    Storage.prototype.setItem = function (...a) {
      window.__writes += 1;
      return set.apply(this, a);
    };
  });
  const st = () =>
    page.evaluate(() => {
      const vis = (id) => {
        const e = document.getElementById(id);
        return !!e && !e.hidden && !e.closest('[hidden]');
      };
      const raw = localStorage.getItem('poltergeist.recordings.v1');
      const runs = raw ? JSON.parse(raw) : [];
      return {
        focus: document.activeElement?.id || document.activeElement?.tagName.toLowerCase(),
        entrance: vis('judge-entrance'),
        panel: vis('open-recording'),
        viewer: vis('viewer'),
        game: vis('game'),
        empty: vis('open-recording-empty'),
        device: vis('open-recording-device'),
        options: [...document.querySelectorAll('#open-recording-select option')].map((o) => o.value),
        status: document.getElementById('open-recording-status')?.textContent ?? null,
        meta: document.getElementById('viewer-meta')?.textContent ?? null,
        leave: vis('viewer-leave'),
        runs: runs.map((r) => ({ runId: r.runId, origin: r.origin, ticks: r.ticks.length })),
        raw,
        writes: window.__writes,
      };
    });
  const choose = async (action) => {
    await page.focus('#open-recording-import');
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Enter')]);
    await action(chooser);
    await new Promise((r) => setTimeout(r, 300));
  };

  // Landing on an empty profile.
  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  const landing = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    return { play: Math.round(r('judge-play').bottom), inspect: Math.round(r('judge-inspect').bottom), inspectNote: Math.round(r('judge-inspect-note').bottom), openTop: Math.round(r('judge-open-recording').top), playH: Math.round(r('judge-play').height), openH: Math.round(r('judge-open-recording').height) };
  });
  await page.screenshot({ path: join(outDir, 'landing-1366x768.png') });
  observed.landing = landing;
  check('landing: both main actions and their notes fit 1366x768, Open sits below and is smaller', landing.inspectNote <= 768 && landing.openTop > landing.inspectNote && landing.openH < landing.playH, landing);
  const tabs = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    tabs.push((await st()).focus);
  }
  check('Tab order: Play, Inspect, then Open a recording', tabs.join() === 'judge-play,judge-inspect,judge-open-recording', tabs);
  const s0 = await st();
  check('fresh profile: no storage', s0.runs.length === 0 && s0.raw === null, s0.runs);

  // Open the panel.
  await page.keyboard.press('Enter');
  const s1 = await st();
  await page.screenshot({ path: join(outDir, 'open-panel-1366x768.png') });
  check('panel open, focus on its heading, empty-device note, no list, no game', s1.panel && !s1.entrance && s1.focus === 'open-recording-heading' && s1.empty && !s1.device && !s1.game, s1);

  // Cancelled picker.
  await choose((c) => c.cancel());
  const s2 = await st();
  check('cancelled picker: nothing written, no message, still in the panel', s2.panel && s2.raw === null && s2.status === '' && s2.writes === 0, { status: s2.status, writes: s2.writes });

  // Invalid file.
  await choose((c) => c.accept([invalidFile]));
  const s3 = await st();
  observed.invalid = s3.status;
  check('invalid file: existing validator message, nothing written, focus on Import', s3.panel && /^Bring me a valid JSON run /.test(s3.status ?? '') && s3.raw === null && s3.focus === 'open-recording-import', { status: s3.status, focus: s3.focus });

  // The developer export.
  await choose((c) => c.accept([importFile]));
  const s4 = await st();
  observed.opened = { meta: s4.meta, runs: s4.runs, writes: s4.writes };
  check('valid file: ordinary viewer on that recording, with its ID, label and origin', s4.viewer && !s4.panel && s4.meta?.includes(`Run ID: ${source.runId}`) && s4.meta.startsWith(`${source.runLabel} (origin: ${source.origin})`) && s4.focus === 'viewer-run', { meta: s4.meta, focus: s4.focus });
  check('valid file: stored once by the importer (1 recording, 1 write), no gameplay run', s4.runs.length === 1 && s4.runs[0].runId === source.runId && s4.runs[0].ticks === source.ticks.length && s4.writes === 1, { runs: s4.runs, writes: s4.writes });
  check('viewer offers Back to the judge entrance', s4.leave, null);
  await page.focus('#viewer-leave');
  await page.keyboard.press('Enter');
  const s5 = await st();
  check('Back: entrance, focus on Open a recording, still one recording', s5.entrance && !s5.viewer && s5.focus === 'judge-open-recording' && s5.runs.length === 1, { focus: s5.focus, runs: s5.runs.length });

  // Reload and reopen from this device.
  const rawBefore = s5.raw;
  await page.reload({ waitUntil: 'load' });
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  const s6 = await st();
  check('after reload: device list holds exactly the saved recording', s6.device && !s6.empty && s6.options.length === 1 && s6.options[0] === source.runId, s6.options);
  await page.focus('#open-recording-open');
  await page.keyboard.press('Enter');
  const s7 = await st();
  check('reopened from the device in the ordinary viewer', s7.viewer && s7.meta?.includes(`Run ID: ${source.runId}`), s7.meta);
  check('reopening wrote nothing: storage byte-identical, zero writes since reload, still one recording', s7.raw === rawBefore && s7.writes === 0 && s7.runs.length === 1, { writes: s7.writes, runs: s7.runs.length });
  await page.focus('#viewer-leave');
  await page.keyboard.press('Enter');
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  await page.focus('#open-recording-back');
  await page.keyboard.press('Enter');
  const s8 = await st();
  check('panel Back returns to the entrance with focus on Open a recording', s8.entrance && !s8.panel && s8.focus === 'judge-open-recording', s8.focus);
  check('no request left the page origin and none was a non-GET', offOrigin.length === 0, offOrigin);

  // Phone landing.
  const n = await browser.newPage();
  await n.setViewport({ width: 390, height: 844 });
  await n.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  const phone = await n.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    return { play: Math.round(r('judge-play').bottom), inspect: Math.round(r('judge-inspect').bottom), openTop: Math.round(r('judge-open-recording').top), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  await n.close();
  observed.phone = phone;
  check('390x844: Play and Inspect buttons still on the first screen, Open below them, no overflow', phone.inspect <= 844 && phone.openTop > phone.inspect && !phone.overflowX, phone);

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['screen reader speech', 'other browsers', 'human use'] };
} finally {
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
