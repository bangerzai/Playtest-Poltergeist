import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundledFixtures, type Recording } from '../../src/recording';
import { findSharedLocationDetailed, stateAt, type Scheduler } from '../../src/replay';
import { roomRevisions } from '../../src/sim/room';
import { comparisonDescription, comparisonFilename, comparisonText, exportIdentity, exportReference, withTextChunk, type ComparisonSide } from '../../src/ui/comparisonImage';
import { doorText, openViewer, type ViewerHandle } from '../../src/ui/viewer';
import { stubContext } from './live-capture';

const idleScheduler: Scheduler = { setInterval: () => 1, clearInterval: () => {} };
const stub = stubContext();
HTMLCanvasElement.prototype.getContext = (() => stub.ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const human: Recording = { ...bundledFixtures[0], runId: 'own-a', runLabel: 'Run 4', origin: 'human', buildId: 'b-1' };
const dev: Recording = { ...bundledFixtures[1], runId: 'own-b', runLabel: 'Run 5', origin: 'developer', buildId: 'b-2' };

function sidesFor(a: Recording, b: Recording): { sides: ComparisonSide[]; position: { x: number; y: number } } {
  const found = findSharedLocationDetailed(a, b);
  if (!found.found) throw new Error('no match');
  const origin = (r: Recording): string => ({ human: 'unverified self-play', developer: 'developer', 'scripted-fixture': 'scripted fixture' })[r.origin];
  const mk = (r: Recording, tick: number, i: number): ComparisonSide => {
    const room = roomRevisions[r.roomRevision];
    const ps = stateAt(r, tick);
    return { ghost: `Ghost ${i + 1}`, recording: r, state: ps, room, originText: origin(r), doorText: doorText(ps, room) };
  };
  return { sides: [mk(a, found.location.tickA, 0), mk(b, found.location.tickB, 1)], position: found.location.position };
}

describe('comparison image text', () => {
  it('uses each recording\'s own label, ID, origin, tick, build, revision, door and key state', () => {
    const { sides, position } = sidesFor(human, dev);
    const found = findSharedLocationDetailed(human, dev);
    if (!found.found) throw new Error('no match');
    const t = comparisonText(sides, position);
    expect(t.position).toBe(`Shared world position (x ${found.location.position.x}, y ${found.location.position.y}). Each frame is a recorded player view at its own tick.`);
    expect(t.sides[0][0]).toBe('Ghost 1: Run 4 (unverified self-play)');
    // Custom (non-app) IDs and builds are omitted from the export; app labels such as Run 4 stay.
    expect(t.sides[0][1]).toBe(`Run ID: custom ID omitted (${exportReference('own-a')})`);
    expect(t.sides[0][2]).toBe(`Tick ${found.location.tickA}. Door ${sides[0].doorText}. Key drawing state: ${human.ticks[found.location.tickA].keyDrawingState}.`);
    expect(t.sides[0][3]).toBe('Recording build unknown (custom value omitted). Room revision A.');
    expect(t.sides[1][0]).toBe('Ghost 2: Run 5 (developer)');
    expect(t.footer).toMatch(/drawing states the game recorded.*do not say what a player noticed/);
    // Nothing beyond the listed fields: no ticks array, no events, no viewport or position data from the runs.
    const all = comparisonDescription(t);
    expect(all).not.toMatch(/ticks|events|camera|facing|\/|\\/);
    expect(comparisonFilename(sides)).toBe(`poltergeist-comparison-${exportReference('own-a')}-t${found.location.tickA}-${exportReference('own-b')}-t${found.location.tickB}.png`);
  });

  it('adds a tEXt chunk before IEND with a valid CRC', () => {
    // Minimal PNG: signature, IHDR (placeholder), IEND.
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    const iend = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
    const png = new Uint8Array([...sig, ...iend]);
    const out = withTextChunk(png, 'Description', 'ab');
    const view = new DataView(out.buffer);
    expect(view.getUint32(8)).toBe(14); // "Description" + NUL + "ab"
    expect(String.fromCharCode(...out.subarray(12, 16))).toBe('tEXt');
    expect(String.fromCharCode(...out.subarray(16, 30))).toBe('Description\u0000ab');
    expect([...out.subarray(out.length - 12)]).toEqual(iend);
    // CRC of "tEXtDescription\0ab", checked against an independent table-free CRC-32.
    let c = 0xffffffff;
    for (const b of out.subarray(12, 30)) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    expect(view.getUint32(30)).toBe((c ^ 0xffffffff) >>> 0);
  });
});

describe('export identity (free text never reaches the file)', () => {
  it('the three-value workshop example: label, ID and build all omitted; only a reference remains', () => {
    const r = { runLabel: 'Workshop / rehearsal', runId: 'rehearsal/source-a', buildId: 'local/draft/build-a' };
    const id = exportIdentity(r);
    expect(id).toEqual({ label: 'custom label omitted', idText: `custom ID omitted (${exportReference(r.runId)})`, fileRef: exportReference(r.runId), build: 'unknown (custom value omitted)', omitted: true });
    expect(exportReference(r.runId)).toMatch(/^ref-[0-9a-f]{8}$/);
    expect(exportReference(r.runId)).toBe(exportReference('rehearsal/source-a')); // stable
    const { sides, position } = sidesFor({ ...human, ...r }, dev);
    const all = comparisonDescription(comparisonText(sides, position)) + comparisonFilename(sides);
    for (const raw of ['Workshop', 'rehearsal', 'source-a', 'local/draft', 'build-a', '/']) expect(all).not.toContain(raw);
  });

  it('canonical values stay readable: Run N, app UUIDs (and -impN), built-in fixtures, known builds', () => {
    expect(exportIdentity({ runLabel: 'Run 12', runId: '0ec8d0b3-6ffb-4c92-a9a1-9e853008cf34', buildId: '0.0.0+20261125T0348Z' })).toMatchObject({ label: 'Run 12', idText: '0ec8d0b3-6ffb-4c92-a9a1-9e853008cf34', build: '0.0.0+20261125T0348Z', omitted: false });
    expect(exportIdentity({ runLabel: 'Run 2', runId: '5ad02988-80b5-435f-ad37-e5e9fad9b312-imp2', buildId: 'dev' }).omitted).toBe(false);
    const fx = bundledFixtures[0];
    expect(exportIdentity(fx)).toMatchObject({ label: fx.runLabel, idText: fx.runId, omitted: false });
    // A fixture label on a non-fixture ID is not trusted as a fixture name.
    expect(exportIdentity({ runLabel: fx.runLabel, runId: '0ec8d0b3-6ffb-4c92-a9a1-9e853008cf34', buildId: 'dev' }).label).toBe('custom label omitted');
    expect(exportIdentity({ runLabel: 'Run 1 extra', runId: 'x', buildId: '0.0.0+abc' }).label).toBe('custom label omitted');
  });
});

describe('viewer: Save comparison image', () => {
  let handle: ViewerHandle | null = null;
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
  beforeEach(() => document.body.replaceChildren());
  afterEach(() => {
    handle?.destroy();
    handle = null;
  });
  const open = (main: Recording, others: Recording[]): void => {
    const host = document.createElement('div');
    document.body.append(host);
    handle = openViewer({ container: host, recording: main, others, onPlayAgain: () => {}, reducedMotion: true, scheduler: idleScheduler });
  };

  it('scripted examples: shown at the match after the frames, hidden when stale, back after Jump', () => {
    open(human, []);
    byId('viewer-examples').click();
    const save = byId<HTMLButtonElement>('viewer-pair-save');
    expect(save.hidden).toBe(false);
    expect(save.closest('#viewer-region-pair')).not.toBeNull();
    // After the evidence: the grid comes before it; the return path stays right after the heading.
    expect(byId('viewer-pair-grid').compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(byId('viewer-region-pair-title').nextElementSibling).toBe(byId('viewer-examples-return'));
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Step forward')!.click();
    expect(save.hidden).toBe(true);
    byId('viewer-shared-location').click();
    expect(save.hidden).toBe(false);
  });

  it('own runs: only after Jump finds the match; no action without a match', () => {
    open(human, [dev]);
    byId('viewer-compare').click();
    const s = byId<HTMLSelectElement>('viewer-second-run');
    s.value = 'own-b';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    expect(byId('viewer-region-pair').hidden).toBe(true);
    byId('viewer-shared-location').click();
    expect(byId<HTMLButtonElement>('viewer-pair-save').hidden).toBe(false);
    byId('viewer-pair-close').click();
    expect(byId('viewer-region-pair').hidden).toBe(true);
  });
});
