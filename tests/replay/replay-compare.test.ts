import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { compareReplay, formatComparisonTable, THRESHOLDS } from '../../tools/poltergeist-recorder/replay-compare.mjs';
import { readCaptureFile } from '../../src/capture/readFile';
import { sampleAt } from '../../src/capture/reported';
import type { Capture, CaptureInput, FramesCapture, ReportTrack } from '../../src/capture/format';
import { makeCapture } from './capture-fixture';
import { arbitraryCapture } from './capture-arbitrary';

// The two sample captures are scripted fixtures recorded by record-sample.mjs --webgl in headless Chrome.
async function sample(name: 'webgl-a' | 'webgl-b'): Promise<Capture> {
  const { readFileSync } = await vi.importActual<{ readFileSync(path: string): Uint8Array<ArrayBuffer> }>('node:fs');
  // jsdom's Blob omits stream(); the reader needs it to inflate deflated entries.
  const { Blob: StreamingBlob } = await vi.importActual<{ Blob: typeof Blob }>('node:buffer');
  const result = await readCaptureFile(new StreamingBlob([readFileSync('public/captures/' + name + '.poltergeist.zip')]));
  if (!result.ok) throw new Error(name + ': ' + result.message);
  return result.capture;
}

const camera = [{ t: 0, x: 0, y: 0, width: 480, height: 270 }];
const at = (t: number, x: number, y: number) => ({ t, x, y, width: 20, height: 30 });
const world = (name: string, samples: ReportTrack['samples']): ReportTrack => ({ name, space: 'world', samples });
const screen = (name: string, samples: ReportTrack['samples']): ReportTrack => ({ name, space: 'screen', samples });
const keys = (t: number, key: string): CaptureInput[] => [{ t, kind: 'keydown', key }, { t: t + 300, kind: 'keyup', key }];

/** An original with two marks, a judged world track and two keys. */
function original(over: Partial<FramesCapture> = {}) {
  return makeCapture({
    world: { unit: 'px', yUp: false }, camera,
    marks: [{ t: 800, label: 'takeoff' }, { t: 1400, label: 'landed' }],
    tracks: [world('player', [at(0, 100, 50), at(800, 140, 50), at(1400, 200, 120)])],
    inputs: [...keys(500, 'ArrowRight'), ...keys(780, ' ')].sort((a, b) => a.t - b.t),
    ...over,
  });
}
/** The same capture as recorded by another build, `dt` ms later throughout. */
function shifted(capture: Capture, dt: number, over: Partial<Capture> = {}): Capture {
  return {
    ...capture, build: 'b', startedAt: '2026-12-04T12:00:00.000Z',
    marks: capture.marks.map(m => ({ ...m, t: m.t + dt })),
    inputs: capture.inputs.map(i => ({ ...i, t: i.t + dt })),
    tracks: capture.tracks?.map(track => ({ ...track, samples: track.samples.map(s => ({ ...s, t: s.t + dt })) })),
    ...over,
  } as Capture;
}

describe('compareReplay on the sample captures', () => {
  it('reads webgl-a and webgl-b with the app reader', async () => {
    const [a, b] = await Promise.all([sample('webgl-a'), sample('webgl-b')]);
    for (const [capture, build] of [[a, 'a'], [b, 'b']] as const) {
      expect(capture.version).toBe(2);
      expect(capture.build).toBe(build);
      expect(capture.marks.map(m => m.label)).toEqual(['takeoff', 'landed']);
      expect(capture.tracks?.map(t => [t.name, t.space])).toEqual([['player', 'world'], ['landing', 'world']]);
      expect(capture.camera?.length).toBeGreaterThan(0);
    }
  });

  it('lists shared marks with their deltas and pairs the inputs with denominators', async () => {
    const [a, b] = await Promise.all([sample('webgl-a'), sample('webgl-b')]);
    const c = compareReplay(a, b, { originalFile: 'public/captures/webgl-a.poltergeist.zip', page: 'webgl.html?build=b' });
    expect(c.marks.shared.map(d => d.ref)).toEqual([{ label: 'takeoff', occurrence: 1 }, { label: 'landed', occurrence: 1 }]);
    c.marks.shared.forEach((d, i) => {
      expect(d.originalT).toBe(a.marks[i].t);
      expect(d.replayT).toBe(b.marks[i].t);
      expect(d.deltaMs).toBeCloseTo(b.marks[i].t - a.marks[i].t, 6);
    });
    expect(c.marks.onlyOriginal).toEqual([]);
    expect(c.marks.onlyReplay).toEqual([]);
    // Build b reaches each mark about 1.45 s earlier than build a: far past the 250 ms drift threshold.
    expect(c.marks.part).toBe('did not follow');
    expect(c.verdict).toBe('did not follow');

    const counts = Object.values(c.inputs.pairedByKind);
    expect(counts.reduce((n, k) => n + k.inOriginal, 0)).toBe(a.inputs.length);
    expect(c.inputs.pairedByKind.keydown).toEqual({ paired: 2, inOriginal: 2 });
    expect(c.inputs.pairedByKind.keyup).toEqual({ paired: 2, inOriginal: 2 });
    expect(c.inputs.unmatchedOriginal).toEqual([]);
    expect(c.inputs.extraReplay).toEqual([]);
    expect(c.provenance.original).toEqual({ game: 'ledge-hop', build: 'a', startedAt: a.startedAt, file: 'public/captures/webgl-a.poltergeist.zip' });
    expect(c.provenance.replay).toEqual({ game: 'ledge-hop', build: 'b', page: 'webgl.html?build=b', startedAt: b.startedAt });
  });

  it('measures world tracks in the original unit and as a share of the original camera', async () => {
    const [a, b] = await Promise.all([sample('webgl-a'), sample('webgl-b')]);
    const c = compareReplay(a, b);
    const player = c.tracks.diffs.find(d => d.name === 'player')!;
    expect(player).toMatchObject({ space: 'world', unit: 'px', judged: true });
    expect(player.excludedReason).toBeUndefined();
    const track = (capture: Capture) => capture.tracks!.find(t => t.name === 'player')!.samples;
    player.perMark.forEach((m, i) => {
      const p = sampleAt(track(a), a.marks[i].t)!, q = sampleAt(track(b), b.marks[i].t)!;
      const view = sampleAt(a.camera!, a.marks[i].t)!;
      expect(m.onlyIn).toBeNull();
      expect(m.worldDistance).toBeCloseTo(Math.hypot(p.x - q.x, p.y - q.y), 9);
      expect(m.viewShare).toBeCloseTo(Math.max(Math.abs(p.x - q.x) / view.width, Math.abs(p.y - q.y) / view.height), 9);
    });
    expect(c.tracks.originalCount).toBe(2);
  });

  it('compares a sample capture with itself as a close follow', async () => {
    const a = await sample('webgl-a');
    const c = compareReplay(a, a);
    expect(c.verdict).toBe('followed closely');
    expect(c.marks.shared.every(d => d.deltaMs === 0)).toBe(true);
    expect(c.inputs.largestTimeDeltaMs).toBe(0);
  });
});

describe('compareReplay on built captures', () => {
  it('forces "did not follow" when a mark never happens in the replay', () => {
    const a = original();
    const b = shifted(a, 0, { marks: [{ t: 800, label: 'takeoff' }] });
    const c = compareReplay(a, b);
    expect(c.marks.shared[1]).toEqual({ ref: { label: 'landed', occurrence: 1 }, originalT: 1400, replayT: null, deltaMs: null });
    expect(c.marks.onlyOriginal).toEqual([{ label: 'landed', occurrence: 1, t: 1400 }]);
    expect(c.marks.part).toBe('did not follow');
    // Positions and inputs match exactly, yet the missing mark decides the verdict.
    expect(c.tracks.part).toBe('followed closely');
    expect(c.inputs.part).toBe('followed closely');
    expect(c.verdict).toBe('did not follow');
    expect(c.line).toContain("1 of 2 original marks found in the replay, missing 'landed'");
  });

  it('lists marks only the replay has and counts repeated labels by occurrence', () => {
    const a = original();
    const b = shifted(a, 10, { marks: [{ t: 810, label: 'takeoff' }, { t: 1410, label: 'landed' }, { t: 1700, label: 'landed' }] });
    const c = compareReplay(a, b);
    expect(c.marks.onlyReplay).toEqual([{ label: 'landed', occurrence: 2, t: 1700 }]);
    expect(c.marks.part).toBe('followed with drift');
  });

  it('reports world distance and view share, and decides positions by the share', () => {
    const a = original();
    const b = shifted(a, 0, { tracks: [world('player', [at(0, 100, 50), at(800, 164, 50), at(1400, 224, 147)])] });
    const c = compareReplay(a, b);
    const [takeoff, landed] = c.tracks.diffs[0].perMark;
    expect(takeoff.worldDistance).toBeCloseTo(24, 9);
    expect(takeoff.viewShare).toBeCloseTo(24 / 480, 9);
    expect(landed.worldDistance).toBeCloseTo(Math.hypot(24, 27), 9);
    expect(landed.viewShare).toBeCloseTo(27 / 270, 9);
    expect(c.tracks.diffs[0].largest).toMatchObject({ ref: { label: 'landed', occurrence: 1 } });
    expect(c.tracks.part).toBe('followed with drift');
    expect(c.verdict).toBe('followed with drift');
  });

  it('records a judged track reported at a mark in one capture only and does not follow', () => {
    const a = original();
    const b = shifted(a, 0, { tracks: [world('player', [at(0, 100, 50), at(800, 140, 50), { t: 1000, gone: true }])] });
    const c = compareReplay(a, b);
    expect(c.tracks.diffs[0].perMark[1]).toMatchObject({ ref: { label: 'landed', occurrence: 1 }, onlyIn: 'original', viewShare: null });
    expect(c.tracks.part).toBe('did not follow');
    expect(c.line).toContain("player at 'landed' only in the original");
  });

  it('excludes a screen track from the verdict and says why', () => {
    const hud = (x: number) => screen('hud', [{ t: 0, x, y: 0.1, width: 0.1, height: 0.1 }]);
    const a = original({ tracks: [world('player', [at(0, 100, 50)]), hud(0.1)] });
    const b = shifted(a, 0, { tracks: [world('player', [at(0, 100, 50)]), hud(0.3)] });
    const c = compareReplay(a, b);
    const diff = c.tracks.diffs.find(d => d.name === 'hud')!;
    expect(diff).toMatchObject({ space: 'screen', unit: 'canvas share', judged: false, excludedReason: 'screen track' });
    expect(diff.perMark[0].worldDistance).toBeNull();
    expect(diff.perMark[0].viewShare).toBeCloseTo(0.2, 9);
    expect(c.verdict).toBe('followed closely');
    expect(c.line).toContain('not judged: hud (screen track)');
    expect(c.provenance.note).toContain('a build that moves the camera changes screen positions by design');
  });

  it('excludes a cameraless world track with the reason and keeps its world distance', () => {
    const a = original({ camera: undefined });
    const b = shifted(a, 0, { tracks: [world('player', [at(0, 100, 50), at(800, 143, 54), at(1400, 200, 120)])] });
    const c = compareReplay(a, b);
    const diff = c.tracks.diffs[0];
    expect(diff).toMatchObject({ judged: false, excludedReason: 'no camera reported' });
    expect(diff.perMark[0].worldDistance).toBeCloseTo(5, 9);
    expect(diff.perMark[0].viewShare).toBeNull();
    expect(diff.largest).toEqual({ ref: { label: 'takeoff', occurrence: 1 }, worldDistance: 5, viewShare: null });
    expect(c.tracks.part).toBeNull();
    expect(c.line).toContain('not judged: player (no camera reported)');
  });

  it('pairs inputs by kind and key sequence and reports counts with denominators', () => {
    const inputs: CaptureInput[] = [
      { t: 100, kind: 'keydown', key: 'ArrowRight' }, { t: 200, kind: 'keyup', key: 'ArrowRight' },
      { t: 300, kind: 'keydown', key: 'ArrowRight' }, { t: 400, kind: 'keyup', key: 'ArrowRight' },
      { t: 500, kind: 'pointerdown', x: 0.5, y: 0.5 }, { t: 520, kind: 'pointermove', x: 0.6, y: 0.5 },
      { t: 540, kind: 'pointerup', x: 0.6, y: 0.5 },
    ];
    const a = original({ inputs });
    const b = shifted(a, 0, {
      inputs: [
        { t: 110, kind: 'keydown', key: 'ArrowRight' }, { t: 205, kind: 'keyup', key: 'ArrowRight' },
        { t: 320, kind: 'keydown', key: 'ArrowRight' },
        { t: 350, kind: 'keydown', key: 'a' },
        { t: 500, kind: 'pointerdown', x: 0.52, y: 0.5 }, { t: 540, kind: 'pointerup', x: 0.6, y: 0.5 },
      ],
    });
    const c = compareReplay(a, b);
    expect(c.inputs.pairedByKind).toEqual({
      keydown: { paired: 2, inOriginal: 2 }, keyup: { paired: 1, inOriginal: 2 },
      pointerdown: { paired: 1, inOriginal: 1 }, pointerup: { paired: 1, inOriginal: 1 },
    });
    expect(c.inputs.unmatchedOriginal).toEqual([{ index: 3, t: 400, kind: 'keyup', key: 'ArrowRight' }]);
    expect(c.inputs.extraReplay).toEqual([{ index: 3, t: 350, kind: 'keydown', key: 'a' }]);
    expect(c.inputs.largestTimeDeltaMs).toBe(20);
    expect(c.inputs.largestTimeDeltaAt).toEqual({ index: 2, t: 300, kind: 'keydown', key: 'ArrowRight' });
    expect(c.inputs.largestPointerViewShare).toBeCloseTo(0.02, 9);
    expect(c.inputs.largestPointerViewShareAt).toEqual({ index: 4, t: 500, kind: 'pointerdown' });
    expect(c.inputs.pointerMoveCounts).toEqual({ original: 1, replay: 0 });
    expect(c.inputs.part).toBe('did not follow');
    expect(c.line).toContain('inputs did not follow: 5 of 6 key and pointer button inputs paired, 1 with no partner');
  });

  it('decides from inputs only when the replay recorder was injected, and says so', () => {
    const a = original();
    const b = shifted(a, 0, {
      marks: [], tracks: undefined, world: undefined, camera: undefined,
      inputs: a.inputs.map(i => ({ ...i, t: i.t + 10 })),
    });
    const c = compareReplay(a, b, { injected: true });
    expect(c.injected).toBe(true);
    expect(c.marks.part).toBeNull();
    expect(c.tracks.part).toBeNull();
    expect(c.inputsOnly).toBe(true);
    expect(c.verdict).toBe('followed closely');
    expect(c.marks.notReported).toBe('2 original marks not reported: the injected recorder reports no marks of its own');
    expect(c.tracks.notReported).toBe('1 original tracked thing not reported: the injected recorder reports no tracked things of its own');
    for (const text of [c.line, c.provenance.note]) {
      expect(text).toContain('injected by the replay command and reports no marks or tracked things of its own');
      expect(text).toContain('this shows the inputs arrived, not that the game did the same thing');
    }
    expect(c.line).not.toMatch(/marks (followed|did not)/);
    expect(c.line).not.toMatch(/positions (followed|did not)/);
  });

  it('starts the overall line with the verdict and names counts, units and thresholds', () => {
    const a = original();
    const b = shifted(a, 30, { tracks: [world('player', [at(30, 100, 50), at(830, 145, 50), at(1430, 200, 120)])] });
    const c = compareReplay(a, b);
    expect(c.verdict).toBe('followed with drift');
    expect(c.line.startsWith('followed with drift: ')).toBe(true);
    expect(c.line).toContain("marks followed closely: 2 of 2 original marks found in the replay, largest difference 30 ms at 'takeoff'");
    expect(c.line).toContain('at most 50 ms; drift: none missing and at most 250 ms');
    expect(c.line).toContain('positions followed closely: 2 of 2 positions compared (1 judged world track × 2 original marks)');
    expect(c.line).toContain("largest difference 0.010 of the original camera view (5 px) for player at 'takeoff'");
    expect(c.line).toContain('closely: at most 0.02; drift: at most 0.1');
    expect(c.line).toContain('inputs followed with drift: 4 of 4 key and pointer button inputs paired, largest time difference 30 ms');
    expect(c.line).toContain('closely: all paired, at most 25 ms and 0.01; drift: all paired, at most 100 ms and 0.05');
  });
});

describe('formatComparisonTable', () => {
  it('lists marks, tracked things and input counts with denominators', () => {
    const a = original({ tracks: [world('player', [at(0, 100, 50)]), screen('hud', [{ t: 0, x: 0.1, y: 0.1, width: 0.1, height: 0.1 }])] });
    const b = shifted(a, 20, { marks: [{ t: 820, label: 'takeoff' }] });
    const c = compareReplay(a, b, { originalFile: 'webgl-a.poltergeist.zip', page: 'webgl.html?build=b' });
    const table = formatComparisonTable(c);
    expect(table).toContain('Replay comparison: ledge-hop build a (webgl-a.poltergeist.zip) replayed into build b (webgl.html?build=b)');
    expect(table).toContain('separate scripted run of the original\'s inputs, not the original play');
    expect(table).toContain('Marks: 1 of 2 original marks found in the replay · did not follow');
    expect(table).toMatch(/takeoff\s+800 ms\s+820 ms\s+\+20 ms/);
    expect(table).toMatch(/landed\s+1400 ms\s+missing\s+-/);
    expect(table).toContain('Tracked things: 2 of 2 original tracked things also in the replay');
    expect(table).toMatch(/player\s+world\s+0 px/);
    expect(table).toMatch(/hud\s+screen\s+-\s+0\.000.*no \(screen track\)/);
    expect(table).toContain('Inputs: 4 of 4 key and pointer button inputs paired');
    expect(table).toContain('keydown 2 of 2 · keyup 2 of 2 · pointerdown 0 of 0 · pointerup 0 of 0');
    expect(table).toContain('with no partner 0 of 4 · extra in the replay 0');
    expect(table).toContain('Verdict: ' + c.line);
  });

  it('notes marks and tracked things as not reported for an injected replay', () => {
    const a = original();
    const table = formatComparisonTable(compareReplay(a, shifted(a, 0, { marks: [], tracks: undefined }), { injected: true }));
    expect(table).toContain('Marks: 0 of 2 original marks found in the replay · not judged');
    expect(table).toContain('2 original marks not reported: the injected recorder reports no marks of its own');
    expect(table).toContain('Tracked things: 0 of 1 original tracked things also in the replay · not judged');
  });
});

describe('THRESHOLDS', () => {
  it('holds the decision thresholds and equals comparison.thresholds', () => {
    expect(THRESHOLDS).toEqual({
      markCloselyMs: 50, markDriftMs: 250, positionCloselyShare: 0.02, positionDriftShare: 0.10,
      inputCloselyMs: 25, inputDriftMs: 100, inputCloselyShare: 0.01, inputDriftShare: 0.05,
    });
    const a = original();
    expect(compareReplay(a, a).thresholds).toEqual(THRESHOLDS);
    expect(Object.isFrozen(THRESHOLDS)).toBe(true);
  });
});

// ---------- properties ----------
// The captures come from arbitraryCapture: scripted fixtures, not human plays.

const PART_ORDER = ['followed closely', 'followed with drift', 'did not follow'] as const;
const worstOf = (parts: (typeof PART_ORDER[number])[]) =>
  parts.reduce((a, b) => (PART_ORDER.indexOf(b) > PART_ORDER.indexOf(a) ? b : a), PART_ORDER[0]);

/** A replay made from the original by shifting marks and inputs and nudging world positions, so parts land in every band. */
const perturbedPair = arbitraryCapture.chain(capture => fc.record({
  markDt: fc.oneof(fc.constant(0), fc.integer({ min: -400, max: 400 })),
  inputJitter: fc.array(fc.oneof(fc.constant(0), fc.integer({ min: -150, max: 150 })), { minLength: capture.inputs.length, maxLength: capture.inputs.length }),
  pointerNudge: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 0.1, noNaN: true })),
  positionNudge: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 300, noNaN: true })),
  dropMark: fc.boolean(),
}).map(({ markDt, inputJitter, pointerNudge, positionNudge, dropMark }): [Capture, Capture] => {
  const replay: Capture = {
    ...capture, build: 'b',
    marks: capture.marks.slice(dropMark ? 1 : 0).map(m => ({ ...m, t: Math.max(0, m.t + markDt) })),
    inputs: capture.inputs
      .map((input, i) => ({
        ...input, t: Math.max(0, input.t + inputJitter[i]),
        ...(input.x !== undefined && { x: Math.min(1, input.x + pointerNudge) }),
      }))
      .map((input, i) => ({ input, i })).sort((a, b) => a.input.t - b.input.t || a.i - b.i).map(e => e.input),
    tracks: capture.tracks?.map(track => ({
      ...track,
      samples: track.samples.map(s => ('x' in s && track.space === 'world' ? { ...s, x: s.x + positionNudge } : s)),
    })),
  };
  return [capture, replay];
}));

describe('compareReplay properties', () => {
  it('compares a capture with itself as a close follow with zero difference', () => {
    // Feature: replay-into-build, Property 5: Comparing a capture with itself is a close follow with zero difference
    // **Validates: Requirements 2.2, 2.4, 2.7, 2.11, 2.13, 2.16, 2.17, 2.18, 9.4**
    fc.assert(fc.property(arbitraryCapture, capture => {
      const c = compareReplay(capture, capture);
      expect(c.marks.shared).toHaveLength(capture.marks.length);
      for (const d of c.marks.shared) expect(d.deltaMs).toBe(0);
      expect(c.marks.onlyOriginal).toEqual([]);
      expect(c.marks.onlyReplay).toEqual([]);
      for (const track of c.tracks.diffs) {
        for (const m of track.perMark) {
          expect(m.onlyIn).toBeNull();
          if (m.worldDistance !== null) expect(m.worldDistance).toBe(0);
          if (m.viewShare !== null) expect(m.viewShare).toBe(0);
        }
        if (track.judged && track.largest) expect(track.largest).toMatchObject({ worldDistance: 0, viewShare: 0 });
      }
      const counted = capture.inputs.filter(i => i.kind !== 'pointermove').length;
      const totals = Object.values(c.inputs.pairedByKind);
      expect(totals.reduce((n, k) => n + k.paired, 0)).toBe(counted);
      expect(totals.reduce((n, k) => n + k.inOriginal, 0)).toBe(counted);
      expect(c.inputs.unmatchedOriginal).toEqual([]);
      expect(c.inputs.extraReplay).toEqual([]);
      expect(c.inputs.largestTimeDeltaMs).toBe(0);
      expect(c.inputs.largestPointerViewShare).toBe(0);
      expect(c.inputs.part).toBe('followed closely');
      if (c.marks.part !== null) expect(c.marks.part).toBe('followed closely');
      if (c.tracks.part !== null) expect(c.tracks.part).toBe('followed closely');
      expect(c.verdict).toBe('followed closely');
      expect(c.line.startsWith('followed closely: ')).toBe(true);
    }), { numRuns: 100 });
  });

  it('forces "did not follow" when one mark occurrence is missing from the replay', () => {
    // Feature: replay-into-build, Property 6: A mark missing from the replay forces "did not follow"
    // **Validates: Requirements 2.3, 2.15, 2.18**
    const withDrop = arbitraryCapture
      .filter(capture => capture.marks.length > 0)
      .chain(capture => fc.tuple(fc.constant(capture), fc.nat({ max: capture.marks.length - 1 })));
    fc.assert(fc.property(withDrop, ([capture, drop]) => {
      const replay: Capture = { ...capture, build: 'b', marks: capture.marks.filter((_, i) => i !== drop) };
      const c = compareReplay(capture, replay);
      // With one occurrence of a label gone, the replay's last occurrence of that label is the one it lacks.
      const label = capture.marks[drop].label;
      const lastOccurrence = capture.marks.filter(m => m.label === label).length;
      expect(c.marks.onlyOriginal).toHaveLength(1);
      expect(c.marks.onlyOriginal[0]).toMatchObject({ label, occurrence: lastOccurrence });
      expect(c.marks.onlyReplay).toEqual([]);
      expect(c.marks.part).toBe('did not follow');
      expect(c.verdict).toBe('did not follow');
    }), { numRuns: 100 });
  });

  it('sets the verdict to the worst decided part, and decides only inputs when injected', () => {
    // Feature: replay-into-build, Property 7: The verdict is the worst decided part
    // **Validates: Requirements 2.18, 2.21**
    const pair = fc.oneof(perturbedPair, fc.tuple(arbitraryCapture, arbitraryCapture));
    fc.assert(fc.property(pair, fc.boolean(), ([original, replay], injected) => {
      const c = compareReplay(original, replay, { injected });
      const decided = [c.marks.part, c.tracks.part, c.inputs.part].filter((p): p is typeof PART_ORDER[number] => p !== null);
      for (const p of decided) expect(PART_ORDER).toContain(p);
      expect(c.verdict).toBe(worstOf(decided));
      expect(c.line.startsWith(c.verdict + ': ')).toBe(true);
      if (injected) {
        expect(c.marks.part).toBeNull();
        expect(c.tracks.part).toBeNull();
        expect(c.inputsOnly).toBe(true);
        expect(c.verdict).toBe(c.inputs.part);
      }
    }), { numRuns: 100 });
  });
});
