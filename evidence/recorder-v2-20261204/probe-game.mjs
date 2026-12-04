// Looks at a running game page: which canvases it has, and what a read of each returns at three moments
// of a frame (inside an animation callback registered late, at resize-observer time, and from a timer).
//   node probe-game.mjs <poltergeist-checkout> <game-url>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const [checkout, gameUrl] = process.argv.slice(2);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1280, height: 720 });
  await page.goto(gameUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => window.tidewire && window.tidewire.ready, { timeout: 60000 });
  await new Promise(done => setTimeout(done, 2500));
  const report = await page.evaluate(async () => {
    const canvases = [...document.querySelectorAll('canvas')];
    const probe = document.createElement('canvas');
    probe.width = probe.height = 8;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    const look = canvas => {
      ctx.clearRect(0, 0, 8, 8);
      ctx.drawImage(canvas, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data;
      let lit = 0, alpha = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] || d[i + 1] || d[i + 2]) lit++; if (d[i + 3]) alpha++; }
      return lit + ' lit, ' + alpha + ' opaque of 64';
    };
    const info = canvases.map(c => ({
      id: c.id, cls: c.className, size: [c.width, c.height],
      box: (r => [Math.round(r.width), Math.round(r.height)])(c.getBoundingClientRect()),
      hidden: getComputedStyle(c).display === 'none' || getComputedStyle(c).visibility === 'hidden',
    }));
    const reads = canvases.map(() => ({ raf: [], observer: [], timer: [] }));
    const sentinel = document.createElement('div');
    sentinel.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;contain:strict;opacity:0';
    document.body.append(sentinel);
    let n = 0;
    const observer = new ResizeObserver(() => { if (n < 6) canvases.forEach((c, i) => reads[i].observer.push(look(c))); });
    observer.observe(sentinel);
    await new Promise(done => {
      const tick = () => {
        if (n < 6) canvases.forEach((c, i) => reads[i].raf.push(look(c)));
        sentinel.style.width = sentinel.style.width === '1px' ? '2px' : '1px';
        if (++n < 8) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    await new Promise(done => setTimeout(done, 60));
    canvases.forEach((c, i) => reads[i].timer.push(look(c)));
    observer.disconnect();
    sentinel.remove();
    const state = window.tidewire.state();
    return { canvases: info, reads: reads.map(r => ({ raf: [...new Set(r.raf)], observer: [...new Set(r.observer)], timer: r.timer })),
      stateKeys: Object.keys(state || {}), playback: state?.playback ?? null, title: document.title };
  });
  console.log(JSON.stringify({ ...report, pageErrors: errors }));
} finally {
  await browser.close();
}
