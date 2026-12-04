// Records the sample pair (public/captures/demo-a and demo-b) by playing the demo game in headless Chrome.
// The same scripted inputs run on both builds: walk right, jump near the ledge's edge, land, stop.
// Add --webgl for public/captures/webgl-{a,b}.poltergeist.zip.
// Add --set for the sample set public/captures/set/ledge-hop-{a,b}-{1,2,3}.poltergeist.zip (WebGL, video):
// three plays on each build, jumping after 1150 ms and 1100 ms of walking (both land) and after 800 ms (falls short).
// Usage: node tools/poltergeist-recorder/record-sample.mjs   (CHROME_PATH overrides the Chrome location)
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { downloadCapture } from './download.mjs';

const set = process.argv.includes('--set');
const webgl = set || process.argv.includes('--webgl');
const root = resolve('public');
const out = set ? join(root, 'captures', 'set') : join(root, 'captures');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

// The scripted plays of --set, the same on each build. Walking at 120 px/s from x = 40, the ledge ends at x = 200
// and the landing starts at x = 290: a jump after about 1050 to 1330 ms lands, one after about 600 to 1000 ms falls short.
const SET_PLAYS = [
  { jumpAfter: 1150, outcome: 'landed' },
  { jumpAfter: 1100, outcome: 'landed' },
  { jumpAfter: 800, outcome: 'fell' },
];

// A static server over public/ only, on a free local port.
const server = createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${server.address().port}/recorder-demo/${webgl ? 'webgl' : 'index'}.html`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--enable-unsafe-swiftshader'],
});
let folder;
const wait = ms => new Promise(done => setTimeout(done, ms));

/** One scripted play on a fresh page of `build`: walk right, jump after `jumpAfter` ms, keep walking, stop. */
async function play(build, { startAfter = 400, jumpAfter = 1150, holdAfter = 1300, stopAfter = 900 } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 900, height: 800 });
  await page.goto(`${base}?build=${build}`);
  await page.waitForFunction(() => window.ledgeHop);
  await page.click('#start');
  if (webgl) {
    await page.waitForFunction(() => window.ledgeHop.recorder.capture().frames.length >= 2);
    if (await page.evaluate(() => window.ledgeHop.recorder.mode !== 'video')) throw new Error('Expected a video encoder.');
  }
  await wait(startAfter);
  await page.keyboard.down('ArrowRight');
  await wait(jumpAfter);
  await page.keyboard.press('Space');
  await wait(holdAfter);
  await page.keyboard.up('ArrowRight');
  await wait(stopAfter);
  await page.click('#stop');
  await page.waitForSelector('#save:enabled');
  const capture = await page.evaluate(() => {
    if (window.ledgeHop.recorder.error) throw new Error(window.ledgeHop.recorder.error);
    return window.ledgeHop.recorder.capture();
  });
  if (errors.length) throw new Error(`build ${build}: ${errors.join('; ')}`);
  return { page, capture, labels: capture.marks.map(m => m.label) };
}

try {
  await mkdir(out, { recursive: true });
  if (webgl) folder = await mkdtemp(join(out, set ? '.set-download-' : '.webgl-download-'));
  for (const build of ['a', 'b']) {
    if (set) {
      for (const [i, script] of SET_PLAYS.entries()) {
        const n = i + 1;
        const { page, capture, labels } = await play(build, { jumpAfter: script.jumpAfter });
        const other = script.outcome === 'landed' ? 'fell' : 'landed';
        // The marks come from the game's own physics step: takeoff on the jump, landed or fell after it.
        if (!labels.includes('takeoff') || !labels.includes(script.outcome) || labels.includes(other))
          throw new Error(`build ${build} play ${n}: expected takeoff and ${script.outcome} without ${other}, got [${labels.join(', ')}]`);
        const file = join(out, `ledge-hop-${build}-${n}.poltergeist.zip`);
        // The recorder names its download after the build; each one is moved out before the next play saves.
        const download = await downloadCapture(page, folder, `ledge-hop-${build}.poltergeist.zip`);
        await rename(download.path, file);
        console.log(`${file}: version ${capture.version}, jump after ${script.jumpAfter} ms, ${capture.frames.length} frames, ${capture.inputs.length} inputs, marks ${labels.join(', ')}, ${download.size} bytes`);
        await page.close();
      }
      continue;
    }
    const { page, capture, labels } = await play(build);
    if (!labels.includes('takeoff') || !labels.includes('landed') || labels.includes('fell'))
      throw new Error(`build ${build}: expected a takeoff and a landing, got [${labels.join(', ')}]. Run again.`);
    const file = join(out, webgl ? `webgl-${build}.poltergeist.zip` : `demo-${build}.poltergeist.json`);
    let size;
    if (webgl) {
      const download = await downloadCapture(page, folder, `ledge-hop-${build}.poltergeist.zip`);
      await rename(download.path, file);
      size = download.size;
    } else {
      const bytes = Buffer.from(JSON.stringify(capture));
      await writeFile(file, bytes);
      size = bytes.length;
    }
    console.log(`${file}: ${capture.frames.length} frames, ${capture.inputs.length} inputs, marks ${labels.join(', ')}, ${Math.round(size / 1024)} KB`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
  if (folder) await rm(folder, { recursive: true, force: true });
}
