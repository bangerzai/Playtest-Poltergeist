import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// The supplied developer exports (Run 1, Run 2), as kept in the evidence inputs.
import textA from '../../evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs/poltergeist-0ec8d0b3-6ffb-4c92-a9a1-9e853008cf34.json?raw';
import textB from '../../evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs/poltergeist-5ad02988-80b5-435f-ad37-e5e9fad9b312.json?raw';
import { importRecording, parse, RecordingStore, type Recording } from '../../src/recording';
import { findSharedLocationDetailed, sameReplayData, stateAt, type Scheduler } from '../../src/replay';
import { roomRevisions } from '../../src/sim/room';
import { comparisonDescription, comparisonText, type ComparisonSide } from '../../src/ui/comparisonImage';
import { doorText, openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };

const load = (t: string): Recording => {
  const r = parse(t);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};

/** Run 1 imported twice through the real importer: the second copy is rekeyed with -imp2. */
function twice(): [Recording, Recording] {
  const m = new Map<string, string>();
  const store = new RecordingStore({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
  const one = importRecording(store, textA);
  const two = importRecording(store, textA);
  if (!one.ok || !two.ok) throw new Error('import failed');
  expect(two.value.runIdReassigned).toBe(true);
  const listed = store.list();
  expect(listed.ok ? listed.value.length : -1).toBe(2); // both copies kept
  return [one.value.recording, two.value.recording];
}

describe('sameReplayData', () => {
  it('positive: Run 1 and its -imp2 copy replay identical data although their IDs differ', () => {
    const [a, b] = twice();
    expect(b.runId).toBe(`${a.runId}-imp2`);
    expect(sameReplayData(a, b)).toBe(true);
  });
  it('negative: genuine Run 1 and Run 2 differ', () => {
    expect(sameReplayData(load(textA), load(textB))).toBe(false);
  });
  it('control: one changed saved state, or a changed replay context, is not identical', () => {
    const a = load(textA);
    const facing = { ...a, ticks: a.ticks.map((t, i) => (i === 40 ? { ...t, facing: t.facing === 'up' ? 'down' : 'up' } : t)) } as Recording;
    expect(sameReplayData(a, facing)).toBe(false);
    expect(sameReplayData(a, { ...a, tickRate: a.tickRate + 1 })).toBe(false);
    expect(sameReplayData(a, { ...a, presentationVersion: undefined })).toBe(false); // effective renderer 1 vs 2
    expect(sameReplayData(a, { ...a, events: a.events.map((e, i) => (i === 0 ? { ...e, seq: e.seq + 1 } : e)) })).toBe(false);
    // Metadata alone never matters.
    expect(sameReplayData(a, { ...a, runId: 'x', runLabel: 'Run 99', origin: 'human', buildId: 'dev' })).toBe(true);
  });
});

describe('flag in the pair and the export', () => {
  let handle: ViewerHandle | null = null;
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    handle = null;
  });
  const compare = (a: Recording, b: Recording): void => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: a, others: [b], onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
    byId('viewer-compare').click();
    const s = byId<HTMLSelectElement>('viewer-second-run');
    s.value = b.runId;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    byId('viewer-shared-location').click();
  };

  it('positive pair: notice, both captions and both ghost choices say so; matched ticks kept', () => {
    const [a, b] = twice();
    compare(a, b);
    const loc = findSharedLocationDetailed(a, b);
    expect(loc.found && [loc.location.tickA, loc.location.tickB]).toEqual([71, 135]);
    expect(byId('viewer-pair-same').hidden).toBe(false);
    expect(byId('viewer-pair-same').textContent).toBe('Both views use identical recorded frames and events.');
    expect(byId('viewer-pair-caption-0').textContent).toContain('Same recorded data as Ghost 2.');
    expect(byId('viewer-pair-caption-1').textContent).toContain('Same recorded data as Ghost 1.');
    expect(byId('viewer-ghost-select').textContent).toContain('same recorded data as Ghost 2');
    expect(byId('viewer-pair-same').textContent).not.toMatch(/player|person|participant|same run/i);
  });

  it('negative pair: no flag anywhere', () => {
    compare(load(textA), load(textB));
    expect(byId('viewer-region-pair').hidden).toBe(false);
    expect(byId('viewer-pair-same').hidden).toBe(true);
    for (const i of [0, 1]) expect(byId(`viewer-pair-caption-${i}`).textContent).not.toMatch(/same recorded data/i);
    expect(byId('viewer-ghost-select').textContent).not.toMatch(/same recorded data/i);
  });

  it('export text carries the flag only for identical data; it says nothing about IDs or people', () => {
    const [a, b] = twice();
    const found = findSharedLocationDetailed(a, b);
    if (!found.found) throw new Error('no match');
    const side = (r: Recording, t: number, i: number): ComparisonSide => {
      const ps = stateAt(r, t);
      const room = roomRevisions[r.roomRevision];
      return { ghost: `Ghost ${i + 1}`, recording: r, state: ps, room, originText: 'developer', doorText: doorText(ps, room) };
    };
    const sides = [side(a, found.location.tickA, 0), side(b, found.location.tickB, 1)];
    const yes = comparisonDescription(comparisonText(sides, found.location.position, true));
    const no = comparisonDescription(comparisonText(sides, found.location.position, false));
    expect(yes.split('\n')).toContain('Both views use identical recorded frames and events.');
    expect(no).not.toContain('Both views use identical');
    const line = comparisonText(sides, found.location.position, true).sameData ?? '';
    expect(line).not.toMatch(/player|person|participant|same run/i);
    expect(line).not.toContain(a.runId);
  });
});
