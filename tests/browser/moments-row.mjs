// node tests/browser/moments-row.mjs
// Scripted developer check (not a playtest) of the moments row on every replay screen, at 1280 px and 375 px wide.
// The rule it measures is .kiro/steering/replay-screens.md. Env: POLTERGEIST_URL (default http://127.0.0.1:4173/),
// CHROME_PATH (default the Windows Chrome install). Prints one line per check and a final count; exits 1 on any failure.
import puppeteer from 'puppeteer-core';

const base = new URL(process.env.POLTERGEIST_URL || 'http://127.0.0.1:4173/');
const WIDTHS = [1280, 375];
/** Every replay screen: its address, its timeline (null where it has none), its moments row and its toggle. */
const SCREENS = [
  { name: 'Belfry replay', query: '?mode=judge', timeline: '#belfry-controls', row: '#belfry-desk-moments', toggle: '#belfry-preview' },
  { name: 'Archive replay · Robin', query: '?mode=judge&replay=lantern&walk=robin', timeline: '#la-controls', row: '#la-comparison-actions', toggle: '#la-compare' },
  { name: 'Archive replay · pillar crossing', query: '?mode=judge&replay=lantern', timeline: '#la-controls', row: '#la-comparison-actions', toggle: '#la-compare' },
  { name: 'Six walks', query: '?mode=judge&replay=study', timeline: '#study-controls', row: '#study-findings', toggle: null },
  { name: 'TideWire screenshots', query: '?mode=judge&replay=tidewire', timeline: null, heading: '.capture-pair > .replay-heading', row: '.capture-pair > .replay-actions', toggle: null },
  { name: 'Capture screen · video sample pair', query: '?mode=judge&replay=capture', open: 'Open the video sample pair', timeline: '#capture-controls', row: '.capture-timeline > .replay-actions', toggle: null, picture: '.capture-build[data-build=a] .replay-figure' },
];

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) passed++; else failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' · ' + detail : ''));
}

/** Measures the row against the timeline (or, without one, the heading) in the page. */
const measure = (page, screen) => page.evaluate(s => {
  const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const row = document.querySelector(s.row);
  const above = document.querySelector(s.timeline ?? s.heading);
  if (!row || !above || !shown(row)) return { missing: !row ? s.row : !above ? (s.timeline ?? s.heading) : s.row + ' (hidden)' };
  const rowBox = box(row), aboveBox = box(above);
  // Anything visible that sits wholly between the timeline and the row, outside both.
  const between = [...document.querySelectorAll('main *')].filter(el => shown(el) && !el.contains(row) && !el.contains(above)
    && !row.contains(el) && !above.contains(el)).map(el => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.top >= aboveBox.bottom - 1 && r.bottom <= rowBox.top + 1 && r.left < rowBox.right && r.right > rowBox.left)
    .map(({ el }) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.className ? '.' + String(el.className).split(' ')[0] : ''));
  const buttons = [...row.querySelectorAll('button')].filter(shown);
  const marks = buttons.filter(b => b.classList.contains('replay-mark'));
  const toggle = s.toggle ? document.querySelector(s.toggle) : null;
  const others = buttons.filter(b => !b.classList.contains('replay-mark') && b !== toggle);
  const boxes = buttons.map(b => ({ text: b.textContent, ...box(b) }));
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5) overlaps.push(a.text + ' / ' + b.text);
  }
  const diamonds = marks.map(b => {
    const before = getComputedStyle(b, '::before');
    return { text: b.textContent, ok: before.content === '""' && before.transform !== 'none' && parseFloat(before.borderTopWidth) > 0 && parseFloat(before.width) > 0 };
  });
  const toggleBox = toggle && shown(toggle) ? box(toggle) : null;
  return {
    gap: rowBox.top - aboveBox.bottom, between,
    firstLeft: marks[0] ? box(marks[0]).left : null, aboveLeft: aboveBox.left, aboveRight: aboveBox.right,
    toggle: toggleBox && { right: toggleBox.right, inRow: row.contains(toggle),
      sameLine: marks[0] ? Math.min(toggleBox.bottom, box(marks[0]).bottom) - Math.max(toggleBox.top, box(marks[0]).top) > 0 : true },
    marks: marks.map(b => b.textContent), others: others.map(b => b.textContent), overlaps, diamonds,
    heights: boxes.map(b => [b.text, Math.round(b.height * 10) / 10]),
    scroll: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
  };
}, screen);

/** Puts the playhead at the start, so pressing a moment has to move it. */
const rewind = (page, timeline) => page.evaluate(sel => {
  const slider = document.querySelector(sel + ' input[type=range]');
  slider.value = '0';
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}, timeline);

/** Presses the moment button at `index` and reports whether the timeline (or, on TideWire, the pictures) moved to it. */
async function press(page, screen, index) {
  const label = await page.evaluate((row, i) => document.querySelectorAll(row + ' .replay-mark')[i].textContent, screen.row, index);
  if (!screen.timeline) {
    const before = await page.evaluate(() => [...document.querySelectorAll('.capture-pair .replay-views img')].map(img => img.src).join(' '));
    await page.evaluate((row, i) => document.querySelectorAll(row + ' .replay-mark')[i].click(), screen.row, index);
    const moved = await page.waitForFunction((row, i, before) => {
      const b = document.querySelectorAll(row + ' .replay-mark')[i];
      const now = [...document.querySelectorAll('.capture-pair .replay-views img')].map(img => img.src).join(' ');
      return b.getAttribute('aria-pressed') === 'true' && b.classList.contains('at-moment') && now && now !== before
        && document.querySelector('.capture-pair [role=status]').textContent.startsWith('Step ' + b.id.slice(-3));
    }, { timeout: 10000 }, screen.row, index, before).then(() => true, () => false);
    return { label, ok: moved, detail: moved ? 'both pictures changed' : 'pictures did not change' };
  }
  await rewind(page, screen.timeline);
  await page.evaluate((row, i) => document.querySelectorAll(row + ' .replay-mark')[i].click(), screen.row, index);
  // A moment button is filled once the playhead is on it; the six walks glide there, so wait for the playhead to settle.
  const settled = await page.waitForFunction((row, i, timeline) => {
    const b = document.querySelectorAll(row + ' .replay-mark')[i];
    const t = document.querySelector(timeline);
    return b.classList.contains('at-moment') && t.dataset.playing !== 'true';
  }, { timeout: 10000 }, screen.row, index, screen.timeline).then(() => true, () => false);
  const where = await page.evaluate((row, i, timeline) => {
    const slider = document.querySelector(timeline + ' input[type=range]');
    const value = Number(slider.value), last = Number(slider.max);
    // One pin per moment; the six walks show one walk, and so one pin, at a time.
    const pins = document.querySelectorAll(timeline + ' .replay-pins i');
    const pin = pins.length === 1 ? pins[0] : pins[i];
    // Centre of the pin against the moment's share of the range the playhead travels (8 px inside each end of the track).
    const track = document.querySelector(timeline + ' .replay-track').getBoundingClientRect();
    const pinBox = pin?.getBoundingClientRect();
    const expected = track.left + 8 + (track.width - 16) * value / Math.max(last, 1);
    return { value, last, pin: pin ? Math.round(parseFloat(pin.style.left) * last / 100) : null, lit: !!pin?.classList.contains('at-moment'),
      others: [...pins].filter(p => p !== pin && p.classList.contains('at-moment')).length,
      centre: pinBox ? pinBox.left + pinBox.width / 2 : null, expected };
  }, screen.row, index, screen.timeline);
  const off = where.centre === null ? null : Math.abs(where.centre - where.expected);
  const ok = settled && where.value > 0 && where.pin !== null && where.lit && where.others === 0
    && Math.abs(where.value - where.pin) <= 1 && off <= 2;
  return { label, ok,
    detail: 'timeline at ' + where.value + ' of ' + where.last + ', moment pin at ' + where.pin + (where.lit ? ' (filled)' : ' (not filled)')
      + ', pin centre ' + (off === null ? 'missing' : off.toFixed(1) + ' px from its share of the track') };
}
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  for (const width of WIDTHS) {
    for (const screen of SCREENS) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewport({ width, height: 900 });
      const tag = width + ' px · ' + screen.name;
      try {
        await page.goto(new URL(screen.query, base).href);
        if (screen.open) {
          await page.waitForSelector('.capture-sample');
          await page.evaluate(text => [...document.querySelectorAll('.capture-sample')].find(b => b.textContent === text).click(), screen.open);
          await page.waitForSelector(screen.row + ' .replay-mark', { visible: true, timeout: 30000 });
        }
        await page.waitForSelector(screen.row + ' .replay-mark', { visible: true, timeout: 30000 });
        if (!screen.timeline) await page.waitForFunction(() => document.querySelectorAll('.capture-pair .replay-views img').length === 2, { timeout: 10000 });
        const m = await measure(page, screen);
        if (m.missing) { check(tag + ': moments row found', false, 'missing ' + m.missing); continue; }
        const under = screen.timeline ? 'timeline' : 'heading';
        check(tag + ': moments row is the next visible thing under the ' + under, m.between.length === 0 && m.gap >= -1 && m.gap < 40,
          'gap ' + m.gap.toFixed(1) + ' px' + (m.between.length ? ', between: ' + m.between.join(', ') : ''));
        check(tag + ': first moment button starts at the ' + under + '’s left edge', m.firstLeft !== null && Math.abs(m.firstLeft - m.aboveLeft) <= 1,
          'button ' + m.firstLeft?.toFixed(1) + ' px, ' + under + ' ' + m.aboveLeft.toFixed(1) + ' px');
        if (screen.toggle && width === 1280) check(tag + ': comparison toggle in the row, right edge at the timeline’s right edge',
          !!m.toggle && m.toggle.inRow && m.toggle.sameLine && Math.abs(m.toggle.right - m.aboveRight) <= 1,
          m.toggle ? 'toggle ' + m.toggle.right.toFixed(1) + ' px, timeline ' + m.aboveRight.toFixed(1) + ' px' : 'no toggle shown');
        check(tag + ': nothing but moments and the toggle in the row', m.others.length === 0, m.others.join(', '));
        check(tag + ': no button overlaps another', m.overlaps.length === 0, m.overlaps.join('; '));
        check(tag + ': no sideways scroll', m.scroll[0] <= m.scroll[1], 'scrollWidth ' + m.scroll[0] + ' of ' + m.scroll[1]);
        if (width === 375) check(tag + ': every button in the row is at least 44 px tall', m.heights.every(([, h]) => h >= 44),
          m.heights.map(([t, h]) => t + ' ' + h).join(', '));
        check(tag + ': every moment button shows the diamond', m.diamonds.length > 0 && m.diamonds.every(d => d.ok),
          m.diamonds.filter(d => d.ok).length + ' of ' + m.diamonds.length + ' (' + m.marks.join(', ') + ')');
        if (screen.timeline) {
          const pinCount = await page.evaluate(s => document.querySelectorAll(s.timeline + ' .replay-track .replay-pins i').length, screen);
          const perWalk = screen.name === 'Six walks';
          check(tag + ': one pin on the track per moment button', perWalk ? pinCount === 1 : pinCount === m.marks.length,
            pinCount + ' pins, ' + m.marks.length + ' moment buttons' + (perWalk ? ' (one walk, and so one pin, shown at a time)' : ''));
        }
        if (screen.picture) {
          const order = await page.evaluate(s => {
            const t = document.querySelector(s.timeline).getBoundingClientRect(), f = document.querySelector(s.picture).getBoundingClientRect();
            return { timelineBottom: t.bottom + scrollY, pictureTop: f.top + scrollY };
          }, screen);
          check(tag + ': timeline is above the first picture', order.timelineBottom <= order.pictureTop,
            'timeline ends at ' + order.timelineBottom.toFixed(0) + ' px, first picture starts at ' + order.pictureTop.toFixed(0) + ' px');
        }
        for (let i = 0; i < m.marks.length; i++) {
          const r = await press(page, screen, i);
          check(tag + ': pressing ' + r.label + ' goes to that moment', r.ok, r.detail);
        }
        if (screen.toggle === '#la-compare' && width === 1280) {
          await page.click('#la-compare');
          const open = await page.evaluate(() => {
            const row = document.querySelector('#la-comparison-actions'), second = document.querySelector('#la-findings');
            return { next: row.nextElementSibling === second, shown: !second.hidden && second.getBoundingClientRect().height > 0,
              parts: [...second.children].filter(c => !c.hidden).map(c => c.id) };
          });
          check(tag + ': opening the comparison shows its second row under the moments row', open.next && open.shown && open.parts.length === 3
            && open.parts[0] === 'la-change-note' && open.parts[1].startsWith('la-play-') && open.parts[2] === 'la-six-walks', open.parts.join(', '));
        }
        check(tag + ': no page errors', errors.length === 0, errors.join('; '));
      } catch (error) {
        check(tag + ': screen opened', false, error.message);
      } finally {
        await page.close();
      }
    }
  }
} catch (error) {
  check('browser started', false, error.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  console.log(passed + ' passed, ' + failed + ' failed, ' + (passed + failed) + ' checks');
  if (failed) process.exitCode = 1;
}
