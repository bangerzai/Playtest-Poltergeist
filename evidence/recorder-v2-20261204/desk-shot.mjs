// Opens captures in the capture screen, steps to each mark, and saves screenshots for a person to look at.
//   node desk-shot.mjs <poltergeist-checkout> <out-dir> <label> [file-a] [file-b]
// With no files it presses "Open the video sample pair".
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [checkout, outDir, label = 'desk', fileA, fileB] = process.argv.slice(2);
const require = createRequire(pathToFileURL(resolve(checkout, 'package.json')));
const puppeteer = require('puppeteer-core');
const base = process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/';
await mkdir(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + '?mode=judge&replay=capture&guide=0', { waitUntil: 'networkidle0' });
  if (fileA) {
    const inputs = await page.$$('input[type=file]');
    await inputs[0].uploadFile(resolve(fileA));
    if (fileB) {
      await page.waitForFunction(() => document.querySelector('[data-frame]'), { timeout: 30000 });
      await inputs[1].uploadFile(resolve(fileB));
    }
  } else {
    const clicked = await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(b => /video sample pair/i.test(b.textContent));
      if (button) button.click();
      return Boolean(button);
    });
    if (!clicked) throw new Error('No "video sample pair" button on the capture screen.');
  }
  const settled = () => page.waitForFunction(() => {
    const figures = [...document.querySelectorAll('[data-frame]')];
    return figures.length > 0 && figures.every(f => f.dataset.frame !== '' && f.dataset.exact);
  }, { timeout: 30000 });
  await settled();
  await new Promise(done => setTimeout(done, 400));
  const read = () => page.evaluate(() => ({
    figures: [...document.querySelectorAll('[data-frame]')].map(f => ({ frame: f.dataset.frame, exact: f.dataset.exact,
      where: f.querySelector('figcaption, .capture-where, output')?.textContent?.trim().slice(0, 80) })),
    status: [...document.querySelectorAll('[role=status]')].map(e => e.textContent.trim()).filter(Boolean).slice(0, 3),
    marks: [...document.querySelectorAll('.capture-marks button, .capture-mark')].map(b => b.textContent.trim()),
    describe: [...document.querySelectorAll('.capture-slot p, .capture-slot output, .capture-describe')].map(e => e.textContent.trim()).filter(Boolean).slice(0, 4),
  }));
  const report = { label, open: await read(), marks: [] };
  await page.screenshot({ path: join(outDir, label + '-open.png') });
  const markCount = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.closest('.capture-marks, [class*=mark]') && !/sample|play|sound|record/i.test(b.textContent)).length);
  for (let i = 0; i < markCount; i++) {
    const name = await page.evaluate(index => {
      const buttons = [...document.querySelectorAll('button')].filter(b => b.closest('.capture-marks, [class*=mark]') && !/sample|play|sound|record/i.test(b.textContent));
      buttons[index].click();
      return buttons[index].textContent.trim();
    }, i);
    await new Promise(done => setTimeout(done, 150));
    await settled();
    await new Promise(done => setTimeout(done, 300));
    const safe = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mark' + i;
    await page.screenshot({ path: join(outDir, `${label}-${i + 1}-${safe}.png`), fullPage: false });
    report.marks.push({ name, ...(await read()) });
  }
  report.errors = errors;
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
