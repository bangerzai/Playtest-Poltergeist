# Design Document

## Overview

This feature adds a command that plays one capture's recorded inputs into another build of the same game, records that build with the same recorder, and reports how closely the replay followed the original. It is three pieces plus wiring, matching the brief's build order:

1. **`replay-plan.mjs`** — a pure module that turns a parsed capture into an ordered list of input actions, releasing anything still held at the end. No browser, no I/O.
2. **`replay-compare.mjs`** — a pure module that compares an original capture with a replayed one: mark by mark, tracked-thing position by position, inputs paired, and one overall verdict chosen by stated thresholds.
3. **`replay.mjs`** — the command. It reads a capture with the app's own reader, drives headless Chrome with `puppeteer-core`, records the other build through the page's recorder, writes the replay capture, and prints the comparison.

Two supporting changes: both demo pages expose their recorder as `window.poltergeist`, and a browser check opens an original and its replay as a pair in the capture screen. Documentation goes in the recorder README and one sentence in the root README.

Everything new lives in new files except the three named edits (two README sections, one line per demo page). The modules are plain JavaScript ES modules with hand-written `.d.mts` declarations, run by Node 24 and type-checked by `tsc --noEmit` through `allowJs`-free `.d.mts` siblings. The pure modules are imported by Vitest tests under `tests/replay/`.

### Why a replay is not the original play

A built-in Poltergeist level is re-simulated: one deterministic engine, one edit, same frames. A drop-in-recorder game is a real program running a second time in a real browser. Timers, animation-frame cadence, encoder start, and the demo's frame-time physics all vary between runs. The command therefore measures the difference and names it, and never claims the replay *is* the original play. This is the steering rule made concrete (`.kiro/steering/replay-evidence.md`): drift is reported with numbers, tied to build, fixture and tick.

## Architecture

```mermaid
flowchart TD
  cap[Original capture file] --> reader
  reader["Capture_Reader (src/capture via ESM resolve hook)"] --> plan
  plan["replay-plan.mjs\nbuild the ordered Action list"] --> cmd
  cmd["replay.mjs\nheadless Chrome driver"] --> page
  page["Game page\nwindow.poltergeist recorder"] --> out[Replay capture file]
  out --> reader2["Capture_Reader"]
  reader2 --> compare
  cap --> compare
  compare["replay-compare.mjs\nmarks, positions, inputs, verdict"] --> json[One JSON line + table]
  plan -. unit + property tests .-> tplan[tests/replay/replay-plan.test.ts]
  compare -. unit + property tests .-> tcmp[tests/replay/replay-compare.test.ts]
  cmd -. end to end .-> bc[tests/browser/replay-check.mjs]
```

**Separation.** `replay-plan.mjs` and `replay-compare.mjs` are pure: parsed capture in, plain data out, no `puppeteer-core`, no `fs`, no `performance`. All browser work, timing and file I/O live in `replay.mjs`. This is what lets the two modules be property-tested in jsdom-free Vitest without launching Chrome.

**Reader reuse.** `replay.mjs` reads captures with the app's own `readCaptureFile`. It does not reimplement parsing or ZIP reading (Requirement 3).

### Reusing the app's capture reader (decision)

The brief requires the app's reader not be duplicated by hand, and asks which approach is used and why.

**Decision: Node imports the TypeScript reader directly, through a tiny ESM resolve hook, with no generated copy.**

Confirmed in this checkout (Node 24.22, `"type": "module"`):
- `import('./src/capture/format.ts')` already works — Node 24 strips types from `.ts` on import.
- `import('./src/capture/readFile.ts')` fails on its own, because `readFile.ts` imports `./format` with no extension and Node's default resolver will not add `.ts`.
- A `module.registerHooks({ resolve })` hook that appends `.ts` to extensionless relative specifiers originating under `src/capture/` makes `readCaptureFile` load and read both sample zips correctly.

`replay.mjs` registers that hook in-process (`node:module` `registerHooks`, synchronous, no extra process) before importing the reader:

```js
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)
        && context.parentURL?.includes('/src/capture/')) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const { readCaptureFile } = await import('../../src/capture/readFile.ts');
```

Why direct import over a generated copy:
- **No drift.** A generated copy is a second artifact that goes stale when `format.ts` or `readFile.ts` change; the three parallel branches touch `src/capture/`. Importing the live file means a format change is picked up or breaks loudly, never silently.
- **No new build step or file.** A copy would need a generator script and a checked-in output, both new surface to merge and keep correct. The hook is six lines and adds no files.
- **Already supported.** Node 24 is the stated runtime and strips `.ts` types natively; the hook only supplies the extension the bundler-style imports omit.

The hook is scoped to `src/capture/` relative imports so it cannot change resolution for anything else. `readCaptureFile` takes a `Blob`; `replay.mjs` reads the file with `node:fs/promises` and wraps the bytes in a `Blob` (global in Node 24). `DecompressionStream` is global in Node 24, so version 2 zips open without a browser.

## Components and Interfaces

### `tools/poltergeist-recorder/replay-plan.mjs`

Pure. Builds the action list.

```ts
// replay-plan.d.mts
import type { Capture } from '../../src/capture/format';

export type ActionKind = 'keydown' | 'keyup' | 'pointerdown' | 'pointermove' | 'pointerup';
export interface Action {
  t: number;                 // ms from recording start
  kind: ActionKind;
  key?: string;              // key actions
  x?: number; y?: number;    // pointer actions, 0..1 across the canvas
  release?: true;            // added to release something still held at the end
}
export interface SkippedInput {
  index: number; t: number; kind: string; reason: string;
}
export interface ReplayPlan {
  actions: Action[];         // time-ordered; release actions last
  lastInputTime: number;     // time of the last real input, or 0 when none
  endTime: number;           // when the replay stops
  skipped: SkippedInput[];   // inputs left out, with why
}

export function buildReplayPlan(capture: Capture, settleMs?: number): ReplayPlan;
```

Algorithm:
1. Walk `capture.inputs` (already time-sorted by the reader). For each key input with a `key`, emit a key action. For each pointer input, emit a pointer action; if `x`/`y` are absent use the last pointer position seen, and if none exists record it in `skipped`. A key input with no `key` goes to `skipped`.
2. Track held keys (by `key`, down without a matching up) and whether a pointer button is down.
3. Compute `lastInputTime` = last input's `t` (0 if none). Compute `endTime`: with `settleMs` given, `lastInputTime + settleMs`; otherwise `captureLength(capture)`. Then raise `endTime` to at least the maximum action time, so inputs after the last frame are not truncated.
4. Validate `settleMs`: if provided and not a finite number `>= 0`, throw `RangeError` naming the value.
5. Append release actions at `endTime`, after all real actions: one `keyup` per still-held key (in the order pressed), then one `pointerup` at the last pointer position if the button is still down. Each carries `release: true`.
6. Sort real actions by `(t, original index)`; keep release actions strictly last.

`captureLength` is imported from `src/capture/timeline.ts` through the same resolve hook when run under the command, and directly in tests (Vitest resolves `.ts`).

### `tools/poltergeist-recorder/replay-compare.mjs`

Pure. Compares two captures.

```ts
// replay-compare.d.mts
import type { Capture } from '../../src/capture/format';

export interface MarkRef { label: string; occurrence: number }

export interface MarkDiff {
  ref: MarkRef; originalT: number; replayT: number | null; deltaMs: number | null;
}
export interface TrackMarkDiff {
  ref: MarkRef;
  worldDistance: number | null;   // in the original's world unit (world tracks)
  viewShare: number | null;       // share of the view; null when no camera (world) 
  onlyIn: 'original' | 'replay' | null;
}
export interface TrackDiff {
  name: string; space: 'world' | 'screen'; unit: string;
  perMark: TrackMarkDiff[];
  largest: { ref: MarkRef; worldDistance: number | null; viewShare: number | null } | null;
  judged: boolean;                // counts toward the verdict
  excludedReason?: string;        // "screen track" | "no camera reported"
}
export interface InputDiff {
  pairedByKind: Record<string, { paired: number; inOriginal: number }>;
  unmatchedOriginal: { index: number; t: number; kind: string; key?: string }[];
  extraReplay: { index: number; t: number; kind: string; key?: string }[];
  largestTimeDeltaMs: number;
  largestPointerViewShare: number;
  pointerMoveCounts: { original: number; replay: number };
}
export type Part = 'followed closely' | 'followed with drift' | 'did not follow';
export interface Thresholds {
  markCloselyMs: 50; markDriftMs: 250;
  positionCloselyShare: 0.02; positionDriftShare: 0.10;
  inputCloselyMs: 25; inputDriftMs: 100;
  inputCloselyShare: 0.01; inputDriftShare: 0.05;
}
export interface Comparison {
  verdict: Part;
  line: string;                   // overall plain sentence, starts with the verdict
  marks: { shared: MarkDiff[]; onlyOriginal: MarkRef[]; onlyReplay: MarkRef[]; part: Part | null };
  tracks: { diffs: TrackDiff[]; part: Part | null };
  inputs: InputDiff & { part: Part };
  injected: boolean;
  thresholds: Thresholds;
  provenance: {
    original: { game: string; build: string; file: string | null };
    replay: { game: string; build: string; page: string | null; startedAt: string };
    note: string;                 // evidence sentence(s)
  };
}

export function compareReplay(
  original: Capture, replay: Capture,
  options?: { injected?: boolean; originalFile?: string; page?: string },
): Comparison;

export function formatComparisonTable(comparison: Comparison): string;
export const THRESHOLDS: Thresholds;
```

Marks: build `MarkRef`s for both captures with `occurrence` (from `src/capture/timeline.ts`). For each original mark, find the same ref in the replay (`pair.ts`-style `nth`); record `replayT` and `deltaMs` or null. Collect refs only one side has.

Tracks: for a track name in both captures, for each shared `MarkRef` sample each capture's rectangle at that mark's own time with `sampleAt` (`src/capture/reported.ts`). World distance is the Euclidean distance between rectangle origins in world units; `viewShare` is `max(dx / cameraWidth, dy / cameraHeight)` using the original's camera at that mark. Screen tracks: `viewShare` is `max(dx, dy)` directly (positions are already canvas fractions), and the track is excluded from the verdict with reason `"screen track"`. A world track with no original camera at a mark reports `worldDistance` but `viewShare: null` and is excluded with `"no camera reported"`. `onlyIn` records a track present at a mark in one capture only.

Inputs: pair `keydown`/`keyup`/`pointerdown`/`pointerup` by matching the kth occurrence of each `(kind, key)` sequence between the captures (pointer buttons keyed by kind alone). Record paired counts per kind with denominators, unmatched originals, extras, largest time delta and largest pointer position view-share delta. Count `pointermove` on each side without pairing.

Verdict: decide each applicable part by the thresholds (Requirements 2.13–2.17), then take the worst. With `injected: true`, only the inputs part is decided; marks and tracks are reported but excluded, and the note says the injected recorder reports none of its own.

`formatComparisonTable` renders a fixed-width table: a marks block (ref, original t, replay t, delta), a tracks block (name, space, largest world distance, largest view-share, the mark), an inputs line with denominators, the verdict line, and the evidence note.

### `tools/poltergeist-recorder/replay.mjs`

The command. Not type-checked as a module interface; its contract is its CLI.

```
node tools/poltergeist-recorder/replay.mjs \
  --capture <file> --url <page> --out <file> \
  [--build <label>] [--inject] [--canvas <selector>] [--settle <ms>]
```

Flow:
1. Parse argv. Validate required flags and `--settle`; on a problem print usage + reason, exit 2. Check `--out` extension against the recorder mode the page will use is deferred: validated after recording against the saved file's actual extension (Requirement 4.10 enforced on the produced name).
2. Read `--capture` with `readCaptureFile` (via the resolve hook). On rejection, print the message + path, exit 1.
3. `buildReplayPlan(original, settleMs?)`.
4. Launch Chrome (`puppeteer-core`, `executablePath` from `CHROME_PATH` or the usual path, `headless: true`, `args: ['--enable-unsafe-swiftshader']`). Set a viewport whose aspect ratio equals the original's canvas aspect, tall enough for the canvas.
5. `page.goto(url)`. Without `--inject`, `waitForFunction(() => window.poltergeist, { timeout: 30000 })`; on timeout, print the convention + `--inject` hint, exit 1. With `--inject`, first assert `window.poltergeist` is absent (else exit 1), then add `poltergeist-recorder.js` as a module and create a recorder on the `--canvas` element with the `--build` label, assigning it to `window.poltergeist`.
6. Measure the canvas element's box; if its aspect differs from the original's by >1%, print both sizes, exit 1.
7. `window.poltergeist.start()`, then record the page-side clock origin (`performance.now()` inside the page right after start). Perform each action with `page.keyboard`/`page.mouse` at `origin + action.t`, sleeping to each scheduled time and recording delivered-vs-planned lateness. Pointer positions map to `box.x + x*box.width`, `box.y + y*box.height`.
8. After the last real action, wait the settle interval (plan `endTime - lastInputTime`), perform release actions, then `stop()` and `save()`/`file()` to a temp download folder; move the file to `--out`. Timeout 120 s for a completed file; on error/timeout exit 1.
9. Read `--out` with `readCaptureFile`; `compareReplay(original, replay, { injected, originalFile, page })`. Print `JSON.stringify(comparison)` as one line, then `formatComparisonTable`. Exit 0 regardless of verdict.
10. On any run failure, print `{ ok: false, reason }` as one JSON line, exit non-zero. In `finally`, close the browser (by the instance it launched) and remove the temp folder.

The command only closes the browser it launched and the server it did not start (the Demo_Run and Browser_Check own their servers and stop them by PID). It never touches git or dependencies.

### Demo pages (`window.poltergeist`)

Each demo page creates its recorder in an inline module and already stores `window.ledgeHop`. The convention adds `window.poltergeist = recorder;` as one line per page. `index.html` creates `recorder` directly in its script, so the line is added there. `webgl.html` also creates `recorder` in its script. `public/recorder-demo/ledge-hop.js` stays unchanged; it already sets `window.ledgeHop = { recorder, reset }`, so `window.ledgeHop.recorder` keeps working. `index.html` stays under 200 lines (adding one line).

### `tests/browser/replay-check.mjs`

Node script, launches Chrome like `capture-video.mjs`. Serves nothing itself; expects a build already served at `POLTERGEIST_URL`. Runs the command's library path (imports `replay.mjs` helpers, or shells `replay.mjs`) to replay `webgl-a` into `webgl.html?build=b`, then opens `?mode=judge&replay=capture`, uploads the original to `#capture-file-a` and the replay to `#capture-file-b`, clicks the `takeoff` mark button, and asserts both figures reach an exact frame (`data-frame === data-requested`, `data-exact === 'true'`) at each capture's `takeoff` frame. Viewport ≥ 1800 px tall; `figure.screenshot()` only, never `fullPage`. Prints one JSON line; exits 1 on any failure.

### README changes

- `tools/poltergeist-recorder/README.md`: a new section "Replay a recording into another build" (command, `window.poltergeist`, `--inject`, verdict meaning and thresholds, the plain limit).
- root `README.md`: one sentence in the recorder paragraph.

## Data Models

The input is a parsed `Capture` (`src/capture/format.ts`): `inputs: { t, kind, x?, y?, key? }[]`, `marks: { t, label }[]`, optional `camera: CameraSample[]` and `tracks: ReportTrack[]`, `size: { width, height }`. The reader returns inputs, marks and samples time-sorted.

New data models are the `ReplayPlan`, `Action`, `Comparison` and its parts shown above. The `Comparison` is the only format printed; its JSON line is the machine record and `formatComparisonTable` is the human view of the same data.

Thresholds (one exported constant, included in every `Comparison`):

| Part | closely | drift ceiling | did not follow |
| --- | --- | --- | --- |
| Marks | all present, ≤ 50 ms | all present, ≤ 250 ms | any missing, or > 250 ms |
| Positions (world) | view-share ≤ 0.02 | ≤ 0.10 | > 0.10, or judged track one-sided |
| Inputs (time) | ≤ 25 ms | ≤ 100 ms | any unmatched, or beyond drift |
| Inputs (pointer view-share) | ≤ 0.01 | ≤ 0.05 | beyond drift |

The overall verdict is the worst decided part. Screen tracks and cameraless world tracks are reported but never judged.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: The plan is in time order

*For any* capture, the real (non-release) actions of `buildReplayPlan` are in non-decreasing time order, and every release action has a time greater than or equal to every real action's time and appears after all real actions in the list.

**Validates: Requirements 1.3, 1.7**

### Property 2: Every held key is released exactly once

*For any* capture, for every key that has more `keydown` than `keyup` actions among the real actions, the plan contains exactly one release `keyup` for that key at `endTime`, and after applying the whole plan no key remains held.

**Validates: Requirements 1.5, 1.7**

### Property 3: Pointer positions are preserved

*For any* capture, each pointer action in the plan that came from an input with a position carries that input's `x` and `y` unchanged.

**Validates: Requirements 1.4**

### Property 4: End time covers settle and late inputs

*For any* capture and any finite settle time `s ≥ 0`, `endTime` equals `lastInputTime + s` raised to at least the largest action time; and with no settle time, `endTime` equals the capture length raised to at least the largest action time.

**Validates: Requirements 1.8, 1.9, 1.12**

### Property 5: Comparing a capture with itself is a close follow with zero difference

*For any* capture, `compareReplay(capture, capture)` reports every shared mark with a time difference of 0 and no one-sided marks, every judged track with largest world distance 0 and view-share 0, every input paired with time difference 0 and pointer view-share difference 0, and an overall verdict of "followed closely".

**Validates: Requirements 2.2, 2.4, 2.7, 2.11, 2.13, 2.16, 2.17, 2.18, 9.4**

### Property 6: A mark missing from the replay forces "did not follow"

*For any* capture with at least one mark, removing one mark occurrence from the replay side makes that mark appear in `onlyOriginal`, the marks part become "did not follow", and the overall verdict be "did not follow".

**Validates: Requirements 2.3, 2.15, 2.18**

### Property 7: The verdict is the worst decided part

*For any* pair of captures, the overall verdict equals the worst of the parts the comparison decided, ordered "followed closely" < "followed with drift" < "did not follow", and when `injected` is set only the inputs part is decided.

**Validates: Requirements 2.18, 2.21**

## Error Handling

- **Bad flags / settle.** Usage text + the specific problem on stderr, exit 2 (Requirement 4.2, 4.10).
- **Unreadable capture.** The reader's own ghost-voice message plus the file path, exit 1 (Requirement 3.4).
- **Invalid settle in the pure module.** `RangeError` naming the value (Requirement 1.10), caught by the command and turned into an exit-2 usage error.
- **No `window.poltergeist`.** After 30 s, a message naming the convention and `--inject`, exit 1 (Requirement 4.5). `--inject` with a recorder already present exits 1 (Requirement 4.7).
- **Shape mismatch.** Both sizes, exit 1 (Requirement 4.9).
- **Recorder error / load failure / no file in 120 s.** The reason, exit 1 (Requirement 4.15).
- **Any run failure.** One `{ ok: false, reason }` JSON line, non-zero exit (Requirement 4.20).
- **Cleanup always runs.** A `finally` block closes the launched browser and removes the temp folder even on throw (Requirement 4.22).
- **Drift is not an error.** A completed replay always exits 0 and prints the comparison, whatever the verdict (Requirement 4.19). Drift is stated with numbers, never hidden (Requirement 10.6).

## Testing Strategy

Property-based testing applies to the two pure modules: they are deterministic functions over structured input (captures), with universal properties (time order, release completeness, self-comparison identity). The command, demo pages and browser check are I/O and integration and are covered by the Demo_Run and the Browser_Check with concrete fixtures, not PBT.

**Library.** `fast-check` (already a dev dependency) with Vitest. A capture arbitrary (`arbitraryCapture`) in a shared test helper under `tests/replay/` generates valid captures: sorted frames, inputs with balanced-or-unbalanced keys and pointer sequences, optional camera and tracks sampled on frame times. Property tests run ≥ 100 iterations (`fc.assert(fc.property(...), { numRuns: 100 })`).

**Unit tests** (`tests/replay/replay-plan.test.ts`): ordering of simultaneous inputs, keys held at the end released once, pointer positions kept, empty input list, inputs after the last frame, a key input with no `key` skipped, settle validation (`RangeError`).

**Property tests** (plan): Properties 1–4, each one `fc.property` tagged `// Feature: replay-into-build, Property N: <text>`.

**Unit tests** (`tests/replay/replay-compare.test.ts`): built from `public/captures/webgl-a` and `webgl-b` read with the reader — shared marks with deltas, a mark that never happens in the replay (forces "did not follow"), world track distances and view-shares, a screen track excluded, inputs paired with denominators, the injected path (inputs only), table formatting, thresholds present in the output.

**Property tests** (compare): Properties 5–7, tagged likewise. Property 5 is the self-comparison identity; Property 6 drops a mark; Property 7 checks the worst-part rule.

Test files are named `replay-plan.test.ts` and `replay-compare.test.ts` (and a helper `capture-arbitrary.ts`), none matching `*.property.test.ts` so they do not collide with the parallel recorder-checks branch (Requirement 9.5). Existing test files are not touched (Requirement 9.7).

**Verification order** (Requirement 9.6): `npx tsc --noEmit`, `npx vitest --run`, the Demo_Run, the Browser_Check against a locally served build, `npm run build`.
