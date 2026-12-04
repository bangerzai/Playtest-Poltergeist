import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFixtureRecording, buildSecondFixtureRecording, type Recording } from '../../src/recording';
import { classifyKey } from '../../src/render/classify';
import { buildScene, type DrawCommand } from '../../src/render/scene';
import { resolvePresentationVersion } from '../../src/render/version';
import { findSharedLocation, stateAt, type Scheduler } from '../../src/replay';
import { roomRevisions } from '../../src/sim/room';
import { doorText, openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const rec1 = buildFixtureRecording();
const rec2 = buildSecondFixtureRecording();
const roomA = roomRevisions.A;

// Measured values for the two bundled fixtures. A change to inputs or geometry must fail here.
const PINNED = { tickA: 66, tickB: 126, x: 464, y: 300 } as const;

describe('shared location, independent of the finder', () => {
  it('brute force finds qualifying pairs and the finder returns the lowest tickA, then lowest tickB', () => {
    const pairs: Array<[number, number]> = [];
    for (const p of rec1.ticks) {
      for (const q of rec2.ticks) {
        if (p.keyCollected || q.keyCollected) continue;
        if (p.position.x !== q.position.x || p.position.y !== q.position.y) continue;
        const s = [p.keyDrawingState, q.keyDrawingState];
        if ((s[0] === 'fully drawn' && s[1] === 'fully covered') || (s[0] === 'fully covered' && s[1] === 'fully drawn')) {
          pairs.push([p.tick, q.tick]);
        }
      }
    }
    expect(pairs.length).toBeGreaterThan(0);
    const lowest = pairs.reduce((m, c) => (c[0] < m[0] || (c[0] === m[0] && c[1] < m[1]) ? c : m));
    const found = findSharedLocation(rec1, rec2)!;
    expect(found).not.toBeNull();
    expect([found.tickA, found.tickB]).toEqual(lowest);
    expect(lowest).toEqual([PINNED.tickA, PINNED.tickB]);
    expect(found.position).toEqual({ x: PINNED.x, y: PINNED.y });
    expect(pairs.every(([a, b]) => a > PINNED.tickA || (a === PINNED.tickA && b >= PINNED.tickB))).toBe(true);
  });

  it('recomputing the key drawing state from the saved states matches the stored value and the expectation', () => {
    const a = stateAt(rec1, PINNED.tickA);
    const b = stateAt(rec2, PINNED.tickB);
    const recomputedA = classifyKey(a, roomA, resolvePresentationVersion(rec1));
    const recomputedB = classifyKey(b, roomA, resolvePresentationVersion(rec2));
    expect(recomputedA).toBe(a.keyDrawingState);
    expect(recomputedB).toBe(b.keyDrawingState);
    expect(recomputedA).toBe('fully drawn');
    expect(recomputedB).toBe('fully covered');

    expect(a.position).toEqual({ x: PINNED.x, y: PINNED.y });
    expect(b.position).toEqual({ x: PINNED.x, y: PINNED.y });
    expect(a.keyCollected).toBe(false);
    expect(b.keyCollected).toBe(false);
    expect(doorText(a, roomA)).toBe('closed');
    expect(doorText(b, roomA)).toBe('open');
    expect(a.camera.x).toBe(b.camera.x);
    expect(a.camera.y).toBe(b.camera.y);
  });

  it('the two frames differ only by the door leaf: same player and key shapes, different occlusion', () => {
    const a = stateAt(rec1, PINNED.tickA);
    const b = stateAt(rec2, PINNED.tickB);
    const sceneA = buildScene(a, roomA, resolvePresentationVersion(rec1));
    const sceneB = buildScene(b, roomA, resolvePresentationVersion(rec2));
    expect(resolvePresentationVersion(rec1)).toBe(2);
    expect(resolvePresentationVersion(rec2)).toBe(2);

    const drawn = (cmds: DrawCommand[]) => cmds.filter((c): c is Exclude<DrawCommand, { kind: 'text' }> => c.kind !== 'text');
    const byId = (cmds: DrawCommand[], id: string) => drawn(cmds).filter((c) => c.id === id);
    const ids = new Set([...drawn(sceneA), ...drawn(sceneB)].map((c) => c.id));
    const differing = [...ids].filter((id) => JSON.stringify(byId(sceneA, id)) !== JSON.stringify(byId(sceneB, id)));

    // The two ghosts may face different ways: only the facing marker (the last player command) may differ.
    const playerA = byId(sceneA, 'player');
    const playerB = byId(sceneB, 'player');
    expect(playerA.slice(0, -1)).toEqual(playerB.slice(0, -1));
    expect(JSON.stringify(playerA.at(-1)) === JSON.stringify(playerB.at(-1))).toBe(a.facing === b.facing);
    expect(differing.filter((id) => id !== 'player')).toEqual(['door-leaf']);
    for (const id of ['key', 'key-hole', 'background', 'exit', 'door-space']) {
      expect(byId(sceneA, id)).toEqual(byId(sceneB, id));
    }
    expect(byId(sceneA, 'key').length).toBeGreaterThan(0);
    expect(byId(sceneB, 'key').length).toBeGreaterThan(0);
    expect(byId(sceneA, 'door-leaf')).not.toEqual(byId(sceneB, 'door-leaf'));
  });
});

describe('run selection in comparison', () => {
  let handle: ViewerHandle | null = null;
  let host: HTMLElement;

  const open = (reducedMotion = false): ViewerHandle => {
    host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({
      container: host,
      recording: buildFixtureRecording(),
      others: [buildSecondFixtureRecording()] as Recording[],
      onPlayAgain: () => {},
      reducedMotion,
      scheduler: idleScheduler,
    });
    return handle;
  };
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  const text = (id: string): string => byId(id).textContent ?? '';
  const startComparison = (): void => {
    byId('viewer-compare').click();
    const sel = byId<HTMLSelectElement>('viewer-second-run');
    sel.value = rec2.runId;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const exportedFile = (): string => {
    const downloads: string[] = [];
    URL.createObjectURL = (() => 'blob:test') as typeof URL.createObjectURL;
    URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    [...document.querySelectorAll('button')].find((x) => x.textContent === 'Export run as JSON')!.click();
    vi.restoreAllMocks();
    return downloads[0] ?? '';
  };

  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    host?.remove();
    handle = null;
  });

  it('selecting Ghost 2 then Ghost 1 switches view source, inspector and export, without changing ticks', () => {
    const v = open();
    startComparison();
    byId('viewer-shared-location').click();
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickA}`);
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickB}`);

    // Ghost 1 selected after the shortcut.
    expect(v.recording().runId).toBe(rec1.runId);

    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(v.recording().runId).toBe(rec2.runId);
    expect(text('viewer-meta')).toContain(`Run ID: ${rec2.runId}`);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 2 \(.+, .+\)$/);
    expect(text('viewer-inspector')).toContain(`Selected tick: ${PINNED.tickB} of`);
    expect(text('viewer-inspector')).toContain('Door: open');
    expect(text('viewer-inspector')).toContain('fully covered');
    expect(exportedFile()).toBe(`poltergeist-${rec2.runId}.json`);
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickA}`);
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickB}`);

    byId<HTMLInputElement>('viewer-ghost-0').click();
    expect(v.recording().runId).toBe(rec1.runId);
    expect(text('viewer-meta')).toContain(`Run ID: ${rec1.runId}`);
    expect(text('viewer-region-original-title')).toMatch(/^Original view: Ghost 1 \(.+, .+\)$/);
    expect(text('viewer-inspector')).toContain(`Selected tick: ${PINNED.tickA} of`);
    expect(text('viewer-inspector')).toContain('Door: closed');
    expect(text('viewer-inspector')).toContain('fully drawn');
    expect(exportedFile()).toBe(`poltergeist-${rec1.runId}.json`);
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickA}`);
    expect(text('viewer-legend')).toContain(`selected tick ${PINNED.tickB}`);
  });

  it('stays paused under reduced motion, including after the shortcut and selection', () => {
    const v = open(true);
    startComparison();
    expect(v.timerRunning()).toBe(false);
    expect(v.state().playing).toBe(false);
    byId('viewer-shared-location').click();
    byId<HTMLInputElement>('viewer-ghost-1').click();
    expect(v.timerRunning()).toBe(false);
    expect(v.state().playing).toBe(false);
    expect([...document.querySelectorAll('button')].find((x) => x.textContent === 'Play')!.disabled).toBe(false);
  });
});
