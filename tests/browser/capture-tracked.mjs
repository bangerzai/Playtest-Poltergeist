// node tests/browser/capture-tracked.mjs --out <screenshot-folder>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const index = process.argv.indexOf('--out');
const out = index >= 0 && process.argv[index + 1];
const states = [], failures = [];
let browser;
try {
  assert(out, 'Supply a screenshot folder with --out.');
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true });
  const page = await browser.newPage();
  page.on('pageerror', error => failures.push(error.message));
  for (const [pair, button] of [['jpeg', 'Open the sample pair'], ['video', 'Open the video sample pair']]) {
    // Tall enough to hold the whole screen: a full-page screenshot does not repaint a paused video's current frame.
    await page.setViewport({ width: 1280, height: 1800 });
    await page.goto(new URL('?mode=judge&replay=capture', base).href);
    await page.waitForSelector('.capture-sample');
    await page.evaluate(text => Array.from(document.querySelectorAll('.capture-sample')).find(el => el.textContent === text).click(), button);
    await page.waitForSelector('#capture-reported [data-name="landing"] [data-build="b"]');
    for (const mark of ['takeoff', 'landed']) {
      await page.evaluate(name => Array.from(document.querySelectorAll('.capture-mark')).find(el => el.textContent === name).click(), mark);
      // Wait for both pictures, including the decoded frame-code acknowledgement after a video seek.
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.capture-build .replay-figure')).every(fig => {
        const index = Number(fig.querySelector('.replay-view-state').textContent.match(/^frame (\d+) of/)?.[1]) - 1;
        const img = fig.querySelector('img');
        return Number(fig.dataset.requested) === index && (img.hidden || (img.complete && img.naturalWidth > 0));
      }));
      const observation = await page.evaluate(() => Array.from(document.querySelectorAll('#capture-reported [data-name="landing"] td')).map(cell => {
        const build = document.querySelector('.capture-build[data-build="' + cell.dataset.build + '"]');
        return { build: cell.dataset.build, state: cell.dataset.state, text: cell.innerText,
          overlay: build.querySelector('.capture-outlines [data-name="landing"]')?.dataset.kind,
          recordedView: Boolean(build.querySelector('.capture-reported-map rect[aria-label="Recorded view"]')) };
      }));
      const screenshot = join(out, pair + '-' + mark + '.png');
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: screenshot });
      states.push({ pair, mark, cells: observation, screenshot });
      assert.equal(observation.length, 2);
      assert(observation.every(cell => cell.recordedView), 'Expected two mapped camera rectangles.');
      if (mark === 'takeoff') {
        assert.deepEqual(observation.map(cell => [cell.build, cell.state, cell.overlay]),
          [['a', 'outside', 'edge-arrow'], ['b', 'fully-drawn', 'outline']]);
        assert.match(observation[0].text, /30 px below the screen/);
      }
    }
    await page.setViewport({ width: 375, height: 812 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflows at 375 px.');
  }
} catch (error) {
  failures.push(error.message);
} finally {
  if (browser) await browser.close().catch(error => failures.push(error.message));
  console.log(JSON.stringify({ states, failures }));
  if (failures.length) process.exitCode = 1;
}
