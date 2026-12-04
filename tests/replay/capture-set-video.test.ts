import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VideoCapture } from '../../src/capture/format';
import { captureSet, sharedOutlines, type CaptureSetHandle, type OpenedRun } from '../../src/capture/captureSet';
import { startCaptureDesk, type CaptureDeskHandle } from '../../src/capture/captureDesk';
import { captureZip } from '../../tools/poltergeist-recorder/poltergeist-recorder.js';
import { makeCapture } from './capture-fixture';

// Feature: across-recordings — version 2 runs in the set view (task 3.5).
// videoFigure is replaced by a fake player: jsdom cannot decode video. Fixtures are scripted test captures.

interface FakePlayer {
  label: string;
  wrapper: HTMLDivElement;
  shown(result: { frame: number; exact: boolean }, requested: number): void;
  failed(message: string): void;
  show: ReturnType<typeof vi.fn>;
  image: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}
const { players } = vi.hoisted(() => ({ players: [] as FakePlayer[] }));
vi.mock('../../src/capture/videoFigure', () => ({
  videoFigure: (_capture: unknown, label: string, shown: FakePlayer['shown'], failed: FakePlayer['failed']) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'fake-video';
    const player: FakePlayer = {
      label, wrapper, shown, failed,
      // The fake settles every seek on the requested frame, as a real player does when the frame code matches.
      show: vi.fn((index: number) => shown({ frame: index, exact: true }, index)),
      image: vi.fn(() => null),
      destroy: vi.fn(),
    };
    players.push(player);
    return player;
  },
}));

function video(build: string, marks: VideoCapture['marks']): VideoCapture {
  return {
    format: 'poltergeist-capture', version: 2, game: 'ledge-hop', build, startedAt: '2026-12-04T10:00:00Z',
    size: { width: 480, height: 270 }, fps: 4,
    video: { file: 'video.webm', mimeType: 'video/webm;codecs=vp9', codeBits: 20, codeRows: 8 },
    frames: [{ t: 0 }, { t: 250 }, { t: 500 }, { t: 750 }, { t: 1000 }], inputs: [], marks, blob: new Blob(),
  };
}
const runs: OpenedRun[] = [
  { capture: video('a', [{ t: 500, label: 'takeoff' }]), name: 'v-a-1.poltergeist.zip', origin: 'file' },
  { capture: video('b', [{ t: 760, label: 'takeoff' }]), name: 'v-b-1.poltergeist.zip', origin: 'file' },
  { capture: video('b', [{ t: 250, label: 'landed' }]), name: 'v-b-2.poltergeist.zip', origin: 'file' },
  { capture: makeCapture({ marks: [{ t: 250, label: 'takeoff' }] }), name: 'f-a-1.poltergeist.json', origin: 'sample' },
];

let set: CaptureSetHandle;
let viewer: HTMLElement;
const openAs = vi.fn();
const figures = () => [...document.querySelectorAll<HTMLElement>('#capture-set figure.capture-set-run')];
beforeEach(() => {
  players.length = 0;
  openAs.mockReset();
  viewer = document.createElement('div');
  viewer.className = 'capture-viewer';
  set = captureSet({ base: '/', before: viewer, outlines: sharedOutlines(), openAs });
  document.body.append(set.zone, viewer);
});
afterEach(() => { set.destroy(); localStorage.clear(); document.body.replaceChildren(); });

it('shows version 2 runs through videoFigure and marks the frame it reports', () => {
  set.openRuns(runs);
  expect(players.map(p => p.label)).toEqual([
    'v-a-1.poltergeist.zip: frame recorded from ledge-hop build a',
    'v-b-1.poltergeist.zip: frame recorded from ledge-hop build b',
    'v-b-2.poltergeist.zip: frame recorded from ledge-hop build b',
  ]);
  const [a1, b1, b2, f1] = figures();
  expect(a1.querySelector('.capture-set-picture')?.firstElementChild).toBe(players[0].wrapper);
  expect(a1.querySelector('img')).toBeNull();
  expect(players[0].show).toHaveBeenLastCalledWith(2);
  expect(players[1].show).toHaveBeenLastCalledWith(3);
  expect(players[2].show).not.toHaveBeenCalled();
  expect([a1.dataset.frame, a1.dataset.exact, a1.dataset.requested]).toEqual(['2', 'true', '2']);
  expect([b1.dataset.frame, b1.dataset.exact, b1.dataset.requested]).toEqual(['3', 'true', '3']);
  expect(b1.querySelector('figcaption')?.textContent).toBe('v-b-1.poltergeist.zip · build b · after 0.8 s');
  // A version 2 run without the moment shows the placeholder and no frame.
  expect(b2.querySelector<HTMLElement>('.capture-set-picture')!.hidden).toBe(true);
  expect(b2.querySelector('.capture-set-missing')?.textContent).toBe("no 'takeoff' in this recording");
  for (const key of ['frame', 'exact', 'requested']) expect(b2.dataset[key]).toBeUndefined();
  // A version 1 run in the same set keeps its <img>.
  expect(f1.querySelector('img')?.getAttribute('src')).toBe(makeCapture().frames[1].image);
  expect(f1.dataset.frame).toBe('1');

  // A seek that settles on an earlier frame keeps data-exact="false".
  players[1].shown({ frame: 2, exact: false }, 3);
  expect([b1.dataset.frame, b1.dataset.exact, b1.dataset.requested]).toEqual(['2', 'false', '3']);

  // Switching moment asks the same player for the new frame.
  document.querySelectorAll<HTMLButtonElement>('.capture-set-moment')[1].click();
  expect(players[2].show).toHaveBeenLastCalledWith(1);
  expect(b2.dataset.frame).toBe('1');
  expect(a1.dataset.frame).toBeUndefined();
  expect(players).toHaveLength(3);
});

it('names the run when its video fails and routes Open as to the desk', () => {
  set.openRuns(runs);
  players[1].failed('I could not decode this video.');
  expect(document.querySelector('#capture-set-status')?.textContent).toBe('v-b-1.poltergeist.zip: I could not decode this video.');
  const buttons = figures()[1].querySelectorAll<HTMLButtonElement>('.capture-set-open button');
  buttons[0].click();
  buttons[1].click();
  expect(openAs.mock.calls).toEqual([[0, runs[1]], [1, runs[1]]]);
});

it('destroys every player and removes the section when the set closes, then focuses the file input', () => {
  set.openRuns(runs);
  expect(document.querySelector('#capture-set')?.nextElementSibling).toBe(viewer);
  document.querySelector<HTMLButtonElement>('#capture-set .capture-set-close')!.click();
  expect(players.map(p => p.destroy.mock.calls.length)).toEqual([1, 1, 1]);
  expect(document.querySelector('#capture-set')).toBeNull();
  expect(viewer.isConnected).toBe(true);
  expect(document.activeElement).toBe(document.querySelector('#capture-set-files'));
});

// Feature: across-recordings — cleanup through the capture screen (task 4.3).
// The desk reads real archives written by the recorder's captureZip; only videoFigure is fake.

describe('on the capture screen', () => {
  let desk: CaptureDeskHandle;
  let destroyed: boolean;
  const zipped = async (name: string, build: string, t: number) => {
    const { blob: _, ...manifest } = video(build, [{ t, label: 'takeoff' }]);
    return new File([await captureZip(manifest, [new Blob(['frames'])])], name, { type: 'application/zip' });
  };
  const choose = (files: File[]) => {
    const input = document.querySelector<HTMLInputElement>('#capture-set-files')!;
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
  };
  const heading = () => document.querySelector('#capture-set-heading')?.textContent;
  const destroyCalls = () => players.map(p => p.destroy.mock.calls.length);

  beforeEach(() => {
    // Only the desk's set is on the page.
    set.destroy();
    document.body.innerHTML = '<main><div id="lantern-host"></div></main>';
    players.length = 0;
    destroyed = false;
    desk = startCaptureDesk(document.querySelector<HTMLElement>('#lantern-host')!);
  });
  afterEach(() => { if (!destroyed) desk.destroy(); });

  it('destroys every player of a replaced set before showing the new one, and every player when the desk is destroyed', async () => {
    choose([await zipped('v-a-1.poltergeist.zip', 'a', 500), await zipped('v-b-1.poltergeist.zip', 'b', 750)]);
    await vi.waitFor(() => expect(heading()).toBe('2 recordings · 1 of build a, 1 of build b'));
    expect(players).toHaveLength(2);
    expect(destroyCalls()).toEqual([0, 0]);

    choose([await zipped('w-a-1.poltergeist.zip', 'a', 500), await zipped('w-a-2.poltergeist.zip', 'a', 250),
      await zipped('w-b-1.poltergeist.zip', 'b', 1000)]);
    await vi.waitFor(() => expect(heading()).toBe('3 recordings · 2 of build a, 1 of build b'));
    expect(players).toHaveLength(5);
    expect(destroyCalls()).toEqual([1, 1, 0, 0, 0]);
    const lastOldDestroy = Math.max(...players.slice(0, 2).map(p => p.destroy.mock.invocationCallOrder[0]));
    for (const player of players.slice(2)) expect(player.show.mock.invocationCallOrder[0]).toBeGreaterThan(lastOldDestroy);
    expect(document.querySelectorAll('#capture-set figure.capture-set-run')).toHaveLength(3);

    desk.destroy();
    destroyed = true;
    expect(destroyCalls()).toEqual([1, 1, 1, 1, 1]);
    expect(document.querySelector('#capture-set')).toBeNull();
  });

  it('makes no player when a set read finishes after the desk is destroyed', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const slow = new File([JSON.stringify(makeCapture({ marks: [{ t: 250, label: 'takeoff' }] }))], 'late-a.poltergeist.json', { type: 'application/json' });
    const text = slow.text.bind(slow);
    Object.defineProperty(slow, 'text', { value: () => gate.then(text) });
    choose([slow, await zipped('late-b.poltergeist.zip', 'b', 500)]);
    desk.destroy();
    destroyed = true;
    release();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(players).toHaveLength(0);
    expect(document.querySelector('#capture-set')).toBeNull();
  });
});
