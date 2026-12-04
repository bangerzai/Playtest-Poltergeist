import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../../index.html?raw';
import { OWN_GAME_SNIPPET, startCaptureDesk, type CaptureDeskHandle } from '../../src/capture/captureDesk';
import { GUIDE_SEEN_KEY } from '../../src/ui/ghostGuide';
import { OWN_GAME_HREF } from '../../src/ui/ownGame';

const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
const read = (path: string) => readFileSync(path, 'utf8');
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const section = () => byId<HTMLDetailsElement>('capture-own-game');

describe('How to record your own game, on the capture screen', () => {
  let desk: CaptureDeskHandle;
  const mount = () => {
    document.body.innerHTML = '<main><h1>Playtest Poltergeist</h1><div id="lantern-host"></div></main>';
    desk = startCaptureDesk(byId('lantern-host'));
  };
  afterEach(() => {
    desk?.destroy();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
  });

  it('is a closed section directly after the line that offers the demo game', () => {
    mount();
    const own = section();
    expect(own.tagName).toBe('DETAILS');
    expect(own.classList.contains('capture-own-game')).toBe(true);
    expect(own.open).toBe(false);
    expect(own.previousElementSibling?.matches('p.capture-start')).toBe(true);
    expect(own.querySelector('summary')!.textContent).toBe('How to record your own game');
  });

  it('gives the steps in order, with the download and the full instructions', () => {
    mount();
    const own = section();
    expect([...own.children].map(c => c.tagName)).toEqual(['SUMMARY', 'P', 'OL', 'P', 'P']);
    const steps = [...own.querySelectorAll('ol > li')];
    expect(steps).toHaveLength(4);
    expect(steps[0].textContent).toContain('Copy poltergeist-recorder.js beside your game.');
    const file = byId<HTMLAnchorElement>('capture-own-game-file');
    expect(steps[0].contains(file)).toBe(true);
    expect(file.textContent).toBe('Download poltergeist-recorder.js');
    expect(file.getAttribute('href')).toBe(import.meta.env.BASE_URL + 'recorder-demo/poltergeist-recorder.js');
    expect(file.hasAttribute('download')).toBe(true);
    expect(steps[1].querySelector('pre > code')!.textContent).toBe(OWN_GAME_SNIPPET);
    expect(steps[2].textContent).toContain('.poltergeist.zip');
    expect(steps[3].textContent).toContain('Open the file on this screen.');
    const docs = byId<HTMLAnchorElement>('capture-own-game-docs');
    expect(docs.textContent).toBe('Full instructions on GitHub');
    expect(docs.href).toBe('https://github.com/bangerzai/Playtest-Poltergeist/blob/main/tools/poltergeist-recorder/README.md');
    expect(docs.target).toBe('_blank');
    expect(docs.rel).toBe('noopener');
  });

  it('opens on #capture-own-game, on load and on hashchange, with focus on its summary', () => {
    history.replaceState(null, '', '/?mode=judge&replay=capture#capture-own-game');
    mount();
    expect(section().open).toBe(true);
    expect(document.activeElement).toBe(section().querySelector('summary'));
    desk.destroy();

    history.replaceState(null, '', '/?mode=judge&replay=capture');
    mount();
    expect(section().open).toBe(false);
    location.hash = '#capture-own-game';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(section().open).toBe(true);
    expect(document.activeElement).toBe(section().querySelector('summary'));
  });
});

describe('the snippet matches the recorder', () => {
  const types = read('public/recorder-demo/poltergeist-recorder.d.ts');
  const source = read('public/recorder-demo/poltergeist-recorder.js');

  it.each(['createRecorder', 'start', 'mark', 'stop', 'save'])('%s is in the snippet and declared', name => {
    expect(OWN_GAME_SNIPPET).toMatch(new RegExp(`\\b${name}\\(`));
    const declared = name === 'createRecorder' ? /export declare function createRecorder\(/ : new RegExp(`^\\s+${name}\\(`, 'm');
    expect(types).toMatch(declared);
  });

  it('uses only declared options, and names the file the way save() does', () => {
    const options = OWN_GAME_SNIPPET.match(/createRecorder\(canvas, \{ (.*) \}\)/)![1].split(', ').map(o => o.split(':')[0]);
    expect(options).toEqual(['game', 'build', 'keyTarget']);
    for (const option of options) expect(types).toMatch(new RegExp(`^\\s+${option}\\?:`, 'm'));
    expect(source).toContain(`const name = slug(game) + '-' + slug(build) + (video ? '.poltergeist.zip' : '.poltergeist.json');`);
    expect(OWN_GAME_SNIPPET).toContain('my-game-a.poltergeist.zip');
  });
});

describe('the demo game pages link to it', () => {
  it.each(['public/recorder-demo/index.html', 'public/recorder-demo/webgl.html'])('%s', path => {
    const doc = new DOMParser().parseFromString(read(path), 'text/html');
    const link = doc.getElementById('own-game-how') as HTMLAnchorElement;
    expect(link.textContent).toBe('see how');
    expect(link.getAttribute('href')).toBe('../?mode=judge&replay=capture#capture-own-game');
    expect(link.parentElement!.textContent).toBe('To put this recorder in your own game, see how.');
    expect(link.parentElement!.previousElementSibling!.textContent).toMatch(/^Then open the file in Poltergeist’s capture screen/);
  });
});

describe('the play screens end with the line', () => {
  const body = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/g, '');
  const anything: unknown = new Proxy(function () {}, {
    get: (_t, prop) => (prop === Symbol.toPrimitive ? () => 0 : prop === 'then' ? undefined : anything),
    apply: () => anything,
    set: () => true,
  });
  const realGetContext = HTMLCanvasElement.prototype.getContext;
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

  const focusable = (root: Element) => [...root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')]
    .filter(e => e.tabIndex >= 0);
  const expectLast = (screenId: string, linkId: string) => {
    const screen = byId(screenId);
    const link = byId<HTMLAnchorElement>(linkId);
    const note = link.closest('p')!;
    expect(note.className).toBe('own-game-note');
    expect(note.textContent).toBe('Want to record your own game? See how.');
    expect(link.textContent).toBe('See how');
    expect(link.getAttribute('href')).toBe(OWN_GAME_HREF);
    expect(OWN_GAME_HREF).toBe('?mode=judge&replay=capture#capture-own-game');
    // Last in document order, and last in tab order (no positive tabindex anywhere on the screen).
    let last: Element = screen;
    while (last.lastElementChild) last = last.lastElementChild;
    expect(note.contains(last)).toBe(true);
    const tabbable = focusable(screen);
    expect(tabbable.every(e => e.tabIndex === 0)).toBe(true);
    expect(tabbable.at(-1)).toBe(link);
  };

  it('Belfry: Record a playtest', async () => {
    await open('?mode=judge');
    byId('belfry-record-run').click();
    expectLast('belfry-play-screen', 'belfry-own-game');
  });

  it('Belfry: Play the crossing', async () => {
    await open('?mode=judge&case=belfry');
    byId('belfry-play').click();
    expectLast('belfry-play-screen', 'belfry-own-game');
  });

  it('Archive: Record a playtest', async () => {
    await open('?mode=judge&replay=lantern');
    byId('la-record-run').click();
    expectLast('la-play', 'la-own-game');
  });
});
