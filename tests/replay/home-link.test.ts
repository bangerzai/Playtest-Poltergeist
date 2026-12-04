import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../../index.html?raw';
import { GUIDE_SEEN_KEY } from '../../src/ui/ghostGuide';
import { HOME_HREF, homeShown, mountHome, setHomeCurrent } from '../../src/ui/home';
import { buildJudgeEntrance, JUDGE_BACK_TO_START } from '../../src/ui/judge';

const body = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, '');
/** A 2D context that accepts every call: each call or property read gives back the same stand-in, which reads as 0. */
const anything: unknown = new Proxy(function () {}, {
  get: (_t, prop) => (prop === Symbol.toPrimitive ? () => 0 : prop === 'then' ? undefined : anything),
  apply: () => anything,
  set: () => true,
});
const realGetContext = HTMLCanvasElement.prototype.getContext;

const home = () => document.getElementById('home-link') as HTMLAnchorElement | null;
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Loads the page at `search` the way the browser does: index.html, then src/main.ts. */
async function open(search: string): Promise<void> {
  history.replaceState(null, '', '/' + search);
  document.body.innerHTML = body;
  vi.resetModules();
  await import('../../src/main');
}

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => anything) as unknown as typeof realGetContext;
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('Path2D', function () { return anything; });
  localStorage.setItem(GUIDE_SEEN_KEY, '1');
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('which modes get the way back to the start', () => {
  it.each([
    ['', true],
    ['?mode=judge', true],
    ['?mode=judge&case=foyer', true],
    ['?case=foyer', true],
    ['?mode=reviewer&mode=judge', true],
    ['?mode=playtest', false],
    ['?mode=judge&mode=playtest', false],
    ['?mode=reviewer', false],
    ['?mode=reviewer&case=foyer', false],
  ])('%s → %s', (search, shown) => {
    expect(homeShown(search)).toBe(shown);
    document.body.innerHTML = body;
    const link = mountHome(search);
    expect(!!link).toBe(shown);
    expect(!!home()).toBe(shown);
    expect(!!document.querySelector('h1 a')).toBe(shown);
    // The name is the page's <h1> either way, with its ghost mark.
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(document.querySelector('h1')!.textContent).toBe('Playtest Poltergeist');
    expect(document.querySelector('h1 .la-sheet-mark')).not.toBeNull();
  });

  it('wraps the name in a link, puts Home beside it, and mounts only once', () => {
    document.body.innerHTML = body;
    const first = mountHome('?mode=judge')!;
    expect(mountHome('?mode=judge')).toBe(first);
    expect(document.querySelectorAll('#home-link')).toHaveLength(1);
    const name = document.querySelector('h1 > a.home-name')!;
    expect(name.getAttribute('href')).toBe(HOME_HREF);
    expect(name.textContent).toBe('Playtest Poltergeist');
    expect(name.querySelector('.la-sheet-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(first.getAttribute('href')).toBe('?mode=judge');
    expect(first.textContent).toBe('Home');
    expect(document.querySelector('h1')!.nextElementSibling).toBe(first);
    expect(first.hasAttribute('aria-current')).toBe(false);
    setHomeCurrent(true);
    expect(first.getAttribute('aria-current')).toBe('page');
    setHomeCurrent(false);
    expect(first.hasAttribute('aria-current')).toBe(false);
  });
});

describe('Home on every screen', () => {
  const replayScreens: [string, string][] = [
    ['?mode=judge', '#belfry-replay'],
    ['?mode=judge&replay=belfry', '#belfry-replay'],
    ['?mode=judge&case=belfry', '#belfry-entrance'],
    ['?mode=judge&case=lantern', '#lantern'],
    ['?mode=judge&replay=study', '#lantern'],
    ['?mode=judge&replay=tidewire', '.replay-masthead'],
    ['?mode=judge&replay=frames', '.replay-masthead'],
    ['?mode=judge&replay=capture', '#capture-desk'],
  ];

  it.each(replayScreens)('%s: Home links to the start, directly after the name, left of the header controls', async (search, ready) => {
    await open(search);
    await vi.waitFor(() => expect(document.querySelector(ready)).not.toBeNull());
    const mast = document.querySelector('.replay-masthead')!;
    expect(mast).not.toBeNull();
    const link = home()!;
    expect(link.getAttribute('href')).toBe('?mode=judge');
    expect(link.textContent).toBe('Home');
    expect(mast.querySelector('h1 > a.home-name')?.getAttribute('href')).toBe('?mode=judge');
    // Name, then Home, in the first box of the header; the header's own controls follow it.
    const bar = mast.firstElementChild!;
    expect(bar.id).toBe('home-bar');
    expect([...bar.children].map((c) => c.tagName + (c.id ? '#' + c.id : ''))).toEqual(['H1', 'A#home-link']);
    expect(mast.lastElementChild!.classList.contains('replay-record')).toBe(true);
    expect(document.querySelectorAll('h1')).toHaveLength(1);
  });

  it('the ghost guide puts Guide me between Home and the record button', async () => {
    localStorage.clear();
    await open('?mode=judge');
    const mast = document.querySelector('.replay-masthead')!;
    expect([...mast.children].map((c) => c.id)).toEqual(['home-bar', 'ghost-guide-again', 'belfry-record-run']);
  });

  it('the foyer entrance has Home at the top and the line back to the start on its card', async () => {
    await open('?mode=judge&case=foyer');
    const link = home()!;
    expect(link.getAttribute('href')).toBe('?mode=judge');
    expect(link.closest('main')).not.toBeNull();
    expect(link.hasAttribute('aria-current')).toBe(false);
    const line = byId('judge-earlier');
    expect(line.closest('#judge-entrance')).not.toBeNull();
    expect(line.textContent).toBe('This is the earlier foyer case. Back to the start');
    expect(byId('judge-back-to-start').getAttribute('href')).toBe('?mode=judge');
    // The screens behind the entrance keep Home: it sits outside the entrance card.
    byId('judge-open-recording').click();
    expect(byId('judge-entrance').hidden).toBe(true);
    expect(home()!.closest('[hidden]')).toBeNull();
  });

  it('the foyer room without judge mode still has Home', async () => {
    await open('?case=foyer');
    expect(home()?.getAttribute('href')).toBe('?mode=judge');
  });

  it.each(['?mode=playtest', '?mode=reviewer', '?mode=judge&mode=playtest'])('%s: no Home and no link on the name', async (search) => {
    await open(search);
    expect(home()).toBeNull();
    expect(document.querySelector('h1 a')).toBeNull();
    expect(document.querySelector('h1')!.textContent).toBe('Playtest Poltergeist');
  });
});

describe('Home says when the start is showing', () => {
  it.each(['?mode=judge', '?mode=judge&replay=belfry'])('%s: the scripted Belfry replay is the start', async (search) => {
    await open(search);
    expect(byId('belfry-replay-kind').textContent).toBe('Scripted replay');
    expect(home()!.getAttribute('aria-current')).toBe('page');
    expect(home()!.getAttribute('href')).toBe('?mode=judge');
  });

  it('is cleared when the Belfry case swaps to another screen, and set again on the scripted replay', async () => {
    await open('?mode=judge&case=belfry');
    expect(document.getElementById('belfry-entrance')).not.toBeNull();
    expect(home()!.hasAttribute('aria-current')).toBe(false);
    byId('belfry-inspect').click();
    expect(home()!.getAttribute('aria-current')).toBe('page');
    byId('belfry-replay-back').click();
    expect(document.getElementById('belfry-entrance')).not.toBeNull();
    expect(home()!.hasAttribute('aria-current')).toBe(false);
    byId('belfry-play').click();
    expect(document.getElementById('belfry-play-screen')).not.toBeNull();
    expect(home()!.hasAttribute('aria-current')).toBe(false);
  });

  it('is cleared when the start opens Record a playtest', async () => {
    await open('?mode=judge');
    expect(home()!.getAttribute('aria-current')).toBe('page');
    byId('belfry-record-run').click();
    expect(document.getElementById('belfry-play-screen')).not.toBeNull();
    expect(home()!.hasAttribute('aria-current')).toBe(false);
  });

  it.each([
    ['?mode=judge&replay=study', '#lantern'],
    ['?mode=judge&replay=capture', '#capture-desk'],
    ['?mode=judge&replay=tidewire', '.replay-masthead'],
    ['?mode=judge&case=foyer', '#judge-entrance'],
  ])('%s: Home is an ordinary link', async (search, ready) => {
    await open(search);
    await vi.waitFor(() => expect(document.querySelector(ready)).not.toBeNull());
    expect(home()!.hasAttribute('aria-current')).toBe(false);
  });
});

describe('the foyer entrance card', () => {
  it('says it is the earlier foyer case and links back to the start', () => {
    const entrance = buildJudgeEntrance({ onPlay: () => {}, onInspect: () => {} });
    const line = entrance.element.querySelector('#judge-earlier')!;
    expect(line.textContent).toBe('This is the earlier foyer case. ' + JUDGE_BACK_TO_START);
    const link = line.querySelector('a')!;
    expect(link.id).toBe('judge-back-to-start');
    expect(link.textContent).toBe('Back to the start');
    expect(link.getAttribute('href')).toBe('?mode=judge');
    // It sits under the choices and above the note about this device.
    expect(line.nextElementSibling?.id).toBe('judge-local');
  });
});

describe('the demo game pages', () => {
  it.each(['index.html', 'webgl.html'])('%s links back to Playtest Poltergeist once', async (file) => {
    const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
    const page = readFileSync('public/recorder-demo/' + file, 'utf8');
    const doc = new DOMParser().parseFromString(page, 'text/html');
    const links = [...doc.querySelectorAll('a')].filter((a) => a.getAttribute('href') === '../?mode=judge');
    expect(links).toHaveLength(1);
    expect(links[0].id).toBe('poltergeist-home');
    expect(links[0].textContent).toContain('Playtest Poltergeist');
    // The capture screen link is still there.
    expect(doc.querySelector('a[href="../?mode=judge&replay=capture"]')).not.toBeNull();
  });
});
