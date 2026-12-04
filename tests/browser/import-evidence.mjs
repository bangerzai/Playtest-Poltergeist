// Scripted developer observation (not a human playtest): post-run JSON import (task 18.1) in a real browser.
//
// Profile A (reviewer mode, fresh profile): play a short run, Haunt my run, activate the real Export control and
// capture the downloaded JSON. Profile B (ordinary mode, fresh profile): import that file through the real file
// chooser and check success, invalid files, cancel, a bundled run ID, a human-tagged copy, a revision B copy and reload.
//
// Env: POLTERGEIST_BROWSER (path to Chrome or Edge, required), POLTERGEIST_URL (default
// http://127.0.0.1:4173). Output: evidence/import-<buildId>/ (result.json, REPRODUCE.md, the exported JSON, two PNGs).
// Temporary profiles evidence/.profile-a and evidence/.profile-b are removed after the run.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const root = process.cwd();
const profileA = join(root, 'evidence', '.profile-a');
const profileB = join(root, 'evidence', '.profile-b');
for (const p of [profileA, profileB]) {
  rmSync(p, { recursive: true, force: true });
  mkdirSync(p, { recursive: true });
}

const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `import-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const dlDir = join(profileA, 'downloads');
mkdirSync(dlDir, { recursive: true });
const varDir = join(profileB, 'variants');
mkdirSync(varDir, { recursive: true });

const STORE_KEY = 'poltergeist.recordings.v1';
const BUNDLED = 'fixture-door-and-key';
const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browserVersion = '';

async function launch(profile) {
  const browser = await puppeteer.launch({
    executablePath: exe,
    userDataDir: profile,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'],
  });
  browserVersion = await browser.version();
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 924 });
  // Controlled clock: requestAnimationFrame is held until the harness calls window.__frame(now).
  await page.evaluateOnNewDocument(() => {
    let cb = null;
    window.requestAnimationFrame = (f) => {
      cb = f;
      return 1;
    };
    window.__frame = (now) => {
      const f = cb;
      cb = null;
      if (f) f(now);
    };
    window.__ann = [];
    window.__watch = () => {
      const r = document.getElementById('viewer-live');
      new MutationObserver(() => window.__ann.push(r.textContent)).observe(r, { childList: true, characterData: true, subtree: true });
    };
  });
  return { browser, page };
}

let clock = 1000;
const makeFrame = (page) => async () => {
  clock += 33.34;
  await page.evaluate((t) => window.__frame(t), clock);
};

/** Short run with real key events. `move` holds ArrowRight for `frames` frames, then Escape ends the run. */
async function playShortRun(page, { move, frames }) {
  const frame = makeFrame(page);
  await frame(); // warm-up
  if (move) await page.keyboard.down('ArrowRight');
  for (let i = 0; i < frames; i++) await frame();
  if (move) await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Escape');
  let ended = false;
  for (let i = 0; i < 20 && !ended; i++) {
    await frame();
    ended = await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'));
  }
  return { ended, text: await page.$eval('#run-status', (e) => e.textContent) };
}

const blindRoom = (page) =>
  page.evaluate(() => ({
    fileInputs: document.querySelectorAll('input[type=file]').length,
    importControls: !!document.querySelector('#viewer-import, #viewer-import-file'),
    importText: [...document.querySelectorAll('button, label, a')].some((e) => /import/i.test(e.textContent)),
    viewer: !!document.querySelector('#viewer'),
  }));

const snap = (page) =>
  page.evaluate((key) => {
    const a = document.activeElement;
    const sel = document.querySelector('#viewer-run');
    const store = JSON.parse(localStorage.getItem(key) ?? '[]');
    const shown = (e) => !!e && !e.hidden && !e.closest('[hidden]');
    const text = (s) => document.querySelector(s)?.textContent ?? null;
    return {
      focusId: a?.id || a?.tagName?.toLowerCase() || null,
      runSelect: sel?.value ?? null,
      options: sel ? [...sel.options].map((o) => ({ value: o.value, text: o.textContent })) : [],
      tickLine: /Selected tick: \d+ of \d+/.exec(text('#viewer-inspector') ?? '')?.[0] ?? null,
      inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
      meta: text('#viewer-meta'),
      importStatus: text('#viewer-import-status'),
      importNote: text('#viewer-import-note'),
      selfPlayNote: shown(document.querySelector('#viewer-self-play-note')) ? text('#viewer-self-play-note') : null,
      unavailable: shown(document.querySelector('#viewer-unavailable')) ? text('#viewer-unavailable') : null,
      unavailableRole: document.querySelector('#viewer-unavailable')?.getAttribute('role') ?? null,
      compareDisabled: document.querySelector('#viewer-compare')?.disabled ?? null,
      compareNote: shown(document.querySelector('#viewer-compare-note')) ? text('#viewer-compare-note') : null,
      comparisonOpen: shown(document.querySelector('#viewer-back-single')),
      storeCount: store.length,
      storeIds: store.map((r) => r.runId),
      announcements: window.__ann.length,
      liveRegions: document.querySelectorAll('[aria-live]').length,
    };
  }, STORE_KEY);

/** What must not change when an import fails or is cancelled. */
const core = (s) => ({
  runSelect: s.runSelect,
  tickLine: s.tickLine,
  inspector: s.inspector,
  meta: s.meta,
  optionCount: s.options.length,
  storeCount: s.storeCount,
  comparisonOpen: s.comparisonOpen,
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function tabTo(page, id) {
  for (const dir of [null, 'Shift']) {
    for (let i = 0; i < 40; i++) {
      if ((await page.evaluate(() => document.activeElement?.id)) === id) return true;
      if (dir) await page.keyboard.down(dir);
      await page.keyboard.press('Tab');
      if (dir) await page.keyboard.up(dir);
    }
  }
  return (await page.evaluate(() => document.activeElement?.id)) === id;
}

async function openChooser(page, key) {
  await page.evaluate(() => window.__ann.length); // no-op, keeps ordering explicit
  const reached = await tabTo(page, 'viewer-import');
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }).catch(() => null), page.keyboard.press(key)]);
  return { reached, chooser };
}

async function importFile(page, key, path) {
  const { reached, chooser } = await openChooser(page, key);
  if (!chooser) return { reached, chooser: false };
  await chooser.accept([path]);
  await sleep(400);
  return { reached, chooser: true };
}

let exported = null;
let exportName = null;

// ---------- Profile A: record and export ----------
{
  const { browser, page } = await launch(profileA);
  try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(dlDir), eventsEnabled: false });
    await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
    const blind = await blindRoom(page);
    check('A: blind room (before the run ends) has no import control and no file input', !blind.fileInputs && !blind.importControls && !blind.importText && !blind.viewer, blind);
    const banner = await page.$eval('#reviewer-mode', (e) => e.textContent).catch(() => null);
    check('A: reviewer banner shown', banner === 'Reviewer mode: runs are tagged developer', banner);
    const run = await playShortRun(page, { move: true, frames: 8 });
    check('A: short run with real key events ended early (Escape)', run.ended && /^Run ended at tick \d+\./.test(run.text), run.text);
    await page.keyboard.press('Enter'); // Haunt my run has focus after the run
    await page.waitForSelector('#viewer');
    const exportHandle = await page.evaluateHandle(() => [...document.querySelectorAll('#viewer button')].find((b) => b.textContent === 'Export run as JSON'));
    await exportHandle.asElement().click();
    let file = null;
    for (let i = 0; i < 50 && !file; i++) {
      await sleep(100);
      file = readdirSync(dlDir).find((f) => f.endsWith('.json')) ?? null;
    }
    const notice = await page.$eval('#viewer-notice', (e) => e.textContent);
    check('A: real Export control produced a downloaded .json file', !!file, { file, notice });
    if (file) {
      exportName = file;
      await sleep(200);
      copyFileSync(join(dlDir, file), join(outDir, file));
      exported = JSON.parse(readFileSync(join(outDir, file), 'utf8'));
      observed.export = {
        file,
        bytes: readFileSync(join(outDir, file)).length,
        runId: exported.runId,
        origin: exported.origin,
        buildId: exported.buildId,
        presentationVersion: exported.presentationVersion,
        roomRevision: exported.roomRevision,
        ticks: exported.ticks.length,
        events: exported.events.map((e) => `${e.name}@${e.tick}`),
      };
      check('A: exported file is a developer recording from this build with presentation version 2 and at least 5 ticks', exported.origin === 'developer' && exported.buildId === buildId && exported.presentationVersion === 2 && exported.ticks.length >= 5, observed.export);
    }
  } catch (err) {
    check('A: completed without an error', false, String(err?.stack ?? err));
  }
  await browser.close();
  rmSync(profileA, { recursive: true, force: true });
}

// ---------- Profile B: import ----------
if (exported) {
  const exportPath = join(outDir, exportName);
  const writeVariant = (name, obj) => {
    const p = join(varDir, name);
    writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj));
    return p;
  };
  const { browser, page } = await launch(profileB);
  try {
    await page.goto(`${base}/?case=foyer`, { waitUntil: 'load' });
    const blind = await blindRoom(page);
    check('B: blind room (before the run ends) has no import control and no file input', !blind.fileInputs && !blind.importControls && !blind.importText && !blind.viewer, blind);
    const emptyStore = await page.evaluate((k) => localStorage.getItem(k), STORE_KEY);
    check('B: fresh profile starts with empty localStorage', emptyStore === null, emptyStore);
    const noBanner = await page.$('#reviewer-mode');
    check('B: not reviewer mode (ordinary run)', noBanner === null, null);

    const run = await playShortRun(page, { move: false, frames: 8 });
    check('B: short stationary run ended (Escape)', run.ended, run.text);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#viewer');
    await page.evaluate(() => window.__watch());
    // Go to a non-zero tick with the typed control.
    await page.$eval('#viewer-tick-input', (i) => (i.value = ''));
    await page.type('#viewer-tick-input', '3');
    await page.click('#viewer-tick-form button[type=submit]');
    const base0 = await snap(page);
    observed.baseline = { ...core(base0), importStatus: base0.importStatus, storeIds: base0.storeIds, liveRegions: base0.liveRegions, originText: base0.options.find((o) => o.value === base0.runSelect)?.text };
    check('B: baseline is an ordinary run at tick 3 with 1 saved run', /^Selected tick: 3 of \d+$/.test(base0.tickLine ?? '') && base0.storeCount === 1 && /unverified self-play/.test(base0.meta ?? ''), observed.baseline);
    const currentId = base0.runSelect;

    // Cancel, via Space (first attempt).
    const cancelAttempt = await openChooser(page, 'Space');
    check('B: Space on the focused Import button opens the file chooser', cancelAttempt.reached && !!cancelAttempt.chooser, { reached: cancelAttempt.reached, chooser: !!cancelAttempt.chooser });
    if (cancelAttempt.chooser) await cancelAttempt.chooser.cancel();
    await sleep(400);
    const afterCancel = await snap(page);
    check('B: cancelling the chooser changes nothing (run, tick, saved runs, options, status, announcements)', same(core(base0), core(afterCancel)) && afterCancel.importStatus === '' && afterCancel.announcements === base0.announcements, { before: core(base0), after: core(afterCancel), status: afterCancel.importStatus, announcements: afterCancel.announcements - base0.announcements });
    check('B: focus on the Import button after cancel', afterCancel.focusId === 'viewer-import', afterCancel.focusId);
    observed.cancel = { focus: afterCancel.focusId, status: afterCancel.importStatus };

    // Successful import via Enter (second attempt).
    const ok = await importFile(page, 'Enter', exportPath);
    check('B: Enter on the focused Import button opens the file chooser', ok.reached && ok.chooser, ok);
    const s1 = await snap(page);
    const importedId1 = /as (\S+?)\. Select it/.exec(s1.importStatus ?? '')?.[1] ?? null;
    observed.firstImport = { status: s1.importStatus, importedId: importedId1, announcements: s1.announcements - base0.announcements, storeCount: s1.storeCount, focus: s1.focusId, liveRegions: s1.liveRegions };
    check('B: status text reads "Imported ... (developer) as <id>."', /^Imported Run \d+ \(developer\) as \S+\. Select it in the run list\.$/.test(s1.importStatus ?? '') && importedId1 === exported.runId, observed.firstImport);
    check('B: imported option shows origin developer', s1.options.some((o) => o.value === importedId1 && /\(origin: developer\)$/.test(o.text)), s1.options);
    check('B: exactly one announcement for the import, one live region', s1.announcements - base0.announcements === 1 && s1.liveRegions === 1, { announcements: s1.announcements - base0.announcements, liveRegions: s1.liveRegions });
    check('B: current replay unchanged (run select, tick, inspector, meta; same option count + 1)', s1.runSelect === currentId && s1.tickLine === base0.tickLine && same(s1.inspector, base0.inspector) && s1.meta === base0.meta && s1.options.length === base0.options.length + 1, { before: core(base0), after: core(s1) });
    check('B: saved run count went from 1 to 2', base0.storeCount === 1 && s1.storeCount === 2 && s1.storeIds.includes(importedId1), { before: base0.storeCount, after: s1.storeCount, ids: s1.storeIds });
    check('B: focus on the Import button after import', s1.focusId === 'viewer-import', s1.focusId);
    check('B: consent note present', /not consent to use it in a public demo/.test(s1.importNote ?? ''), s1.importNote);
    await page.evaluate(() => document.querySelector('#viewer-import').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: join(outDir, 'after-import.png') });

    // Selectable in the run list; selecting changes the replay.
    await page.select('#viewer-run', importedId1);
    const sel1 = await snap(page);
    check('B: imported run is selectable and shows origin developer, Run ID, build', sel1.runSelect === importedId1 && /origin: developer\)\. Run ID: /.test(sel1.meta ?? '') && sel1.meta.includes(exported.buildId) && sel1.meta.includes(importedId1), sel1.meta);
    observed.importedMeta = sel1.meta;
    // Selectable as the second run for comparison (current run is the ordinary one).
    await page.select('#viewer-run', currentId);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('c');
    const secondOpts = await page.$$eval('#viewer-second-run option', (os) => os.map((o) => ({ value: o.value, disabled: o.disabled })));
    await page.select('#viewer-second-run', importedId1);
    const cmp = await snap(page);
    const ghostText = await page.$$eval('.ghost-text', (e) => e.map((x) => x.textContent));
    observed.comparison = { secondOpts: secondOpts.length, ghostText };
    check('B: imported run is selectable as the second run and the comparison opens', secondOpts.some((o) => o.value === importedId1 && !o.disabled) && cmp.comparisonOpen && ghostText.some((t) => /developer/.test(t)), observed.comparison);
    await page.click('#viewer-back-single');
    // Selecting a run restarts at tick 0, so return to tick 3 before the invalid imports.
    await page.$eval('#viewer-tick-input', (i) => (i.value = ''));
    await page.type('#viewer-tick-input', '3');
    await page.click('#viewer-tick-form button[type=submit]');

    // Invalid files. Corrupt one field of the real export, and a non-JSON file.
    const before = await snap(page);
    const cur = core(before);
    check('B: before the invalid imports the ordinary run is selected at tick 3', before.runSelect === currentId && before.tickLine === 'Selected tick: 3 of 9', { run: before.runSelect, tick: before.tickLine });
    const bad = JSON.parse(JSON.stringify(exported));
    delete bad.ticks[2].position;
    const badPath = writeVariant('missing-position.json', bad);
    const textPath = writeVariant('not-json.txt', 'this is not a recording\n');
    const emptyPath = writeVariant('empty.json', '');

    const t1 = await importFile(page, 'Enter', textPath);
    const sText = await snap(page);
    observed.nonJson = { status: sText.importStatus, announcements: sText.announcements - before.announcements };
    check('B: non-JSON file shows an "Import failed" message, state unchanged, one announcement, focus on button', t1.chooser && /^Bring me a valid JSON run \(not valid JSON: .+/.test(sText.importStatus ?? '') && same(cur, core(sText)) && sText.announcements - before.announcements === 1 && sText.focusId === 'viewer-import', { ...observed.nonJson, focus: sText.focusId });

    const t2 = await importFile(page, 'Space', emptyPath);
    const sEmpty = await snap(page);
    observed.empty = { status: sEmpty.importStatus };
    check('B: empty file shows an "Import failed" message, state unchanged, focus on button', t2.chooser && 'Empty file. Bring me a saved JSON run.' === (sEmpty.importStatus ?? '') && same(cur, core(sEmpty)) && sEmpty.focusId === 'viewer-import', { status: sEmpty.importStatus, focus: sEmpty.focusId });

    const annBefore = sEmpty.announcements;
    const t3 = await importFile(page, 'Enter', badPath);
    const sBad = await snap(page);
    observed.missingPosition = { status: sBad.importStatus, announcements: sBad.announcements - annBefore };
    check('B: file with ticks[2].position removed: message names the failing field ticks[2].position', t3.chooser && /^Bring me a valid JSON run .*ticks\[2\]\.position/.test(sBad.importStatus ?? ''), observed.missingPosition);
    check('B: after the invalid import the current replay, tick, selection and saved run count are unchanged', same(cur, core(sBad)), { before: cur, after: core(sBad) });
    check('B: after the invalid import focus is on the Import button, one announcement', sBad.focusId === 'viewer-import' && sBad.announcements - annBefore === 1, { focus: sBad.focusId, announcements: sBad.announcements - annBefore });
    await page.evaluate(() => document.querySelector('#viewer-import').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: join(outDir, 'after-invalid-import.png') });

    // Bundled run ID.
    const bundledCopy = { ...JSON.parse(JSON.stringify(exported)), runId: BUNDLED };
    const bundledPath = writeVariant('bundled-id.json', bundledCopy);
    const t4 = await importFile(page, 'Enter', bundledPath);
    const sB = await snap(page);
    const bundledImportedId = /as (\S+?)\. (?:Select it|The file)/.exec(sB.importStatus ?? '')?.[1] ?? null;
    observed.bundledId = { status: sB.importStatus, storedId: bundledImportedId, storeCount: sB.storeCount };
    check('B: copy saved with the bundled run ID gets a distinct stored ID (imp suffix) and the status says so', t4.chooser && !!bundledImportedId && bundledImportedId !== BUNDLED && /-imp\d+$/.test(bundledImportedId) && /already in use/.test(sB.importStatus ?? ''), observed.bundledId);
    check('B: bundled example and imported copy are both in the run list, bundled option listed once', sB.options.filter((o) => o.value === BUNDLED).length === 1 && sB.options.some((o) => o.value === bundledImportedId) && sB.storeIds.includes(bundledImportedId) && !sB.storeIds.includes(BUNDLED), { options: sB.options.map((o) => o.value), storeIds: sB.storeIds });

    // Human-tagged copy.
    const human = { ...JSON.parse(JSON.stringify(exported)), runId: `${exported.runId}-human`, origin: 'human' };
    const humanPath = writeVariant('human-tagged.json', human);
    const t5 = await importFile(page, 'Space', humanPath);
    const sH = await snap(page);
    const humanId = /as (\S+?)\. (?:Select it|The file)/.exec(sH.importStatus ?? '')?.[1] ?? null;
    observed.human = { status: sH.importStatus, id: humanId };
    check('B: human-tagged copy status says "unverified self-play"', t5.chooser && /^Imported Run \d+ \(unverified self-play\) as /.test(sH.importStatus ?? ''), sH.importStatus);
    await page.select('#viewer-run', humanId);
    const sH2 = await snap(page);
    observed.human.meta = sH2.meta;
    observed.human.selfPlayNote = sH2.selfPlayNote;
    check('B: selected human-tagged copy shows "unverified self-play" origin and the consent note', /origin: unverified self-play\)/.test(sH2.meta ?? '') && /not a consented playtest/.test(sH2.selfPlayNote ?? '') && /not consent to use it in a public demo/.test(sH2.importNote ?? ''), { meta: sH2.meta, selfPlayNote: sH2.selfPlayNote, importNote: sH2.importNote });

    // Revision B copy.
    const revB = { ...JSON.parse(JSON.stringify(exported)), runId: `${exported.runId}-revB`, roomRevision: 'B' };
    const revBPath = writeVariant('revision-b.json', revB);
    const t6 = await importFile(page, 'Enter', revBPath);
    const sR = await snap(page);
    const revBId = /as (\S+?)\. (?:Select it|The file)/.exec(sR.importStatus ?? '')?.[1] ?? null;
    observed.revB = { status: sR.importStatus, id: revBId };
    check('B: revision B import status says playback unavailable and names revision B', t6.chooser && /To play it, use a build with room revision B\./.test(sR.importStatus ?? ''), sR.importStatus);
    await page.select('#viewer-run', revBId);
    const sR2 = await snap(page);
    observed.revB.unavailable = sR2.unavailable;
    observed.revB.compareDisabled = sR2.compareDisabled;
    observed.revB.compareNote = sR2.compareNote;
    check('B: selected revision B copy shows the unavailable alert naming revision B and Compare is disabled', sR2.unavailableRole === 'alert' && /revision "B"/.test(sR2.unavailable ?? '') && sR2.compareDisabled === true, { unavailable: sR2.unavailable, role: sR2.unavailableRole, compareDisabled: sR2.compareDisabled, note: sR2.compareNote });
    await page.select('#viewer-run', currentId);

    const beforeReload = await snap(page);
    observed.storeBeforeReload = beforeReload.storeIds;
    check('B: saved runs before reload: ordinary run plus 4 imports', beforeReload.storeCount === 5, beforeReload.storeIds);

    // Reload: new run, Haunt my run, imports still listed.
    await page.reload({ waitUntil: 'load' });
    const blind2 = await blindRoom(page);
    check('B: after reload the blind room again has no import control', !blind2.fileInputs && !blind2.importControls && !blind2.importText && !blind2.viewer, blind2);
    clock = 1000;
    const run2 = await playShortRun(page, { move: false, frames: 4 });
    check('B: after reload a new short run ended', run2.ended, run2.text);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#viewer');
    const sReload = await snap(page);
    const ids = sReload.options.map((o) => o.value);
    observed.afterReload = { optionValues: ids, storeCount: sReload.storeCount };
    check('B: after reload the imported developer run is still in the list', ids.includes(importedId1), ids);
    check('B: after reload the bundled example and its imported copy are both in the list', ids.includes(BUNDLED) && ids.includes(bundledImportedId) && ids.filter((i) => i === BUNDLED).length === 1, ids);
    check('B: after reload the human-tagged and revision B imports are in the list', ids.includes(humanId) && ids.includes(revBId), ids);
    check('B: after reload the saved run count is 6 (ordinary run, 4 imports, new run)', sReload.storeCount === 6, sReload.storeIds);
    observed.finalLiveRegions = sReload.liveRegions;
  } catch (err) {
    check('B: completed without an error', false, String(err?.stack ?? err));
  }
  await browser.close();
  rmSync(profileB, { recursive: true, force: true });
} else {
  check('B: skipped because no export was captured', false, null);
}
rmSync(dlDir, { recursive: true, force: true });
rmSync(profileA, { recursive: true, force: true });
rmSync(profileB, { recursive: true, force: true });

const failed = steps.filter((s) => !s.pass).length;
const result = {
  kind: 'scripted developer observation, not a human playtest',
  buildId,
  asset,
  browser: browserVersion,
  profiles: 'two separate fresh isolated profiles (A: reviewer mode, exports; B: ordinary mode, empty localStorage, imports), both deleted after the run',
  controlledClock: 'requestAnimationFrame replaced by a manual stepper (33.34 ms virtual time per frame); game loop and DOM unchanged; keyboard via CDP key events; file chooser handled with puppeteer waitForFileChooser',
  notChecked: 'no screen reader; headless Chrome only; no human playtest',
  passed: steps.length - failed,
  failed,
  total: steps.length,
  files: { exported: exportName, screenshots: ['after-import.png', 'after-invalid-import.png'] },
  observed,
  steps,
};
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
writeFileSync(
  join(outDir, 'REPRODUCE.md'),
  `# Reproduce (scripted developer observation, not a human playtest)

1. \`npm run build\` then \`npx vite preview --host 127.0.0.1 --port 4173\`.
2. Set \`POLTERGEIST_BROWSER\` to a Chrome or Edge executable (and optionally \`POLTERGEIST_URL\`).
3. \`npm run evidence:import\`.

The driver uses two separate fresh profiles (\`evidence/.profile-a\`, \`evidence/.profile-b\`, both removed after the run)
and steps the game loop one frame at a time with a manual requestAnimationFrame. It sends real key events.

Profile A (\`/?mode=reviewer\`): checks the blind room has no import control, plays a short run (ArrowRight held,
then Escape), presses Enter on Haunt my run, activates the real Export control and reads the downloaded JSON
(CDP Browser.setDownloadBehavior). That file is kept here unchanged.

Profile B (\`/\`, empty localStorage): checks the blind room again, plays a stationary run, Haunt my run, goes to tick 3,
then Tabs to "Import a recording (JSON)". Space opens the chooser and the chooser is cancelled (nothing changes).
Enter opens it and the exported file is accepted. It then checks the status text, origin, one announcement,
unchanged run/tick/inspector, focus, selection, second-run comparison, then imports a non-JSON file, an empty file and
the export with \`ticks[2].position\` removed, a copy whose runId is the bundled \`${BUNDLED}\`, a copy with origin human,
and a copy with roomRevision B. Finally it reloads, plays a new run, opens Haunt my run and checks the list.

\`result.json\` lists each step with pass or fail and the observed values. Not checked: any screen reader, any browser
other than the one named in \`result.json\`, real-time frame pacing, a human second ghost.
`,
);
console.log(JSON.stringify({ buildId, asset, browser: browserVersion, passed: result.passed, failed, total: result.total }, null, 1));
process.exit(failed ? 1 : 0);
