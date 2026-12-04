// Runs spike.html in headless Chrome for both callback orders and prints what it measured.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const worktree = process.argv[2];
const seconds = process.argv[3] || '6';
const headless = process.argv[4] !== 'headed';
const require = createRequire(pathToFileURL(resolve(worktree, 'package.json')));
const puppeteer = require('puppeteer-core');
const here = dirname(fileURLToPath(import.meta.url));
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  for (const order of ['recorderFirst', 'gameFirst']) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 900, height: 700 });
    await page.goto(pathToFileURL(resolve(here, 'spike.html')).href + '?order=' + order + '&seconds=' + seconds);
    await page.waitForFunction(() => window.__result, { timeout: (Number(seconds) + 90) * 1000 });
    const result = await page.evaluate(() => window.__result);
    console.log(JSON.stringify(result));
    if (errors.length) console.log('page errors:', errors.join(' | '));
    await page.close();
  }
} finally {
  await browser.close();
}
