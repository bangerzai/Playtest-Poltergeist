// Scripted developer check (not a human playtest): on ?mode=judge&case=foyer, the pickup acknowledgment, a won run and an
// early end, with the status region observed for every change. 1366x768, keyboard, driver-stepped frames.
//
// Env: POLTERGEIST_BROWSER (Chrome or Edge, required), POLTERGEIST_URL (default http://127.0.0.1:4173).
// Output: evidence/judge-outcome-<buildId>/result.json
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(process.cwd(), 'evidence', `judge-outcome-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768 });
  await page.evaluateOnNewDocument(() => {
    let cb = null;
    window.requestAnimationFrame = (f) => {
      cb = f;
      return 1;
    };
    window.__now = 1000;
    window.__frame = () => {
      window.__now += 33.34;
      const f = cb;
      cb = null;
      if (f) f(window.__now);
    };
    // Every text the status region shows, in order.
    window.__status = [];
    document.addEventListener('DOMContentLoaded', () => {
      const watch = () => {
        const s = document.getElementById('run-status');
        if (!s || s.__w) return;
        s.__w = true;
        new MutationObserver(() => window.__status.push(s.textContent)).observe(s, { childList: true, characterData: true, subtree: true });
      };
      new MutationObserver(watch).observe(document.body, { childList: true, subtree: true });
    });
  });
  const frames = async (n) => {
    for (let i = 0; i < n; i++) await page.evaluate(() => window.__frame());
  };
  const hold = async (key, n) => {
    await page.keyboard.down(key);
    await frames(n);
    await page.keyboard.up(key);
    await frames(1); // released; one tick without input
  };
  const objective = () => page.$eval('#objective', (e) => e.textContent);
  const statusLog = () => page.evaluate(() => window.__status.filter((t) => t !== ''));
  const cdp = await page.createCDPSession();
  const focusedAx = async () => {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    // The document root also reports focused; take the focused button.
    const n = nodes.find((x) => x.role?.value === 'button' && x.properties?.some((p) => p.name === 'focused' && p.value.value));
    return n ? { role: n.role?.value, name: n.name?.value, description: n.description?.value ?? null } : null;
  };

  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-play');
  await page.keyboard.press('Enter');
  await frames(1);
  const goal = await objective();
  check('run 1 starts with the room goal', goal === 'Find the brass key and leave.', goal);

  // To the key: right 59 ticks (x 436), up 7 ticks (y 272), pick up.
  await hold('ArrowRight', 59);
  await hold('ArrowUp', 7);
  const beforePickup = await statusLog();
  await page.keyboard.press('e');
  await frames(1);
  const afterPickup = { status: await page.$eval('#run-status', (e) => e.textContent), objective: await objective() };
  check('pickup: no status text before the key was collected', beforePickup.length === 0, beforePickup);
  check('pickup: one acknowledgment and the next objective, with no position or tick', afterPickup.status === 'You picked up the brass key. Now leave the room.' && afterPickup.objective === 'You have the brass key. Now leave.', afterPickup);
  await page.keyboard.press('e'); // a second press must not repeat it
  await frames(1);

  // To the exit: down 2 (y 280), right through the door space to the exit at x 1220.
  await hold('ArrowDown', 2);
  await page.keyboard.down('ArrowRight');
  let ended = false;
  for (let i = 0; i < 260 && !ended; i++) {
    await frames(1);
    ended = await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'));
  }
  await page.keyboard.up('ArrowRight');
  const won = {
    status: await page.$eval('#run-status', (e) => e.textContent),
    objective: await objective(),
    log: await statusLog(),
    focus: await page.evaluate(() => document.activeElement?.textContent),
    ax: await focusedAx(),
    events: await page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.recordings.v1'))[0].events.map((e) => e.name)),
  };
  observed.won = won;
  check('victory: the status says the player won, from the recorded exit event', /^Run ended at tick \d+\. You won: exit reached with the key\. Your run is saved on this device\.$/.test(won.status) && won.events.includes('exit_reached'), { status: won.status, events: won.events });
  check('victory: the objective records the outcome', won.objective === 'You left with the brass key.', won.objective);
  check('status changed exactly twice in the run: one pickup acknowledgment, one ending (no tick announcements)', won.log.length === 2 && won.log[0] === 'You picked up the brass key. Now leave the room.', won.log);
  check('focus lands on Haunt my run and its accessible description is the victory text', won.focus === 'Haunt my run' && won.ax?.name === 'Haunt my run' && /You won: exit reached with the key/.test(won.ax?.description ?? ''), won.ax);

  // Run 2: Play again resets; end early.
  await page.evaluate(() => {
    window.__status = [];
    [...document.querySelectorAll('#run-actions button')].find((b) => b.textContent === 'Play again').click();
  });
  await frames(1);
  const reset = { objective: await objective(), status: await page.$eval('#run-status', (e) => e.textContent) };
  check('next run: objective and status reset', reset.objective === 'Find the brass key and leave.' && reset.status === '', reset);
  await hold('ArrowRight', 3);
  await page.keyboard.press('Escape');
  await frames(2);
  const early = { status: await page.$eval('#run-status', (e) => e.textContent), objective: await objective(), ax: await focusedAx(), runs: await page.evaluate(() => JSON.parse(localStorage.getItem('poltergeist.recordings.v1')).length) };
  observed.early = early;
  check('early end: says ended early, never "won"; objective unchanged', /^Run ended at tick \d+\. Ended early by the player\. Your run is saved on this device\.$/.test(early.status) && !/won/i.test(early.status) && early.objective === 'Find the brass key and leave.', early);
  check('early end: Haunt my run is described by the early-end text; two runs saved in total', /Ended early by the player/.test(early.ax?.description ?? '') && early.runs === 2, { ax: early.ax, runs: early.runs });

  const failed = steps.filter((s) => !s.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, notChecked: ['screen reader speech', 'real-time touch (coordinator)'] };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
