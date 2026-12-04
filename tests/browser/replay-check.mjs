// node tests/browser/replay-check.mjs [--out <folder>]
// Replays webgl-a's inputs into the served demo page at build b with tools/poltergeist-recorder/replay.mjs, opens the
// original as build A and the scripted replay as build B in the capture screen, selects 'takeoff', and checks that both
// pictures reach an exact frame at each capture's own 'takeoff'. Expects a build already served at POLTERGEIST_URL.
// Without --out, the replay capture and the screenshot go to a new temporary folder, which is kept and printed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

// The app's capture reader imports its siblings without an extension; supply it, only under src/capture/.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.includes('/src/capture/')) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const { readCaptureFile } = await import('../../src/capture/readFile.ts');
const { frameIndexAt } = await import('../../src/capture/timeline.ts');

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const option = process.argv.indexOf('--out');
const REPLAY_TIMEOUT_MS = 300000;
const result = {
  ok: false, verdict: null, line: null,
  original: { file: 'public/captures/webgl-a.poltergeist.zip', label: 'scripted fixture recorded by record-sample.mjs --webgl in headless Chrome' },
  replay: { page: null, file: null, label: 'scripted replay of the original\'s inputs in headless Chrome, not the original play' },
  takeoff: null, screenshot: null, failures: [],
};
const failures = result.failures;
let browser;

async function readCapture(path) {
  const read = await readCaptureFile(new Blob([await readFile(path)]));
  if (!read.ok) throw new Error(`${read.message} (${path})`);
  return read.capture;
}

/** Runs the replay command and returns its JSON line. */
function runReplay(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, 'tools/poltergeist-recorder/replay.mjs'), ...args],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`The replay command (pid ${child.pid}) did not finish within ${REPLAY_TIMEOUT_MS / 1000} seconds.`));
    }, REPLAY_TIMEOUT_MS);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      const line = stdout.split(/\r?\n/).find(l => l.startsWith('{'));
      let record = null;
      try { record = line ? JSON.parse(line) : null; } catch { /* reported below */ }
      if (code !== 0 || !record?.ok) {
        reject(new Error(`The replay command exited with code ${code}: ${record?.reason ?? (stderr.trim() || 'no JSON line')}`));
      } else resolve(record);
    });
  });
}

try {
  const folder = option >= 0 && process.argv[option + 1] ? process.argv[option + 1] : await mkdtemp(join(tmpdir(), 'poltergeist-replay-check-'));
  await mkdir(folder, { recursive: true });
  const originalPath = join(root, result.original.file);
  const replayPath = join(folder, 'replay-a-into-b.poltergeist.zip');
  result.replay.page = new URL('recorder-demo/webgl.html?build=b', base).href;
  result.replay.file = replayPath;

  const record = await runReplay(['--capture', originalPath, '--url', result.replay.page, '--out', replayPath]);
  result.verdict = record.verdict;
  result.line = record.line;

  const captures = [await readCapture(originalPath), await readCapture(replayPath)];
  const takeoffs = captures.map(c => c.marks.find(m => m.label === 'takeoff'));
  assert(takeoffs[0], 'The original has no takeoff mark.');
  assert(takeoffs[1], 'The replay has no takeoff mark, so build B has no takeoff frame to reach.');
  const expected = captures.map((c, i) => frameIndexAt(c, takeoffs[i].t));

  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  page.on('pageerror', err => failures.push('Page error: ' + err.message));
  // Tall enough to hold the whole screen: a full-page screenshot does not repaint a paused video's current frame.
  await page.setViewport({ width: 1280, height: 1800 });
  await page.goto(new URL('?mode=judge&replay=capture', base).href);
  const fileA = await page.waitForSelector('#capture-file-a');
  await fileA.uploadFile(originalPath);
  await page.waitForSelector('.capture-build[data-build="a"] figure[data-requested]', { timeout: 30000 });
  await page.waitForSelector('#capture-file-b:not([disabled])');
  const fileB = await page.$('#capture-file-b');
  await fileB.uploadFile(replayPath);
  try {
    await page.waitForSelector('.capture-build[data-build="b"]:not([hidden]) figure[data-requested]', { timeout: 30000 });
  } catch {
    throw new Error('Build B did not open: ' + await page.$eval('#capture-status', el => el.textContent));
  }

  const clicked = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('.capture-mark')).find(el => el.textContent === 'takeoff');
    button?.click();
    return Boolean(button);
  });
  assert(clicked, 'No takeoff mark button on the capture screen.');
  const wanted = expected.map(String);
  try {
    await page.waitForFunction(want => ['a', 'b'].every((slot, i) =>
      document.querySelector(`.capture-build[data-build="${slot}"] figure`)?.dataset.requested === want[i]), { timeout: 15000 }, wanted);
  } catch { failures.push('Timed out waiting for both figures to request their takeoff frames.'); }
  const reached = await page.evaluate(() => ['a', 'b'].map(slot => {
    const fig = document.querySelector(`.capture-build[data-build="${slot}"] figure`);
    return { build: slot, requested: fig?.dataset.requested ?? null, frame: fig?.dataset.frame ?? null, exact: fig?.dataset.exact ?? null,
      position: fig?.querySelector('.replay-view-state')?.textContent ?? null };
  }));
  result.takeoff = reached.map((r, i) => ({
    build: r.build.toUpperCase(), capture: i ? 'replay' : 'original', markT: takeoffs[i].t, expectedFrame: expected[i],
    requested: r.requested === null ? null : Number(r.requested), frame: r.frame === null ? null : Number(r.frame),
    exact: r.exact === 'true', position: r.position,
  }));
  for (const r of result.takeoff) {
    if (r.requested !== r.expectedFrame) failures.push(`Build ${r.build} requested frame ${r.requested}, expected its takeoff frame ${r.expectedFrame}.`);
    if (r.frame !== r.requested || !r.exact) failures.push(`Build ${r.build} reached frame ${r.frame} for requested ${r.requested}, exact=${r.exact}.`);
  }

  result.screenshot = join(folder, 'replay-check-takeoff.png');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: result.screenshot });
} catch (err) {
  failures.push(err.message);
} finally {
  if (browser) await browser.close().catch(err => failures.push(err.message));
  result.ok = failures.length === 0;
  console.log(JSON.stringify(result));
  if (failures.length) process.exitCode = 1;
}
