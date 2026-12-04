// POLTERGEIST_URL=http://127.0.0.1:4198/ node tests/browser/own-game-howto.mjs
// Scripted developer check (not a playtest) of "How to record your own game", at 1280 × 900 and 375 × 812:
// the closed section on the capture screen and what opens it, the download it offers, and the "see how" links on the
// two demo game pages and the Belfry and Archive play screens. Env: POLTERGEIST_URL (default http://127.0.0.1:4173/),
// CHROME_PATH (default the Windows Chrome install). Prints one line per check and a final count; exits 1 on any failure.
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const WIDTHS = [[1280, 900], [375, 812]];
const CAPTURE = '?mode=judge&replay=capture';
const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' ' + JSON.stringify(detail)}`);
};

const go = async (page, url, selector) => {
  // A fresh load, so an address with #capture-own-game is a page load and not only a hashchange.
  if (url.includes('#')) await page.goto('about:blank');
  await page.goto(new URL(url, base).href, { waitUntil: 'networkidle0' });
  await page.waitForSelector(selector, { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
};

/** The section as it stands: open, on screen, focus, sideways scroll of the page and of its <pre>. */
const section = page => page.evaluate(() => {
  const own = document.getElementById('capture-own-game');
  if (!own) return null;
  const summary = own.querySelector('summary');
  const pre = own.querySelector('pre');
  const r = own.getBoundingClientRect(), s = summary.getBoundingClientRect(), p = pre.getBoundingClientRect();
  return {
    open: own.open, hash: location.hash, search: location.search,
    onScreen: s.top >= 0 && s.bottom <= innerHeight && r.width > 0,
    focused: document.activeElement === summary,
    summaryHeight: s.height,
    afterStart: own.previousElementSibling?.matches('p.capture-start') ?? false,
    page: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    pre: { left: p.left, right: p.right, scrollWidth: pre.scrollWidth, clientWidth: pre.clientWidth, overflowX: getComputedStyle(pre).overflowX },
    view: innerWidth,
  };
});

/** Lands on the capture screen with the section open, on screen and focused. */
const landsOpen = async (page, label) => {
  await page.waitForSelector('#capture-own-game[open]', { timeout: 15000 });
  await new Promise(r => setTimeout(r, 200));
  const s = await section(page);
  check(`${label}: lands on the capture screen with the section open, on screen and focused`,
    s && s.search === CAPTURE && s.hash === '#capture-own-game' && s.open && s.onScreen && s.focused, s);
};

const follow = async (page, selector) => {
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click(selector)]);
};

/** Where the play screen's line sits against every other control on the screen and the game view. */
const playLine = (page, screenId, linkId, viewId) => page.evaluate((screenId, linkId, viewId) => {
  const box = e => e.getBoundingClientRect();
  const shown = e => { const r = box(e); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const screen = document.getElementById(screenId);
  const link = document.getElementById(linkId);
  if (!screen || !link) return null;
  const note = link.closest('p');
  const n = box(note), v = box(document.getElementById(viewId));
  const controls = [...screen.querySelectorAll('button, a[href], input, select, [tabindex]')].filter(e => e !== link && e.id !== viewId && shown(e));
  const above = controls.filter(e => box(e).bottom > n.top + 0.5).map(e => e.id || e.tagName);
  const overView = n.left < v.right && v.left < n.right && n.top < v.bottom && v.top < n.bottom;
  const tabbable = [...screen.querySelectorAll('button, a[href], input, select, [tabindex]')].filter(e => e.tabIndex >= 0 && shown(e));
  return {
    text: note.textContent, className: note.className, href: link.getAttribute('href'),
    notBelow: above, overView, lastInTab: tabbable.at(-1) === link,
    positive: tabbable.filter(e => e.tabIndex > 0).map(e => e.id),
    page: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    noteBox: { top: n.top, bottom: n.bottom, left: n.left, right: n.right }, viewBox: { top: v.top, bottom: v.bottom },
  };
}, screenId, linkId, viewId);

let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const [width, height] of WIDTHS) {
    const at = `${width}px`;
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // A returning visitor: the ghost guide stays shut.
    // about:blank (used for a fresh load) has no localStorage, so it is skipped there.
    await page.evaluateOnNewDocument(() => { if (location.protocol.startsWith('http')) localStorage.setItem('poltergeist.guide.seen', '1'); });
    await page.setViewport({ width, height });

    // The capture screen: closed at first, opened by pressing its summary.
    await go(page, CAPTURE, '#capture-own-game');
    let s = await section(page);
    check(`${at} capture screen: the section is closed at first, directly after "No capture yet?"`, s.open === false && s.afterStart, s);
    await page.focus('#capture-own-game summary');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#capture-own-game[open]', { timeout: 5000 });
    s = await section(page);
    check(`${at} capture screen: pressing its summary opens it`, s.open, s);
    check(`${at} capture screen: no sideways scroll with it open`, s.page[0] <= s.page[1], s.page);
    check(`${at} capture screen: the code is no wider than the screen, or scrolls inside itself`,
      (s.pre.left >= 0 && s.pre.right <= s.view + 0.5) && (s.pre.scrollWidth <= s.pre.clientWidth || s.pre.overflowX === 'auto' || s.pre.overflowX === 'scroll'), s.pre);
    if (width === 375) check(`${at} capture screen: the summary is at least 44 px tall`, s.summaryHeight >= 44, s.summaryHeight);
    const file = await page.$eval('#capture-own-game-file', a => ({ href: a.href, download: a.hasAttribute('download') }));
    const got = await page.evaluate(async href => { const r = await fetch(href); return { status: r.status, text: await r.text() }; }, file.href);
    check(`${at} capture screen: the download answers 200 and is the recorder`,
      file.download && got.status === 200 && got.text.includes('export function createRecorder'), { href: file.href, status: got.status });

    // The address with #capture-own-game.
    await go(page, CAPTURE + '#capture-own-game', '#capture-own-game');
    await landsOpen(page, `${at} ${CAPTURE}#capture-own-game`);

    // The two demo game pages.
    for (const demo of ['recorder-demo/index.html?build=a', 'recorder-demo/webgl.html?build=a']) {
      await go(page, demo, '#own-game-how');
      const link = await page.$eval('#own-game-how', a => ({ text: a.textContent, parent: a.parentElement.textContent, href: a.getAttribute('href') }));
      check(`${at} ${demo}: has the link`, link.text === 'see how' && link.parent === 'To put this recorder in your own game, see how.', link);
      await follow(page, '#own-game-how');
      await landsOpen(page, `${at} ${demo} → see how`);
    }

    // The Belfry play screen (Record a playtest) and the Archive play screen (Record a playtest).
    for (const play of [
      { name: 'Belfry play screen', url: '?mode=judge', record: '#belfry-record-run', screen: 'belfry-play-screen', link: 'belfry-own-game', view: 'belfry-game' },
      { name: 'Archive play screen', url: '?mode=judge&replay=lantern', record: '#la-record-run', screen: 'la-play', link: 'la-own-game', view: 'la-game' },
    ]) {
      await go(page, play.url, play.record);
      await page.click(play.record);
      await page.waitForSelector('#' + play.link, { timeout: 15000 });
      const m = await playLine(page, play.screen, play.link, play.view);
      check(`${at} ${play.name}: shows "Want to record your own game? See how."`,
        m && m.text === 'Want to record your own game? See how.' && m.className === 'own-game-note' && m.href === CAPTURE + '#capture-own-game', m);
      check(`${at} ${play.name}: below every other control and last in tab order`, m && !m.notBelow.length && m.lastInTab && !m.positive.length, m);
      check(`${at} ${play.name}: not over the game view, no sideways scroll`, m && !m.overView && m.page[0] <= m.page[1], m);
      await follow(page, '#' + play.link);
      await landsOpen(page, `${at} ${play.name} → See how`);
    }

    check(`${at}: no page errors`, errors.length === 0, errors);
    await page.close();
  }
} catch (error) {
  check('run completed', false, error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  const failed = results.filter(r => !r).length;
  console.log(`${results.length - failed} of ${results.length} checks passed`);
  if (failed || !results.length) process.exitCode = 1;
}
