// Scripted developer check (not a human playtest): the playback position beside the scrubber at 390x844 (touch).
// A real developer export opened from ?mode=judge&case=foyer → Open a recording; a copy with only tickRate changed to 60;
// then the two compared, switching the selected ghost.
//
// Env: POLTERGEIST_BROWSER (required), POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_FILE (default: the first file in evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs).
// Output: evidence/playback-position-<buildId>/ (result.json, phone-390x844.png, rate-60-input.json)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const root = process.cwd();
const inputsDir = join(root, 'evidence', 'own-runs-pair-0.0.0-20261125T0408Z', 'inputs');
const file = resolve(process.env.POLTERGEIST_IMPORT_FILE ?? join(inputsDir, readdirSync(inputsDir).filter((f) => f.endsWith('.json')).sort()[0]));
const source = JSON.parse(readFileSync(file, 'utf8'));
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `playback-position-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
// Same developer run, only tickRate changed (a valid integer rate), with a new app-style ID so both can be listed.
const rate60 = { ...source, tickRate: 60, runId: `${source.runId}-imp9` };
const rate60File = join(outDir, 'rate-60-input.json');
writeFileSync(rate60File, JSON.stringify(rate60));

const steps = [];
const observed = { source: { runId: source.runId, runLabel: source.runLabel, tickRate: source.tickRate, finalTick: source.ticks.length - 1 } };
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};
/** Reference: tick / rate in seconds, at 2 decimals (rates up to 100 Hz), m:ss.ss. */
const clock = (t, rate) => {
  const u = Math.round((t * 100) / rate);
  const whole = Math.floor(u / 100);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}.${String(u % 100).padStart(2, '0')}`;
};
const expectText = (t, last, rate) => `Tick ${t} of ${last} · ${clock(t, rate)} of ${clock(last, rate)}`;

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
const browserVersion = await browser.version();
let result;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const st = () =>
    page.evaluate(() => {
      const b = (id) => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) } : null;
      };
      const pos = document.getElementById('viewer-position');
      return {
        scrollY: Math.round(scrollY),
        position: pos?.textContent ?? null,
        positionRect: b('viewer-position'),
        slider: b('viewer-tick'),
        canvas: b('viewer-original'),
        valueText: document.getElementById('viewer-tick')?.getAttribute('aria-valuetext') ?? null,
        value: document.getElementById('viewer-tick')?.value ?? null,
        inspector: document.querySelector('#viewer-inspector p')?.textContent ?? null,
        live: pos?.closest('[aria-live]') !== null,
        tabbable: pos?.tabIndex ?? null,
      };
    });
  // Scroll only when the target is off screen, then let the scroll settle: a touch during a scroll stops the scroll
  // and is not delivered as a tap (no click).
  const tap = async (sel) => {
    const moved = await page.evaluate((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      if (r.top >= 0 && r.bottom <= innerHeight) return false;
      document.querySelector(s).scrollIntoView({ block: 'center' });
      return true;
    }, sel);
    if (moved) await new Promise((r) => setTimeout(r, 300));
    const bb = await (await page.$(sel)).boundingBox();
    await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
  };
  const importVia = async (sel, f) => {
    await page.focus(sel);
    await page.evaluate(() => document.activeElement?.id); // settle focus before the chooser
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Enter')]);
    await chooser.accept([f]);
    await new Promise((r) => setTimeout(r, 400));
  };

  await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
  await page.focus('#judge-open-recording');
  await page.keyboard.press('Enter');
  await importVia('#open-recording-import', file);
  await page.evaluate(() => window.scrollTo(0, 0));
  const last = source.ticks.length - 1;
  const a0 = await st();
  observed.arrival = a0;
  check('arrival: readout beside the slider on the first screen, from the file\'s own rate', a0.position === expectText(0, last, source.tickRate) && a0.positionRect.top >= a0.slider.bottom - 2 && a0.positionRect.bottom <= 844 && a0.slider.bottom <= 844 && a0.canvas.bottom <= 844, { position: a0.position, rect: a0.positionRect, slider: a0.slider });
  check('readout is plain text (not live, not a tab stop); slider has the same position as aria-valuetext', !a0.live && a0.tabbable === -1 && /^Tick 0 of \d+, 0\.00 s of /.test(a0.valueText ?? ''), { live: a0.live, tab: a0.tabbable, vt: a0.valueText });

  // Real touch drag on the slider.
  const s = a0.slider;
  const y = (s.top + s.bottom) / 2;
  await page.touchscreen.touchStart(s.left + 4, y);
  for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(s.left + 4 + ((s.w * 0.6 - 4) * i) / 8, y);
  await page.touchscreen.touchEnd();
  const a1 = await st();
  const t1 = Number(a1.value);
  check('touch drag: readout and aria-valuetext follow the slider; inspector keeps the raw tick', t1 > 0 && a1.position === expectText(t1, last, source.tickRate) && a1.valueText?.startsWith(`Tick ${t1} of ${last}, `) && a1.inspector === `Selected tick: ${t1} of ${last}`, { t1, position: a1.position, vt: a1.valueText, insp: a1.inspector });
  await page.screenshot({ path: join(outDir, 'phone-390x844.png') });
  const fwdSel = '#viewer-controls > button:nth-of-type(3)';
  observed.stepTarget = await page.evaluate((s) => {
    const b = document.querySelector(s);
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { text: b.textContent, hit: hit === b ? 'button' : `${hit?.tagName}#${hit?.id}` };
  }, fwdSel);
  await page.evaluate((s) => {
    window.__fwdEvents = [];
    const b = document.querySelector(s);
    for (const t of ['pointerdown', 'pointerup', 'click']) b.addEventListener(t, (e) => window.__fwdEvents.push(`${t}:${e.pointerType ?? ''}`));
  }, fwdSel);
  // In emulated touch, a tap less than about 1 s after a slider drag arrived without its click (pointerdown and
  // pointerup only; seen at 0 and 400 ms, not at 1500 ms). Pause as a person would between scrubbing and stepping.
  await new Promise((r) => setTimeout(r, 1500));
  await tap(fwdSel); // Step forward, by touch
  observed.stepEvents = await page.evaluate(() => window.__fwdEvents.slice());
  const a2 = await st();
  check('step: readout moves one tick', a2.position === expectText(t1 + 1, last, source.tickRate), a2.position);
  await tap('#viewer-movement-jump');
  const a3 = await st();
  const firstMove = source.ticks.findIndex((x, i) => i > 0 && (x.position.x !== source.ticks[i - 1].position.x || x.position.y !== source.ticks[i - 1].position.y));
  check('Jump to first movement: readout shows that tick', a3.position === expectText(firstMove, last, source.tickRate), { firstMove, position: a3.position });

  // A different tick rate: same run at 60 Hz.
  await importVia('#viewer-import', rate60File);
  await page.select('#viewer-run', rate60.runId);
  const b0 = await st();
  check('60 Hz recording: times are half the 30 Hz ones for the same ticks', b0.position === expectText(0, last, 60) && b0.position.endsWith(`of ${clock(last, 60)}`), { position: b0.position });

  // Selected ghost: compare the 30 Hz run with the 60 Hz copy and switch ghosts.
  await page.select('#viewer-run', source.runId);
  await page.focus('#viewer-compare');
  await page.keyboard.press('Enter');
  await page.select('#viewer-second-run', rate60.runId);
  const c0 = await st();
  await tap('#viewer-ghost-1');
  const c1 = await st();
  observed.ghosts = [c0.position, c1.position];
  check('comparison: readout follows the selected ghost\'s own rate', c0.position === expectText(0, last, source.tickRate) && c1.position === expectText(0, last, 60), observed.ghosts);

  const failed = steps.filter((x) => !x.pass).length;
  result = { buildId, asset, browser: browserVersion, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, inputs: [file.slice(root.length + 1).replace(/\\/g, '/'), 'rate-60-input.json'], notChecked: ['screen reader speech', 'real-time playback (headless reduces motion)'] };
} finally {
  await browser.close();
}
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browser: result.browser, passed: result.passed, failed: result.failed, total: result.total }, null, 1));
process.exit(result.failed ? 1 : 0);
