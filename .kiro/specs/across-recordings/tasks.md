# Implementation Plan: across-recordings

## Overview

Build the view across recordings in the brief's order: the pure counting module first, then opening a set, the set view, the lifecycle and layout, the optional sample set and browser check, the docs, and a final verification. Code is TypeScript (Vite, Vitest with jsdom, fast-check); scripts are Node ES modules with puppeteer-core.

Ground rules for every task: do not touch `tools/playtest-poltergeist/`, `tests/replay/*.property.test.ts`, `.kiro/hooks/`, `.kiro/steering/`, `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `src/ui/ghostVoiceLines.ts`, or `evidence/` outside `evidence/kiro-features-20261204/across-recordings/`; no git operations; no dependency installs; existing tests stay unchanged. State words come only from `src/capture/reported.ts`; every count shows its denominator; sentences describe what was on screen.

## Tasks

- [x] 1. Write the counting module `src/capture/manyRuns.ts` with its tests
  - [x] 1.1 Implement the types and counting functions
    - Export `MIN_SET_FILES`, `MAX_SET_FILES`, `MAX_SET_BYTES`, `Run`, `SetState`, `SET_STATE_ORDER`, `RunMoment`, `BuildCount`, `StateCount`, `DetailCount`, `LaterCount`, `CellCount`, `NameCount`, `MarkCount`, `SetSummary` as in the design's Data Models
    - Implement `momentTime`, `markCounts`, `setTrackNames` and `summariseSet(runs, label, occurrence = 1)` using `verdictAt` and `nextFullReport` from `reported.ts`, the report table's Not_At_Target rule and target choice, `MarkRef` from `pair.ts`
    - Build cells per build in first-appearance order plus the All cell; `not reported` for runs with the moment but no track
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3_
  - [x] 1.2 Implement the wording helpers and refusals
    - `setHeading`, `momentButtonText`, `occurrenceLine`, `stateLine`, `detailLine`, `laterLine`, `missingMoment`, `noMomentInBuild`, `runCaption`, `NO_MARKS`, `SET_FOOTNOTE`, `setRefusal`, `tooFewCaptures`, with the exact strings in the design
    - Use `seconds` and `ordinal` from `timeline.ts`; pass state words, details and targets through unchanged
    - _Requirements: 6.3, 6.4, 6.5, 6.7, 7.3, 7.4, 7.7, 7.9, 8.5, 8.6, 9.5, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12_
  - [x] 1.3 Write property tests in `tests/replay/capture-many-runs.test.ts`
    - fast-check generators for runs built with `makeCapture` (random builds, marks, cameras, world, tracks with covered/gone samples) and moments
    - One test per design property, at least 100 runs each, tagged `Feature: across-recordings, Property {n}: {title}`
    - **Property 1: Moment rows match the nth mark and partition the set** — Validates: Requirements 1.1, 1.2, 1.3, 1.4
    - **Property 2: Summaries are deterministic and leave their inputs unchanged** — Validates: Requirements 1.5
    - **Property 3: Builds and tracked names keep first-appearance order** — Validates: Requirements 2.1, 2.2
    - **Property 4: Every cell's counts add up to its denominator** — Validates: Requirements 2.3, 2.7, 2.9, 4.3
    - **Property 5: Cell states and details equal a naive tally of `verdictAt`** — Validates: Requirements 2.4, 2.5, 2.6, 4.1, 4.2
    - **Property 6: Later summaries follow the report table's rule and `nextFullReport`** — Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
    - **Property 7: The All column is the sum of the build columns** — Validates: Requirements 2.8
    - **Property 8: Reordering the runs changes no count** — Validates: Requirements 2.3, 2.4, 2.5, 5.1, 5.3
    - **Property 9: Mark counts are complete and ordered most first** — Validates: Requirements 5.1, 5.2, 5.3
    - **Property 10: Set refusals depend only on count and total size** — Validates: Requirements 6.3, 6.4, 6.5
    - **Property 11: Counted lines keep the state words and show their denominators** — Validates: Requirements 7.3, 7.4, 9.5, 9.7
    - **Property 12: Later lines state the target, the range and the never count** — Validates: Requirements 9.8, 9.9
    - The file name must not end in `.property.test.ts`
  - [x] 1.4 Write example tests in `tests/replay/capture-many-runs.test.ts`
    - Every count and denominator for six runs of builds a and b at `takeoff`; a run without the moment; a name not reported in some runs; unknown cover; the later line with "never" and with a single time; occurrences; mark ordering with a tie; one build and three builds; refusal and skip sentences
    - _Requirements: 1.1, 1.4, 2.5, 2.6, 3.3, 3.4, 4.1, 5.2, 6.3, 6.4, 6.5, 6.7, 9.8, 9.9_

- [x] 2. Open a set on the capture screen
  - [x] 2.1 Create `src/capture/captureSet.ts` with the Set_Zone and the reader
    - `sharedOutlines(preference)` with `enabled`, `toggle(source?)`, `onChange(listener)`
    - `captureSet(options)` returning `{ zone, sampleButton, openRuns, close, destroy }`; the zone is a `div.capture-slot.capture-set-zone` with the label "Many recordings of one level", `input#capture-set-files` (`multiple`, same `accept` as the slots), the help sentence and `p#capture-set-status[role=status]`
    - `change` and `drop` collect files, call `setRefusal`, read files in order with `readCaptureFile` under a set-local `generation`, name and skip failures, apply `tooFewCaptures`, and call `openRuns` with origin `'file'` and file names; reset the input value
    - `openRuns` creates an empty `section#capture-set` before `options.before` for now
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 7.1, 7.2, 11.7_
  - [x] 2.2 Wire the set into `src/capture/captureDesk.ts` with minimal edits
    - Import `captureSet` and `sharedOutlines`; make `outlines` a `sharedOutlines(outlinePreference())` created at start and drop the lazy `??=`; subscribe so a change with source `'set'` sets `reportsChanged` and repaints
    - Create the set with `before: viewer`; append `set.zone` directly after `slots`; call `set.destroy()` in `destroy()`
    - Change nothing else in the desk
    - _Requirements: 6.1, 7.2, 8.9, 11.1, 11.6, 15.4_
  - [x] 2.3 Write screen tests for opening a set in `tests/replay/capture-set-desk.test.ts`
    - Nothing of the set renders before a set opens; the zone's label, input, accept list and help sentence
    - Opening by `change` and by `drop`; refusals for 1 file, 25 files and over 1 GB with no file read; a non-capture named and skipped while the rest open; fewer than two captures keeps the open set; a newer read discards an older one
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 7.1, 11.7_

- [x] 3. Build the set view
  - [x] 3.1 Render the heading, moment buttons and occurrence stepper in `captureSet.ts`
    - `h3#capture-set-heading` from `setHeading`; `button.capture-set-moment` per `markCounts` entry with `aria-pressed`; first label chosen at occurrence 1
    - `input#capture-set-occurrence` (number, 1 to `most`) and `#capture-set-occurrence-line` only when `most > 1`; switching label resets the occurrence to 1
    - `NO_MARKS` instead of buttons, grid and table when no run has a mark
    - _Requirements: 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 11.8_
  - [x] 3.2 Render the grid of pictures in `captureSet.ts`
    - One `figure.capture-set-run[data-run][data-build]` per run, created once per set; version 1 `<img>` with the frame at `frameIndexAt(capture, t)`; version 2 `videoFigure` with `show(index)` and the `shown` callback setting `data-requested`, `data-frame`, `data-exact`
    - Caption from `runCaption`; placeholder from `missingMoment` with `data-frame`, `data-exact`, `data-requested` removed
    - `pictureOverlay` per run painted with `verdictAt` at the picture time; `button.capture-set-outlines` "Outline what the game reported" driving `outlines.toggle('set')`; `onChange` re-applies layer visibility and `aria-pressed`
    - "Open as build A" and "Open as build B" calling `options.openAs(slot, run)`; video failures written to the set status with the display name
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 11.8_
  - [x] 3.3 Render the table, footnote and close button in `captureSet.ts`
    - `table#capture-set-reported` with caption "What the game reported, across recordings", header "Tracked name", "Build {label}" per build and "All" with two or more builds
    - Rows `tr[data-name]`; cells `td[data-build]` or `td[data-all="true"]`; state lines `p[data-state][data-count][data-of]` with the bold state word and `stateLine` text, `data-state` from `stateId` or `not-reported`; detail lines; later lines; `noMomentInBuild` for builds with no run at the moment
    - Wrap the table in `div.capture-set-scroll`; `SET_FOOTNOTE` under it; omit both when no run has a track
    - `button.capture-set-close` "Close the set" calling `close()`, which releases every player and overlay, removes the section and focuses `#capture-set-files`
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 10.1, 10.2, 10.3, 10.4_
  - [x] 3.4 Route "Open as" through the desk's `open` in `captureDesk.ts`
    - `openAs: (slot, run) => { ++loadGeneration; open(slot, run.capture, run.origin, run.name); }`
    - _Requirements: 8.11_
  - [x] 3.5 Write screen tests for the set view in `tests/replay/capture-set-desk.test.ts`
    - Heading; moment buttons' text, order and `aria-pressed`; switching moment; stepper only for a repeated label; no-marks sentence
    - Grid figures, `data-run`, `data-build`, `<img>` `src`, `data-frame`, `data-exact`, captions, placeholders; version 2 through a mocked `videoFigure`
    - Overlays and both toggles staying in sync with the pair viewer
    - Table id, caption, rows, `data-build` and All cells, state lines and their `data-` attributes, bold words equal to `verdictAt` states, details, later lines, footnote
    - "Open as build A/B" filling `#capture-summary-a` and `#capture-summary-b`, and the existing refusal for B before A; "Close the set" removing the section, destroying players, keeping the pair viewer and moving focus
    - _Requirements: 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10, 9.11, 9.12, 10.1, 10.2, 10.3, 10.4_

- [x] 4. Leave the rest alone, lay out at 375 px and free resources
  - [x] 4.1 Create `src/capture/captureSet.css` and import it from `captureSet.ts`
    - Grid `repeat(auto-fill, minmax(min(100%, 15rem), 1fr))`, one column inside `@media (max-width: 720px)`; `.capture-set-scroll { overflow-x: auto; max-width: 100% }`; `min-width: 0` on grid children
    - `#capture-set [data-state]` maps `--report-color` from `--desk-mint`, `--desk-brass`, `--desk-soft` as `.capture-viewer [data-state]` does; `.capture-set-picture` mirrors `.capture-picture`
    - No colour literal; only existing custom properties
    - _Requirements: 11.2, 11.3, 11.4_
  - [x] 4.2 Complete the lifecycle in `captureSet.ts`
    - One `release()` that destroys every `videoFigure`, removes overlays and the section, clears `img` sources and drops the run list
    - Replacing a set releases the old set before mounting; `destroy()` sets `closed`, bumps `generation`, releases and unsubscribes from `outlines`; late reads after destroy mount nothing
    - _Requirements: 10.2, 11.5, 11.6, 11.7_
  - [x] 4.3 Write tests for layout rules and cleanup in `tests/replay/capture-set-desk.test.ts`
    - `captureSet.css` has no `#hex`, `rgb(`, `hsl(` or named colour, has the one-column media rule and `overflow-x: auto`
    - Replacing a set and `desk.destroy()` call every fake player's `destroy`; a read finishing after `destroy()` mounts nothing; the pair viewer's ids and text are unchanged while no set is open
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

- [x]* 5. Record a sample set and add "Open the sample set"
  - In `tools/poltergeist-recorder/record-sample.mjs`, add `--set`: factor the play into a function with the existing default timings, record the WebGL demo on builds a and b with three plays (jump after 1150 ms, 1100 ms and 800 ms of walking), and save `public/captures/set/ledge-hop-{a,b}-{1,2,3}.poltergeist.zip` through `downloadCapture`
  - After each play, check the game's recorded marks: plays 1 and 2 have `takeoff` and `landed` and no `fell`; play 3 has `takeoff` and `fell` and no `landed`; otherwise throw naming the build, play and labels; runs without `--set` behave as before; the demo pages already mark `fell`
  - In `captureSet.ts`, implement `sampleButton` "Open the sample set" (class `capture-sample`) fetching `SAMPLE_SET`, opening the six runs with origin `'sample'`, and explaining a missing or damaged file with the `--set` command; in `captureDesk.ts`, append it beside the two sample buttons
  - Add screen tests with a stubbed `fetch` for the sample set and the missing-file sentence; run the script if Chrome is available and report whether it ran
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

- [x]* 6. Write the browser check `tests/browser/capture-set.mjs`
  - In the manner of `tests/browser/capture-tracked.mjs`: `POLTERGEIST_URL` (default `http://127.0.0.1:4173/`), `CHROME_PATH`, required `--out`
  - Open the sample set; assert the heading; at `takeoff` assert "6 of 6", the `landing` state lines `outside` 3 of 3 for build a and `fully-drawn` 3 of 3 for build b, and `data-exact="true"` on all six figures; at `landed` assert "4 of 6"; open run 0 as build A and run 3 as build B and assert the slot summaries name those files; assert no sideways overflow at 375 px
  - Screenshots in a 1280 by 2400 viewport without `fullPage`; print one JSON line; exit non-zero on failure
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8_

- [x] 7. Tell people
  - [x] 7.1 Add the section "Many recordings at once" to `tools/poltergeist-recorder/README.md`
    - Opening 2 to 24 recordings up to 1 GB, choosing a moment by mark label, counts shown as "n of m", "Open as build A/B", and `record-sample.mjs --set`
    - _Requirements: 14.1_
  - [x] 7.2 Add one sentence to the recorder paragraph of the root `README.md`
    - _Requirements: 14.2_

- [x] 8. Final verification
  - Run `npx tsc --noEmit`, then `npx vitest --run`, then `npm run build`; fix what fails without changing existing tests
  - If possible, serve `dist` on a free local port, run the sample set recorder and the browser check, then stop the server by its own process id
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5_

## Notes

- Tasks 5 and 6 are optional, as the brief allows; the brief asks for them where possible.
- Test sub-tasks under tasks 1 to 4 are required, because the brief asks for the counting module to be fully unit-tested and lists the screen tests.
- Each property test implements exactly one design property and runs at least 100 iterations.
- Edits to existing files are limited to `src/capture/captureDesk.ts`, `tools/poltergeist-recorder/record-sample.mjs`, `tools/poltergeist-recorder/README.md` and `README.md`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "2.1"] },
    { "id": 4, "tasks": ["2.2"] },
    { "id": 5, "tasks": ["2.3", "3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["3.3", "3.4"] },
    { "id": 8, "tasks": ["3.5", "4.1"] },
    { "id": 9, "tasks": ["4.2"] },
    { "id": 10, "tasks": ["4.3"] },
    { "id": 11, "tasks": ["5"] },
    { "id": 12, "tasks": ["6", "7.1", "7.2"] },
    { "id": 13, "tasks": ["8"] }
  ]
}
```
