// @vitest-environment node
// jsdom replaces Blob, and the app's reader needs Node's file-backed Blob from fs.openAsBlob.
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BASIS,
  CAPTURE_SCREEN,
  NEARBY_MS,
  captureFrame,
  captureMoment,
  compareCaptures,
  describeCaptureFile,
  loadCapture,
  resolveMoment,
  type LoadedCapture,
  type Thing,
  type MissingThing,
} from '../../tools/playtest-poltergeist/captures.mjs';
import { makeCapture } from './capture-fixture';

/** The Node calls this test uses; the project has no Node type definitions, so they load dynamically. */
interface NodeFs {
  readFile(path: URL, encoding: 'utf8'): Promise<string>;
}
interface NodeBlobFs {
  openAsBlob(path: string): Promise<Blob>;
}
interface NodeUrl {
  fileURLToPath(url: URL): string;
}
interface ReadFileLib {
  readCaptureFile(file: Blob): Promise<{ ok: true } | { ok: false; message: string }>;
}

const FS_PROMISES: string = 'node:fs/promises';
const FS: string = 'node:fs';
const URL_MODULE: string = 'node:url';
const fsPromises = (await import(/* @vite-ignore */ FS_PROMISES)) as NodeFs;
const fsBlob = (await import(/* @vite-ignore */ FS)) as NodeBlobFs;
const nodeUrl = (await import(/* @vite-ignore */ URL_MODULE)) as NodeUrl;
const READ_FILE_LIB: string = new URL('../../tools/playtest-poltergeist/lib/readFile.js', import.meta.url).href;
const readFileLib = (await import(/* @vite-ignore */ READ_FILE_LIB)) as ReadFileLib;

const ROOT_URL = new URL('../../', import.meta.url);
const ROOT = nodeUrl.fileURLToPath(ROOT_URL);
const SAMPLES = 'public/captures/';
const JOURNAL = 'evidence/tidewire-touch-study-20261126/lark/gestures.json';
const EXPECTED_BASIS =
  'From the camera and positions the game reported. A thing is called drawn only where the game also reported ' +
  'what covers it. This says what was drawn, not what the player noticed.';

const SAMPLE_FILES = {
  'demo-a': 'demo-a.poltergeist.json',
  'demo-b': 'demo-b.poltergeist.json',
  'webgl-a': 'webgl-a.poltergeist.zip',
  'webgl-b': 'webgl-b.poltergeist.zip',
} as const;
type SampleName = keyof typeof SAMPLE_FILES;

const loaded = {} as Record<SampleName, LoadedCapture>;

beforeAll(async () => {
  for (const key of Object.keys(SAMPLE_FILES) as SampleName[]) {
    loaded[key] = await loadCapture(ROOT, SAMPLES + SAMPLE_FILES[key]);
  }
});

function sample(key: SampleName): LoadedCapture {
  return loaded[key];
}

function landingIn(things: Thing[]): Thing {
  const landing = things.find((thing) => thing.name === 'landing');
  if (!landing) throw new Error('no landing in ' + things.map((thing) => thing.name).join(', '));
  return landing;
}

/** Runs a synchronous call and returns the message it throws. */
function refusalOf(call: () => unknown): string {
  try {
    call();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a refusal');
}

async function loadRefusal(relativePath: string): Promise<string> {
  try {
    await loadCapture(ROOT, relativePath);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected loadCapture to refuse ' + relativePath);
}

describe('captures.mjs on the shipped samples', () => {
  it('exports the basis and the capture screen address', () => {
    expect(BASIS).toBe(EXPECTED_BASIS);
    expect(CAPTURE_SCREEN).toBe('?mode=judge&replay=capture');
  });

  it('loads each sample with its workspace-relative name', () => {
    for (const key of Object.keys(SAMPLE_FILES) as SampleName[]) {
      expect(sample(key).name).toBe(SAMPLES + SAMPLE_FILES[key]);
    }
  });

  describe('describeCaptureFile', () => {
    it.each([
      ['demo-a', 1, 'a'],
      ['webgl-b', 2, 'b'],
    ] as const)('describes %s (version %i)', (key, version, build) => {
      const { name, capture } = sample(key);
      const described = describeCaptureFile(name, capture);
      expect(described.capture).toBe(name);
      expect(described.version).toBe(version);
      expect(described.build).toBe(build);
      expect(described.game).toBe(capture.game);
      expect(described.startedAt).toBe(capture.startedAt);
      expect(described.frames).toBe(capture.frames.length);
      expect(described.size).toEqual({ width: capture.size.width, height: capture.size.height });
      expect(described.marks.map((m) => [m.label, m.occurrence])).toEqual([
        ['takeoff', 1],
        ['landed', 1],
      ]);
      expect(described.tracks.map((t) => t.name)).toEqual(['player', 'landing']);
      expect(described.inputs.total).toBe(capture.inputs.length);
      expect(Object.values(described.inputs.byKind).reduce((sum, n) => sum + n, 0)).toBe(described.inputs.total);
      expect(described.length).toMatch(/^\d+(\.\d)? s$/);
      expect(described.summary.length).toBeGreaterThan(0);
      expect(described.basis).toBe(EXPECTED_BASIS);
    });

    it('gives version 1 for the JPEG pair and version 2 for the video pair', () => {
      expect(describeCaptureFile('a', sample('demo-b').capture).version).toBe(1);
      expect(describeCaptureFile('a', sample('webgl-a').capture).version).toBe(2);
    });
  });

  describe('captureMoment at takeoff', () => {
    it.each(['demo-a', 'webgl-a'] as const)('%s: landing is outside the view, 30 px below the screen', (key) => {
      const { name, capture } = sample(key);
      const moment = captureMoment(name, capture, { mark: 'takeoff' });
      expect(moment.build).toBe('a');
      expect(moment.mark).toEqual({ label: 'takeoff', occurrence: 1 });
      expect(moment.frames).toBe(capture.frames.length);
      expect(moment.frame).toBeGreaterThanOrEqual(1);
      expect(moment.frame).toBeLessThanOrEqual(moment.frames);
      expect(moment.inputsNearby.of).toBe(capture.inputs.length);
      const landing = landingIn(moment.things);
      expect(landing.state).toBe('outside the view');
      expect(landing.sentence).toContain('30 px below the screen');
      expect(moment.basis).toBe(EXPECTED_BASIS);
    });

    it.each(['demo-b', 'webgl-b'] as const)('%s: landing is fully drawn', (key) => {
      const { name, capture } = sample(key);
      const moment = captureMoment(name, capture, { mark: 'takeoff' });
      expect(moment.build).toBe('b');
      const landing = landingIn(moment.things);
      expect(landing.state).toBe('fully drawn');
      expect(moment.basis).toBe(EXPECTED_BASIS);
    });

    it('selects the frame index 6 of 16 in demo-a and 48 of 116 in webgl-a', () => {
      const demo = captureMoment('demo-a', sample('demo-a').capture, { mark: 'takeoff' });
      expect([demo.frame, demo.frames]).toEqual([7, 16]);
      const webgl = captureMoment('webgl-a', sample('webgl-a').capture, { mark: 'takeoff' });
      expect([webgl.frame, webgl.frames]).toEqual([49, 116]);
    });
  });

  describe('compareCaptures at takeoff', () => {
    it.each([
      ['demo-a', 'demo-b', "Both at 'takeoff': build A after 1.6 s, build B after 1.6 s."],
      ['webgl-a', 'webgl-b', "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."],
    ] as const)('%s vs %s: landing outside the view in A, fully drawn in B', (keyA, keyB, sentence) => {
      const compared = compareCaptures(sample(keyA), sample(keyB), { mark: 'takeoff' });
      expect(compared.match.sentence).toBe(sentence);
      expect(compared.match.anchor).toEqual({ label: 'takeoff', occurrence: 1 });
      expect(compared.a.capture).toBe(sample(keyA).name);
      expect(compared.b.capture).toBe(sample(keyB).name);
      expect(compared.things.map((thing) => thing.name)).toEqual(['player', 'landing']);
      const landing = compared.things.find((thing) => thing.name === 'landing');
      const stateOf = (side: Thing | MissingThing | undefined) => side?.state;
      expect(stateOf(landing?.a)).toBe('outside the view');
      expect(landing?.a.sentence).toContain('30 px below the screen');
      expect(stateOf(landing?.b)).toBe('fully drawn');
      expect(compared.basis).toBe(EXPECTED_BASIS);
    });
  });

  describe('captureFrame at takeoff', () => {
    it('returns the stored JPEG of demo-a (version 1)', async () => {
      const { name, capture } = sample('demo-a');
      const frame = captureFrame(name, capture, { mark: 'takeoff' });
      expect(frame.info.version).toBe(1);
      expect(frame.info.frame).toBe(7);
      expect(frame.info.frames).toBe(16);
      expect(frame.info.basis).toBe(EXPECTED_BASIS);
      expect(frame.info.message).toBeUndefined();
      expect(frame.image?.mimeType).toBe('image/jpeg');
      const raw = JSON.parse(await fsPromises.readFile(new URL(SAMPLES + SAMPLE_FILES['demo-a'], ROOT_URL), 'utf8')) as {
        frames: { image: string }[];
      };
      const stored = raw.frames[frame.info.frame - 1].image;
      expect(frame.image?.data).toBe(stored.slice(stored.indexOf(',') + 1));
    });

    it('points to the capture screen for webgl-a (version 2) and returns no image', () => {
      const { name, capture } = sample('webgl-a');
      const frame = captureFrame(name, capture, { mark: 'takeoff' });
      expect(frame.info.version).toBe(2);
      expect(frame.image).toBeUndefined();
      expect(frame.info.message).toContain('?mode=judge&replay=capture');
      expect(frame.info.message).toContain('frame 49 of 116');
      expect(frame.info.basis).toBe(EXPECTED_BASIS);
    });
  });

  describe('refusals', () => {
    it('names the path when no file exists there', async () => {
      const path = SAMPLES + 'missing.poltergeist.json';
      expect(await loadRefusal(path)).toBe('I find no file at ' + path + ' in this game workspace.');
    });

    it('asks for a workspace-relative path when given an absolute one', async () => {
      const absolute = nodeUrl.fileURLToPath(new URL(SAMPLES + SAMPLE_FILES['demo-a'], ROOT_URL));
      expect(await loadRefusal(absolute)).toBe('Use a workspace-relative path.');
    });

    it('asks for a path inside the workspace when given ../', async () => {
      expect(await loadRefusal('../outside.poltergeist.json')).toBe('Choose a recording inside this game workspace.');
    });

    it("passes on the app's own refusal for a TideWire gestures.json", async () => {
      const expected = await readFileLib.readCaptureFile(
        await fsBlob.openAsBlob(nodeUrl.fileURLToPath(new URL(JOURNAL, ROOT_URL))),
      );
      expect(expected.ok).toBe(false);
      const message = await loadRefusal(JOURNAL);
      expect(message).toBe((expected as { message: string }).message);
      expect(message).toContain('This isn’t one of my captures.');
    });

    it('names an unknown mark and lists the marks the capture has', () => {
      const { name, capture } = sample('demo-a');
      expect(refusalOf(() => captureMoment(name, capture, { mark: 'liftoff' }))).toBe(
        "This capture has no mark 'liftoff'. Its marks are 'takeoff' (1), 'landed' (1).",
      );
    });

    it('states the count when the occurrence is too high', () => {
      const { name, capture } = sample('demo-a');
      expect(refusalOf(() => captureMoment(name, capture, { mark: 'takeoff', occurrence: 2 }))).toBe(
        "This capture has 1 mark 'takeoff', so there is no 2nd.",
      );
    });

    it('asks for exactly one of mark and time', () => {
      const { name, capture } = sample('demo-a');
      expect(refusalOf(() => captureMoment(name, capture, { mark: 'takeoff', t: 100 }))).toBe(
        'Give either a mark label or a time in milliseconds, not both.',
      );
      expect(refusalOf(() => captureMoment(name, capture, {}))).toBe('Give a mark label or a time in milliseconds.');
      expect(refusalOf(() => captureFrame(name, capture, {}))).toBe('Give a mark label or a time in milliseconds.');
    });

    it('states the capture length when the time is out of range', () => {
      const { name, capture } = sample('demo-a');
      const { lengthMs, length } = describeCaptureFile(name, capture);
      const expected = 'That time is outside this capture, which runs from 0 to ' + length + '.';
      expect(refusalOf(() => captureMoment(name, capture, { t: lengthMs + 1 }))).toBe(expected);
      expect(refusalOf(() => captureMoment(name, capture, { t: -1 }))).toBe(expected);
      expect(captureMoment(name, capture, { t: lengthMs }).t).toBe(lengthMs);
    });

    it('refuses to compare captures of different shapes with the pairing message', () => {
      const a = sample('demo-a');
      const square: LoadedCapture = { name: 'square', capture: { ...sample('demo-b').capture, size: { width: 270, height: 270 } } };
      expect(refusalOf(() => compareCaptures(a, square, { mark: 'takeoff' }))).toBe(
        `I won’t pair these. Build A’s frames are ${a.capture.size.width}×${a.capture.size.height} and build B’s are ` +
          '270×270, so the same spot would sit in different places. Record both with the same canvas shape.',
      );
    });
  });
});

describe('captures.mjs on edge-case fixtures', () => {
  it('reports no tracks and no things for a capture without tracks', () => {
    const capture = makeCapture({ marks: [{ t: 500, label: 'takeoff' }] });
    expect(capture.tracks).toBeUndefined();
    const described = describeCaptureFile('fixture', capture);
    expect(described.tracks).toEqual([]);
    expect(described.camera).toEqual({ reported: false, samples: 0 });
    const moment = captureMoment('fixture', capture, { mark: 'takeoff' });
    expect(moment.things).toEqual([]);
    expect(moment.camera).toBeNull();
    expect(moment.basis).toBe(EXPECTED_BASIS);
  });

  it('says cover not reported for a world track without covered, and waits for it to be fully inside the view', () => {
    const capture = makeCapture({
      world: { unit: 'px', yUp: false },
      camera: [{ t: 0, x: 0, y: 0, width: 100, height: 100 }],
      tracks: [
        {
          name: 'door',
          space: 'world',
          samples: [
            { t: 0, x: 80, y: 10, width: 40, height: 20 },
            { t: 1000, x: 40, y: 10, width: 40, height: 20 },
          ],
        },
      ],
    });
    expect(describeCaptureFile('fixture', capture).tracks).toEqual([
      { name: 'door', space: 'world', samples: 2, trail: false, reportsCover: false },
    ]);

    const [partly] = captureMoment('fixture', capture, { t: 500 }).things;
    expect(partly.state).toBe('partly inside the view');
    expect(partly.text).toBe('50% inside the view, the rest right of the screen · cover not reported');
    expect(partly.sentence).toContain('cover not reported');
    expect(partly.waitsFor).toBe('fully inside the view');
    expect(partly.untilFullMs).toBe(500);
    expect(partly.timing).toBe('fully inside the view 0.5 s later');
    expect(partly.sentence).toBe(
      'door: partly inside the view, 50% inside the view, the rest right of the screen · cover not reported, ' +
        'fully inside the view 0.5 s later',
    );
    expect(partly.covered).toBeNull();
    expect(partly.visible).toBeNull();

    const [inside] = captureMoment('fixture', capture, { t: 1000 }).things;
    expect(inside.state).toBe('inside the view');
    expect(inside.sentence).toBe('door: inside the view, cover not reported');
    expect(inside.waitsFor).toBeNull();
  });

  it('judges a screen-space track against the whole screen when no camera was reported', () => {
    const capture = makeCapture({
      tracks: [
        { name: 'prompt', space: 'screen', samples: [{ t: 0, x: 0.25, y: 0.25, width: 0.5, height: 0.5, covered: 0 }] },
        { name: 'hook', space: 'world', samples: [{ t: 0, x: 10, y: 10, width: 5, height: 5 }] },
      ],
    });
    expect(capture.camera).toBeUndefined();
    const moment = captureMoment('fixture', capture, { t: 250 });
    const [prompt, hook] = moment.things;
    expect(prompt.space).toBe('screen');
    expect(prompt.state).not.toBe('unknown');
    expect(prompt.state).toBe('fully drawn');
    expect(prompt.sentence).toBe('prompt: fully drawn, on screen');
    expect(hook.state).toBe('unknown');
    expect(hook.sentence).toContain('hook: unknown, no camera reported');
  });
});

/** The Node calls the path-confinement property uses, loaded dynamically like the ones above. */
interface NodeTempFs {
  mkdtemp(prefix: string): Promise<string>;
  mkdir(path: string): Promise<unknown>;
  realpath(path: string): Promise<string>;
  copyFile(from: string, to: string): Promise<void>;
  rm(path: string, options: { recursive: true; force: true }): Promise<void>;
}
interface NodePath {
  sep: string;
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
  relative(from: string, to: string): string;
  isAbsolute(path: string): boolean;
}
interface NodeOs {
  tmpdir(): string;
}

const PATH_MODULE: string = 'node:path';
const OS_MODULE: string = 'node:os';
const tempFs = (await import(/* @vite-ignore */ FS_PROMISES)) as NodeTempFs;
const nodePath = (await import(/* @vite-ignore */ PATH_MODULE)) as NodePath;
const nodeOs = (await import(/* @vite-ignore */ OS_MODULE)) as NodeOs;

describe('captures.mjs path confinement', () => {
  const SAMPLE = SAMPLE_FILES['demo-a'];
  let base = '';
  let root = '';

  beforeAll(async () => {
    // base/root is the workspace; base/ also holds a decoy copy, so an escape that read it would succeed visibly.
    base = await tempFs.realpath(await tempFs.mkdtemp(nodePath.join(nodeOs.tmpdir(), 'pp-confine-')));
    root = nodePath.join(base, 'root');
    await tempFs.mkdir(root);
    const source = nodeUrl.fileURLToPath(new URL(SAMPLES + SAMPLE, ROOT_URL));
    await tempFs.copyFile(source, nodePath.join(root, SAMPLE));
    await tempFs.copyFile(source, nodePath.join(base, SAMPLE));
  });

  afterAll(async () => {
    if (base) await tempFs.rm(base, { recursive: true, force: true });
  });

  const segment = fc.constantFrom('.', '..', 'root', 'nested', 'x', SAMPLE, 'missing.poltergeist.json');
  const separator = fc.constantFrom('/', '\\');
  const prefix = fc.constantFrom('', '', '', '/', '\\', '//', 'C:', 'C:\\', 'C:/', 'z:\\', '\\\\server\\share\\');
  const generatedPath = fc
    .tuple(prefix, fc.array(fc.tuple(segment, separator), { minLength: 0, maxLength: 6 }))
    .map(([lead, parts]) => lead + parts.map(([name, sep], i) => (i === parts.length - 1 ? name : name + sep)).join(''));

  // Feature: agent-reads-captures, Property 2: Capture paths stay inside the workspace
  // **Validates: Requirements 3.1, 3.3**
  it('loads only the sample inside the root and refuses every other path with a plain sentence', async () => {
    const sampleInRoot = nodePath.join(root, SAMPLE);
    await fc.assert(
      fc.asyncProperty(generatedPath, async (relativePath) => {
        let outcome: { ok: true; name: string } | { ok: false; message: string };
        try {
          const result = await loadCapture(root, relativePath);
          outcome = { ok: true, name: result.name };
        } catch (error) {
          outcome = { ok: false, message: (error as Error).message };
        }

        const resolved = nodePath.resolve(root, relativePath);
        const rel = nodePath.relative(root, resolved);
        const escapes = !rel || rel === '..' || rel.startsWith('..' + nodePath.sep) || nodePath.isAbsolute(rel);

        if (outcome.ok) {
          // Success only for a relative path that lands on the copy inside the root, never the decoy outside it.
          expect(nodePath.isAbsolute(relativePath)).toBe(false);
          expect(escapes).toBe(false);
          expect(resolved).toBe(sampleInRoot);
          expect(outcome.name).toBe(SAMPLE);
          return;
        }

        expect(outcome.message).toMatch(/^[A-Z][^\n]*\.$/);
        expect(outcome.message).not.toMatch(/ENOENT|ENOTDIR|EISDIR|Error:|at .*:\d+/);
        if (nodePath.isAbsolute(relativePath)) {
          expect(outcome.message).toBe('Use a workspace-relative path.');
        } else if (escapes) {
          expect(outcome.message).toBe('Choose a recording inside this game workspace.');
        } else {
          expect(resolved).not.toBe(sampleInRoot);
          expect(outcome.message).toBe('I find no file at ' + relativePath + ' in this game workspace.');
        }
      }),
      { numRuns: 100 },
    );
  });
});

/** The Power's copy of the app's parser, loaded dynamically like readFile.js above. */
interface FormatLib {
  parseCapture(text: string, zipped?: boolean): { ok: true; capture: LoadedCapture['capture'] } | { ok: false; message: string };
}
const FORMAT_LIB: string = new URL('../../tools/playtest-poltergeist/lib/format.js', import.meta.url).href;
const formatLib = (await import(/* @vite-ignore */ FORMAT_LIB)) as FormatLib;

describe('captures.mjs mark resolution', () => {
  const LABELS = ['takeoff', 'landed', 'tapped Hook', 'jump'] as const;
  const UNKNOWN = 'liftoff';

  /** English ordinals written out here so the expected sentence does not reuse the code under test. */
  function englishOrdinal(n: number): string {
    const lastTwo = n % 100;
    if (lastTwo >= 11 && lastTwo <= 13) return n + 'th';
    return n + (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
  }

  const rawMarks = fc.array(
    fc.record({ t: fc.integer({ min: 0, max: 2000 }), label: fc.constantFrom(...LABELS) }),
    { minLength: 0, maxLength: 12 },
  );
  // Labels the capture may or may not contain, and occurrences from 1 past the largest likely count; undefined tests the default.
  const selector = fc.record({
    mark: fc.constantFrom<string>(...LABELS, UNKNOWN),
    occurrence: fc.option(fc.integer({ min: 1, max: 14 }), { nil: undefined }),
  });

  // Feature: agent-reads-captures, Property 3: Mark resolution follows label occurrences
  // **Validates: Requirements 3.6, 3.7, 5.1**
  it('returns the time of the k-th mark with the label and refuses missing labels and occurrences', () => {
    fc.assert(
      fc.property(rawMarks, selector, (marks, { mark, occurrence }) => {
        const parsed = formatLib.parseCapture(JSON.stringify(makeCapture({ marks })));
        if (!parsed.ok) throw new Error(parsed.message);
        const capture = parsed.capture;

        // Capture order is time order; marks at the same time keep the order the game wrote them.
        const ordered = marks.map((m, i) => ({ ...m, i })).sort((x, y) => x.t - y.t || x.i - y.i);
        expect(capture.marks).toEqual(ordered.map(({ t, label }) => ({ t, label })));

        const k = occurrence ?? 1;
        const matching = ordered.filter((m) => m.label === mark);
        const call = () =>
          resolveMoment(capture, occurrence === undefined ? { mark } : { mark, occurrence });

        if (matching.length >= k) {
          expect(call()).toEqual({ t: matching[k - 1].t, mark: { label: mark, occurrence: k } });
          if (occurrence === undefined) expect(call()).toEqual(resolveMoment(capture, { mark, occurrence: 1 }));
          return;
        }

        if (matching.length === 0) {
          if (ordered.length === 0) {
            expect(refusalOf(call)).toBe("This capture has no mark '" + mark + "'. It has no marks at all.");
            return;
          }
          const counts: [string, number][] = [];
          for (const m of ordered) {
            const entry = counts.find(([label]) => label === m.label);
            if (entry) entry[1]++;
            else counts.push([m.label, 1]);
          }
          const list = counts.map(([label, n]) => "'" + label + "' (" + n + ')').join(', ');
          expect(refusalOf(call)).toBe("This capture has no mark '" + mark + "'. Its marks are " + list + '.');
          return;
        }

        const n = matching.length;
        expect(refusalOf(call)).toBe(
          'This capture has ' + n + ' mark' + (n === 1 ? '' : 's') + " '" + mark + "', so there is no " +
            englishOrdinal(k) + '.',
        );
      }),
      { numRuns: 100 },
    );
  });
});

/** The Power's timeline helpers, loaded dynamically like format.js above. */
interface TimelineLib {
  seconds(ms: number): string;
}
const TIMELINE_LIB: string = new URL('../../tools/playtest-poltergeist/lib/timeline.js', import.meta.url).href;
const timelineLib = (await import(/* @vite-ignore */ TIMELINE_LIB)) as TimelineLib;

describe('captures.mjs time selection', () => {
  const KINDS = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup'] as const;

  // Frames every 250 ms up to lengthMs, plus inputs and marks that may run past the last frame.
  const captureSpec = fc.record({
    lengthMs: fc.integer({ min: 0, max: 5000 }),
    inputs: fc.array(
      fc.record({ t: fc.double({ min: 0, max: 6000, noNaN: true }), kind: fc.constantFrom(...KINDS) }),
      { maxLength: 6 },
    ),
    marks: fc.array(fc.record({ t: fc.integer({ min: 0, max: 6000 }), label: fc.constant('takeoff') }), { maxLength: 4 }),
  });

  /** The span end computed here from every timed item, so the expectation does not reuse captureLength. */
  function spanEnd(capture: LoadedCapture['capture']): number {
    const times = [...capture.frames, ...capture.inputs, ...capture.marks].map((item) => item.t);
    return times.length ? Math.max(...times) : 0;
  }

  /** Times inside the span, on its edges, just past them, and far outside. */
  function timesAround(length: number) {
    return fc.oneof(
      fc.constantFrom(0, length, -0.001, -1, length + 0.001, length + 1),
      fc.double({ min: 0, max: 1, noNaN: true }).map((f) => f * length),
      fc.double({ min: -1e6, max: 1e6, noNaN: true }),
      fc.integer({ min: -10000, max: 10000 }),
    );
  }

  const parsedWithTime = captureSpec
    .map((spec) => {
      const parsed = formatLib.parseCapture(JSON.stringify(makeCapture(spec)));
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.capture;
    })
    .chain((capture) => fc.tuple(fc.constant(capture), timesAround(spanEnd(capture))));

  // Feature: agent-reads-captures, Property 4: Time selection accepts exactly the capture's span
  // **Validates: Requirements 3.9, 5.2**
  it('returns the time with no mark inside [0, length] and refuses every other time with the length', () => {
    fc.assert(
      fc.property(parsedWithTime, ([capture, t]) => {
        const length = spanEnd(capture);
        if (t >= 0 && t <= length) {
          expect(resolveMoment(capture, { t })).toEqual({ t, mark: null });
          return;
        }
        expect(refusalOf(() => resolveMoment(capture, { t }))).toBe(
          'That time is outside this capture, which runs from 0 to ' + timelineLib.seconds(length) + '.',
        );
      }),
      { numRuns: 100 },
    );
  });
});

/** The timeline helpers the description reuses for its summary and time wording. */
interface DescribeTimelineLib {
  seconds(ms: number): string;
  describeCapture(capture: LoadedCapture['capture']): string;
}
const describeTimelineLib = (await import(/* @vite-ignore */ TIMELINE_LIB)) as DescribeTimelineLib;

describe('captures.mjs description counts', () => {
  const KINDS = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup'] as const;
  const LABELS = ['takeoff', 'landed', 'jump'] as const;
  const TRACK_NAMES = ['player', 'landing', 'hook', 'prompt'] as const;
  const STEP = 250;

  const input = fc.record(
    {
      t: fc.double({ min: 0, max: 4000, noNaN: true }),
      kind: fc.constantFrom(...KINDS),
      x: fc.double({ min: 0, max: 1, noNaN: true }),
      y: fc.double({ min: 0, max: 1, noNaN: true }),
      key: fc.constantFrom(' ', 'ArrowLeft', 'z'),
    },
    { requiredKeys: ['t', 'kind'] },
  );
  const mark = fc.record({ t: fc.integer({ min: 0, max: 4000 }), label: fc.constantFrom(...LABELS) });

  /** Every reported sample sits on a listed frame time, as the format requires. */
  function reported(frameCount: number) {
    const frameTime = fc.integer({ min: 0, max: frameCount - 1 }).map((i) => i * STEP);
    const rect = { x: fc.integer({ min: -500, max: 500 }), y: fc.integer({ min: -500, max: 500 }),
      width: fc.integer({ min: 1, max: 300 }), height: fc.integer({ min: 1, max: 300 }) };
    const position = fc.record(
      { t: frameTime, ...rect, covered: fc.double({ min: 0, max: 1, noNaN: true }) },
      { requiredKeys: ['t', 'x', 'y', 'width', 'height'] },
    );
    const gone = fc.record({ t: frameTime, gone: fc.constant(true as const) });
    const track = (name: string) =>
      fc.record(
        {
          name: fc.constant(name),
          space: fc.constantFrom('world' as const, 'screen' as const),
          trail: fc.boolean(),
          samples: fc.array(fc.oneof(position, gone), { maxLength: 6 }),
        },
        { requiredKeys: ['name', 'space', 'samples'] },
      );
    const tracks = fc.subarray([...TRACK_NAMES]).chain((names) => fc.tuple(...names.map(track)));
    return fc.record(
      {
        camera: fc.array(fc.record({ t: frameTime, ...rect }), { maxLength: 4 }),
        world: fc.record({ unit: fc.constantFrom('px', 'm', 'tiles'), yUp: fc.boolean() }),
        tracks,
      },
      { requiredKeys: [] },
    );
  }

  const parsedCapture = fc
    .integer({ min: 0, max: 12 })
    .chain((steps) =>
      fc.record({
        lengthMs: fc.constant(steps * STEP),
        inputs: fc.array(input, { maxLength: 10 }),
        marks: fc.array(mark, { maxLength: 8 }),
        reported: reported(steps + 1),
      }),
    )
    .map(({ reported: extra, ...spec }) => {
      const parsed = formatLib.parseCapture(JSON.stringify(makeCapture({ ...spec, ...extra })));
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.capture;
    });

  // Feature: agent-reads-captures, Property 5: Description counts agree with the capture
  // **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.1, 8.4**
  it('counts frames, inputs by kind, marks, tracks, camera and world exactly as the parsed capture holds them', () => {
    fc.assert(
      fc.property(parsedCapture, (capture) => {
        const described = describeCaptureFile('fixture', capture);

        expect(described.capture).toBe('fixture');
        expect(described.frames).toBe(capture.frames.length);

        expect(described.inputs.total).toBe(capture.inputs.length);
        const byKind = described.inputs.byKind as Record<string, number>;
        expect(Object.values(byKind).reduce((sum, n) => sum + n, 0)).toBe(described.inputs.total);
        for (const kind of KINDS) {
          const count = capture.inputs.filter((i) => i.kind === kind).length;
          expect(byKind[kind] ?? 0).toBe(count);
          if (count === 0) expect(kind in byKind).toBe(false);
        }
        expect(Object.keys(byKind).every((kind) => (KINDS as readonly string[]).includes(kind))).toBe(true);

        // Occurrence counted here: how many earlier marks in capture order share the label, plus one.
        expect(described.marks).toEqual(
          capture.marks.map((m, i) => ({
            label: m.label,
            t: m.t,
            time: describeTimelineLib.seconds(m.t),
            occurrence: capture.marks.slice(0, i).filter((earlier) => earlier.label === m.label).length + 1,
          })),
        );

        expect(described.tracks).toEqual(
          (capture.tracks ?? []).map((track) => ({
            name: track.name,
            space: track.space,
            samples: track.samples.length,
            trail: track.trail ?? false,
            reportsCover: track.samples.some((s) => 'covered' in s && typeof s.covered === 'number'),
          })),
        );

        expect(described.camera.reported).toBe(capture.camera !== undefined);
        expect(described.camera.samples).toBe(capture.camera?.length ?? 0);
        expect(described.world.unit).toBe(capture.world ? capture.world.unit : 'px');
        expect(described.world.reported).toBe(capture.world !== undefined);

        expect(described.summary).toBe(describeTimelineLib.describeCapture(capture));
        expect(described.basis).toBe(EXPECTED_BASIS);
      }),
      { numRuns: 100 },
    );
  });
});

/** The Power's verdict functions, loaded dynamically like format.js above, so the expectation comes from the lib itself. */
type ParsedCapture = LoadedCapture['capture'];
type ParsedTrack = NonNullable<ParsedCapture['tracks']>[number];
interface Verdict {
  state: string;
  text: string;
  covered?: number;
}
interface ReportedLib {
  sampleAt(samples: object[], t: number): { x: number; y: number; width: number; height: number } | undefined;
  verdictAt(capture: ParsedCapture, track: ParsedTrack, t: number): Verdict;
  fullTarget(verdict: Verdict): string | null;
  nextFullReport(capture: ParsedCapture, track: ParsedTrack, t: number, target: string): number | null;
  timingText(target: string, delay: number | null): string;
  reportSentence(name: string, verdict: Verdict | undefined, timing: string): string;
}
interface FrameTimelineLib {
  frameIndexAt(capture: ParsedCapture, t: number): number;
  captureLength(capture: ParsedCapture): number;
}
const REPORTED_LIB: string = new URL('../../tools/playtest-poltergeist/lib/reported.js', import.meta.url).href;
const reportedLib = (await import(/* @vite-ignore */ REPORTED_LIB)) as ReportedLib;
const frameTimelineLib = (await import(/* @vite-ignore */ TIMELINE_LIB)) as FrameTimelineLib;

describe('captures.mjs moment model', () => {
  const TRACK_NAMES = ['player', 'landing', 'hook', 'prompt'] as const;
  const STEP = 250;

  /** Samples on listed frame times; world rectangles in px around the camera, screen rectangles as screen fractions. */
  function reported(frameCount: number) {
    const frameTime = fc.integer({ min: 0, max: frameCount - 1 }).map((i) => i * STEP);
    const covered = fc.oneof(fc.constant(0), fc.constant(1), fc.double({ min: 0, max: 1, noNaN: true }));
    const worldRect = {
      x: fc.integer({ min: -400, max: 600 }),
      y: fc.integer({ min: -300, max: 400 }),
      width: fc.integer({ min: 1, max: 300 }),
      height: fc.integer({ min: 1, max: 300 }),
    };
    const fraction = (min: number, max: number) => fc.integer({ min, max }).map((n) => n / 20);
    const screenRect = { x: fraction(-30, 30), y: fraction(-30, 30), width: fraction(1, 20), height: fraction(1, 20) };
    const gone = fc.record({ t: frameTime, gone: fc.constant(true as const) });
    // A track either reports cover on every position or on none, plus a mix, so "cover not reported" is common.
    const samples = (rect: typeof worldRect | typeof screenRect) =>
      fc.constantFrom('always', 'never', 'mixed').chain((cover) => {
        const position =
          cover === 'never'
            ? fc.record({ t: frameTime, ...rect })
            : fc.record(
                { t: frameTime, ...rect, covered },
                { requiredKeys: cover === 'always' ? ['t', 'x', 'y', 'width', 'height', 'covered'] : ['t', 'x', 'y', 'width', 'height'] },
              );
        return fc.array(fc.oneof({ weight: 4, arbitrary: position }, { weight: 1, arbitrary: gone }), { maxLength: 6 });
      });
    const track = (name: string) =>
      fc.constantFrom('world' as const, 'screen' as const).chain((space) =>
        fc.record({
          name: fc.constant(name),
          space: fc.constant(space),
          samples: samples(space === 'world' ? worldRect : screenRect),
        }),
      );
    const tracks = fc.subarray([...TRACK_NAMES]).chain((names) => fc.tuple(...names.map(track)));
    const camera = fc.array(
      fc.record({
        t: frameTime,
        x: fc.integer({ min: -200, max: 200 }),
        y: fc.integer({ min: -200, max: 200 }),
        width: fc.integer({ min: 50, max: 480 }),
        height: fc.integer({ min: 50, max: 270 }),
      }),
      { maxLength: 4 },
    );
    return fc.record({
      camera: fc.option(camera, { nil: undefined }),
      world: fc.option(fc.record({ unit: fc.constantFrom('px', 'm', 'tiles'), yUp: fc.boolean() }), { nil: undefined }),
      tracks: fc.option(tracks, { nil: undefined }),
    });
  }

  const momentCase = fc
    .integer({ min: 0, max: 12 })
    .chain((steps) => fc.tuple(fc.constant(steps), reported(steps + 1)))
    .map(([steps, extra]) => {
      const parsed = formatLib.parseCapture(JSON.stringify(makeCapture({ lengthMs: steps * STEP, ...extra })));
      if (!parsed.ok) throw new Error(parsed.message);
      return parsed.capture;
    })
    .chain((capture) => {
      const length = frameTimelineLib.captureLength(capture);
      // Exact frame and sample times, where reports change, and times between them.
      const t = fc.oneof(
        fc.constantFrom(...capture.frames.map((frame) => frame.t), length),
        fc.double({ min: 0, max: 1, noNaN: true }).map((f) => f * length),
      );
      return fc.tuple(fc.constant(capture), t);
    });

  // Feature: agent-reads-captures, Property 6: A moment is the lib's verdict, word for word
  // **Validates: Requirements 5.3, 5.5, 5.6, 5.7, 5.10, 5.11, 5.12, 8.1**
  it("gives the frame, camera and every tracked thing exactly as the lib's verdict functions give them", () => {
    fc.assert(
      fc.property(momentCase, ([capture, t]) => {
        const moment = captureMoment('fixture', capture, { t });

        expect(moment.t).toBe(t);
        expect(moment.mark).toBeNull();
        expect(moment.frame).toBe(frameTimelineLib.frameIndexAt(capture, t) + 1);
        expect(moment.frames).toBe(capture.frames.length);

        const view = reportedLib.sampleAt(capture.camera ?? [], t);
        expect(moment.camera).toEqual(view ? { x: view.x, y: view.y, width: view.width, height: view.height } : null);

        const tracks = capture.tracks ?? [];
        expect(moment.things.map((thing) => thing.name)).toEqual(tracks.map((track) => track.name));
        tracks.forEach((track, i) => {
          const thing = moment.things[i];
          const verdict = reportedLib.verdictAt(capture, track, t);
          const waitsFor = reportedLib.fullTarget(verdict);
          const untilFullMs = waitsFor === null ? null : reportedLib.nextFullReport(capture, track, t, waitsFor);
          const timing = waitsFor === null ? '' : reportedLib.timingText(waitsFor, untilFullMs);
          expect(thing.space).toBe(track.space);
          expect(thing.state).toBe(verdict.state);
          expect(thing.text).toBe(verdict.text);
          expect(thing.waitsFor).toBe(waitsFor);
          expect(thing.untilFullMs).toBe(untilFullMs);
          expect(thing.timing).toBe(waitsFor === null ? null : timing);
          expect(thing.sentence).toBe(reportedLib.reportSentence(track.name, verdict, timing));
          expect(thing.covered).toBe(verdict.covered ?? null);
        });

        expect(moment.basis).toBe(EXPECTED_BASIS);
      }),
      { numRuns: 100 },
    );
  });
});

describe('captures.mjs nearby inputs', () => {
  const KINDS = ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'keyup'] as const;
  const WINDOW = 500;
  const STEP = 250;

  // Offsets from the chosen time: on both window edges, just inside, just outside, and anywhere further.
  const offset = fc.oneof(
    fc.constantFrom(0, WINDOW, -WINDOW, WINDOW - 0.001, -(WINDOW - 0.001), WINDOW + 0.001, -(WINDOW + 0.001), WINDOW + 1, -(WINDOW + 1)),
    fc.double({ min: -1500, max: 1500, noNaN: true }),
  );
  const inputAt = (centre: number) =>
    fc
      .record(
        {
          offset,
          kind: fc.constantFrom(...KINDS),
          x: fc.double({ min: 0, max: 1, noNaN: true }),
          y: fc.double({ min: 0, max: 1, noNaN: true }),
          key: fc.constantFrom(' ', 'ArrowLeft', 'z'),
        },
        { requiredKeys: ['offset', 'kind'] },
      )
      .map(({ offset: d, ...rest }) => ({ ...rest, t: centre + d }));

  const nearbyCase = fc
    .integer({ min: 0, max: 16 })
    .chain((steps) => fc.tuple(fc.constant(steps * STEP), fc.integer({ min: 0, max: steps * STEP })))
    .chain(([lengthMs, t]) =>
      fc.tuple(
        fc.constant(lengthMs),
        fc.constant(t),
        // Inputs before 0 are not valid capture times, so they are dropped rather than clamped onto an edge.
        fc.array(inputAt(t), { maxLength: 12 }).map((inputs) => inputs.filter((input) => input.t >= 0)),
      ),
    )
    .map(([lengthMs, t, inputs]) => {
      const parsed = formatLib.parseCapture(JSON.stringify(makeCapture({ lengthMs, inputs })));
      if (!parsed.ok) throw new Error(parsed.message);
      return [parsed.capture, t] as const;
    });

  // Feature: agent-reads-captures, Property 7: Nearby inputs are exactly the half-second window
  // **Validates: Requirements 5.4, 8.4**
  it('lists, in capture order, exactly the inputs within 500 ms either side, edges included, out of every input', () => {
    expect(NEARBY_MS).toBe(WINDOW);
    fc.assert(
      fc.property(nearbyCase, ([capture, t]) => {
        const { inputsNearby } = captureMoment('fixture', capture, { t });

        const expectedIndices = capture.inputs
          .map((input, i) => [input, i] as const)
          .filter(([input]) => Math.abs(input.t - t) <= WINDOW)
          .map(([, i]) => i);
        const expected = expectedIndices.map((i) => capture.inputs[i]);

        expect(inputsNearby.windowMs).toBe(WINDOW);
        expect(inputsNearby.inputs).toEqual(expected);
        inputsNearby.inputs.forEach((input, i) => expect(input).not.toBe(capture.inputs[expectedIndices[i]]));
        for (let i = 1; i < inputsNearby.inputs.length; i++) {
          expect(inputsNearby.inputs[i].t).toBeGreaterThanOrEqual(inputsNearby.inputs[i - 1].t);
        }
        expect(inputsNearby.count).toBe(inputsNearby.inputs.length);
        expect(inputsNearby.of).toBe(capture.inputs.length);
      }),
      { numRuns: 100 },
    );
  });
});

/** The pairing functions the capture screen uses, loaded dynamically so the expectation comes from the lib itself. */
interface PairLib {
  sameShape(a: ParsedCapture, b: ParsedCapture): boolean;
  matchMoment(
    a: ParsedCapture,
    b: ParsedCapture,
    tA: number,
  ): { tA: number; tB: number; anchor: { label: string; occurrence: number } | null; offset: number; ended: boolean; sentence: string };
}
interface PairReportedLib {
  notReported: string;
  trackNames(a: ParsedCapture, b?: ParsedCapture): string[];
}
/** The verdict fields a thing entry copies besides state, text and covered. */
interface FullVerdict extends Verdict {
  gaps?: unknown;
  onScreen?: number;
  visible?: number;
}
const PAIR_LIB: string = new URL('../../tools/playtest-poltergeist/lib/pair.js', import.meta.url).href;
const pairLib = (await import(/* @vite-ignore */ PAIR_LIB)) as PairLib;
const pairReportedLib = (await import(/* @vite-ignore */ REPORTED_LIB)) as PairReportedLib;

describe('captures.mjs comparison model', () => {
  const TRACK_NAMES = ['player', 'landing', 'hook', 'prompt'] as const;
  const LABELS = ['takeoff', 'landed', 'jump'] as const;
  const SELECTED = 'takeoff';
  const STEP = 250;

  /** One build: frames every 250 ms, marks that always include the selected label, and a subset of the track names. */
  function build(name: 'a' | 'b', size: { width: number; height: number }) {
    return fc.integer({ min: 0, max: 12 }).chain((steps) => {
      const lengthMs = steps * STEP;
      const frameTime = fc.integer({ min: 0, max: steps }).map((i) => i * STEP);
      const markTime = fc.integer({ min: 0, max: lengthMs });
      const marks = fc
        .tuple(
          fc.array(fc.record({ t: markTime, label: fc.constant(SELECTED) }), { minLength: 1, maxLength: 3 }),
          fc.array(fc.record({ t: markTime, label: fc.constantFrom(...LABELS) }), { maxLength: 4 }),
        )
        .map(([selected, others]) => [...selected, ...others]);
      const covered = fc.oneof(fc.constant(0), fc.constant(1), fc.double({ min: 0, max: 1, noNaN: true }));
      const worldRect = {
        x: fc.integer({ min: -400, max: 600 }),
        y: fc.integer({ min: -300, max: 400 }),
        width: fc.integer({ min: 1, max: 300 }),
        height: fc.integer({ min: 1, max: 300 }),
      };
      const fraction = (min: number, max: number) => fc.integer({ min, max }).map((n) => n / 20);
      const screenRect = { x: fraction(-30, 30), y: fraction(-30, 30), width: fraction(1, 20), height: fraction(1, 20) };
      const gone = fc.record({ t: frameTime, gone: fc.constant(true as const) });
      const samples = (rect: typeof worldRect | typeof screenRect) =>
        fc.array(
          fc.oneof(
            { weight: 4, arbitrary: fc.record({ t: frameTime, ...rect, covered }, { requiredKeys: ['t', 'x', 'y', 'width', 'height'] }) },
            { weight: 1, arbitrary: gone },
          ),
          { maxLength: 5 },
        );
      const track = (trackName: string) =>
        fc.constantFrom('world' as const, 'screen' as const).chain((space) =>
          fc.record({
            name: fc.constant(trackName),
            space: fc.constant(space),
            samples: samples(space === 'world' ? worldRect : screenRect),
          }),
        );
      // Shuffled subsets, so the two builds list shared names in different orders as well as overlapping or disjoint sets.
      const tracks = fc
        .shuffledSubarray([...TRACK_NAMES])
        .chain((names) => fc.tuple(...names.map(track)));
      const camera = fc.array(
        fc.record({
          t: frameTime,
          x: fc.integer({ min: -200, max: 200 }),
          y: fc.integer({ min: -200, max: 200 }),
          width: fc.integer({ min: 50, max: 480 }),
          height: fc.integer({ min: 50, max: 270 }),
        }),
        { maxLength: 3 },
      );
      return fc
        .record({
          marks,
          camera: fc.option(camera, { nil: undefined }),
          tracks: fc.option(tracks, { nil: undefined }),
        })
        .map((extra) => {
          const parsed = formatLib.parseCapture(JSON.stringify(makeCapture({ lengthMs, build: name, size, ...extra })));
          if (!parsed.ok) throw new Error(parsed.message);
          return { name: 'build-' + name + '.poltergeist.json', capture: parsed.capture } as LoadedCapture;
        });
    });
  }

  // Both canvases share an aspect ratio at different scales, so sameShape holds for every pair.
  const shape = fc.constantFrom([16, 9], [4, 3], [1, 1]);
  const comparisonCase = fc
    .tuple(shape, fc.integer({ min: 20, max: 80 }), fc.integer({ min: 20, max: 80 }))
    .chain(([[w, h], scaleA, scaleB]) =>
      fc.tuple(build('a', { width: w * scaleA, height: h * scaleA }), build('b', { width: w * scaleB, height: h * scaleB })),
    )
    .chain(([a, b]) => {
      const count = a.capture.marks.filter((m) => m.label === SELECTED).length;
      return fc.tuple(fc.constant(a), fc.constant(b), fc.option(fc.integer({ min: 1, max: count }), { nil: undefined }));
    });

  /** The full thing entry built from the lib's verdict functions, as the capture screen words it. */
  function expectedThing(capture: ParsedCapture, track: ParsedTrack, t: number) {
    const verdict = reportedLib.verdictAt(capture, track, t) as FullVerdict;
    const waitsFor = reportedLib.fullTarget(verdict);
    const untilFullMs = waitsFor === null ? null : reportedLib.nextFullReport(capture, track, t, waitsFor);
    const timing = waitsFor === null ? '' : reportedLib.timingText(waitsFor, untilFullMs);
    return {
      name: track.name,
      space: track.space,
      state: verdict.state,
      text: verdict.text,
      sentence: reportedLib.reportSentence(track.name, verdict, timing),
      timing: timing || null,
      waitsFor,
      untilFullMs,
      gaps: verdict.gaps ?? null,
      onScreen: verdict.onScreen ?? null,
      visible: verdict.visible ?? null,
      covered: verdict.covered ?? null,
    };
  }

  // Feature: agent-reads-captures, Property 8: A comparison is matchMoment plus both builds' verdicts
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 8.1**
  it("matches the moment as matchMoment does and gives each build's verdict, or not reported, for every tracked name", () => {
    fc.assert(
      fc.property(comparisonCase, ([a, b, occurrence]) => {
        expect(pairLib.sameShape(a.capture, b.capture)).toBe(true);
        const selector = occurrence === undefined ? { mark: SELECTED } : { mark: SELECTED, occurrence };
        const compared = compareCaptures(a, b, selector);

        // a.t is the k-th selected mark in capture order, counted here rather than by resolveMoment.
        const k = occurrence ?? 1;
        const tA = a.capture.marks.filter((m) => m.label === SELECTED)[k - 1].t;
        const moment = pairLib.matchMoment(a.capture, b.capture, tA);
        expect(compared.a.t).toBe(tA);
        expect(compared.b.t).toBe(moment.tB);
        expect(compared.match).toEqual({
          sentence: moment.sentence,
          anchor: moment.anchor,
          offsetMs: moment.offset,
          ended: moment.ended,
        });

        expect(compared.a.capture).toBe(a.name);
        expect(compared.b.capture).toBe(b.name);
        expect(compared.a.build).toBe('a');
        expect(compared.b.build).toBe('b');
        expect(compared.a.frame).toBe(frameTimelineLib.frameIndexAt(a.capture, tA) + 1);
        expect(compared.b.frame).toBe(frameTimelineLib.frameIndexAt(b.capture, moment.tB) + 1);

        const names = pairReportedLib.trackNames(a.capture, b.capture);
        expect(compared.things.map((thing) => thing.name)).toEqual(names);
        const sides = [
          ['a', a.capture, tA],
          ['b', b.capture, moment.tB],
        ] as const;
        compared.things.forEach((thing) => {
          for (const [key, capture, t] of sides) {
            const track = (capture.tracks ?? []).find((candidate) => candidate.name === thing.name);
            if (track) {
              expect(thing[key]).toEqual(expectedThing(capture, track, t));
            } else {
              expect(thing[key]).toEqual({
                state: pairReportedLib.notReported,
                sentence: reportedLib.reportSentence(thing.name, undefined, ''),
              });
              expect(thing[key]).toEqual({ state: 'not reported', sentence: thing.name + ': not reported' });
            }
          }
        });

        expect(compared.basis).toBe(EXPECTED_BASIS);
      }),
      { numRuns: 100 },
    );
  });
});

/** The capture screen's shape check and its refusal sentence, read from the lib. */
interface ShapeLib {
  sameShape(a: ParsedCapture, b: ParsedCapture): boolean;
  shapeMismatch(a: ParsedCapture, b: ParsedCapture): string;
}
const shapeLib = (await import(/* @vite-ignore */ PAIR_LIB)) as ShapeLib;

describe('captures.mjs comparison shape refusal', () => {
  const MARK = 'takeoff';

  function shapedBuild(name: 'a' | 'b', size: { width: number; height: number }, markT: number): LoadedCapture {
    const parsed = formatLib.parseCapture(
      JSON.stringify(makeCapture({ lengthMs: 1000, build: name, size, marks: [{ t: markT, label: MARK }] })),
    );
    if (!parsed.ok) throw new Error(parsed.message);
    return { name: 'build-' + name + '.poltergeist.json', capture: parsed.capture } as LoadedCapture;
  }

  const side = fc.integer({ min: 16, max: 1920 });
  // Half the pairs scale one aspect ratio, so they share a shape; the rest draw each side independently.
  const sizes = fc.oneof(
    fc
      .tuple(fc.constantFrom([16, 9], [4, 3], [1, 1], [9, 16], [21, 9]), fc.integer({ min: 2, max: 80 }), fc.integer({ min: 2, max: 80 }))
      .map(([[w, h], sa, sb]) => [
        { width: w * sa, height: h * sa },
        { width: w * sb, height: h * sb },
      ]),
    fc.tuple(fc.record({ width: side, height: side }), fc.record({ width: side, height: side })),
  );
  const shapeCase = fc.tuple(sizes, fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1000 }));

  // Feature: agent-reads-captures, Property 9: Comparison refuses exactly the pairs the capture screen refuses
  // **Validates: Requirements 6.5**
  it("refuses with the capture screen's sentence exactly when sameShape is false, and otherwise compares", () => {
    fc.assert(
      fc.property(shapeCase, ([[sizeA, sizeB], markA, markB]) => {
        const a = shapedBuild('a', sizeA, markA);
        const b = shapedBuild('b', sizeB, markB);
        if (shapeLib.sameShape(a.capture, b.capture)) {
          const compared = compareCaptures(a, b, { mark: MARK });
          expect(compared.a.t).toBe(markA);
          expect(compared.basis).toBe(EXPECTED_BASIS);
        } else {
          expect(refusalOf(() => compareCaptures(a, b, { mark: MARK }))).toBe(shapeLib.shapeMismatch(a.capture, b.capture));
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('captures.mjs version 1 frame bytes', () => {
  const PREFIX = 'data:image/jpeg;base64,';

  /** Bytes to base64 written out here, so the payload does not come from the code under test. */
  function toBase64(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  // Frames at distinct times written out of time order, each with its own payload; the parser sorts them by time.
  const frameCase = fc
    .integer({ min: 1, max: 12 })
    .chain((n) =>
      fc.tuple(
        fc.uniqueArray(fc.integer({ min: 0, max: 5000 }), { minLength: n, maxLength: n }),
        fc.uniqueArray(fc.uint8Array({ minLength: 1, maxLength: 48 }).map(toBase64), { minLength: n, maxLength: n }),
      ),
    )
    .map(([times, payloads]) => {
      const written = times.map((t, i) => ({ t, image: PREFIX + payloads[i], payload: payloads[i] }));
      const base = makeCapture({ lengthMs: 0 });
      const parsed = formatLib.parseCapture(
        JSON.stringify({ ...base, frames: written.map(({ t, image }) => ({ t, image })) }),
      );
      if (!parsed.ok) throw new Error(parsed.message);
      return { capture: parsed.capture, written };
    })
    .chain(({ capture, written }) => {
      const length = frameTimelineLib.captureLength(capture);
      const t = fc.oneof(
        fc.constantFrom(0, length, ...written.map((frame) => frame.t)),
        fc.double({ min: 0, max: 1, noNaN: true }).map((f) => f * length),
      );
      return fc.tuple(fc.constant(capture), fc.constant(written), t);
    });

  // Feature: agent-reads-captures, Property 10: Version 1 frame bytes round-trip
  // **Validates: Requirements 7.1, 7.2**
  it('returns exactly the stored JPEG payload of the frame on screen at t, and no other frame', () => {
    fc.assert(
      fc.property(frameCase, ([capture, written, t]) => {
        expect(capture.version).toBe(1);
        const result = captureFrame('fixture', capture, { t });
        const index = frameTimelineLib.frameIndexAt(capture, t);

        // The frame on screen, chosen here as the latest written frame at or before t, or the earliest if none is.
        const byTime = [...written].sort((x, y) => x.t - y.t);
        const shown = [...byTime].reverse().find((frame) => frame.t <= t) ?? byTime[0];
        expect(capture.frames[index].t).toBe(shown.t);
        expect((capture.frames[index] as { image?: string }).image).toBe(PREFIX + shown.payload);

        expect(result.image).toEqual({ mimeType: 'image/jpeg', data: shown.payload });
        expect(atob(result.image?.data ?? '')).toBe(atob(shown.payload));
        for (const frame of written) {
          if (frame !== shown) expect(result.image?.data).not.toBe(frame.payload);
        }

        expect(result.info.version).toBe(1);
        expect(result.info.frame).toBe(index + 1);
        expect(result.info.frames).toBe(written.length);
        expect(result.info.t).toBe(t);
        expect(result.info.time).toBe(timelineLib.seconds(t));
        expect(result.info.message).toBeUndefined();
      }),
      { numRuns: 100 },
    );
  });
});
