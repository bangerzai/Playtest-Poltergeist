// node tests/browser/capture-video.mjs --seconds 600
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { downloadCapture } from '../../tools/poltergeist-recorder/download.mjs';

const option = process.argv.indexOf('--seconds');
const seconds = option < 0 ? 8 : Number(process.argv[option + 1]);
const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const metrics = { fileSize: 0, frameCount: 0, seconds, checked: 0, exactCount: 0, medianSeekMs: null, maxSeekMs: null };
const timings = [];
const failures = [];
let browser, folder;

async function checkPicture(page, figure) {
  // Crop the screenshot to the picture interior. The caption, border and code strip
  // must never turn a blank game frame into a passing screenshot.
  const picture = await figure.$('.capture-video');
  const png = await picture.screenshot({ encoding: 'base64' });
  return page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 8, 8, bitmap.width - 16, bitmap.height - 16, 0, 0, 32, 32);
    bitmap.close();
    const colors = ctx.getImageData(0, 0, 32, 32).data;
    return colors.some((v, i) => i % 4 !== 3 && Math.abs(v - colors[i % 4]) > 5);
  }, png);
}

try {
  assert(Number.isFinite(seconds) && seconds > 0 && seconds <= 900, 'Expected --seconds in (0, 900].');
  folder = await mkdtemp(join(tmpdir(), 'poltergeist-video-'));
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  page.on('pageerror', err => failures.push(err.message));
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(new URL('recorder-demo/webgl.html?build=a', base).href);
  await page.waitForFunction(() => window.ledgeHop);
  assert.equal(await page.evaluate(() => window.ledgeHop.recorder.mode), 'video');
  await page.click('#start');
  const started = performance.now();
  await delay(400);
  await page.keyboard.down('ArrowRight');
  await delay(1150);
  await page.keyboard.press('Space');
  await delay(1250);
  await page.keyboard.up('ArrowRight');
  await delay(Math.max(0, seconds * 1000 - (performance.now() - started)));
  await page.click('#stop');
  await page.waitForSelector('#save:enabled');
  const { frames, marks, error } = await page.evaluate(() => {
    const { recorder } = window.ledgeHop;
    const { frames, marks } = recorder.capture();
    return { frames, marks, error: recorder.error };
  });
  assert.equal(error, null);
  metrics.frameCount = frames.length;
  assert(frames.length >= 30, 'Need at least 30 listed frames.');
  assert(frames.at(-1).t >= (seconds - 0.5) * 1000, 'The recording ended early.');
  for (const label of ['takeoff', 'landed']) assert(marks.some(m => m.label === label), 'Missing mark ' + label);

  const download = await downloadCapture(page, folder, 'ledge-hop-a.poltergeist.zip');
  metrics.fileSize = download.size;
  await page.goto(new URL('?mode=judge&replay=capture', base).href);
  const input = await page.waitForSelector('#capture-file-a');
  await input.uploadFile(download.path);
  const figure = await page.waitForSelector('.capture-views figure[data-requested]');
  // Stratified midpoints cover the whole session, then exercise every mark button.
  const targets = Array.from({ length: 30 }, (_, i) => ({
    k: Math.floor((i + 0.5) * frames.length / 30), mark: -1,
  }));
  marks.forEach((m, mark) => targets.push({ k: Math.max(0, frames.findLastIndex(f => f.t <= m.t)), mark }));
  for (const { k, mark } of targets) {
    const observed = await page.evaluate(async ({ k, mark, t }) => {
      const fig = document.querySelector('.capture-views figure');
      const start = performance.now();
      if (mark >= 0) document.querySelectorAll('.capture-mark')[mark].click();
      else {
        const slider = document.querySelector('#capture-time');
        slider.value = String(Math.ceil(t));
        slider.dispatchEvent(new Event('input'));
      }
      if (fig.dataset.requested !== String(k)) await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Timed out seeking frame ' + k)); }, 10000);
        const observer = new MutationObserver(() => {
          if (fig.dataset.requested === String(k)) { clearTimeout(timeout); observer.disconnect(); resolve(); }
        });
        observer.observe(fig, { attributes: true });
      });
      return { frame: Number(fig.dataset.frame), exact: fig.dataset.exact === 'true', ms: performance.now() - start };
    }, { k, mark, t: frames[k].t });
    timings.push(observed.ms);
    metrics.checked++;
    if (observed.frame === k && observed.exact) metrics.exactCount++;
    else failures.push(`Requested ${k}, reached ${observed.frame}, exact=${observed.exact}`);
    if (!await checkPicture(page, figure)) failures.push('Flat screenshot at frame ' + k);
  }
} catch (err) {
  failures.push(err.message);
} finally {
  await browser?.close();
  if (folder) await rm(folder, { recursive: true, force: true });
  timings.sort((a, b) => a - b);
  if (timings.length) {
    metrics.medianSeekMs = (timings[Math.floor((timings.length - 1) / 2)] + timings[Math.floor(timings.length / 2)]) / 2;
    metrics.maxSeekMs = timings.at(-1);
  }
  console.log(JSON.stringify({ ...metrics, failures }));
  if (failures.length) process.exitCode = 1;
}
