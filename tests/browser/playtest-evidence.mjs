// Scripted developer observation (not a human playtest): the blind playtest route ?mode=playtest (task 19.3).
//
// Scenario 1  idle before Begin run: nothing runs, nothing is saved, game keys are ignored.
// Scenario 2  time limit: a stationary run ends once at tick 3,600 with the timeout ending and one saved Recording.
// Scenario 3  reopen: Haunt my run, saved run list, reload, an early end (Escape), both runs selectable, export.
// Scenario 4  exit with the key is a distinct ending.
// Routes      the ordinary foyer archive and ?mode=reviewer still auto-start and apply no time limit.
//
// A manual requestAnimationFrame stepper supplies one 30 Hz tick per frame; the game loop, DOM and keys are real
// (key events via CDP). Scenarios 1, 2+3 (one shared profile, because 3 reopens what 2 saved), 4 and each route use
// separate fresh profiles under evidence/.profile-*, deleted afterwards.
//
// Env: POLTERGEIST_BROWSER (path to Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/playtest-<buildId>/ (result.json, REPRODUCE.md, two PNGs).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const root = process.cwd();
const STORE_KEY = 'poltergeist.recordings.v1';
const STEP_MS = 33.34; // slightly above one 30 Hz tick, so every frame advances exactly one tick
const TIMEOUT_TEXT =
  'Run ended at tick 3600. Time limit reached (2:00); the key was not collected. Your run is saved on this device.';
// POLTERGEIST_SCENARIO = idle | timeout | exit | routes runs only that scenario (result.<name>.json, folder kept).
const only = process.env.POLTERGEIST_SCENARIO || null;
const want = (n) => !only || only === n;
const resultName = only ? `result.${only}.json` : 'result.json';
const profiles = ['idle', 'timeout', 'exit', 'default', 'reviewer'].map((n) => join(root, 'evidence', `.profile-${n}`));
// Chrome can hold profile files for a moment after close on Windows, so retry before giving up.
const cleanProfiles = () => profiles.forEach((p) => rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }));
cleanProfiles();

const html = await (await fetch(`${base}/?mode=playtest`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const distHtml = existsSync(join(root, 'dist', 'index.html')) ? readFileSync(join(root, 'dist', 'index.html'), 'utf8') : '';
const distAsset = /src="\/assets\/(index-[^"]+\.js)"/.exec(distHtml)?.[1] ?? null;
const outDir = join(root, 'evidence', `playtest-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
if (!only) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = {};
// result.json is rewritten after every check so a failed or cancelled run still shows the failing assertion.
const flush = (final) => {
  const failed = steps.filter((s) => !s.pass).length;
  writeFileSync(
    join(outDir, resultName),
    JSON.stringify({ complete: !!final, scenario: only ?? 'all', buildId, asset, browser: browserVersion, passed: steps.length - failed, failed, total: steps.length, observed, steps }, null, 1) + '\n',
  );
};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
  flush(false);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browserVersion = '';
// Close through the handle with a hard timeout; if it stalls, kill only the PID of this handle.
async function safeClose(browser) {
  const pid = browser.process()?.pid;
  const closed = await Promise.race([browser.close().then(() => true, () => false), sleep(15000).then(() => false)]);
  if (!closed && pid) {
    console.error(`close stalled; terminating own browser PID ${pid}`);
    try {
      process.kill(pid);
    } catch {}
  }
  await sleep(500);
}

check('served asset equals the asset in dist/index.html (the preview serves the new build)', !!asset && asset === distAsset, { served: asset, dist: distAsset });
check('build id was read from the served JS', buildId !== 'unknown', buildId);

async function launch(profile) {
  mkdirSync(profile, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: exe,
    userDataDir: profile,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'],
  });
  browserVersion = await browser.version();
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 924 });
  await page.evaluateOnNewDocument((key) => {
    let cb = null;
    window.__raf = 0; // number of requestAnimationFrame requests made by the page
    window.requestAnimationFrame = (f) => {
      cb = f;
      window.__raf++;
      return 1;
    };
    window.__frame = (now) => {
      const f = cb;
      cb = null;
      if (f) f(now);
      return !!f;
    };
    window.__frames = (n, start, step) => {
      let t = start;
      let called = 0;
      for (let i = 0; i < n; i++) {
        t += step;
        if (window.__frame(t)) called++;
      }
      return { called, now: t };
    };
    window.__writes = 0; // writes to the recording store key
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === key) window.__writes++;
      return orig.call(this, k, v);
    };
  }, STORE_KEY);
  return { browser, page };
}

let clock = 1000;
async function stepFrames(page, n) {
  const r = await page.evaluate((c, s, step) => window.__frames(c, s, step), n, clock, STEP_MS);
  clock = r.now;
  return r.called;
}

const readStore = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), STORE_KEY);
const rawStore = (page) => page.evaluate((k) => localStorage.getItem(k), STORE_KEY);
const statusText = (page) => page.$eval('#run-status', (e) => e.textContent).catch(() => null);
const focusInfo = (page) => page.evaluate(() => ({ id: document.activeElement?.id ?? '', tag: document.activeElement?.tagName ?? '', text: document.activeElement?.textContent ?? '' }));
const shape = (r) => ({
  runId: r.runId,
  runLabel: r.runLabel,
  origin: r.origin,
  buildId: r.buildId,
  presentationVersion: r.presentationVersion,
  roomRevision: r.roomRevision,
  ticks: r.ticks.length,
  events: r.events.map((e) => `${e.name}@${e.tick}#${e.seq}`),
});

async function axNodes(page) {
  const cdp = await page.createCDPSession();
  await cdp.send('Accessibility.enable');
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  await cdp.detach();
  return nodes
    .filter((n) => !n.ignored)
    .map((n) => ({ role: n.role?.value ?? '', name: n.name?.value ?? '', focused: !!n.properties?.some((p) => p.name === 'focused' && p.value?.value) }));
}

const visibleControls = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, input, select, a, textarea, [tabindex], canvas')]
      .filter((e) => e.getClientRects().length > 0 && !e.closest('[hidden]'))
      .map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}:${(e.textContent || '').trim().slice(0, 40)}`),
  );

async function runToEnd(page, maxFrames) {
  for (let i = 0; i < maxFrames; i++) {
    await stepFrames(page, 1);
    const t = await statusText(page);
    if (t && t.startsWith('Run ended')) return { ended: true, frames: i + 1, text: t };
  }
  return { ended: false, frames: maxFrames, text: await statusText(page) };
}

// =============== Scenario 1: idle before Begin run ===============
if (want('idle')) {
  const { browser, page } = await launch(profiles[0]);
  try {
    await page.goto(`${base}/?mode=playtest`, { waitUntil: 'load' });
    const panel = await page.evaluate(() => {
      const p = document.getElementById('playtest-start');
      const visible = !!p && p.getClientRects().length > 0 && !p.hidden;
      return {
        visible,
        heading: p?.querySelector('h2')?.textContent ?? null,
        goal: document.getElementById('playtest-goal')?.textContent ?? null,
        listItems: [...(p?.querySelectorAll('li') ?? [])].map((l) => l.textContent),
        paragraphs: [...(p?.querySelectorAll('p') ?? [])].map((x) => x.textContent),
        pageText: document.body.innerText,
      };
    });
    observed.startPanel = { heading: panel.heading, goal: panel.goal, listItems: panel.listItems, paragraphs: panel.paragraphs };
    check('S1: start panel is visible with the neutral goal sentence', panel.visible && panel.goal === 'Find the brass key and leave.', { visible: panel.visible, goal: panel.goal });
    check('S1: start panel lists the controls (move, pick up, end early)', JSON.stringify(panel.listItems) === JSON.stringify(['Arrow keys or WASD to move', 'E or Space to pick up', 'Q or Escape to end your run early']), panel.listItems);
    const privacy = panel.paragraphs.find((t) => /anonymously/.test(t)) ?? '';
    check('S1: start panel says recording is anonymous, kept on this device, and export is optional', /recorded anonymously/.test(privacy) && /kept on this device/.test(privacy) && /Exporting a recording is optional/.test(privacy), privacy);

    const ax = await axNodes(page);
    const axText = ax.map((n) => n.name).join(' | ');
    const spoilers = /\b(door|ghost|replay|haunt|import|compare)/i;
    check('S1: rendered page text has none of door, ghost, replay, haunt, import, compare', !spoilers.test(panel.pageText), { found: spoilers.exec(panel.pageText)?.[0] ?? null, pageText: panel.pageText });
    check('S1: accessibility tree text has none of door, ghost, replay, haunt, import, compare', !spoilers.test(axText), { found: spoilers.exec(axText)?.[0] ?? null, axText });
    const keyHits = [...panel.pageText.matchAll(/[^\n.]*\bkey\b[^\n.]*\./gi)].map((m) => m[0].trim());
    check('S1: the word "key" appears only in the goal sentence', keyHits.length === 1 && keyHits[0] === 'Find the brass key and leave.', keyHits);
    observed.keysWordInControls = 'the controls line "Arrow keys or WASD to move" contains the plural "keys"; it is not the word "key"';

    const focus = await focusInfo(page);
    check('S1: Begin run has focus on load', focus.id === 'playtest-begin' && focus.text === 'Begin run', focus);
    const visible = await visibleControls(page);
    check('S1: the only visible interactive control is Begin run (no canvas, End run, Haunt, viewer or import control)', visible.length === 1 && visible[0].startsWith('button#playtest-begin'), visible);
    const dom = await page.evaluate(() => ({
      canvasRects: document.getElementById('game').getClientRects().length,
      canvasHidden: document.getElementById('game').hidden,
      canvasPixelsDrawn: (() => {
        const c = document.getElementById('game');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) n++;
        return n;
      })(),
      objectiveVisible: document.getElementById('objective').getClientRects().length > 0,
      viewer: !!document.querySelector('#viewer'),
      fileInputs: document.querySelectorAll('input[type=file]').length,
      rafRequests: window.__raf,
      writes: window.__writes,
    }));
    observed.idleDom = dom;
    check('S1: canvas is not visible and nothing was drawn on it; the room objective line is hidden', dom.canvasRects === 0 && dom.canvasHidden && dom.canvasPixelsDrawn === 0 && !dom.objectiveVisible, dom);
    check('S1: no viewer and no file input in the DOM; the page has requested no animation frame', !dom.viewer && dom.fileInputs === 0 && dom.rafRequests === 0, dom);
    await page.screenshot({ path: join(outDir, 'start-panel.png') });

    // Idle: advance the stepper generously and wait in real time. Nothing may run.
    const t0 = Date.now();
    const called = await stepFrames(page, 300);
    await sleep(3000);
    const called2 = await stepFrames(page, 300);
    const waited = Date.now() - t0;
    const afterIdle = { storeRaw: await rawStore(page), writes: await page.evaluate(() => window.__writes), raf: await page.evaluate(() => window.__raf), callbacksRun: called + called2, virtualMs: Math.round(600 * STEP_MS), wallMs: waited, status: await statusText(page) };
    observed.afterIdle = afterIdle;
    check('S1: after 600 stepper frames (about 20 s virtual) and 3 s wall time, no frame callback ran and no animation frame was requested', afterIdle.callbacksRun === 0 && afterIdle.raf === 0, afterIdle);
    check(`S1: localStorage ${STORE_KEY} is absent or empty after the idle wait; no write was made`, (afterIdle.storeRaw === null || afterIdle.storeRaw === '[]') && afterIdle.writes === 0, afterIdle);

    // Game keys before Begin do nothing.
    for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'd', 'a', 'w', 's', 'e', 'q', 'Escape']) await page.keyboard.press(k);
    await page.keyboard.down('ArrowRight');
    await stepFrames(page, 60);
    await page.keyboard.up('ArrowRight');
    await sleep(500);
    const afterKeys = await page.evaluate(() => ({
      panelVisible: document.getElementById('playtest-start').getClientRects().length > 0,
      beginFocused: document.activeElement?.id === 'playtest-begin',
      canvasRects: document.getElementById('game').getClientRects().length,
      status: document.getElementById('run-status').textContent,
      raf: window.__raf,
      writes: window.__writes,
      storeRaw: localStorage.getItem('poltergeist.recordings.v1'),
    }));
    observed.afterKeys = afterKeys;
    check('S1: movement, E, Q and Escape before Begin change nothing (panel still shown, Begin focused, canvas hidden, no frame, no recording)', afterKeys.panelVisible && afterKeys.beginFocused && afterKeys.canvasRects === 0 && afterKeys.status === '' && afterKeys.raf === 0 && afterKeys.writes === 0 && (afterKeys.storeRaw === null || afterKeys.storeRaw === '[]'), afterKeys);
  } catch (err) {
    check('S1: completed without an error', false, String(err?.stack ?? err));
  }
  await safeClose(browser);
}

// =============== Scenarios 2 and 3: timeout, then reopen (one shared profile) ===============
if (want('timeout')) {
  const { browser, page } = await launch(profiles[1]);
  try {
    const dlDir = join(profiles[1], 'downloads');
    mkdirSync(dlDir, { recursive: true });
    const cdpBrowser = await browser.target().createCDPSession();
    await cdpBrowser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(dlDir), eventsEnabled: false });

    clock = 1000;
    await page.goto(`${base}/?mode=playtest`, { waitUntil: 'load' });
    check('S2: start panel is shown first and Begin run has focus', (await focusInfo(page)).id === 'playtest-begin', await focusInfo(page));
    await page.keyboard.press('Enter');
    const revealed = await page.evaluate(() => ({
      panelVisible: document.getElementById('playtest-start').getClientRects().length > 0,
      canvasVisible: document.getElementById('game').getClientRects().length > 0,
      objective: document.getElementById('objective').getClientRects().length > 0 ? document.getElementById('objective').textContent : null,
      focus: document.activeElement?.id,
      endRunVisible: [...document.querySelectorAll('#run-actions button')].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent),
      raf: window.__raf,
    }));
    observed.afterBegin = revealed;
    check('S2: Enter on Begin run reveals the room (canvas and objective visible, panel gone, End run shown, canvas focused)', !revealed.panelVisible && revealed.canvasVisible && revealed.objective === 'Find the brass key and leave.' && revealed.focus === 'game' && JSON.stringify(revealed.endRunVisible) === JSON.stringify(['End run']), revealed);

    // Count how many times the end text is written, from now until the end of scenario 2.
    await page.evaluate(() => {
      window.__endWrites = 0;
      const s = document.getElementById('run-status');
      new MutationObserver(() => {
        if (s.textContent.startsWith('Run ended')) window.__endWrites++;
      }).observe(s, { childList: true, characterData: true, subtree: true });
    });
    await stepFrames(page, 1); // first frame only sets the loop clock and runs no tick
    await stepFrames(page, 3590); // no keys at all
    const mid = { status: await statusText(page), writes: await page.evaluate(() => window.__writes), storeRaw: await rawStore(page) };
    check('S2: after 3,590 ticks with no keys the run is still running and nothing is saved', mid.status === '' && mid.writes === 0 && (mid.storeRaw === null || mid.storeRaw === '[]'), mid);
    const end = await runToEnd(page, 30);
    observed.timeoutEnd = { framesAfter3590: end.frames, totalTickFrames: 3590 + end.frames, text: end.text };
    check('S2: the run auto-finished at the 3,600th tick frame', end.ended && 3590 + end.frames === 3600, observed.timeoutEnd);
    check('S2: end text is exactly "Run ended at tick 3600. Time limit reached (2:00); the key was not collected. Your run is saved on this device."', end.text === TIMEOUT_TEXT, end.text);
    const ax = await axNodes(page);
    const axHit = ax.filter((n) => n.name.includes(TIMEOUT_TEXT));
    check('S2: the same end text is in the accessibility tree (CDP) inside a status region', axHit.length >= 1, axHit.map((n) => n.role));
    const statusRole = await page.$eval('#run-status', (e) => e.getAttribute('role'));
    check('S2: end text element has role=status', statusRole === 'status', statusRole);
    const focus = await focusInfo(page);
    const axFocused = ax.filter((n) => n.focused).map((n) => `${n.role}:${n.name}`);
    check('S2: focus is on the Haunt my run button (DOM and accessibility tree)', focus.id !== 'game' && focus.text === 'Haunt my run' && axFocused.some((s) => s === 'button:Haunt my run'), { focus, axFocused });

    const stored = await readStore(page);
    const rec = stored[0];
    observed.timeoutRecording = rec ? shape(rec) : null;
    check('S2: exactly one saved recording, written once', stored.length === 1 && (await page.evaluate(() => window.__writes)) === 1, { count: stored.length, writes: await page.evaluate(() => window.__writes) });
    check('S2: recording has 3,601 ticks (0 to 3600) numbered 0..3600 without gaps', !!rec && rec.ticks.length === 3601 && rec.ticks.every((t, i) => t.tick === i), rec ? { length: rec.ticks.length } : null);
    check('S2: events are room_entered@0#0, time_limit_reached@3600#0, run_ended@3600#1 (sequence numbers count within a tick; run_ended takes the next one)', !!rec && JSON.stringify(shape(rec).events) === JSON.stringify(['room_entered@0#0', 'time_limit_reached@3600#0', 'run_ended@3600#1']), rec ? shape(rec).events : null);
    check('S2: origin human, build id of this build, presentation version 2, room revision A, label Run 1', !!rec && rec.origin === 'human' && rec.buildId === buildId && rec.presentationVersion === 2 && rec.roomRevision === 'A' && rec.runLabel === 'Run 1', rec ? shape(rec) : null);
    const noSuccess = await page.evaluate(() => ({ exit: /Exit reached/i.test(document.documentElement.textContent), collected: /key was collected/i.test(document.documentElement.textContent) }));
    check('S2: no success wording anywhere in the page ("Exit reached"); recording has no exit_reached or key_collected', !noSuccess.exit && !noSuccess.collected && !!rec && !rec.events.some((e) => e.name === 'exit_reached' || e.name === 'key_collected'), noSuccess);

    const before = JSON.stringify(stored);
    await stepFrames(page, 100);
    await sleep(300);
    const after = await readStore(page);
    const more = { count: after.length, same: JSON.stringify(after) === before, writes: await page.evaluate(() => window.__writes), endTextWrites: await page.evaluate(() => window.__endWrites), status: await statusText(page) };
    observed.after100 = more;
    check('S2: after 100 more frames still exactly one recording, no new events, end text written once, no second save', more.count === 1 && more.same && more.writes === 1 && more.endTextWrites === 1 && more.status === TIMEOUT_TEXT, more);

    // ---------- Scenario 3: reopen via Haunt my run ----------
    await page.keyboard.press('Enter'); // Haunt my run has focus
    await page.waitForSelector('#viewer');
    const readViewer = () =>
      page.evaluate(() => {
        const sel = document.querySelector('#viewer-run');
        const shown = (e) => !!e && !e.hidden && !e.closest('[hidden]') && e.getClientRects().length > 0;
        return {
          selected: sel?.value ?? null,
          options: sel ? [...sel.options].map((o) => ({ value: o.value, text: o.textContent })) : [],
          meta: document.querySelector('#viewer-meta')?.textContent ?? null,
          ending: shown(document.querySelector('#viewer-ending')) ? document.querySelector('#viewer-ending').textContent : null,
          inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
          exportVisible: [...document.querySelectorAll('#viewer button')].some((b) => b.textContent === 'Export run as JSON' && b.getClientRects().length > 0),
          canvasHidden: document.getElementById('game').getClientRects().length === 0,
        };
      });
    const v1 = await readViewer();
    observed.viewerAfterTimeout = v1;
    check('S3: Haunt my run (Enter) opens the viewer on the timeout run and hides the game canvas', v1.canvasHidden && v1.selected === rec.runId, { selected: v1.selected, canvasHidden: v1.canvasHidden });
    check('S3: viewer shows "Ending: Time limit reached (2:00); the key was not collected"', v1.ending === 'Ending: Time limit reached (2:00); the key was not collected', v1.ending);
    check('S3: viewer shows origin text "unverified self-play" for Run 1', /^Run 1 \(origin: unverified self-play\)\./.test(v1.meta ?? ''), v1.meta);
    const saved = (v) => v.options.filter((o) => !o.value.startsWith('fixture-'));
    const fixtures = (v) => v.options.filter((o) => o.value.startsWith('fixture-'));
    check('S3: the run list has one saved run, Run 1 (origin: unverified self-play), plus the two bundled entries labeled scripted fixture', saved(v1).length === 1 && saved(v1)[0].text === 'Run 1 (origin: unverified self-play)' && fixtures(v1).length === 2 && fixtures(v1).every((o) => /\(origin: scripted fixture\)$/.test(o.text)), v1.options);
    await page.evaluate(() => document.querySelector('#viewer-ending').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: join(outDir, 'timeout-viewer.png') });

    // Reload at ?mode=playtest: start panel again, one saved run, Begin, early end.
    clock = 1000;
    await page.goto(`${base}/?mode=playtest`, { waitUntil: 'load' });
    const rl = await page.evaluate(() => ({ panel: document.getElementById('playtest-start').getClientRects().length > 0, canvas: document.getElementById('game').getClientRects().length, raf: window.__raf, writes: window.__writes, saved: JSON.parse(localStorage.getItem('poltergeist.recordings.v1') ?? '[]').length }));
    check('S3: after reload the start panel is shown again with no run started and the timeout run still saved', rl.panel && rl.canvas === 0 && rl.raf === 0 && rl.writes === 0 && rl.saved === 1, rl);
    await page.keyboard.press('Enter');
    await stepFrames(page, 1);
    await stepFrames(page, 12);
    await page.keyboard.press('Escape');
    const early = await runToEnd(page, 20);
    observed.earlyEnd = early;
    check('S3: Escape ends the second run early; end text "Ended early by the player" and saved', early.ended && /^Run ended at tick \d+\. Ended early by the player\. Your run is saved on this device\.$/.test(early.text ?? ''), early);
    const focus2 = await focusInfo(page);
    check('S3: focus is on Haunt my run after the early end', focus2.text === 'Haunt my run', focus2);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#viewer');
    const store2 = await readStore(page);
    observed.twoRecordings = store2.map(shape);
    check('S3: two saved recordings, Run 1 (timeout) and Run 2 (early), both origin human', store2.length === 2 && store2[0].runLabel === 'Run 1' && store2[1].runLabel === 'Run 2' && store2.every((r) => r.origin === 'human'), observed.twoRecordings);
    check('S3: Run 2 events are room_entered then run_ended, with no time_limit_reached', JSON.stringify(store2[1].events.map((e) => e.name)) === JSON.stringify(['room_entered', 'run_ended']), store2[1].events.map((e) => e.name));

    const v2 = await readViewer();
    observed.viewerAfterEarly = v2;
    check('S3: the run list shows both saved runs, Run 1 and Run 2, each with "unverified self-play", plus the two scripted fixtures', saved(v2).map((o) => o.text).sort().join('|') === 'Run 1 (origin: unverified self-play)|Run 2 (origin: unverified self-play)' && fixtures(v2).length === 2, v2.options);
    check('S3: the viewer opens on the run just ended (Run 2) and shows "Ending: Ended early by the player"', v2.selected === store2[1].runId && v2.ending === 'Ending: Ended early by the player', { selected: v2.selected, ending: v2.ending });
    await page.select('#viewer-run', store2[0].runId);
    const vT = await readViewer();
    await page.select('#viewer-run', store2[1].runId);
    const vE = await readViewer();
    observed.selectTimeout = { selected: vT.selected, ending: vT.ending, meta: vT.meta, inspector: vT.inspector };
    observed.selectEarly = { selected: vE.selected, ending: vE.ending, meta: vE.meta, inspector: vE.inspector };
    check('S3: selecting Run 1 in the list shows the timeout ending', vT.selected === store2[0].runId && vT.ending === 'Ending: Time limit reached (2:00); the key was not collected' && /^Run 1 /.test(vT.meta ?? ''), observed.selectTimeout);
    check('S3: selecting Run 2 in the list shows the early ending', vE.selected === store2[1].runId && vE.ending === 'Ending: Ended early by the player' && /^Run 2 /.test(vE.meta ?? ''), observed.selectEarly);
    const rowEnding = saved(v2).map((o) => /Time limit|Ended early|Exit reached/.test(o.text));
    const inspectorEnding = [...vT.inspector, ...vE.inspector].some((t) => /Time limit|Ended early|Exit reached/.test(t));
    observed.endingInRunListOrInspector = { runListEntriesCarryEnding: rowEnding, inspectorLinesCarryEnding: inspectorEnding };

    // Export the timeout run through the real control.
    await page.select('#viewer-run', store2[0].runId);
    const exportHandle = await page.evaluateHandle(() => [...document.querySelectorAll('#viewer button')].find((b) => b.textContent === 'Export run as JSON'));
    await exportHandle.asElement().click();
    let file = null;
    for (let i = 0; i < 50 && !file; i++) {
      await sleep(100);
      file = readdirSync(dlDir).find((f) => f.endsWith('.json')) ?? null;
    }
    const notice = await page.$eval('#viewer-notice', (e) => e.textContent);
    check('S3: the real Export control downloaded a .json file for the timeout run', !!file, { file, notice });
    if (file) {
      await sleep(200);
      const exp = JSON.parse(readFileSync(join(dlDir, file), 'utf8'));
      observed.export = { file, ...shape(exp) };
      check('S3: exported file has runId of Run 1, 3,601 ticks, events room_entered, time_limit_reached, run_ended, origin human, this build, presentation version 2', exp.runId === store2[0].runId && exp.ticks.length === 3601 && JSON.stringify(exp.events.map((e) => e.name)) === JSON.stringify(['room_entered', 'time_limit_reached', 'run_ended']) && exp.origin === 'human' && exp.buildId === buildId && exp.presentationVersion === 2, observed.export);
    }
  } catch (err) {
    check('S2/S3: completed without an error', false, String(err?.stack ?? err));
  }
  await safeClose(browser);
}

// =============== Scenario 4: exit with the key ===============
if (want('exit')) {
  const { browser, page } = await launch(profiles[2]);
  try {
    clock = 1000;
    await page.goto(`${base}/?mode=playtest`, { waitUntil: 'load' });
    await page.keyboard.press('Enter');
    await stepFrames(page, 1);
    const hold = async (key, n) => {
      await page.keyboard.down(key);
      await stepFrames(page, n);
      await page.keyboard.up(key);
    };
    await hold('ArrowRight', 90);
    await hold('ArrowLeft', 24);
    await hold('ArrowUp', 6);
    await page.keyboard.down('e');
    await stepFrames(page, 1);
    await page.keyboard.up('e');
    await hold('ArrowDown', 1);
    await page.keyboard.down('ArrowRight');
    const end = await runToEnd(page, 400);
    await page.keyboard.up('ArrowRight');
    const stored = await readStore(page);
    const rec = stored[0];
    observed.exit = { text: end.text, recording: rec ? shape(rec) : null };
    check('S4: walking to the key and the exit ends the run with "Exit reached with the key" and no time-limit wording', end.ended && /^Run ended at tick \d+\. Exit reached with the key\. Your run is saved on this device\.$/.test(end.text ?? '') && !/Time limit/.test(end.text ?? ''), end.text);
    check('S4: recording has key_collected and exit_reached (as before; no run_ended on an exit) and no time_limit_reached; origin human', !!rec && stored.length === 1 && ['key_collected', 'exit_reached'].every((n) => rec.events.some((e) => e.name === n)) && !rec.events.some((e) => e.name === 'time_limit_reached') && rec.origin === 'human', observed.exit.recording);
  } catch (err) {
    check('S4: completed without an error', false, String(err?.stack ?? err));
  }
  await safeClose(browser);
}

// =============== Routes: ordinary foyer and reviewer still auto-start with no limit ===============
for (const [idx, route] of [[3, '?case=foyer'], [4, '?mode=reviewer']]) {
  if (!want('routes')) continue;
  const isReviewer = route === '?mode=reviewer';
  const tag = isReviewer ? 'reviewer route' : 'ordinary foyer';
  const { browser, page } = await launch(profiles[idx]);
  try {
    clock = 1000;
    await page.goto(`${base}/${route}`, { waitUntil: 'load' });
    const s = await page.evaluate(() => ({
      startPanel: !!document.getElementById('playtest-start'),
      canvasVisible: document.getElementById('game').getClientRects().length > 0,
      objective: document.getElementById('objective').getClientRects().length > 0,
      raf: window.__raf,
      banner: document.getElementById('reviewer-mode')?.textContent ?? null,
      endRun: [...document.querySelectorAll('#run-actions button')].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent),
    }));
    observed[tag] = s;
    check(`Route (${tag}): loads with no start panel, the room visible and a run already started (animation frame requested, End run shown)`, !s.startPanel && s.canvasVisible && s.objective && s.raf >= 1 && JSON.stringify(s.endRun) === JSON.stringify(['End run']) && (isReviewer ? s.banner === 'Reviewer mode: runs are tagged developer' : s.banner === null), s);
    await stepFrames(page, 1);
    await stepFrames(page, 3700); // past 3,600 ticks
    const still = await statusText(page);
    check(`Route (${tag}): still running after 3,700 ticks (no time limit)`, still === '', still);
    await page.keyboard.press('Escape');
    const end = await runToEnd(page, 20);
    const stored = await readStore(page);
    observed[tag].end = end.text;
    observed[tag].recording = stored[0] ? shape(stored[0]) : null;
    observed[tag].recording && (observed[tag].recording.events = observed[tag].recording.events);
    check(`Route (${tag}): Escape ends it with the unchanged end text (no ending wording), origin ${isReviewer ? 'developer' : 'human'}, no time_limit_reached`, end.ended && /^Run ended at tick \d+\. Your run is saved on this device\.$/.test(end.text ?? '') && stored.length === 1 && stored[0].origin === (isReviewer ? 'developer' : 'human') && !stored[0].events.some((e) => e.name === 'time_limit_reached') && stored[0].ticks.length > 3601, { text: end.text, saved: stored.length, ticks: stored[0]?.ticks.length, origin: stored[0]?.origin, events: stored.flatMap((r) => r.events.map((e) => e.name)) });
  } catch (err) {
    check(`Route (${tag}): completed without an error`, false, String(err?.stack ?? err));
  }
  await safeClose(browser);
}
cleanProfiles();

const failed = steps.filter((s) => !s.pass).length;
const result = {
  kind: 'scripted developer observation, not a human playtest',
  route: `${base}/?mode=playtest`,
  buildId,
  asset,
  distAsset,
  browser: browserVersion,
  profiles: 'fresh isolated profiles under evidence/.profile-* (idle; timeout and reopen share one because the reopen needs the saved run; exit; ordinary foyer archive; reviewer route), all deleted after the run',
  controlledClock: `requestAnimationFrame replaced by a manual stepper (${STEP_MS} ms virtual time per frame, one 30 Hz tick per frame); game loop and DOM unchanged; keys are real CDP key events; the idle scenario also waits 3 s of wall time`,
  notChecked: 'no screen reader; headless Chrome only; no human playtest; real-time frame pacing; the exported file was read by field but not re-imported',
  passed: steps.length - failed,
  failed,
  total: steps.length,
  files: ['start-panel.png', 'timeout-viewer.png'],
  observed,
  steps,
};
writeFileSync(join(outDir, resultName), JSON.stringify({ complete: true, scenario: only ?? 'all', ...result }, null, 1) + '\n');
if (!only)
writeFileSync(
  join(outDir, 'REPRODUCE.md'),
  `# Reproduce (scripted developer observation, not a human playtest)

1. \`npm run build\`, then \`npx vite preview --host 127.0.0.1 --port 4173 --strictPort\`.
2. Set \`POLTERGEIST_BROWSER\` to a Chrome or Edge executable (and optionally \`POLTERGEIST_URL\`).
3. \`npm run evidence:playtest\`.

Route under test: \`http://127.0.0.1:4173/?mode=playtest\`. Build identifier and asset are read from the served JS
and written to \`result.json\` (this run: ${buildId}, ${asset}).

The driver steps the game loop one frame (one 30 Hz tick) at a time with a manual requestAnimationFrame and sends real
key events. Each scenario uses a fresh profile under \`evidence/.profile-*\` (removed afterwards).

1. Idle: opens the route, reads the start panel, checks for spoiler words, focus, hidden canvas and the absence of any
   other control, advances 600 stepper frames and waits 3 s, presses movement, E, Q and Escape, and confirms no frame
   was requested, nothing was drawn and nothing was saved.
2. Timeout: Enter on Begin run, no keys, 3,600 ticks. Checks the end text in the DOM and the accessibility tree
   (CDP), focus on Haunt my run, the one saved recording (3,601 ticks, events with ticks and sequence numbers, origin,
   build, presentation version), and that 100 more frames change nothing.
3. Reopen: Enter on Haunt my run, the Ending line, origin text and run list; reload; Begin; Escape (early end); Haunt my
   run; both runs selected from the list with their endings; Export for the timeout run and field check of the file.
4. Exit: walks to the key and the exit and checks "Exit reached with the key".
5. Routes: \`/\` and \`/?mode=reviewer\` auto-start, are still running after 3,700 ticks and end with the old text.

\`result.json\` lists each step with pass or fail and the observed values. Not checked: a screen reader, any browser
other than the one named in \`result.json\`, real-time frame pacing, a human playtest.
`,
);
console.log(JSON.stringify({ buildId, asset, browser: browserVersion, passed: result.passed, failed, total: result.total }, null, 1));
process.exit(failed ? 1 : 0);
