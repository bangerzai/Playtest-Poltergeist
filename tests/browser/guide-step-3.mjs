// POLTERGEIST_URL=http://127.0.0.1:4193/ node tests/browser/guide-step-3.mjs
// The ghost guide's step 3 on the scripted Belfry replay, at 1280 px and 375 px wide. It asks for Compare cameras only;
// when the comparison is already open it asks for nothing and rings the lens's pictures; the card never covers those
// pictures while they show; closing the comparison during step 3 keeps step 3. On step 4 the ring round Recording is
// on screen (and, at phone width, it and the pictures sit above the docked card). The guide hides from automated pages,
// so every page opens ?mode=judge&guide=1.
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const URL_GUIDE = '?mode=judge&guide=1';
const ORDINARY = 'Press Compare cameras. Same ghost, same moment, one change.';
const OPEN = 'The comparison is open. Same ghost, same moment, one change.';
const WIDTHS = [[1280, 800], [375, 812]];
const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' ' + JSON.stringify(detail)}`);
};

/** The card's step, line and text, its rectangle, the rings, Compare cameras and the lens's pictures, all in viewport pixels. */
const read = page => page.evaluate(() => {
  const box = e => { if (!e) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; };
  const card = document.querySelector('.ghost-guide');
  const preview = document.getElementById('belfry-preview');
  return {
    step: card.hidden ? null : card.dataset.step,
    line: card.dataset.line,
    text: card.querySelector('.ghost-guide-text').textContent,
    card: box(card),
    rings: [...document.querySelectorAll('.ghost-guide-ring')].map(box),
    preview: box(preview),
    pressed: preview?.getAttribute('aria-pressed'),
    previewText: preview?.textContent,
    glass: box(document.querySelector('#belfry-lens .lens-glass')),
    recording: box(document.getElementById('belfry-recording')?.closest('label')),
    view: { width: innerWidth, height: innerHeight },
  };
});

const intersects = (a, b) => !!a && !!b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
/** A ring is drawn 4 px outside its target on every side. */
const ringOn = (rings, target) => !!target && rings.length === 1 && ['left', 'top'].every(k => Math.abs(rings[0][k] - (target[k] - 4)) <= 1)
  && ['right', 'bottom'].every(k => Math.abs(rings[0][k] - (target[k] + 4)) <= 1);

const settle = () => new Promise(r => setTimeout(r, 450)); // the card's entry animation and the scroll-driven relayout
const waitStep = (page, step, line) => page.waitForFunction((step, line) => {
  const card = document.querySelector('.ghost-guide');
  return !card.hidden && card.dataset.step === step && card.dataset.line === line;
}, { timeout: 10000 }, step, line);

async function openGuide(browser, width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.goto(new URL(URL_GUIDE, base).href, { waitUntil: 'networkidle0' });
  await waitStep(page, 'guide-1', 'guide-1');
  await settle();
  return page;
}
const press = async (page, selector) => { await page.click(selector); await settle(); };

let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const [width, height] of WIDTHS) {
    const label = `${width}px`;
    const page = await openGuide(browser, width, height);

    // Walk to step 3 with Next.
    await press(page, '.ghost-guide-next');
    await press(page, '.ghost-guide-next');
    await waitStep(page, 'guide-3', 'guide-3');
    let s = await read(page);
    check(`${label} step 3 by Next: text is "${ORDINARY}"`, s.text === ORDINARY, s.text);
    check(`${label} step 3 by Next: comparison closed, ring on Compare cameras`, s.pressed === 'false' && ringOn(s.rings, s.preview), { pressed: s.pressed, rings: s.rings, preview: s.preview });

    // Compare cameras opens the comparison and moves on.
    await press(page, '#belfry-preview');
    await waitStep(page, 'guide-4', 'guide-4');
    s = await read(page);
    check(`${label} Compare cameras on step 3: step 4 shows`, s.step === 'guide-4' && s.pressed === 'true', { step: s.step, pressed: s.pressed });
    check(`${label} step 4: card misses the lens's pictures`, !!s.glass && !!s.card && !intersects(s.card, s.glass), { card: s.card, glass: s.glass });
    const onScreen = b => !!b && b.top >= 0 && b.left >= 0 && b.bottom <= s.view.height && b.right <= s.view.width;
    check(`${label} step 4: ring round Recording, inside the screen`, ringOn(s.rings, s.recording) && onScreen(s.rings[0]), { rings: s.rings, recording: s.recording, view: s.view });
    if (width <= 720) {
      check(`${label} step 4: Recording's ring above the docked card`, !!s.rings[0] && !!s.card && s.rings[0].bottom <= s.card.top, { ring: s.rings[0], card: s.card });
      check(`${label} step 4: the lens's pictures above the docked card`, !!s.glass && !!s.card && s.glass.top >= 0 && s.glass.bottom <= s.card.top, { glass: s.glass, card: s.card });
    }

    // Back to step 3 with the comparison open: the open form.
    await press(page, '.ghost-guide-back');
    await waitStep(page, 'guide-3', 'guide-3-open');
    s = await read(page);
    check(`${label} Back from step 4: text is "${OPEN}"`, s.text === OPEN, s.text);
    check(`${label} Back from step 4: ring round the lens's pictures`, ringOn(s.rings, s.glass), { rings: s.rings, glass: s.glass });
    check(`${label} Back from step 4: card misses the lens's pictures`, !!s.glass && !!s.card && !intersects(s.card, s.glass), { card: s.card, glass: s.glass });

    // Back to ghost trail closes the comparison and keeps step 3, in its ordinary form.
    check(`${label} the button reads Back to ghost trail`, s.previewText === 'Back to ghost trail', s.previewText);
    await press(page, '#belfry-preview');
    await waitStep(page, 'guide-3', 'guide-3');
    s = await read(page);
    check(`${label} Back to ghost trail on step 3: still step 3, ordinary form, ring on Compare cameras`,
      s.step === 'guide-3' && s.pressed === 'false' && s.text === ORDINARY && ringOn(s.rings, s.preview), { step: s.step, pressed: s.pressed, text: s.text, rings: s.rings, preview: s.preview });
    await page.close();

    // The owner's path: the comparison opened during step 1, then Next twice.
    const owner = await openGuide(browser, width, height);
    await press(owner, '#belfry-preview');
    s = await read(owner);
    check(`${label} owner's path: Compare cameras on step 1 opens the comparison and stays on step 1`, s.step === 'guide-1' && s.pressed === 'true', { step: s.step, pressed: s.pressed });
    await press(owner, '.ghost-guide-next');
    await press(owner, '.ghost-guide-next');
    await waitStep(owner, 'guide-3', 'guide-3-open');
    s = await read(owner);
    check(`${label} owner's path: step 3 reads "${OPEN}"`, s.text === OPEN, s.text);
    check(`${label} owner's path: ring round the lens's pictures, card misses them`, ringOn(s.rings, s.glass) && !intersects(s.card, s.glass), { rings: s.rings, glass: s.glass, card: s.card });
    await owner.close();
  }
} catch (error) {
  check('run completed', false, error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  const failed = results.filter(r => !r).length;
  console.log(`${results.length - failed} of ${results.length} checks passed`);
  if (failed || !results.length) process.exitCode = 1;
}
