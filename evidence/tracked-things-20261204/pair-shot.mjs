// Opens two captures as a pair, steps to each mark, and saves ordinary screenshots in a tall window.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const [checkout, outDir, label, fileA, fileB] = process.argv.slice(2);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const base = process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/';
await mkdir(outDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const wait = ms => new Promise(done => setTimeout(done, ms));
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1500 });
  await page.goto(base + '?mode=judge&replay=capture&guide=0', { waitUntil: 'networkidle0' });
  const inputs = await page.$$('input[type=file]');
  await inputs[0].uploadFile(resolve(fileA));
  await page.waitForFunction(() => document.querySelector('.capture-build[data-build="a"] .replay-figure')?.dataset.exact);
  await inputs[1].uploadFile(resolve(fileB));
  await page.waitForFunction(() => document.querySelector('.capture-build[data-build="b"] .replay-figure')?.dataset.exact);
  const settled = () => page.waitForFunction(() => [...document.querySelectorAll('.capture-build .replay-figure')].every(fig => {
    const index = Number(fig.querySelector('.replay-view-state').textContent.match(/^frame (\d+) of/)?.[1]) - 1;
    return Number(fig.dataset.requested) === index;
  }));
  const report = [];
  const marks = await page.evaluate(() => [...document.querySelectorAll('.capture-mark')].map(el => el.textContent));
  for (const [i, mark] of marks.entries()) {
    await page.evaluate(index => document.querySelectorAll('.capture-mark')[index].click(), i);
    await settled();
    await wait(300);
    await page.evaluate(() => window.scrollTo(0, 420));
    await wait(100);
    await page.screenshot({ path: join(outDir, `${label}-${i + 1}.png`) });
    report.push({ mark, rows: await page.evaluate(() => [...document.querySelectorAll('#capture-reported tr[data-name]')].map(row =>
      row.dataset.name + ': ' + [...row.querySelectorAll('td')].map(c => c.dataset.build + ' = ' + c.innerText.replace(/\s+/g, ' ')).join(' | '))),
      maps: await page.evaluate(() => document.querySelectorAll('.capture-reported-map').length) });
  }
  console.log(JSON.stringify(report));
} finally { await browser.close(); }
