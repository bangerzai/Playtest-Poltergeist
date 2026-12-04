// Plays a capture's recorded inputs into another build of the game in headless Chrome, records that build
// with the same recorder, and reports how closely the replay followed the original.
// Usage: node tools/poltergeist-recorder/replay.mjs --capture <file> --url <page> --out <file>
//          [--build <label>] [--inject] [--canvas <selector>] [--settle <ms>]
// A page exposes its recorder as window.poltergeist. --inject creates one on the canvas for a game that has none.
// CHROME_PATH overrides the Chrome location. Exit 0 after a comparison whatever the verdict; 1 for a failed run; 2 for usage.
import { registerHooks } from 'node:module';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay, setImmediate as yieldTurn } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// The app's capture reader imports its siblings without an extension, as the bundler allows.
// Node strips the types from .ts files itself; this hook only supplies the extension, and only under src/capture/.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes('/src/capture/')) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
});

const here = dirname(fileURLToPath(import.meta.url));
const USAGE = `Usage: node tools/poltergeist-recorder/replay.mjs --capture <file> --url <page of the other build> --out <file>
         [--build <label>] [--inject] [--canvas <selector>] [--settle <ms>]
  --capture  the original capture (.poltergeist.json or .poltergeist.zip)
  --url      the page of the build to replay into; it exposes its recorder as window.poltergeist
  --out      where to write the replay capture (.json for a frames recorder, .zip for a video recorder)
  --build    build label for an injected recorder
  --inject   load poltergeist-recorder.js into a page that has no recorder of its own
  --canvas   CSS selector of the game canvas (default: the first canvas)
  --settle   milliseconds to wait after the last input (default: the original's remaining length)`;

const PLAYER_NOTE = 'a recorded capture; the player is not recorded in the file';
const REPLAY_NOTE = 'a scripted replay of the original\'s inputs in headless Chrome, not the original play';
const INJECTED_NOTE = 'The replay was recorded by a recorder injected by the replay command; it reports no marks or tracked things of its own.';
/** The page's own clock must reach this before recording starts. */
const PAGE_SETTLE_MS = 2000;

class Failure extends Error {
  constructor(code, reason) { super(reason); this.code = code; }
}
const usageError = problem => new Failure(2, problem);

function parseArgs(argv) {
  const valued = new Set(['capture', 'url', 'out', 'build', 'canvas', 'settle']);
  const args = { inject: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw usageError(`Unexpected argument ${JSON.stringify(arg)}.`);
    const eq = arg.indexOf('=');
    const name = arg.slice(2, eq < 0 ? undefined : eq);
    if (name === 'inject') {
      if (eq >= 0) throw usageError('--inject takes no value.');
      args.inject = true;
      continue;
    }
    if (!valued.has(name)) throw usageError(`Unknown option ${JSON.stringify(arg)}.`);
    let value;
    if (eq >= 0) value = arg.slice(eq + 1);
    else {
      value = argv[++i];
      if (value === undefined || value.startsWith('--')) throw usageError(`--${name} needs a value.`);
    }
    if (name in args) throw usageError(`--${name} is given twice.`);
    args[name] = value;
  }
  for (const name of ['capture', 'url', 'out']) if (!args[name]) throw usageError(`--${name} is required.`);
  if (args.settle !== undefined) {
    const settle = args.settle.trim() === '' ? NaN : Number(args.settle);
    if (!Number.isFinite(settle) || settle < 0) throw usageError(`--settle must be a non-negative number of milliseconds, got ${JSON.stringify(args.settle)}.`);
    args.settleMs = settle;
  }
  if (resolve(args.out) === resolve(args.capture)) throw usageError('--out must not be the original capture.');
  return args;
}

const median = values => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
};
const round1 = n => (n === null ? null : Math.round(n * 10) / 10);

async function readCapture(readCaptureFile, path) {
  let bytes;
  try { bytes = await readFile(path); } catch (err) { throw new Failure(1, `${err.message} (${path})`); }
  const result = await readCaptureFile(new Blob([bytes]));
  if (!result.ok) throw new Failure(1, `${result.message} (${path})`);
  return result.capture;
}

async function moveFile(from, to) {
  await mkdir(dirname(resolve(to)), { recursive: true });
  try { await rename(from, to); } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    await copyFile(from, to);
    await unlink(from);
  }
}

// Each difference carries where it came from: the original's file and build, the replayed page and build,
// the replay's start time, and the mark ref or input time where it occurred.
function differences(comparison, source) {
  const list = [];
  for (const d of comparison.marks.shared)
    list.push({ part: 'mark', ref: d.ref, originalT: d.originalT, replayT: d.replayT, deltaMs: d.deltaMs, ...source });
  for (const r of comparison.marks.onlyReplay)
    list.push({ part: 'mark', ref: { label: r.label, occurrence: r.occurrence }, originalT: null, replayT: r.t, deltaMs: null, onlyIn: 'replay', ...source });
  for (const d of comparison.tracks.diffs) {
    if (!d.largest) continue;
    list.push({ part: 'track', name: d.name, space: d.space, ref: d.largest.ref, worldDistance: d.largest.worldDistance,
      unit: d.unit, viewShare: d.largest.viewShare, judged: d.judged, ...(d.excludedReason && { excludedReason: d.excludedReason }), ...source });
  }
  const i = comparison.inputs;
  if (i.largestTimeDeltaAt) list.push({ part: 'input time', inputT: i.largestTimeDeltaAt.t, input: i.largestTimeDeltaAt, deltaMs: i.largestTimeDeltaMs, ...source });
  if (i.largestPointerViewShareAt) list.push({ part: 'input pointer', inputT: i.largestPointerViewShareAt.t, input: i.largestPointerViewShareAt, viewShare: i.largestPointerViewShare, ...source });
  for (const u of i.unmatchedOriginal) list.push({ part: 'input unmatched', inputT: u.t, input: u, ...source });
  for (const e of i.extraReplay) list.push({ part: 'input extra', inputT: e.t, input: e, inReplay: true, ...source });
  return list;
}

async function waitForDownload(folder, expected, deadline) {
  while (Date.now() < deadline) {
    const names = await readdir(folder);
    const name = expected && names.includes(expected) ? expected
      : !expected ? names.find(n => !n.endsWith('.crdownload') && !n.endsWith('.tmp')) : undefined;
    if (name) {
      const { size } = await stat(join(folder, name));
      if (size) return { path: join(folder, name), name, size };
    }
    await delay(200);
  }
  throw new Failure(1, 'No capture file arrived within 120 seconds of save().');
}

async function run(args) {
  const { readCaptureFile } = await import('../../src/capture/readFile.ts');
  const { buildReplayPlan } = await import('./replay-plan.mjs');
  const { compareReplay, formatComparisonTable } = await import('./replay-compare.mjs');

  const original = await readCapture(readCaptureFile, args.capture);
  let plan;
  try { plan = buildReplayPlan(original, args.settleMs); } catch (err) {
    if (err instanceof RangeError) throw usageError(err.message);
    throw err;
  }
  const aspect = original.size.width / original.size.height;
  if (!Number.isFinite(aspect) || aspect <= 0) throw new Failure(1, `The original's canvas size ${original.size.width} × ${original.size.height} has no usable aspect ratio (${args.capture}).`);

  const { default: puppeteer } = await import('puppeteer-core');
  let browser, folder;
  try {
    folder = await mkdtemp(join(tmpdir(), 'poltergeist-replay-'));
    browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true, args: ['--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    let width = 1280, height = Math.round(width / aspect);
    if (height > 1600) { height = 1000; width = Math.round(height * aspect); }
    await page.setViewport({ width, height });

    let response;
    try { response = await page.goto(args.url, { waitUntil: 'load', timeout: 60000 }); } catch (err) {
      throw new Failure(1, `The page did not load: ${err.message} (${args.url})`);
    }
    if (response && !response.ok()) throw new Failure(1, `The page did not load: HTTP ${response.status()} (${args.url})`);

    const canvasSelector = args.canvas ?? 'canvas';
    try { await page.waitForSelector(canvasSelector, { timeout: 30000 }); } catch {
      throw new Failure(1, `No element matches --canvas ${JSON.stringify(canvasSelector)} on ${args.url}.`);
    }

    if (args.inject) {
      if (await page.evaluate(() => window.poltergeist !== undefined)) {
        throw new Failure(1, `The page already has its own recorder as window.poltergeist; run without --inject (${args.url}).`);
      }
      const source = await readFile(join(here, 'poltergeist-recorder.js'), 'utf8');
      await page.addScriptTag({ type: 'module', content: source + '\nwindow.__poltergeistCreateRecorder = createRecorder;\n' });
      await page.waitForFunction(() => typeof window.__poltergeistCreateRecorder === 'function', { timeout: 30000 });
      const made = await page.evaluate((selector, options) => {
        const canvas = document.querySelector(selector);
        if (!(canvas instanceof HTMLCanvasElement)) return `--canvas ${JSON.stringify(selector)} is not a canvas element.`;
        try { window.poltergeist = window.__poltergeistCreateRecorder(canvas, { ...options, keyTarget: window }); } catch (err) { return err.message; }
        return null;
      }, canvasSelector, { game: original.game, build: args.build ?? 'replay' });
      if (made) throw new Failure(1, `I could not create the injected recorder: ${made}`);
    } else {
      try {
        await page.waitForFunction(() => window.poltergeist && typeof window.poltergeist.start === 'function', { timeout: 30000 });
      } catch {
        throw new Failure(1, `No recorder appeared as window.poltergeist within 30 seconds on ${args.url}. `
          + 'A page exposes the recorder it creates with `window.poltergeist = recorder;`. For a game with no recorder, run again with --inject.');
      }
    }

    const mode = await page.evaluate(() => window.poltergeist.mode);
    const expectedExt = mode === 'video' ? '.zip' : '.json';
    if (extname(args.out).toLowerCase() !== expectedExt) {
      throw new Failure(2, `The page's recorder writes ${mode === 'video' ? 'version 2 video (.zip)' : 'version 1 frames (.json)'}; give --out a ${expectedExt} name (got ${args.out}).`);
    }

    const box = await page.evaluate(selector => {
      const canvas = document.querySelector(selector);
      canvas.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      canvas.focus?.({ preventScroll: true });
      const r = canvas.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    }, canvasSelector);
    const boxAspect = box.width / box.height;
    if (!(Math.abs(boxAspect / aspect - 1) <= 0.01)) {
      throw new Failure(1, `The canvas shape does not match: the original is ${original.size.width} × ${original.size.height}, `
        + `the page's canvas is ${round1(box.width)} × ${round1(box.height)} on screen (more than 1% apart in aspect ratio).`);
    }

    // Let the page settle before recording, as a person would before pressing Start: a game can still be
    // finishing its first frames when its recorder appears (the Ledge Hop demo can drop through its first
    // platform on a load-time frame and reset about a second later).
    const pageAgeAtStartMs = await page.evaluate(async settle => {
      if (performance.now() < settle) await new Promise(done => setTimeout(done, settle - performance.now()));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      return Math.round(performance.now());
    }, PAGE_SETTLE_MS);

    // Page clock against Node's clock: the round trip with the smallest delay wins.
    const nodeNow = () => performance.now();
    let offset = 0, best = Infinity;
    for (let i = 0; i < 5; i++) {
      const t0 = nodeNow();
      const pageNow = await page.evaluate(() => performance.now());
      const t1 = nodeNow();
      if (t1 - t0 < best) { best = t1 - t0; offset = pageNow - (t0 + t1) / 2; }
    }
    const pageOrigin = await page.evaluate(() => {
      window.poltergeist.start();
      return { t: performance.now(), recording: window.poltergeist.recording, error: window.poltergeist.error };
    });
    if (!pageOrigin.recording) throw new Failure(1, `The recorder did not start: ${pageOrigin.error ?? 'no reason given'}.`);
    const origin = pageOrigin.t - offset;   // the recording's start on Node's clock

    const cdp = await page.createCDPSession();
    const lateness = [];
    const notPerformed = [];
    let buttonDown = false;
    const pointAt = action => ({ x: box.x + action.x * box.width, y: box.y + action.y * box.height });
    async function key(action) {
      try {
        if (action.kind === 'keydown') await page.keyboard.down(action.key);
        else await page.keyboard.up(action.key);
      } catch (err) {
        if (!/Unknown key/i.test(err.message)) throw err;
        // A key outside puppeteer's US layout: send it by name.
        const down = action.kind === 'keydown';
        await cdp.send('Input.dispatchKeyEvent', {
          type: down ? 'keyDown' : 'keyUp', key: action.key, ...(down && [...action.key].length === 1 && { text: action.key }),
        });
      }
    }
    async function perform(action) {
      if (action.kind === 'keydown' || action.kind === 'keyup') { await key(action); return true; }
      const { x, y } = pointAt(action);
      if (action.kind === 'pointerdown') {
        if (buttonDown) return false;
        await page.mouse.move(x, y);
        await page.mouse.down();
        buttonDown = true;
      } else if (action.kind === 'pointerup') {
        if (!buttonDown) return false;
        await page.mouse.move(x, y);
        await page.mouse.up();
        buttonDown = false;
      } else await page.mouse.move(x, y);
      return true;
    }
    for (const action of plan.actions) {
      const due = origin + action.t;
      while (due - nodeNow() > 4) await delay(Math.max(1, due - nodeNow() - 4));
      while (nodeNow() < due) await yieldTurn();
      if (!await perform(action)) {
        notPerformed.push({ t: action.t, kind: action.kind, reason: action.kind === 'pointerdown' ? 'pointer button already down' : 'pointer button not down' });
        continue;
      }
      lateness.push(nodeNow() - due);
    }
    // Hold to the end time when the plan has no release action.
    const end = origin + plan.endTime;
    if (end > nodeNow()) await delay(end - nodeNow());

    const stopped = await page.evaluate(async () => {
      await window.poltergeist.stop();
      return { error: window.poltergeist.error };
    });
    if (stopped.error) throw new Failure(1, `The recorder reported an error: ${stopped.error}`);

    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    const deadline = Date.now() + 120000;
    let saved;
    // The timeout is abortable so a finished save() does not leave a 120-second timer holding Node open.
    const saveTimeout = new AbortController();
    try {
      saved = await Promise.race([
        page.evaluate(async () => {
          const name = await window.poltergeist.save();
          return { name: typeof name === 'string' ? name : null, error: window.poltergeist.error };
        }),
        delay(120000, undefined, { signal: saveTimeout.signal })
          .then(() => { throw new Error('save() did not finish within 120 seconds'); }),
      ]);
    } catch (err) { throw new Failure(1, `The recorder could not save: ${err.message}`); }
    finally { saveTimeout.abort(); }
    if (saved.error) throw new Failure(1, `The recorder reported an error: ${saved.error}`);
    const download = await waitForDownload(folder, saved.name, deadline);
    if (extname(download.name).toLowerCase() !== expectedExt) {
      throw new Failure(2, `The recorder saved ${download.name}, expected a ${expectedExt} file for --out ${args.out}.`);
    }
    await moveFile(download.path, args.out);
    await cdp.detach();

    const replay = await readCapture(readCaptureFile, args.out);
    const comparison = compareReplay(original, replay, { injected: args.inject, originalFile: args.capture, page: args.url });
    const source = {
      original: { file: args.capture, build: original.build },
      replay: { page: args.url, build: replay.build, startedAt: replay.startedAt },
    };
    const lateMs = { actions: lateness.length, largestMs: round1(lateness.length ? Math.max(...lateness) : null), medianMs: round1(median(lateness)) };
    const record = {
      ok: true,
      verdict: comparison.verdict,
      line: comparison.line,
      original: { file: args.capture, game: original.game, build: original.build, startedAt: original.startedAt, label: PLAYER_NOTE },
      replay: {
        file: args.out, page: args.url, game: replay.game, build: replay.build, startedAt: replay.startedAt,
        label: REPLAY_NOTE, injected: args.inject, pageAgeAtStartMs, ...(args.build !== undefined && { buildLabel: args.build }),
      },
      ...(args.inject && { injectedNote: INJECTED_NOTE }),
      lateness: lateMs,
      plan: {
        actions: plan.actions.filter(a => !a.release).length, releases: plan.actions.filter(a => a.release).length,
        lastInputTime: plan.lastInputTime, endTime: plan.endTime, settleMs: plan.endTime - plan.lastInputTime, skipped: plan.skipped,
      },
      notPerformed,
      pageErrors,
      differences: differences(comparison, source),
      comparison,
    };
    console.log(JSON.stringify(record));
    const extra = [
      '',
      `Delivery: ${lateMs.actions} of ${plan.actions.length} planned actions performed; lateness largest ${lateMs.largestMs ?? '-'} ms, median ${lateMs.medianMs ?? '-'} ms.`
        + (notPerformed.length ? ` ${notPerformed.length} not performed.` : '')
        + (plan.skipped.length ? ` ${plan.skipped.length} of ${original.inputs.length} original inputs left out of the plan.` : ''),
      `Replay capture: ${args.out} (${basename(download.name)}, ${download.size} bytes).`,
    ];
    if (args.inject) extra.push(INJECTED_NOTE);
    if (pageErrors.length) extra.push(`Page errors during the replay: ${pageErrors.join('; ')}`);
    console.log(formatComparisonTable(comparison) + '\n' + extra.join('\n'));
  } finally {
    await browser?.close().catch(() => {});
    if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}

try {
  await run(parseArgs(process.argv.slice(2)));
  process.exitCode = 0;
} catch (err) {
  const failure = err instanceof Failure ? err : new Failure(1, err?.message ?? String(err));
  if (failure.code === 2) console.error(USAGE + '\n\nProblem: ' + failure.message);
  else console.error(failure.message);
  console.log(JSON.stringify({ ok: false, reason: failure.message }));
  process.exitCode = failure.code;
}
