import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Recorder,
  RecordingStore,
  buildFixtureRecording,
  buildLegacyFixtureRecording,
  getBuildId,
  validate,
  type Recording,
  type StorageLike,
} from '../../src/recording';
import { CURRENT_PRESENTATION_VERSION, resolvePresentationVersion } from '../../src/render/version';
import { roomA } from '../../src/sim/room';
import { initialState } from '../../src/sim/step';
import { openViewer } from '../../src/ui/viewer';
import { startGame } from '../../src/ui/game';
import { stubContext } from './live-capture';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function finishedAtTick0(options: ConstructorParameters<typeof Recorder>[0]): Recording {
  const recorder = new Recorder(options);
  recorder.record(initialState(roomA));
  return recorder.finish();
}

describe('Recorder default presentation version', () => {
  it('validates with presentationVersion 2 by default', () => {
    const rec = finishedAtTick0({ origin: 'human' });
    expect(rec.presentationVersion).toBe(CURRENT_PRESENTATION_VERSION);
    expect(rec.presentationVersion).toBe(2);
    expect(validate(rec).ok).toBe(true);
  });

  it('can still produce a legacy recording with the field absent', () => {
    const rec = finishedAtTick0({ origin: 'human', presentationVersion: null });
    expect('presentationVersion' in rec).toBe(false);
    expect(resolvePresentationVersion(rec)).toBe(1);
    expect(validate(rec).ok).toBe(true);
  });
});

describe('fixtures', () => {
  it('the bundled fixture is version 2 and the legacy fixture has no version, with the same inputs and ticks', () => {
    const v2 = buildFixtureRecording();
    const legacy = buildLegacyFixtureRecording();
    expect(v2.presentationVersion).toBe(2);
    expect('presentationVersion' in legacy).toBe(false);
    expect(legacy.buildId).toBe(getBuildId());
    expect(validate(v2).ok).toBe(true);
    expect(validate(legacy).ok).toBe(true);
    expect(legacy.ticks.length).toBe(v2.ticks.length);
    expect(legacy.ticks.map((t) => [t.position, t.door, t.keyCollected])).toEqual(
      v2.ticks.map((t) => [t.position, t.door, t.keyCollected]),
    );
  });
});

describe('live game canvas', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('draws a version 2 run with no text commands and saves a version 2 recording', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    const canvas = document.createElement('canvas');
    const controls = document.createElement('div');
    document.body.append(canvas, controls);
    const { ctx, calls } = stubContext();
    const game = startGame({
      canvas,
      ctx,
      controls,
      onHaunt: () => {},
      store: new RecordingStore(new MemoryStorage()),
    });

    // Initial frame, then a few ticks of play.
    expect(calls.length).toBeGreaterThan(0);
    frames.shift()!(1000);
    frames.shift()!(1000 + 200);
    const names = calls.map((c) => String(c[0]));
    expect(names).toContain('fillRect');
    expect(names).not.toContain('fillText');
    expect(names).not.toContain('strokeText');
    expect(names).not.toContain('set font');

    // End the run and check the stored recording.
    [...controls.querySelectorAll('button')].find((b) => b.textContent === 'End run')!.click();
    frames.shift()!(1000 + 400);
    const rec = game.lastRecording()!;
    expect(rec.presentationVersion).toBe(2);
    expect(validate(rec).ok).toBe(true);
    expect(calls.map((c) => String(c[0]))).not.toContain('fillText');
  });
});

describe('viewer Original_View', () => {
  it('draws a version 2 run without text and keeps the tick in the inspector', () => {
    const { ctx, calls } = stubContext();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const handle = openViewer({ container: host, recording: buildFixtureRecording(), onPlayAgain: () => {} });
      const names = calls.map((c) => String(c[0]));
      expect(names).toContain('fillRect');
      expect(names.filter((n) => n === 'fillText')).toHaveLength(1); // only the plan canvas label
      expect(host.querySelector('#viewer-region-original')!.querySelector('canvas')).not.toBeNull();
      expect(host.querySelector('#viewer-inspector')!.textContent).toContain('Selected tick: 0 of');
      expect(host.querySelector('#viewer-inspector')!.textContent).toContain('Door: closed');
      handle.destroy();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
      host.remove();
    }
  });
});