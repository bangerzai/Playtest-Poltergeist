// POLTERGEIST_URL=http://127.0.0.1:4191/ node tests/browser/home-link.mjs
// From every listed screen, at 1280 px and 375 px wide: Home is in view and uncovered, the header's name, Home and
// controls are fully visible without overlapping, the page does not scroll sideways, and Home lands on the start
// (?mode=judge, the scripted Belfry replay at takeoff with the comparison closed).
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const URLS = [
  ['?mode=judge'],
  ['?mode=judge&replay=belfry'],
  ['?mode=judge&replay=belfry', 'compare'],
  ['?mode=judge&case=belfry'],
  ['?mode=judge&replay=study'],
  ['?mode=judge&replay=tidewire'],
  ['?mode=judge&replay=capture'],
  ['?mode=judge&case=foyer'],
];
const WIDTHS = [[1280, 800], [375, 812]];
const results = [];
const check = (name, pass, detail) => {
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ' ' + JSON.stringify(detail)}`);
};

/** Header layout around Home: boxes of the name, Home and every visible header control, and what covers Home. */
const measure = page => page.evaluate(() => {
  const box = e => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const home = document.getElementById('home-link');
  if (!home) return null;
  const header = home.closest('.replay-masthead') ?? home.closest('#home-bar');
  const parts = [document.querySelector('h1'), ...header.querySelectorAll('a, button, select')]
    .filter((e, i, all) => all.indexOf(e) === i && e.checkVisibility() && !(e.closest('h1') && e.tagName === 'A'))
    .map(e => ({ name: e.id || e.tagName.toLowerCase(), ...box(e) }));
  const h = box(home);
  const atCentre = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2);
  return {
    parts, home: h, view: { width: innerWidth, height: innerHeight },
    covered: !(atCentre === home || home.contains(atCentre)), atCentre: atCentre?.id || atCentre?.tagName,
    scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
  };
});

/** The start: ?mode=judge showing the scripted Belfry replay at takeoff, comparison closed, Home marked current. */
const atStart = page => page.evaluate(() => ({
  search: location.search,
  kind: document.getElementById('belfry-replay-kind')?.textContent,
  atTakeoff: document.getElementById('belfry-marker-takeoff')?.classList.contains('at-moment') ?? false,
  compare: document.getElementById('belfry-preview')?.getAttribute('aria-pressed'),
  current: document.getElementById('home-link')?.getAttribute('aria-current'),
}));
const isStart = s => s.search === '?mode=judge' && s.kind === 'Scripted replay' && s.atTakeoff && s.compare === 'false' && s.current === 'page';

const ready = async (page, url) => {
  await page.goto(new URL(url, base).href, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#home-link', { timeout: 15000 });
  await page.waitForSelector(url.includes('case=foyer') ? '#judge-entrance:not([hidden])' : '.replay-masthead #home-link', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
};
const follow = async (page, selector) => {
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click(selector)]);
  await page.waitForSelector('#belfry-replay-kind', { timeout: 15000 });
  return atStart(page);
};

let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const [width, height] of WIDTHS) {
    const page = await browser.newPage();
    // A returning visitor: Guide me shows in the header (it is hidden from automation by default), the guide stays shut.
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
      localStorage.setItem('poltergeist.guide.seen', '1');
    });
    await page.setViewport({ width, height });
    for (const [url, step] of URLS) {
      const label = `${width}px ${url}${step ? ' after Compare cameras' : ''}`;
      await ready(page, url);
      if (step === 'compare') {
        await page.click('#belfry-preview');
        await page.waitForSelector('#belfry-preview[aria-pressed="true"]');
      }
      await page.evaluate(() => scrollTo(0, 0));
      const m = await measure(page);
      if (!m) { check(`${label}: Home present`, false, null); continue; }
      const inView = b => b.left >= 0 && b.top >= 0 && b.right <= m.view.width + 0.5 && b.bottom <= m.view.height + 0.5 && b.width > 0 && b.height > 0;
      check(`${label}: Home inside the viewport`, inView(m.home), m.home);
      check(`${label}: nothing covers Home (element at its centre is Home)`, !m.covered, m.atCentre);
      check(`${label}: no sideways scroll`, m.scrollWidth <= m.clientWidth, { scrollWidth: m.scrollWidth, clientWidth: m.clientWidth });
      const outside = m.parts.filter(p => !inView(p)).map(p => p.name);
      const overlaps = [];
      for (let i = 0; i < m.parts.length; i++) for (let j = i + 1; j < m.parts.length; j++) {
        const a = m.parts[i], b = m.parts[j];
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(a.name + '/' + b.name);
      }
      check(`${label}: header (${m.parts.map(p => p.name).join(', ')}) fully visible, no overlaps`, !outside.length && !overlaps.length, { outside, overlaps });
      if (width === 375) check(`${label}: Home at least 44 px tall`, m.home.height >= 44, m.home.height);
      const s = await follow(page, '#home-link');
      check(`${label}: Home lands on the start`, isStart(s), s);
    }
    // The foyer card's own way out.
    await ready(page, '?mode=judge&case=foyer');
    const s = await follow(page, '#judge-back-to-start');
    check(`${width}px ?mode=judge&case=foyer: Back to the start lands on the start`, isStart(s), s);
    await page.close();

    // A first visit: the guide is open on the start, and Home is still in view and uncovered.
    const fresh = await browser.createBrowserContext(); // no guide-seen flag from the pages above
    const first = await fresh.newPage();
    await first.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await first.setViewport({ width, height });
    await ready(first, '?mode=judge');
    await first.waitForSelector('.ghost-guide:not([hidden])', { timeout: 15000 });
    await new Promise(r => setTimeout(r, 400));
    const g = await measure(first);
    check(`${width}px ?mode=judge with the guide open: Home in view and uncovered`, g.home.top >= 0 && g.home.bottom <= g.view.height && !g.covered, { home: g.home, atCentre: g.atCentre });
    await fresh.close();
  }
} catch (error) {
  check('run completed', false, error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  const failed = results.filter(r => !r).length;
  console.log(`${results.length - failed} of ${results.length} checks passed`);
  if (failed || !results.length) process.exitCode = 1;
}
