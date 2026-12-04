# Implementation Plan: replay-into-build

## Overview

Build the two pure modules first with their tests, then the command and the demo-page convention, then run the demo replays, add the browser check, document it, and finish with the full verification run. Every task writes, modifies or tests code. The two pure modules are plain JavaScript ES modules with hand-written `.d.mts` declarations; the command and checks are Node scripts driving `puppeteer-core`. No implementation starts before this plan; tasks are ticked as done.

## Tasks

- [x] 1. The plan, as a pure module
  - [x] 1.1 Implement `tools/poltergeist-recorder/replay-plan.mjs` and `replay-plan.d.mts`
    - Export `buildReplayPlan(capture, settleMs?)` returning `{ actions, lastInputTime, endTime, skipped }`
    - One action per key input with `key` and per pointer input; keep recorded order for same-time inputs; keep pointer `x`/`y` exactly; fill a missing pointer position from the last seen, else skip
    - Track held keys and pointer button; append one release `keyup` per still-held key and one release `pointerup` at the last pointer position, at `endTime`, after all real actions
    - Compute `endTime` from `settleMs` (`lastInputTime + settleMs`) or `captureLength(capture)`, raised to at least the largest action time; throw `RangeError` naming a negative or non-finite `settleMs`
    - List skipped inputs with index, time, kind and reason
    - Import `captureLength` from `src/capture/timeline.ts`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13_

  - [x] 1.2 Write unit tests `tests/replay/replay-plan.test.ts`
    - Simultaneous inputs keep recorded order; keys held at the end released once; pointer positions kept; empty input list (empty plan, `lastInputTime` 0, `endTime` = capture length); inputs after the last frame included and `endTime` not earlier than them; a key input without `key` and a pointer move with no prior position listed as skipped; `RangeError` for `settleMs` of `-1` and `NaN`
    - _Requirements: 1.3, 1.4, 1.5, 1.10, 1.11, 1.12, 1.13_

  - [x] 1.3 Write capture arbitrary and property tests for the plan
    - Add `tests/replay/capture-arbitrary.ts`: a fast-check arbitrary producing valid parsed captures (sorted frames, mixed key and pointer inputs, optional camera and world/screen tracks sampled on frame times)
    - Add plan properties to `tests/replay/replay-plan.test.ts`, each `fc.assert(..., { numRuns: 100 })` and tagged `// Feature: replay-into-build, Property N: <text>`
    - **Property 1: The plan is in time order** — **Validates: Requirements 1.3, 1.7**
    - **Property 2: Every held key is released exactly once** — **Validates: Requirements 1.5, 1.7**
    - **Property 3: Pointer positions are preserved** — **Validates: Requirements 1.4**
    - **Property 4: End time covers settle and late inputs** — **Validates: Requirements 1.8, 1.9, 1.12**
    - _Requirements: 9.1, 9.3, 9.5_

- [x] 2. The comparison, as a pure module
  - [x] 2.1 Implement `tools/poltergeist-recorder/replay-compare.mjs` and `replay-compare.d.mts`
    - Export `compareReplay(original, replay, options?)`, `formatComparisonTable(comparison)` and `THRESHOLDS`
    - Marks: list shared `MarkRef`s with original time, replay time or null, and delta; list refs only one side has
    - Tracks: for each name in both, sample each capture's rectangle at every shared mark's own time; world distance in the original unit and view-share of the original camera; screen tracks as canvas-fraction view-share; largest difference and its mark; `onlyIn` for a mark one-sided; exclude screen tracks (`"screen track"`) and cameraless world tracks (`"no camera reported"`) from the verdict
    - Inputs: pair `keydown`/`keyup`/`pointerdown`/`pointerup` by kth occurrence of each `(kind, key)` sequence; counts per kind with denominators, unmatched originals, extras, largest time delta, largest pointer view-share delta; `pointermove` counts without pairing
    - Verdict: decide each part by `THRESHOLDS`, take the worst; `injected` decides from inputs only and records the marks/tracks as not reported; build the overall `line` and the `provenance` note
    - Import `occurrence` from `src/capture/timeline.ts`, `sampleAt` from `src/capture/reported.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23_

  - [x] 2.2 Write unit tests `tests/replay/replay-compare.test.ts`
    - Read `public/captures/webgl-a` and `webgl-b` with the app reader; shared marks with deltas; a mark that never happens in the replay forces "did not follow"; world distances and view-shares; a screen track excluded; a cameraless world track excluded with reason; inputs paired with denominators; the injected path decides from inputs only with its note; the overall line starts with the verdict and names counts, unit and threshold; `formatComparisonTable` lists marks, tracks and input counts with denominators; `THRESHOLDS` equals `comparison.thresholds`
    - _Requirements: 2.2, 2.3, 2.5, 2.6, 2.9, 2.10, 2.11, 2.19, 2.20, 2.21, 2.22, 2.23, 9.2_

  - [x] 2.3 Write property tests for the comparison
    - Add compare properties to `tests/replay/replay-compare.test.ts` using `tests/replay/capture-arbitrary.ts`, each `{ numRuns: 100 }` and tagged `// Feature: replay-into-build, Property N: <text>`
    - **Property 5: Comparing a capture with itself is a close follow with zero difference** — **Validates: Requirements 2.2, 2.4, 2.7, 2.11, 2.13, 2.16, 2.17, 2.18, 9.4**
    - **Property 6: A mark missing from the replay forces "did not follow"** — **Validates: Requirements 2.3, 2.15, 2.18**
    - **Property 7: The verdict is the worst decided part** — **Validates: Requirements 2.18, 2.21**
    - _Requirements: 9.2, 9.4, 9.5_

- [x] 3. The command and the `window.poltergeist` convention
  - [x] 3.1 Implement `tools/poltergeist-recorder/replay.mjs`
    - Parse `--capture`, `--url`, `--out`, `--build`, `--inject`, `--canvas`, `--settle`; print usage + problem and exit 2 for a missing required flag, an unknown option, or a bad `--settle`
    - Register the `node:module` resolve hook that appends `.ts` to extensionless relative imports under `src/capture/`, then import `readCaptureFile`; read the capture into a `Blob`; on rejection print the reader message + path, exit 1
    - Build the plan; launch headless Chrome (`CHROME_PATH` or the usual path, `--enable-unsafe-swiftshader`), set a viewport at the original's canvas aspect; `goto(url)`
    - Without `--inject`, wait up to 30 s for `window.poltergeist`, else print the convention + `--inject` hint, exit 1; with `--inject`, refuse if `window.poltergeist` exists (exit 1), else add `poltergeist-recorder.js` and create a recorder on the `--canvas` element with the `--build` label
    - Refuse a canvas aspect off by more than 1% (both sizes, exit 1); check the produced file extension against the recorder mode (exit 2 on mismatch)
    - Start the recorder, record the page clock origin, perform each action with `page.keyboard`/`page.mouse` at `origin + action.t`, mapping pointer `x`/`y` across the canvas box; record per-action lateness (largest and median)
    - Wait the settle interval, perform release actions, stop, save to a temp folder and move to `--out`; fail (exit 1) on recorder error, load failure or no file within 120 s
    - Read the replay with the reader, `compareReplay(...)`, print one JSON line then the table; exit 0 whatever the verdict; on run failure print `{ ok: false, reason }` and exit non-zero; in `finally` close the launched browser and remove the temp folder
    - JSON line carries the injected note when `--inject`, the lateness figures, and ties each difference to the original file/build, the page/build, the start time and the mark-ref or input time
    - _Requirements: 3.1, 3.2, 3.4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 4.19, 4.20, 4.21, 4.22, 10.6, 10.7, 10.8, 10.9_

  - [x] 3.2 Expose `window.poltergeist` on both demo pages
    - Add one line to `public/recorder-demo/index.html` and one line to `public/recorder-demo/webgl.html` assigning the created recorder to `window.poltergeist`; keep `window.ledgeHop.recorder` working; leave `ledge-hop.js` unchanged; keep `index.html` under 200 lines
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 4. Demo replays and evidence
  - [x] 4.1 Run the six demo replays and write the evidence file
    - Serve `public/` on a free local port (stop the server by its PID when done); replay `webgl-a` into `webgl.html?build=b` and `webgl-b` into `webgl.html?build=a`, three times each, writing replay captures only under `evidence/kiro-features-20261204/replay-into-build/` or a temp folder
    - Write `evidence/kiro-features-20261204/replay-into-build/demo-replays.md` with the six JSON comparison lines and a five-line summary (mark differences, player position difference at `takeoff`, how many of six have a `landed` mark, each with a denominator); label originals as scripted fixtures from `record-sample.mjs --webgl` and the replays as scripted replays with no human play; report the measured numbers whatever they are
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 10.6_

- [x] 5. Browser check
  - [x] 5.1 Implement `tests/browser/replay-check.mjs`
    - Read `POLTERGEIST_URL` (default `http://127.0.0.1:4173/`); replay `webgl-a` into `webgl.html?build=b` on the served build with the command; open the original as build A and the replay as build B at `?mode=judge&replay=capture`; click the `takeoff` mark and assert both figures reach an exact frame (`data-frame === data-requested`, `data-exact === 'true'`) at each capture's `takeoff` frame; viewport at least 1,800 px tall, ordinary screenshots only, never `fullPage`; print one JSON line with the verdict, both reached frames and any failures; exit 1 on any failure
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 10.6_

- [x] 6. Documentation
  - [x] 6.1 Document the command in the READMEs
    - Add the section "Replay a recording into another build" to `tools/poltergeist-recorder/README.md`: the command and options, the `window.poltergeist` convention, `--inject` and that an injected recorder reports no marks or tracked things of its own, the verdicts with their parts and thresholds, and that a replay reproduces a play only in a game that behaves the same way given the same inputs
    - Add one sentence about the command to the recorder paragraph of the root `README.md`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6_

- [x] 7. Final verification
  - [x] 7.1 Run the full verification and fix what fails
    - In order: `npx tsc --noEmit`, `npx vitest --run`, the six demo replays of task 4.1, `tests/browser/replay-check.mjs` against a build served locally (stop any server or browser started, by PID), then `npm run build`
    - Confirm every existing test still passes unchanged and the change set stays within new files plus the three named edits
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 9.6, 9.7, 10.1, 10.2_

## Notes

- Every task is required; there are no optional tasks.
- Each task references the requirements it satisfies.
- The two pure modules are built and tested before the command so the command composes known-good parts.
- Task 4.1, task 5.1 and task 7.1 start and stop their own local server and browser and stop only processes they started, by PID.
- Property tests run at least 100 iterations and each references its design property.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.2"] },
    { "id": 2, "tasks": ["2.3"] },
    { "id": 3, "tasks": ["3.1", "3.2"] },
    { "id": 4, "tasks": ["4.1", "6.1"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["7.1"] }
  ]
}
```
