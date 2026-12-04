// Records the sample pair (public/captures/demo-a and demo-b) by playing the demo game in headless Chrome.
// The same scripted inputs run on both builds: walk right, jump near the ledge's edge, land, stop.
// Usage: node tools/poltergeist-recorder/record-sample.mjs   (CHROME_PATH overrides the Chrome location)
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const root = resolve('public');
const out = join(root, 'captures');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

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
const base = `http://127.0.0.1:${server.address().port}/recorder-demo/index.html`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
});
const wait = ms => new Promise(done => setTimeout(done, ms));
try {
  await mkdir(out, { recursive: true });
  for (const build of ['a', 'b']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 900, height: 800 });
    await page.goto(`${base}?build=${build}`);
    await page.waitForFunction(() => window.ledgeHop);
    await page.click('#start');
    await wait(400);
    await page.keyboard.down('ArrowRight');
    await wait(1150);
    await page.keyboard.press('Space');
    await wait(1300);
    await page.keyboard.up('ArrowRight');
    await wait(900);
    await page.click('#stop');
    const capture = await page.evaluate(() => window.ledgeHop.recorder.capture());
    await page.close();
    if (errors.length) throw new Error(`build ${build}: ${errors.join('; ')}`);
    const labels = capture.marks.map(m => m.label);
    if (!labels.includes('takeoff') || !labels.includes('landed') || labels.includes('fell'))
      throw new Error(`build ${build}: expected a takeoff and a landing, got [${labels.join(', ')}]. Run again.`);
    const text = JSON.stringify(capture);
    const file = join(out, `demo-${build}.poltergeist.json`);
    await writeFile(file, text);
    console.log(`${file}: ${capture.frames.length} frames, ${capture.inputs.length} inputs, marks ${labels.join(', ')}, ${Math.round(text.length / 1024)} KB`);
  }
} finally {
  await browser.close();
  server.close();
}
