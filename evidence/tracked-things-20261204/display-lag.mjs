// After the capture screen says a video frame is shown, is that frame really the one on the page?
// Opens the video sample pair, goes to a mark, and screenshots build A's picture at several delays,
// reporting where the player is drawn each time (and where the game reported it for that frame).
//   node display-lag.mjs <poltergeist-checkout> <out-dir>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [checkout, outDir] = process.argv.slice(2);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const base = process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/';
await mkdir(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: process.env.HEADED ? false : true, args: ['--autoplay-policy=no-user-gesture-required'],
});
const wait = ms => new Promise(done => setTimeout(done, ms));
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + '?mode=judge&replay=capture&guide=0', { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('.capture-sample')].find(b => /video sample/i.test(b.textContent)).click());
  await page.waitForSelector('.capture-build[data-build="a"] video');
  const settled = () => page.waitForFunction(() => [...document.querySelectorAll('.capture-build .replay-figure')].every(fig => {
    const index = Number(fig.querySelector('.replay-view-state').textContent.match(/^frame (\d+) of/)?.[1]) - 1;
    return Number(fig.dataset.requested) === index && fig.dataset.exact === 'true';
  }));
  // Where the cream player block is in a screenshot of the picture, as a share of its width.
  // Turn the outlines off so only the game's own picture is in the shot.
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /Outline what the game reported/.test(x.textContent)); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); });
  const playerAt = async label => {
    const file = join(outDir, 'lag-' + label + '.png');
    const target = await page.$('.capture-build[data-build="a"] .capture-video');
    await target.screenshot({ path: file });
    return file;
  };
  const report = [];
  for (const mark of ['takeoff', 'landed', 'takeoff']) {
    await page.evaluate(name => [...document.querySelectorAll('.capture-mark')].find(el => el.textContent === name).click(), mark);
    await settled();
    const info = await page.evaluate(() => {
      const fig = document.querySelector('.capture-build[data-build="a"] .replay-figure');
      const video = fig.querySelector('video');
      return { frame: fig.dataset.frame, currentTime: video.currentTime, seeking: video.seeking, readyState: video.readyState, paused: video.paused };
    });
    const shots = [];
    for (const delay of [0, 120, 600]) {
      if (delay) await wait(delay);
      shots.push(await playerAt(mark + '-' + report.length + '-' + delay));
    }
    report.push({ mark, ...info, shots });
  }
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
