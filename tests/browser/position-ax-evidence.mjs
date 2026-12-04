// Scripted developer check (not a human playtest, and not a screen reader): what the browser accessibility tree
// exposes for the tick slider at two paused positions. Reads the slider's own AX node through CDP
// (Accessibility.getPartialAXTree). Runs in each browser given.
//
// Env: POLTERGEIST_BROWSERS (semicolon-separated Chrome/Edge paths; or POLTERGEIST_BROWSER for one),
//      POLTERGEIST_URL (default http://127.0.0.1:4173),
//      POLTERGEIST_IMPORT_FILE (default: the first file in evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs).
// Output: evidence/position-ax-<buildId>/result.json
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const exes = (process.env.POLTERGEIST_BROWSERS ?? process.env.POLTERGEIST_BROWSER ?? '').split(';').map((s) => s.trim()).filter((s) => s && existsSync(s));
if (!exes.length) {
  console.error('Set POLTERGEIST_BROWSERS or POLTERGEIST_BROWSER.');
  process.exit(2);
}
const root = process.cwd();
const inputsDir = join(root, 'evidence', 'own-runs-pair-0.0.0-20261125T0408Z', 'inputs');
const file = resolve(process.env.POLTERGEIST_IMPORT_FILE ?? join(inputsDir, readdirSync(inputsDir).filter((f) => f.endsWith('.json')).sort()[0]));
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const html = await (await fetch(`${base}/?mode=judge&case=foyer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `position-ax-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

for (const exe of exes) {
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'] });
  const version = await browser.version();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const cdp = await page.createCDPSession();
    await cdp.send('Accessibility.enable');
    await page.goto(`${base}/?mode=judge&case=foyer`, { waitUntil: 'load' });
    await page.focus('#judge-open-recording');
    await page.keyboard.press('Enter');
    await page.focus('#open-recording-import');
    await page.evaluate(() => document.activeElement?.id);
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.keyboard.press('Enter')]);
    await chooser.accept([file]);
    await new Promise((r) => setTimeout(r, 400));

    const ax = async () => {
      const { node } = await cdp.send('DOM.describeNode', { objectId: (await cdp.send('Runtime.evaluate', { expression: 'document.getElementById("viewer-tick")' })).result.objectId });
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { backendNodeId: node.backendNodeId, fetchRelatives: false });
      const n = nodes.find((x) => x.backendDOMNodeId === node.backendNodeId) ?? nodes[0];
      const dom = await page.evaluate(() => {
        const r = document.getElementById('viewer-tick');
        const p = document.getElementById('viewer-position');
        return { describedby: r.getAttribute('aria-describedby'), valuetext: r.getAttribute('aria-valuetext'), value: r.value, readout: p.textContent, readoutLive: p.closest('[aria-live]') !== null, readoutTab: p.tabIndex, label: r.labels?.[0]?.firstChild?.textContent?.trim() };
      });
      return { role: n.role?.value, name: n.name?.value ?? null, value: n.value?.value ?? null, description: n.description?.value ?? null, dom };
    };
    const tag = version.split('/')[0] + ' ' + version.split('/')[1]?.split('.')[0];

    // Position 1: Step forward once (paused at tick 1).
    await page.evaluate(() => [...document.querySelectorAll('#viewer-controls > button')].find((b) => b.textContent === 'Step forward').click());
    const p1 = await ax();
    // Position 2: Go to tick 90 (paused).
    await page.evaluate(() => {
      document.getElementById('viewer-tick-input').value = '90';
      document.getElementById('viewer-tick-form').requestSubmit();
    });
    const p2 = await ax();
    observed[tag] = { version, tick1: p1, tick90: p2 };
    for (const [t, p] of [[1, p1], [90, p2]]) {
      check(`${tag}: tick ${t}: slider keeps role, label "Tick" and native value ${t}`, p.role === 'slider' && p.name === 'Tick' && String(p.value) === String(t) && p.dom.label === 'Tick', { role: p.role, name: p.name, value: p.value });
      check(`${tag}: tick ${t}: AX description is the visible readout`, p.description === p.dom.readout && p.description?.startsWith(`Tick ${t} of `) && p.dom.describedby === 'viewer-position', { description: p.description, readout: p.dom.readout });
      check(`${tag}: tick ${t}: readout stays plain (not live, no tab stop); aria-valuetext still set`, !p.dom.readoutLive && p.dom.readoutTab === -1 && p.dom.valuetext?.startsWith(`Tick ${t} of `), { live: p.dom.readoutLive, tab: p.dom.readoutTab, valuetext: p.dom.valuetext });
    }
  } finally {
    await browser.close();
  }
}
const failed = steps.filter((s) => !s.pass).length;
const result = { buildId, asset, url: base, passed: steps.length - failed, failed, total: steps.length, observed, steps, note: 'Browser accessibility tree via CDP only. No screen reader was run and nothing was listened to.' };
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
console.log(JSON.stringify({ buildId, asset, browsers: Object.keys(observed), passed: result.passed, failed, total: result.total }, null, 1));
process.exit(failed ? 1 : 0);
