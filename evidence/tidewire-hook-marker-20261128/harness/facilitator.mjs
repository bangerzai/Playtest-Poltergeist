import http from 'node:http';
import { mkdir, readFile, writeFile, appendFile, mkdtemp } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const project = dirname(dirname(fileURLToPath(import.meta.url)));
const scratch = resolve(process.env.TOUCH_CAPTURE_ROOT);
const game = resolve(process.env.TOUCH_BUILD_ROOT);
const port = Number(process.env.TIDEWIRE_PERSONA_PORT ?? 4373);
const base = 'http://127.0.0.1:' + port;
const portUrl = base + '/game/';
const width = 1280;
const height = 720;
const gestureLimit = 32;
const activeTimeLimitMs = 120000;
const journalName = 'journal.jsonl';
await mkdir(scratch, { recursive: true });
const run = await mkdtemp(join(scratch, 'persona-'));
process.env.TEMP = process.env.TMP = run;
const playwright = process.env.TIDEWIRE_PLAYWRIGHT ?? resolve(project, '..', '.tools', 'playwright-core', 'index.mjs');
const library = await import(pathToFileURL(playwright).href);
const { chromium } = library.default ?? library;
const browser = await chromium.launch({
  executablePath: process.env.TIDEWIRE_CHROME ?? 'D:/GitHub/StuntDepartment/Web/.browsers/chromium-1255/chrome-win64/chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const sessions = new Map();
const mediaTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
const allowedKeys = /^(?:[a-z0-9]|Arrow(?:Up|Down|Left|Right)|Space|Escape|Enter|Tab|Shift|Backspace)$/i;
const sleep = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));

async function advance(session, ms) {
  if (session.freeze) await session.page.clock.runFor(ms);
  else await sleep(ms);
}

function point(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= width || y >= height) {
    throw new Error('Use coordinates inside the 1280 × 720 screenshot.');
  }
  return { x, y };
}

function duration(value) {
  if (!Number.isInteger(value) || value < 1 || value > 5000) {
    throw new Error('Supply a real-time duration of 1–5000 ms.');
  }
  return value;
}

function keysFor(action) {
  if (!Array.isArray(action.keys) || !action.keys.length || action.keys.length > 5 ||
      new Set(action.keys).size !== action.keys.length ||
      !action.keys.every(key => typeof key === 'string' && allowedKeys.test(key))) {
    throw new Error('Supply one to five distinct ordinary keys in the keys array.');
  }
  return action.keys;
}

async function movePointer(session, action, touch) {
  const { page, cdp } = session;
  const start = point(action.x, action.y);
  const finish = point(action.toX ?? action.x, action.toY ?? action.y);
  const ms = duration(action.ms);
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
  }
  try {
    const steps = Math.ceil(ms / 50);
    for (let step = 1; step <= steps; step++) {
      await advance(session, Math.floor(ms * step / steps) - Math.floor(ms * (step - 1) / steps));
      if (finish.x === start.x && finish.y === start.y) continue;
      const x = start.x + (finish.x - start.x) * step / steps;
      const y = start.y + (finish.y - start.y) * step / steps;
      if (touch) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      } else {
        await page.mouse.move(x, y);
      }
    }
  } finally {
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.up();
    }
  }
}

async function applyAction(session, action) {
  const { page, touch } = session;
  switch (action.type) {
    case 'look':
      return;
    case 'click':
    case 'tap': {
      const { x, y } = point(action.x, action.y);
      if (action.type === 'click') await page.mouse.click(x, y);
      else if (touch) await page.touchscreen.tap(x, y);
      else throw new Error('Open the session with touch enabled to tap.');
      return;
    }
    case 'keys': {
      const keys = keysFor(action);
      const ms = duration(action.ms);
      const pressed = [];
      try {
        for (const key of keys) {
          await page.keyboard.down(key);
          pressed.push(key);
        }
        await advance(session, ms);
      } finally {
        for (const key of pressed.reverse()) await page.keyboard.up(key);
      }
      return;
    }
    case 'wait':
      await advance(session, duration(action.ms));
      return;
    case 'drag':
    case 'touch': {
      if (action.type === 'touch' && !touch) throw new Error('Open the session with touch enabled.');
      await movePointer(session, action, action.type === 'touch');
      return;
    }
    case 'wheel': {
      const { x, y } = point(action.x, action.y);
      if (!Number.isFinite(action.deltaY) || Math.abs(action.deltaY) > 3000) {
        throw new Error('Supply deltaY between -3000 and 3000.');
      }
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, action.deltaY);
      return;
    }
    default:
      throw new Error('Action types are look, click, tap, keys, wait, drag, touch, and wheel.');
  }
}

async function record(session, action, activeMs, failure) {
  const index = String(++session.index).padStart(3, '0');
  const observed = await session.page.evaluate(() => {
    const state = window.tidewire?.state();
    if (!state) return {};
    const gameplay=state.gameplay;
    const cue=document.querySelector('#touch-hook-feedback');
    return {mode:state.attempt?.mode, seed:state.attempt?.seed??state.configuration?.seed, phase:state.attempt?.phase, seconds:state.attempt?.time, action:gameplay?.action??null, attached:gameplay?.attachedId??null, ready:gameplay?.magneticReady??false, deckCargo:gameplay?.deckCargoCount??0, cue:cue && !cue.hidden ? cue.textContent : '', hero:state.hero, hook:gameplay?.hookPosition, roof:gameplay?.pickup?.position};
  });
  await appendFile(join(session.dir,'observer.jsonl'), JSON.stringify({step:index,hit:session.hit??null,...observed})+'\n');
  const path = join(session.dir, index + '.png');
  if (action.type !== 'look' || !session.freeze || !session.lastImage) session.lastImage = await session.page.screenshot({ timeout: 20000 });
  await writeFile(path, session.lastImage);
  const item = { id: session.id, step: index, action, screenshot: path, activeMs,
    usedGestures: session.usedGestures, usedActiveMs: session.usedActiveMs, frozenBetweenDecisions: session.freeze };
  if (failure) item.error = failure;
  await appendFile(join(session.dir, journalName), JSON.stringify(item) + '\n');
  return item;
}

async function start(id, body) {
  if (sessions.has(id)) throw new Error('Session already exists. Use act or choose a fresh ID.');
  const usedGestures = body.usedGestures ?? 0;
  const usedActiveMs = body.usedActiveMs ?? 0;
  if (![usedGestures, usedActiveMs].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('Provide nonnegative prior counts for a recovered session.');
  }
  sessions.set(id, null);
  const dir = join(run, id);
  let context;
  try {
    await mkdir(dir);
    context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      hasTouch: body.touch === true,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const session = { id, dir, context, page, cdp, index: 0, busy: false, usedGestures, usedActiveMs,
      freeze: body.freeze !== false, touch: body.touch === true };
    page.on('download', async download => {
      try {
        const name = download.suggestedFilename().replace(/[^a-z0-9_.-]/gi, '_');
        await download.saveAs(join(dir, 'download-' + session.index + '-' + name));
      } catch (error) {
        console.error('Download from ' + id + ': ' + error.message);
      }
    });
    if (session.freeze) {
      // Pause before navigation so all game frames share the controlled clock.
      const now = Date.now();
      await page.clock.install({ time: now });
      await page.clock.pauseAt(now + 1000);
    }
    await page.goto(portUrl, { waitUntil: 'load', timeout: 15000 });
    await advance(session, 2000);
    const result = await record(session, { type: 'start', touch: session.touch }, null);
    sessions.set(id, session);
    return result;
  } catch (error) {
    await context?.close();
    sessions.delete(id);
    throw error;
  }
}

async function act(session, action) {
  if (session.busy) throw new Error('Wait for the preceding decision to finish.');
  session.busy = true;
  try {
    if (action.type === 'look') return await record(session, action, 0);
    const gestures = action.type === 'keys' ? keysFor(action).length : Number(action.type !== 'wait');
    const requestedMs = ['keys', 'wait', 'touch', 'drag'].includes(action.type) ? duration(action.ms) : 0;
    if (session.usedGestures >= gestureLimit || session.usedGestures + gestures > gestureLimit ||
        session.usedActiveMs + requestedMs + 100 > activeTimeLimitMs) {
      throw new Error('Playtest budget reached. Review the last frame and close the session.');
    }
    session.hit = (action.type==='tap'||action.type==='touch') ? await session.page.evaluate(([x,y])=>{
      const el=document.elementFromPoint(x,y);
      const button=el?.closest('button');
      return {id:button?.id??null,label:button?.getAttribute('aria-label')??button?.textContent?.trim()??null,flightKey:button?.dataset.flightKey??null};
    },[action.x,action.y]) : null;
    const then = performance.now();
    session.usedGestures += gestures;
    let failure;
    try {
      await applyAction(session, action);
      await advance(session, 100);
    } catch (error) {
      failure = error.message;
    }
    const activeMs = session.freeze ? requestedMs + 100 : Math.round(performance.now() - then);
    session.usedActiveMs += activeMs;
    return await record(session, action, activeMs, failure);
  } finally {
    session.busy = false;
  }
}

async function readBody(request) {
  let body = '';
  for await (const data of request) {
    body += data;
    if (body.length > 8192) throw new Error('Action body is too large.');
  }
  return body ? JSON.parse(body) : {};
}

const server = http.createServer(async (request, reply) => {
  const pathname = new URL(request.url, base).pathname;
  try {
    if (request.method === 'GET' && pathname.startsWith('/game/')) {
      const path = resolve(game, decodeURIComponent(pathname.slice(6)) || 'index.html');
      if (!path.startsWith(game + sep) || !(extname(path) in mediaTypes)) {
        reply.writeHead(404).end();
        return;
      }
      const data = await readFile(path).catch(() => null);
      if (!data) reply.writeHead(404).end();
      else reply.writeHead(200, { 'Content-Type': mediaTypes[extname(path)] }).end(data);
      return;
    }
    if (request.method === 'POST' && pathname === '/shutdown') {
      reply.writeHead(200).end('Stopping facilitator.');
      server.close();
      await browser.close();
      return;
    }
    const route = /^\/(start|act|close)\/([a-z0-9][a-z0-9-]{0,49})$/.exec(pathname);
    if (request.method !== 'POST' || !route) {
      reply.writeHead(404).end();
      return;
    }
    const [, operation, id] = route;
    let result;
    if (operation === 'start') {
      result = await start(id, await readBody(request));
    } else {
      const session = sessions.get(id);
      if (!session) throw new Error('Start the session first.');
      if (operation === 'act') {
        result = await act(session, await readBody(request));
      } else {
        if (session.busy) throw new Error('Wait for the preceding decision to finish.');
        await session.context.close();
        sessions.delete(id);
        result = { id, closed: true, journal: join(session.dir, journalName) };
      }
    }
    reply.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
  } catch (error) {
    reply.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: error.message }));
  }
});
await new Promise((ready, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', ready);
}).catch(async error => {
  await browser.close();
  throw error;
});
await writeFile(join(run, 'server.json'), JSON.stringify({ base, run, pid: process.pid }) + '\n');
console.log(JSON.stringify({ base, run, pid: process.pid }));
