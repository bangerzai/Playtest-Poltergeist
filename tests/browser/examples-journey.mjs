// Scripted developer observation (not a human playtest): drives the real game loop and viewer in a real
// browser through an early end, the scripted-examples comparison and the return (Requirement 16).
//
// Env: POLTERGEIST_BROWSER (path to Chrome or Edge, required), POLTERGEIST_URL (default
// http://127.0.0.1:4173). Output: evidence/examples-journey-<buildId>/ (result.json, REPRODUCE.md, two PNGs)
// and evidence/.profile (ignored, removed after the run).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const exe = process.env.POLTERGEIST_BROWSER;
if (!exe) {
  console.error('Set POLTERGEIST_BROWSER to a Chrome or Edge executable.');
  process.exit(2);
}
const base = (process.env.POLTERGEIST_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const root = process.cwd();
const profile = join(root, 'evidence', '.profile');
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

// Build id and asset of what is actually served.
const html = await (await fetch(`${base}/?mode=reviewer`)).text();
const asset = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
const assetText = await (await fetch(`${base}/assets/${asset}`)).text();
const buildId = /0\.0\.0\+\d{8}T\d{4}Z/.exec(assetText)?.[0] ?? 'unknown';
const outDir = join(root, 'evidence', `examples-journey-${buildId.replace(/[^0-9A-Za-z.]+/g, '-')}`);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const FIX_A = 'fixture-door-and-key';
const FIX_B = 'fixture-door-first-return';
const END_TEXT = /^Run ended at tick (\d+)\. Your run is saved on this device\.$/;

const steps = [];
const observed = {};
const check = (name, pass, value) => {
  steps.push({ name, pass: !!pass, observed: value });
  if (!pass) console.error(`FAIL: ${name}`, JSON.stringify(value));
};

const browser = await puppeteer.launch({
  executablePath: exe,
  userDataDir: profile,
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check', '--disable-extensions'],
});
const browserVersion = await browser.version();
const page = await browser.newPage();
await page.setViewport({ width: 1000, height: 1400 });

// Controlled clock: requestAnimationFrame is held until the harness calls window.__frame(now).
await page.evaluateOnNewDocument(() => {
  let cb = null;
  window.requestAnimationFrame = (f) => {
    cb = f;
    return 1;
  };
  window.__frame = (now) => {
    const f = cb;
    cb = null;
    f(now);
  };
  // Every message the Announcer writes to its live region (the region's child text is replaced each time).
  window.__ann = [];
  window.__watch = () => {
    const r = document.getElementById('viewer-live');
    new MutationObserver(() => window.__ann.push(r.textContent)).observe(r, { childList: true, characterData: true, subtree: true });
  };
});

const snap = () =>
  page.evaluate(() => {
    const a = document.activeElement;
    const txt = (sel) => document.querySelector(sel)?.textContent ?? null;
    const visible = (e) => !!e && !e.hidden && !e.closest('[hidden]');
    return {
      focus: a ? { tag: a.tagName.toLowerCase(), id: a.id || null, text: a.tagName === 'BUTTON' ? a.textContent : null } : null,
      banner: visible(document.querySelector('#viewer-examples-banner')) ? txt('#viewer-examples-banner') : null,
      returnVisible: visible(document.querySelector('#viewer-examples-return')),
      status: visible(document.querySelector('#viewer-shared-status')) ? txt('#viewer-shared-status') : '',
      reason: visible(document.querySelector('#viewer-shared-reason')) ? txt('#viewer-shared-reason') : '',
      jumpDisabled: document.querySelector('#viewer-shared-location')?.disabled ?? null,
      jumpVisible: visible(document.querySelector('#viewer-shared-location')),
      runSelect: document.querySelector('#viewer-run')?.value ?? null,
      runSelectDisabled: document.querySelector('#viewer-run')?.disabled ?? null,
      runSelectLabel: document.querySelector('#viewer-run-label')?.textContent ?? null,
      returnText: document.querySelector('#viewer-examples-return')?.textContent ?? null,
      titles: ['viewer-region-original-title', 'viewer-region-inspector-title'].map((id) => document.getElementById(id)?.textContent ?? null),
      secondSelect: document.querySelector('#viewer-second-run')?.value ?? null,
      ghostLabels: [0, 1].map((i) => document.querySelector(`#viewer-ghost-${i}`)?.closest('label')?.textContent ?? null),
      ghostChecked: [0, 1].map((i) => document.querySelector(`#viewer-ghost-${i}`)?.checked ?? null),
      inspector: [...document.querySelectorAll('#viewer-inspector p')].map((p) => p.textContent),
      ariaLive: document.querySelectorAll('[aria-live]').length,
      ariaLiveVisibleRoleStatus: [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')]
        .filter((e) => !e.closest('[hidden]'))
        .map((e) => e.id || e.tagName.toLowerCase()),
      announcements: window.__ann.length,
      comparisonOpen: visible(document.querySelector('#viewer-back-single')),
    };
  });

async function tabTo(id) {
  for (const dir of [null, 'Shift']) {
    for (let i = 0; i < 40; i++) {
      if ((await page.evaluate(() => document.activeElement?.id)) === id) return true;
      if (dir) await page.keyboard.down(dir);
      await page.keyboard.press('Tab');
      if (dir) await page.keyboard.up(dir);
    }
  }
  return (await page.evaluate(() => document.activeElement?.id)) === id;
}
const ghostRead = async (i) => {
  await page.click(`#viewer-ghost-${i}`);
  const s = await snap();
  return s.inspector;
};
const tickOf = async () =>
  page.evaluate(() => /Selected tick: (\d+) of (\d+)/.exec(document.querySelector('#viewer-inspector p')?.textContent ?? '')?.slice(1, 3).map(Number) ?? null);

let result;
try {
  await page.goto(`${base}/?mode=reviewer`, { waitUntil: 'load' });
  let now = 1000;
  await page.evaluate((t) => window.__frame(t), now); // warm-up frame
  const frame = async () => {
    now += 33.34;
    await page.evaluate((t) => window.__frame(t), now);
  };

  // 1. Before the run ends.
  const pre = await page.evaluate(() => ({
    banner: document.querySelector('#reviewer-mode')?.textContent ?? null,
    objective: document.querySelector('#objective')?.textContent ?? null,
    viewer: !!document.querySelector('#viewer'),
    compare: !!document.querySelector('#viewer-compare'),
    examples: !!document.querySelector('#viewer-examples'),
    ret: !!document.querySelector('#viewer-examples-return'),
    buttonsByText: [...document.querySelectorAll('button')].filter((b) => /Compare|scripted|Return to my run|Haunt/i.test(b.textContent) && !b.hidden).map((b) => b.textContent),
    visibleButtons: [...document.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent),
  }));
  check('reviewer banner shown', pre.banner === 'Reviewer mode: runs are tagged developer', pre.banner);
  check('#objective present', !!pre.objective, pre.objective);
  check('no viewer, compare, examples or return control before the run ends', !pre.viewer && !pre.compare && !pre.examples && !pre.ret && pre.buttonsByText.length === 0, pre);

  // 2. End early without moving: Escape.
  await frame();
  await page.keyboard.press('Escape');
  let ended = false;
  let framesAfterEscape = 0;
  for (let i = 0; i < 20 && !ended; i++) {
    await frame();
    framesAfterEscape++;
    ended = await page.$eval('#run-status', (e) => e.textContent.startsWith('Run ended'));
  }
  const endText = await page.$eval('#run-status', (e) => e.textContent);
  const m = END_TEXT.exec(endText);
  const endTick = m ? Number(m[1]) : null;
  observed.endTick = endTick;
  observed.endKey = 'Escape';
  observed.framesAfterEscape = framesAfterEscape;
  check('Escape ends the run without moving', ended && endTick !== null, { endText, endTick, framesAfterEscape });
  const storedRun = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('poltergeist.recordings.v1'));
    const r = s[s.length - 1];
    return { runId: r.runId, finalTick: r.ticks.length - 1, origin: r.origin, count: s.length };
  });
  observed.savedRun = storedRun;
  check('saved run final tick equals the end tick', storedRun.finalTick === endTick, storedRun);

  const cdp = await page.createCDPSession();
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const axHit = nodes.filter((n) => !n.ignored && JSON.stringify(n.name ?? {}).includes('Run ended at tick') || JSON.stringify(n.value ?? {}).includes('Run ended at tick'));
  const axHitSummary = axHit.map((n) => ({ role: n.role?.value, name: n.name?.value ?? null, ignored: !!n.ignored }));
  const afterEnd = await snap();
  check('end text is in the DOM', END_TEXT.test(endText), endText);
  check('end text is in the accessibility tree (CDP getFullAXTree)', axHit.some((n) => !n.ignored), axHitSummary);
  check('focus is the Haunt my run button', afterEnd.focus?.tag === 'button' && afterEnd.focus.text === 'Haunt my run', afterEnd.focus);

  // 3. Haunt my run: single-run viewer.
  await page.keyboard.press('Enter'); // activate the focused Haunt my run button with the keyboard
  await page.waitForSelector('#viewer');
  await page.evaluate(() => window.__watch());
  const single = await snap();
  observed.liveRegionsAtViewerOpen = single.ariaLive;
  check('single-run viewer is open, not a comparison', !single.comparisonOpen && single.runSelect === storedRun.runId && !single.returnVisible, { runSelect: single.runSelect, comparisonOpen: single.comparisonOpen });
  const examplesBtnState = await page.evaluate(() => {
    const b = document.querySelector('#viewer-examples');
    return { present: !!b, text: b?.textContent, disabled: b?.disabled };
  });
  check('Compare two scripted examples is offered in single-run mode', examplesBtnState.present && examplesBtnState.disabled === false, examplesBtnState);

  // 4. Compare the saved run with the door-first fixture (key C): shared location must stay unavailable.
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('c');
  await page.select('#viewer-second-run', FIX_B);
  const cmpFirst = await snap();
  observed.firstComparison = { jumpDisabled: cmpFirst.jumpDisabled, reason: cmpFirst.reason, announcements: cmpFirst.announcements };
  check('saved run vs door-first fixture: comparison open', cmpFirst.comparisonOpen, cmpFirst.ghostLabels);
  check('saved run vs door-first fixture: Jump to shared location disabled with reason text', cmpFirst.jumpDisabled === true && /^I found no spot .+\. Inspect each ghost in turn\.$/.test(cmpFirst.reason), { jumpDisabled: cmpFirst.jumpDisabled, reason: cmpFirst.reason });

  // 5. Scripted examples by keyboard.
  const annBeforeExamples = (await snap()).announcements;
  const reachedBtn = await tabTo('viewer-examples');
  await page.keyboard.press('Enter');
  const ex = await snap();
  const annExamples = await page.evaluate((n) => window.__ann.slice(n), annBeforeExamples);
  observed.examplesAnnouncements = annExamples;
  observed.liveRegionsInExamples = ex.ariaLive;
  check('Compare two scripted examples reached with Tab and activated with Enter', reachedBtn && ex.banner !== null, { reachedBtn });
  check('examples banner text', ex.banner === 'Scripted examples (not your run, not human playtests): both recordings are scripted fixtures produced by the simulator.', ex.banner);
  check(
    'ghost radio labels show their own fixture run label and the scripted fixture origin',
    ex.ghostLabels.length === 2 &&
      /Fixture: door and key, scripted fixture/.test(ex.ghostLabels[0]) &&
      /Fixture: door opened first, then return, scripted fixture/.test(ex.ghostLabels[1]) &&
      ex.ghostLabels.every((t) => !/Run \d/.test(t)),
    ex.ghostLabels,
  );
  check('main run select is disabled and labeled as not shown in examples', ex.runSelectDisabled === true && ex.runSelectLabel === 'Your run (not shown in examples; Return restores it)', { disabled: ex.runSelectDisabled, label: ex.runSelectLabel });
  check('headings name Ghost 1 with its fixture label and origin', ex.titles[0] === 'Original view: Ghost 1 (Fixture: door and key, scripted fixture)' && ex.titles[1] === 'Inspector: Ghost 1 (Fixture: door and key, scripted fixture)', ex.titles);
  check('Return label names the comparison it restores', /^Return to my comparison: Run \d+ and Fixture: door opened first, then return$/.test(ex.returnText ?? ''), ex.returnText);
  check('shared-location status text contains (464, 300)', /\(x 464, y 300\)|464, y 300|464, 300/.test(ex.status), ex.status);
  check('exactly one [aria-live] region', ex.ariaLive === 1, ex.ariaLive);
  check('exactly one announcement for the examples open', annExamples.length === 1, annExamples);
  // Changed after Crew's 14:09 keyboard review (focus stayed on the trigger below the images).
  check('focus is the paired-view heading after opening', ex.focus?.id === 'viewer-region-pair-title', ex.focus);
  check('Return control is visible', ex.returnVisible, ex.returnVisible);

  const g1 = await ghostRead(0);
  const g2 = await ghostRead(1);
  observed.exampleInspector = { ghost1: g1, ghost2: g2 };
  const has = (lines, re) => lines.some((l) => re.test(l));
  check('Ghost 1 paused at tick 66: door closed, key fully drawn, key not collected',
    has(g1, /^Selected tick: 66 of /) && has(g1, /^Door: closed$/) && has(g1, /^Key drawing state: fully drawn$/) && has(g1, /^Key not collected$/), g1);
  check('Ghost 2 paused at tick 126: door open, key fully covered, key not collected',
    has(g2, /^Selected tick: 126 of /) && has(g2, /^Door: open$/) && has(g2, /^Key drawing state: fully covered$/) && has(g2, /^Key not collected$/), g2);

  // 6. Change selected ghost, step Ghost 2, status turns stale, change second run, return by keyboard.
  await page.click('#viewer-ghost-0');
  await page.click('#viewer-ghost-1');
  const annBeforeStep = (await snap()).announcements;
  await page.evaluate(() => [...document.querySelectorAll('#viewer-controls button')].find((b) => b.textContent === 'Step forward').click());
  const stale = await snap();
  check('stepping Ghost 2 turns the status stale', /^My ghosts have drifted off the shared spot: Ghost 1 now at tick 66, Ghost 2 now at tick 127\./.test(stale.status), stale.status);
  check('stepping announces once', stale.announcements === annBeforeStep + 1, { before: annBeforeStep, after: stale.announcements });
  await page.select('#viewer-second-run', storedRun.runId);
  const changed = await snap();
  check('second run changed inside the examples (banner gone, status cleared)', changed.banner === null && changed.status === '' && changed.returnVisible, { banner: changed.banner, status: changed.status, returnVisible: changed.returnVisible });
  const annBeforeReturn = changed.announcements;
  const reachedReturn = await tabTo('viewer-examples-return');
  await page.keyboard.press('Space');
  const back = await snap();
  const annReturn = await page.evaluate((n) => window.__ann.slice(n), annBeforeReturn);
  observed.returnAnnouncements = annReturn;
  observed.afterReturn = { runSelect: back.runSelect, comparisonOpen: back.comparisonOpen, secondSelect: back.secondSelect, ghostLabels: back.ghostLabels, focus: back.focus, inspector: back.inspector };
  check('Return control reached with Tab and activated with Space', reachedReturn && !back.returnVisible, { reachedReturn });
  check('run select shows the original run after return and is enabled again', back.runSelect === storedRun.runId && back.runSelectDisabled === false && back.runSelectLabel === 'Run', { value: back.runSelect, disabled: back.runSelectDisabled, label: back.runSelectLabel });
  check('example banner and return control are gone', back.banner === null && !back.returnVisible, { banner: back.banner, returnVisible: back.returnVisible });
  check('focus is the Compare two scripted examples button', back.focus?.id === 'viewer-examples', back.focus);
  check('exactly one announcement for the return', annReturn.length === 1 && /^Returned to your comparison Run \d+ and Fixture: door opened first, then return, tick \d+\.$/.test(annReturn[0]), annReturn);
  // The state before the examples was a comparison (saved run vs door-first fixture), so that is what returns.
  check('state before the examples (saved run vs door-first comparison) is restored, jump still disabled', back.comparisonOpen && back.jumpDisabled === true && /^I found no spot where /.test(back.reason) && back.status === '', { comparisonOpen: back.comparisonOpen, jumpDisabled: back.jumpDisabled, reason: back.reason, status: back.status });

  // 7. Single-run path: back to single, move to a tick, open examples, change things, return.
  await page.click('#viewer-back-single');
  const single2 = await snap();
  check('back to single run', !single2.comparisonOpen && single2.runSelect === storedRun.runId, { comparisonOpen: single2.comparisonOpen, runSelect: single2.runSelect });
  const finalTick = (await tickOf())?.[1] ?? 0;
  const savedTick = finalTick >= 2 ? 1 : finalTick;
  if (finalTick >= 1) {
    await page.$eval('#viewer-tick-input', (i) => (i.value = ''));
    await page.type('#viewer-tick-input', String(savedTick));
    await page.click('#viewer-tick-form button[type=submit]');
  }
  const tickBefore = (await tickOf())?.[0];
  observed.singleRunTickBeforeExamples = { tick: tickBefore, finalTick };
  await page.focus('#viewer-examples');
  const annBefore2 = (await snap()).announcements;
  await page.keyboard.press('Enter');
  const ex2 = await snap();
  await page.screenshot({ path: join(outDir, 'examples-state.png'), clip: await page.$eval('#viewer', (e) => { const r = e.getBoundingClientRect(); return { x: Math.max(0, r.x), y: Math.max(0, r.y + scrollY), width: Math.min(r.width, 1000), height: Math.min(r.height, 1300) }; }), captureBeyondViewport: true });
  check('examples open from single-run mode (banner, one announcement)', ex2.banner !== null && ex2.announcements === annBefore2 + 1, { banner: ex2.banner !== null, announcements: ex2.announcements - annBefore2 });
  check('single-run destination: Return label is "Return to my run: <run label>" and the main select is disabled', /^Return to my run: Run \d+$/.test(ex2.returnText ?? '') && ex2.runSelectDisabled === true && ex2.runSelect === storedRun.runId, { returnText: ex2.returnText, disabled: ex2.runSelectDisabled, value: ex2.runSelect });
  await page.click('#viewer-ghost-1');
  await page.evaluate(() => [...document.querySelectorAll('#viewer-controls button')].find((b) => b.textContent === 'Step forward').click());
  await page.select('#viewer-second-run', storedRun.runId);
  await page.focus('#viewer-examples-return');
  await page.keyboard.press('Enter');
  const back2 = await snap();
  const tickAfter = (await tickOf())?.[0];
  observed.singleRunTickAfterReturn = tickAfter;
  await page.screenshot({ path: join(outDir, 'after-return.png'), clip: await page.$eval('#viewer', (e) => { const r = e.getBoundingClientRect(); return { x: Math.max(0, r.x), y: Math.max(0, r.y + scrollY), width: Math.min(r.width, 1000), height: Math.min(r.height, 1300) }; }), captureBeyondViewport: true });
  check('single run restored at the saved tick', !back2.comparisonOpen && back2.runSelect === storedRun.runId && tickAfter === tickBefore, { comparisonOpen: back2.comparisonOpen, runSelect: back2.runSelect, tickBefore, tickAfter });
  check('after return from single: banner gone, focus is the examples button', back2.banner === null && back2.focus?.id === 'viewer-examples', { banner: back2.banner, focus: back2.focus });

  // 8. Two fixtures chosen by hand: Jump produces exactly one announcement and updates the status.
  await page.select('#viewer-run', FIX_A);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('c');
  await page.select('#viewer-second-run', FIX_B);
  const manual = await snap();
  check('fixtures chosen by hand: jump enabled, status empty', manual.jumpDisabled === false && manual.status === '' && manual.banner === null, { jumpDisabled: manual.jumpDisabled, status: manual.status, banner: manual.banner });
  await page.click('#viewer-shared-location');
  const jumped = await snap();
  observed.jump = { announcementsBefore: manual.announcements, announcementsAfter: jumped.announcements, status: jumped.status, liveRegions: jumped.ariaLive };
  check('Jump to shared location: exactly one new announcement', jumped.announcements === manual.announcements + 1, observed.jump);
  check('Jump to shared location: status updated with (464, 300)', /464, y 300|464, 300/.test(jumped.status), jumped.status);
  check('still exactly one [aria-live] region', jumped.ariaLive === 1, jumped.ariaLive);
  observed.allAnnouncements = await page.evaluate(() => window.__ann);
} catch (err) {
  check('journey completed without an error', false, String(err?.stack ?? err));
}

const failed = steps.filter((s) => !s.pass).length;
result = {
  kind: 'scripted developer observation, not a human playtest',
  buildId,
  asset,
  browser: browserVersion,
  controlledClock: 'requestAnimationFrame replaced by a manual stepper (33.34 ms virtual time per frame); game loop and DOM unchanged; keyboard via CDP key events',
  notChecked: 'no screen reader was run; the accessibility tree was read with CDP Accessibility.getFullAXTree in headless Chrome only',
  passed: steps.length - failed,
  failed,
  total: steps.length,
  observed,
  steps,
};
writeFileSync(join(outDir, 'result.json'), JSON.stringify(result, null, 1) + '\n');
writeFileSync(
  join(outDir, 'REPRODUCE.md'),
  `# Reproduce (scripted developer observation, not a human playtest)

1. \`npm run build\` then \`npx vite preview --host 127.0.0.1 --port 4173\`.
2. Set \`POLTERGEIST_BROWSER\` to a Chrome or Edge executable (and optionally \`POLTERGEIST_URL\`).
3. \`npm run evidence:examples\`.

The driver opens \`/?mode=reviewer\` in a fresh temporary profile (\`evidence/.profile\`, ignored) and
steps the game loop one frame at a time with a manual requestAnimationFrame. It sends real key events.

1. Before the run ends it checks the reviewer banner, \`#objective\`, and that no viewer, compare, examples or
   return control exists.
2. Presses Escape without moving, steps frames until the run ends, reads the end text from the DOM and from the
   accessibility tree, and checks that focus is on Haunt my run.
3. Presses Enter on Haunt my run (single-run viewer), presses C, picks the door-first fixture as second run and
   checks that Jump to shared location is disabled with its reason.
4. Tabs to Compare two scripted examples, presses Enter, then reads banner, ghost labels, status text, inspector
   text for each ghost, the number of \`[aria-live]\` regions and the Announcer messages.
5. Checks that the main run select is disabled and labeled, selects Ghost 2, steps once (status turns stale),
   changes Second run, Tabs to the Return button (its text names the destination) and presses Space.
6. Goes back to a single run, seeks a tick, opens the examples, changes things, returns, and checks run select, tick,
   banner and focus.
7. Chooses the two fixtures by hand and clicks Jump to shared location (one announcement, status updated).

\`result.json\` lists each step with pass or fail and the observed values. Not checked: any screen reader,
any browser other than the one named in \`result.json\`, real-time frame pacing.
`,
);
console.log(JSON.stringify({ buildId, asset, browser: browserVersion, passed: result.passed, failed, total: result.total, endTick: observed.endTick }, null, 1));
await browser.close();
rmSync(profile, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
