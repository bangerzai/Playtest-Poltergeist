// node tests/browser/capture-set.mjs --out <screenshot-folder>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const index = process.argv.indexOf('--out');
const out = index >= 0 && process.argv[index + 1];
const observations = {}, screenshots = [], failures = [];
let browser;

/** Clicks the button with this exact text among `selector`. */
const click = (page, selector, text) => page.evaluate((selector, text) =>
  Array.from(document.querySelectorAll(selector)).find(el => el.textContent === text).click(), selector, text);

/** The moment's button text, the landing state lines per build and every figure's frame report. */
const read = page => page.evaluate(() => ({
  pressed: document.querySelector('.capture-set-moment[aria-pressed="true"]')?.textContent,
  landing: Array.from(document.querySelectorAll('#capture-set-reported [data-name="landing"] td')).map(cell => ({
    build: cell.dataset.build ?? (cell.dataset.all ? 'all' : ''),
    lines: Array.from(cell.querySelectorAll('[data-state]')).map(p => [p.dataset.state, Number(p.dataset.count), Number(p.dataset.of)]),
  })),
  figures: Array.from(document.querySelectorAll('.capture-set-run')).map(fig => ({
    run: Number(fig.dataset.run), build: fig.dataset.build, exact: fig.dataset.exact ?? null,
    caption: fig.querySelector('figcaption').textContent,
  })),
}));

/** Every figure that has the moment shows an exactly decoded frame; figures without it show the placeholder. */
const settled = page => page.waitForFunction(() => {
  const figures = Array.from(document.querySelectorAll('.capture-set-run'));
  return figures.length === 6 && figures.every(fig => fig.querySelector('.capture-set-picture').hidden
    ? !fig.querySelector('.capture-set-missing').hidden
    : fig.dataset.exact !== undefined && fig.dataset.requested === fig.dataset.frame);
}, { timeout: 30000 });

/**
 * Counts bright pixels in the bottom 3 rows of each video picture as painted on screen. The code rows under every
 * version 2 picture are bright dashes; the demo picture's bottom edge is dark ground.
 */
async function codeRowPixels(page) {
  const boxes = await page.$$eval('.capture-set-picture:not([hidden]) .capture-video', els => els.map(el => {
    const r = el.getBoundingClientRect();
    return { run: Number(el.closest('.capture-set-run').dataset.run), x: r.left, y: r.bottom - 3, width: r.width, height: 3 };
  }));
  const counts = [];
  for (const { run, ...clip } of boxes) {
    const data = await page.screenshot({ clip, encoding: 'base64' });
    counts.push({ run, bright: await page.evaluate(async data => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, img.width, img.height).data;
      let bright = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 600) bright++;
      return bright;
    }, data) });
  }
  return counts;
}

async function shoot(page, name) {
  const path = join(out, name + '.png');
  await page.evaluate(() => document.querySelector('#capture-set').scrollIntoView());
  await page.screenshot({ path });
  screenshots.push(path);
}

try {
  assert(out, 'Supply a screenshot folder with --out.');
  await mkdir(out, { recursive: true });
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true });
  const page = await browser.newPage();
  page.on('pageerror', error => failures.push(error.message));
  // Tall enough to hold the set: a full-page screenshot does not repaint a paused video's current frame.
  await page.setViewport({ width: 1280, height: 2400 });
  await page.goto(new URL('?mode=judge&replay=capture', base).href);
  await page.waitForSelector('.capture-sample');
  await click(page, '.capture-sample', 'Open the sample set');
  await page.waitForSelector('#capture-set-heading', { timeout: 30000 });
  observations.heading = await page.$eval('#capture-set-heading', el => el.textContent);
  assert.equal(observations.heading, '6 recordings · 3 of build a, 3 of build b');

  await click(page, '.capture-set-moment', 'takeoff · 6 of 6');
  await settled(page);
  observations.takeoff = await read(page);
  // Each version 2 picture clips its frame-code rows; a missing clip would let code-row pixels show.
  observations.clips = await page.$$eval('.capture-set-picture .capture-video video', videos =>
    videos.map(video => getComputedStyle(video).clipPath));
  await shoot(page, 'set-takeoff');
  observations.codeRows = await codeRowPixels(page);
  const { takeoff } = observations;
  assert.equal(takeoff.pressed, 'takeoff · 6 of 6');
  const landing = Object.fromEntries(takeoff.landing.map(cell => [cell.build, cell.lines]));
  assert.deepEqual(landing.a?.[0], ['outside', 3, 3], 'Build a landing should be outside the view 3 of 3.');
  assert.deepEqual(landing.b?.[0], ['fully-drawn', 3, 3], 'Build b landing should be fully drawn 3 of 3.');
  assert.deepEqual(takeoff.figures.map(fig => fig.exact), Array(6).fill('true'), 'Expected data-exact="true" on all six pictures.');
  assert.equal(observations.clips.length, 6, 'Expected six video pictures.');
  assert(observations.clips.every(clip => clip && clip !== 'none'), 'Every video picture must clip its code rows.');
  assert.equal(observations.codeRows.length, 6, 'Expected six painted video pictures.');
  assert(observations.codeRows.every(row => row.bright === 0), 'Code-row pixels show under a video picture.');

  await click(page, '.capture-set-moment', 'landed · 4 of 6');
  await settled(page);
  observations.landed = await read(page);
  await shoot(page, 'set-landed');
  assert.equal(observations.landed.pressed, 'landed · 4 of 6');
  assert.equal(observations.landed.figures.filter(fig => fig.exact === 'true').length, 4);

  // The sample set opens in SAMPLE_SET order: run 0 is ledge-hop-a-1, run 3 is ledge-hop-b-1.
  for (const [run, slot] of [[0, 'A'], [3, 'B']])
    await page.evaluate((run, text) => Array.from(document.querySelectorAll('.capture-set-run[data-run="' + run + '"] button'))
      .find(el => el.textContent === text).click(), run, 'Open as build ' + slot);
  observations.summaries = await page.evaluate(() => ['a', 'b'].map(slot => document.querySelector('#capture-summary-' + slot).textContent));
  await page.evaluate(() => document.querySelector('.capture-viewer')?.scrollIntoView());
  await page.screenshot({ path: join(out, 'set-open-as.png') });
  screenshots.push(join(out, 'set-open-as.png'));
  assert(observations.summaries[0].includes('ledge-hop-a-1.poltergeist.zip'), 'Build A summary should name ledge-hop-a-1.');
  assert(observations.summaries[1].includes('ledge-hop-b-1.poltergeist.zip'), 'Build B summary should name ledge-hop-b-1.');

  await page.setViewport({ width: 375, height: 812 });
  observations.narrow = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  assert(observations.narrow.scrollWidth <= observations.narrow.clientWidth, 'Page overflows at 375 px.');
} catch (error) {
  failures.push(error.message);
} finally {
  if (browser) await browser.close().catch(error => failures.push(error.message));
  console.log(JSON.stringify({ observations, screenshots, failures }));
  if (failures.length) process.exitCode = 1;
}
