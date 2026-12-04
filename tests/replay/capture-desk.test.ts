import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readCaptureFile, startCaptureDesk, type CaptureDeskHandle } from '../../src/capture/captureDesk';
import { MAX_CAPTURE_BYTES } from '../../src/capture/format';
import { makeCapture } from './capture-fixture';

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing #' + id);
  return el as T;
};
const frame = (n: number): string => `data:image/jpeg;base64,${btoa('frame' + n)}`;

function numbered(build: string, times: number[], marks: { t: number; label: string }[], size = { width: 480, height: 270 }) {
  return makeCapture({ build, size, marks, frames: times.map((t, i) => ({ t, image: frame(i + (build === 'b' ? 100 : 0)) })) });
}

const a = numbered('a', [0, 250, 500, 750, 1000, 1250], [{ t: 750, label: 'takeoff' }]);
const b = numbered('b', [0, 250, 500, 750, 1000, 1250], [{ t: 500, label: 'takeoff' }]);

let desk: CaptureDeskHandle;
beforeEach(() => {
  document.body.innerHTML = '<main><h1>Playtest Poltergeist</h1><div id="lantern-host"></div></main>';
  desk = startCaptureDesk(byId('lantern-host'));
});
afterEach(() => {
  desk.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const key = (k: string) => byId('capture-time').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

describe('capture screen', () => {
  it('starts with a way in and the demo game, and makes no claim about attention', () => {
    expect(byId('capture-file-a').getAttribute('accept')).toContain('.json');
    expect(byId<HTMLInputElement>('capture-file-b').disabled).toBe(true);
    const link = [...document.querySelectorAll('a')].find(l => l.textContent === 'Record one in the demo game.');
    expect(link?.getAttribute('href')).toContain('recorder-demo/index.html');
    expect(document.body.textContent).toContain('No capture yet?');
    expect(document.body.textContent).toContain('It does not show what the player noticed.');
    expect([...document.querySelectorAll('button')].some(btn => btn.textContent === 'Open the sample pair')).toBe(true);
    expect(document.querySelector('.capture-viewer')?.hasAttribute('hidden')).toBe(true);
  });

  it('is offered in the Recording menu beside the screenshot comparison', () => {
    const select = byId<HTMLSelectElement>('capture-recording');
    const labels = [...select.options].map(o => o.textContent);
    expect(labels.indexOf('Open a capture from your own game…')).toBe(labels.indexOf('Open your own game screenshots…') + 1);
    expect(select.value).toBe('capture');
  });

  it('shows one capture with its counts, the ghost playhead, marks and input ticks', () => {
    const withInputs = { ...a, inputs: [{ t: 700, kind: 'keydown', key: ' ' }, { t: 720, kind: 'pointerdown', x: 0.5, y: 0.5 }] };
    desk.open(0, withInputs, 'file', 'ledge-hop-a.poltergeist.json');
    expect(byId('capture-summary-a').textContent).toBe(
      'ledge-hop · build a · 1.3 s · 6 frames at 4 fps · 2 inputs (1 pointer, 1 key) · 1 mark. '
      + 'Capture from your game. The file does not say who played. File: ledge-hop-a.poltergeist.json.');
    expect(byId<HTMLImageElement>('capture-frame-a').src).toBe(frame(0));
    expect(byId('capture-position-a').textContent).toBe('frame 1 of 6 · 0.0 s of 1.3 s');
    expect(document.querySelector<HTMLImageElement>('.capture-ghost')?.getAttribute('src')).toContain('art/sheet-ghost-portrait.webp');
    expect(document.querySelectorAll('.capture-ticks i')).toHaveLength(2);
    const mark = document.querySelector<HTMLButtonElement>('.capture-mark')!;
    expect(mark.textContent).toBe('takeoff');
    mark.click();
    expect(desk.time).toBe(750);
    expect(byId<HTMLImageElement>('capture-frame-a').src).toBe(frame(3));
    expect(mark.classList.contains('at-moment')).toBe(true);
    expect(byId('capture-status').textContent).toBe('At \'takeoff\': build a after 0.8 s.');
  });

  it('steps one frame with the arrow keys and jumps to the ends with Home and End', () => {
    desk.open(0, a, 'file');
    key('ArrowRight');
    expect(desk.time).toBe(250);
    key('ArrowRight');
    key('ArrowLeft');
    expect(desk.time).toBe(250);
    key('End');
    expect(desk.time).toBe(1250);
    expect(byId('capture-time').getAttribute('aria-valuetext')).toBe('1.3 s of 1.3 s, frame 6 of 6');
    key('Home');
    expect(desk.time).toBe(0);
  });

  it('plays at the recorded pace and Pause holds the time', () => {
    let now = 0;
    const callbacks: FrameRequestCallback[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { callbacks.push(cb); return callbacks.length; });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    desk.open(0, a, 'file');
    byId('capture-play-pause').click();
    expect(byId('capture-play-pause').textContent).toBe('Pause');
    now = 600;
    callbacks.shift()!(now);
    expect(desk.time).toBe(600);
    expect(byId<HTMLImageElement>('capture-frame-a').src).toBe(frame(2));
    byId('capture-play-pause').click();
    now = 1200;
    while (callbacks.length) callbacks.shift()!(now);
    expect(desk.time).toBe(600);
    vi.unstubAllGlobals();
  });

  it('pairs a second build at the same named mark and moves both', () => {
    desk.open(0, a, 'file');
    expect(byId<HTMLInputElement>('capture-file-b').disabled).toBe(false);
    desk.open(1, b, 'file');
    document.querySelector<HTMLButtonElement>('.capture-mark')!.click();
    expect(byId<HTMLImageElement>('capture-frame-a').src).toBe(frame(3));
    expect(byId<HTMLImageElement>('capture-frame-b').src).toBe(frame(102));
    expect(byId('capture-match').textContent).toBe('Both at \'takeoff\': build A after 0.8 s, build B after 0.5 s.');
    expect(byId('capture-status').textContent).toBe(byId('capture-match').textContent);
    key('ArrowRight');
    expect(byId('capture-match').textContent).toBe('Both 0.3 s after \'takeoff\': build A after 1.0 s, build B after 0.8 s.');
    expect(byId<HTMLImageElement>('capture-frame-b').src).toBe(frame(103));
    key('Home');
    expect(byId('capture-match').textContent).toBe('Same elapsed time, no shared mark yet: both after 0.0 s.');
    expect(document.querySelector('.replay-figure[data-kind=trail] figcaption')?.textContent).toContain('Build A · ledge-hop build a (reference)');
  });

  it('refuses to pair captures of a different shape and says why', () => {
    desk.open(0, a, 'file');
    expect(desk.open(1, numbered('b', [0], [], { width: 300, height: 300 }), 'file')).toBe(false);
    expect(byId('capture-status').textContent).toMatch(/^I won’t pair these\. Build A’s frames are 480×270 and build B’s are 300×300/);
    expect(byId('capture-frame-b').closest('figure')?.hidden).toBe(true);
  });

  it('opens files chosen in the picker, two at once into both builds', async () => {
    const files = [new File([JSON.stringify(a)], 'a.poltergeist.json'), new File([JSON.stringify(b)], 'b.poltergeist.json')];
    const input = byId<HTMLInputElement>('capture-file-a');
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(byId('capture-summary-b').textContent).toContain('File: b.poltergeist.json.'));
    expect(byId('capture-summary-a').textContent).toContain('build a');
  });

  it('reports a bad file in the status line with its build', async () => {
    const input = byId<HTMLInputElement>('capture-file-a');
    Object.defineProperty(input, 'files', { value: [new File(['{"format":"x"}'], 'x.json')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(byId('capture-status').textContent).toMatch(/^Build A: This isn’t one of my captures\./));
  });

  it('opens the bundled sample pair at the first shared mark, labelled as scripted', async () => {
    const { readFileSync } = await vi.importActual<{ readFileSync(path: string, enc: string): string }>('node:fs');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(readFileSync('public/' + url.replace(/^.*?captures\//, 'captures/'), 'utf8'))));
    [...document.querySelectorAll('button')].find(btn => btn.textContent === 'Open the sample pair')!.click();
    await vi.waitFor(() => expect(byId('capture-match').textContent).toMatch(/^Both at 'takeoff': build A after \d+\.\d s, build B after \d+\.\d s\.$/));
    expect(byId('capture-summary-a').textContent).toContain('Scripted demo capture');
    expect(byId('capture-summary-b').textContent).toContain('build b');
    for (const name of ['demo-a', 'demo-b'])
      expect(readFileSync(`public/captures/${name}.poltergeist.json`, 'utf8').length).toBeLessThan(400 * 1024);
    vi.unstubAllGlobals();
  });

  it('refuses a file too large to hold before reading it', async () => {
    const huge = { size: MAX_CAPTURE_BYTES + 6 * 1024 * 1024, text: vi.fn() } as unknown as Blob;
    const result = await readCaptureFile(huge);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/^That capture weighs 70 MB\. I hold up to 64 MB/);
    expect((huge as unknown as { text: ReturnType<typeof vi.fn> }).text).not.toHaveBeenCalled();
  });
});
