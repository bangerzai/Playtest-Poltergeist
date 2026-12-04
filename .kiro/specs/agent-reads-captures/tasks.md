# Implementation Plan: agent-reads-captures

## Overview

Build in the brief's order: generate the Power's `lib/` from `src/capture` and guard it with a stale test, write the pure capture logic in `captures.mjs`, register four read-only tools in `server.mjs`, update the reviewer agent, skill, manifests and READMEs, extend and run the protocol check, add Vitest unit and property tests under `tests/replay/`, then run the full verification. Everything is JavaScript (ES modules) in the Power and TypeScript in the app and tests. Do not touch Protected_Paths or Concurrent_Paths, add no dependencies, and make no git changes.

## Tasks

- [x] 1. Generate the Power's library from the app's sources
  - [x] 1.1 Move the report wording into `src/capture/reported.ts` and use it from `reportTable.ts`
    - Add `notReported`, `fullTarget(verdict)`, `timingText(target, delay)` and `reportSentence(name, verdict, timing?)` to `reported.ts`, importing `seconds` from `./timeline`
    - Replace the matching inline expressions in `src/capture/reportTable.ts` with these calls; change no other behaviour and do not touch `captureDesk.ts`
    - Run `npx vitest --run tests/replay/capture-report-desk.test.ts tests/replay/capture-reported.test.ts` and confirm they pass unchanged
    - _Requirements: 1.9, 5.6, 13.2, 13.3, 13.4_
  - [x] 1.2 Write `tools/playtest-poltergeist/build-lib.mjs` and `build-lib.d.mts`
    - Export `LIB_MODULES`, `REGENERATE`, `rewriteSpecifiers(text)`, `generateLib()` (in memory, no writes) and `writeLib()`; run `writeLib()` only when the file is the main module
    - Strip types with `typescript.transpileModule` when it exists, otherwise `module.stripTypeScriptTypes(text, {mode: "strip"})`; normalise CRLF to LF
    - Append `.js` to relative specifiers in `from '...'` and `import('...')` only; prepend the generated-file header naming the source and `node tools/playtest-poltergeist/build-lib.mjs`
    - Declare the exports in `build-lib.d.mts` so `tsc` can check tests that import it
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8_
  - [x] 1.3 Run the builder and keep its output
    - Run `node tools/playtest-poltergeist/build-lib.mjs`; leave `lib/format.js`, `readFile.js`, `timeline.js`, `pair.js` and `reported.js` in place
    - Check with a one-off `node -e` import that `lib/readFile.js` opens `public/captures/demo-a.poltergeist.json` and `webgl-a.poltergeist.zip` through `fs.openAsBlob` under plain `node` with no flags
    - If a module fails under plain Node, make the smallest `src/capture` fix that works in both the browser and Node, regenerate, and record the change for the final answer
    - _Requirements: 1.6, 1.7, 1.9_
  - [x] 1.4 Write the stale-lib test in `tests/replay/playtest-lib.test.ts`
    - Regenerate with `generateLib()` and compare each file with `tools/playtest-poltergeist/lib/`; fail with "<file> is stale. Run: node tools/playtest-poltergeist/build-lib.mjs" for a mismatch or a missing file; write nothing
    - Assert the five names, each header line, and that two `generateLib()` runs are identical
    - Assert each generated module imports under `// @vitest-environment node`
    - _Requirements: 1.1, 1.4, 1.8, 2.1, 2.2, 2.3, 12.1, 12.6_
  - [x] 1.5 Write the property test for the specifier rewrite in `tests/replay/playtest-lib.test.ts`
    - **Property 1: Relative specifiers gain `.js` exactly once**
    - Test `rewriteSpecifiers` from `build-lib.mjs` with fast-check with `numRuns: 100` and the tag comment `// Feature: agent-reads-captures, Property 1: Relative specifiers gain .js exactly once`
    - **Validates: Requirements 1.3**

- [x] 2. Write the capture logic in `tools/playtest-poltergeist/captures.mjs`
  - [x] 2.1 Export `sourceFile` from `tools/playtest-poltergeist/journal.mjs`
    - Add `export` to the existing function only; journal behaviour stays the same
    - _Requirements: 3.1, 9.1, 13.3_
  - [x] 2.2 Implement loading and moment selection in `captures.mjs`
    - Export `BASIS` (the exact Basis string), `NEARBY_MS = 500`, `CAPTURE_SCREEN`, `MAX_CAPTURE_FILE = 1024 ** 3`
    - `loadCapture(root, path)`: `sourceFile` confinement, `ENOENT` → "I find no file at <path> in this game workspace.", `readCaptureFile(await openAsBlob(file))`, app refusal message thrown unchanged
    - `resolveMoment(capture, {mark, occurrence, t})`: exactly one of mark or t, occurrence default 1, the unknown-mark sentence listing labels with counts, the occurrence-too-high sentence, the out-of-range time sentence, using `occurrence`, `ordinal`, `seconds` and `captureLength` from `lib/timeline.js`
    - `thingAt(capture, track, t)`: `verdictAt`, `fullTarget`, `nextFullReport`, `timingText`, `reportSentence` from `lib/reported.js`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 5.1, 5.2, 5.6, 5.7, 5.10, 5.11, 8.3_
  - [x] 2.3 Implement the four tool bodies in `captures.mjs` and declare them in `captures.d.mts`
    - `describeCaptureFile(name, capture)`, `captureMoment(name, capture, selector)`, `compareCaptures(a, b, selector)`, `captureFrame(name, capture, selector)` returning the shapes in the design's Data Models, each with `basis`
    - `compareCaptures` refuses with `shapeMismatch` when `sameShape` is false, matches with `matchMoment`, lists `trackNames` and uses `notReported` for a missing track
    - `captureFrame` returns the version 1 JPEG payload as `{mimeType: "image/jpeg", data}` and, for version 2, the message naming `?mode=judge&replay=capture`; no child process
    - Write `captures.d.mts` typing the exports for the tests
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.3, 7.4, 8.1, 8.2, 8.4_

- [x] 3. Register the four capture tools in `tools/playtest-poltergeist/server.mjs`
  - Set the server version to 1.1.0; add the `capture`, `mark`, `occurrence` and `t` zod fields
  - Register `describe_capture`, `capture_moment`, `compare_captures` and `read_capture_frame` with the existing `annotations` object, each resolving `recordingRoot()` and calling `loadCapture` then the matching `captures.mjs` function
  - Return `read_capture_frame` for version 1 as a text item plus an `image/jpeg` image item, and for version 2 as text only
  - Leave the three journal tools exactly as they are
  - _Requirements: 3.1, 3.3, 3.4, 3.5, 3.6, 7.1, 7.3, 7.4, 9.1, 9.2, 9.3, 9.4_

- [x] 4. Update the reviewer agent, skill, manifests and READMEs
  - [x] 4.1 Update `.kiro/agents/playtest-reviewer.json`
    - Add `@*playtest*/describe_capture`, `@*playtest*/capture_moment`, `@*playtest*/compare_captures` and `@*playtest*/read_capture_frame` to `tools`
    - Extend `prompt` after the existing journal text: use the capture tools for `.poltergeist.json` or `.poltergeist.zip` paths, quote state words exactly as returned with the distance, set both builds side by side for a comparison, quote the basis, give counts with denominators, make no claim about what a player noticed; mention captures in `description`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 13.8_
  - [x] 4.2 Update `tools/playtest-poltergeist/skills/review-playtest/SKILL.md`
    - Mention captures in the `description` line; add a "Review a capture" section in the existing voice covering the four tools, state words, distances, side-by-side builds, the basis and denominators
    - _Requirements: 10.5, 13.8_
  - [x] 4.3 Update `tools/playtest-poltergeist/plugin.json` and `package.json`
    - Set `version` to 1.1.0 in both; describe reading captures from any game recorded with the Poltergeist recorder; add capture keywords to `plugin.json`; change no dependency
    - _Requirements: 10.6, 13.5_
  - [x] 4.4 Update `tools/playtest-poltergeist/README.md` and `tools/poltergeist-recorder/README.md`
    - Power README: the four tools with inputs and outputs, the example question about `webgl-a` and `webgl-b` at takeoff, the `build-lib.mjs` regeneration note and the Node 20.12 note for deflated ZIPs
    - Recorder README: one sentence pointing to `tools/playtest-poltergeist/` for agent review of captures
    - _Requirements: 10.7, 10.8, 13.8_

- [x] 5. Extend and run the protocol check in `tools/playtest-poltergeist/test.mjs`
  - Keep every journal assertion; change the expected tool list to the seven names; assert the four new tools carry `readOnlyHint: true`
  - Add `describe_capture` on `demo-a` and `webgl-b`; `capture_moment` at `takeoff` on `demo-a` and `demo-b` (state, and "30 px below the screen" in build a's sentence); `compare_captures` on `webgl-a`/`webgl-b` (both states and "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."); `read_capture_frame` on `demo-a` (image bytes equal the stored frame) and `webgl-a` (text naming `?mode=judge&replay=capture`)
  - Assert `isError` for a missing file, `../outside.poltergeist.json`, the TideWire `gestures.json` (app message) and mark `liftoff` (message lists `'takeoff'`)
  - Print one JSON summary with the journal and capture results; run `node tools/playtest-poltergeist/test.mjs` until it exits 0
  - _Requirements: 5.8, 5.9, 6.6, 6.7, 9.3, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Write the Vitest tests for `captures.mjs` in `tests/replay/playtest-captures.test.ts`
  - [x] 7.1 Write the sample-based unit tests
    - Use `// @vitest-environment node` and `loadCapture` on `public/captures/`
    - Cover `describeCaptureFile` (version 1 and 2), `captureMoment` at `takeoff` for builds a and b of both pairs, `compareCaptures` on both pairs, `captureFrame` for version 1 and 2, and every refusal: missing file, absolute path, `../` path, `gestures.json`, unknown mark, occurrence too high, both or neither selector, time out of range, shape mismatch
    - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 5.8, 5.9, 6.5, 6.6, 6.7, 7.1, 7.3, 8.1, 8.2, 12.2, 12.6_
  - [x] 7.2 Write the edge-case unit tests
    - A capture with no tracks (from `makeCapture` in `tests/replay/capture-fixture.ts`): empty `tracks` and `things`
    - A world track with no `covered`: "inside the view" or "partly inside the view", sentence containing "cover not reported", `waitsFor` "fully inside the view"
    - A screen-space track in a capture with no camera: a verdict other than "unknown"
    - _Requirements: 4.8, 5.10, 5.11, 12.3, 12.4, 12.5_
  - [x] 7.3 Write the property test for path confinement
    - **Property 2: Capture paths stay inside the workspace**
    - Use a temporary directory under `os.tmpdir()` holding one sample copy; remove it afterwards; `numRuns: 100`; tag comment with the property title
    - **Validates: Requirements 3.1, 3.3**
  - [x] 7.4 Write the property test for mark resolution
    - **Property 3: Mark resolution follows label occurrences**
    - Generate raw capture documents and parse them with `parseCapture` from `lib/format.js`; include repeated labels; `numRuns: 100`
    - **Validates: Requirements 3.6, 3.7, 5.1**
  - [x] 7.5 Write the property test for time selection
    - **Property 4: Time selection accepts exactly the capture's span**
    - **Validates: Requirements 3.9, 5.2**
  - [x] 7.6 Write the property test for description counts
    - **Property 5: Description counts agree with the capture**
    - Generators include captures without tracks, camera or world and inputs of every kind
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.1, 8.4**
  - [x] 7.7 Write the property test for the moment model
    - **Property 6: A moment is the lib's verdict, word for word**
    - Generators include world tracks with and without `covered`, screen-space tracks, `gone` samples and captures without a camera
    - **Validates: Requirements 5.3, 5.5, 5.6, 5.7, 5.10, 5.11, 5.12, 8.1**
  - [x] 7.8 Write the property test for nearby inputs
    - **Property 7: Nearby inputs are exactly the half-second window**
    - **Validates: Requirements 5.4, 8.4**
  - [x] 7.9 Write the property test for the comparison model
    - **Property 8: A comparison is `matchMoment` plus both builds' verdicts**
    - Generate pairs of the same shape with overlapping and disjoint track names
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 8.1**
  - [x] 7.10 Write the property test for shape refusal
    - **Property 9: Comparison refuses exactly the pairs the capture screen refuses**
    - **Validates: Requirements 6.5**
  - [x] 7.11 Write the property test for the version 1 frame round trip
    - **Property 10: Version 1 frame bytes round-trip**
    - Generate distinct random base64 JPEG payloads per frame
    - **Validates: Requirements 7.1, 7.2**

- [x] 8. Final verification
  - Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then `node tools/playtest-poltergeist/test.mjs`, then `npm run build`; fix what fails and rerun until all four exit 0
  - Confirm with a read-only `git status --porcelain` that no Protected_Path, Concurrent_Path or existing test file changed and that no dependency was added
  - Record test counts, the protocol check's printed summary, every changed existing file with its reason (especially `src/capture/reported.ts` and `src/capture/reportTable.ts`) and anything not verified (Node 20 itself) for the final answer
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7_

## Notes

- No task is optional. Every test task is part of the plan.
- Tests that open samples with `fs.openAsBlob` must run in the Node environment, because jsdom replaces `Blob`.
- New test files must not match `*.property.test.ts`; that pattern belongs to a concurrent branch.
- Regenerate `lib/` with `node tools/playtest-poltergeist/build-lib.mjs` after any change to the five `src/capture` modules.
- Do not commit, push, stash, switch branch or change git config.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "2.2"] },
    { "id": 4, "tasks": ["1.5", "2.3"] },
    { "id": 5, "tasks": ["3"] },
    { "id": 6, "tasks": ["4.1", "4.2", "4.3", "4.4"] },
    { "id": 7, "tasks": ["5"] },
    { "id": 8, "tasks": ["6"] },
    { "id": 9, "tasks": ["7.1"] },
    { "id": 10, "tasks": ["7.2"] },
    { "id": 11, "tasks": ["7.3"] },
    { "id": 12, "tasks": ["7.4"] },
    { "id": 13, "tasks": ["7.5"] },
    { "id": 14, "tasks": ["7.6"] },
    { "id": 15, "tasks": ["7.7"] },
    { "id": 16, "tasks": ["7.8"] },
    { "id": 17, "tasks": ["7.9"] },
    { "id": 18, "tasks": ["7.10"] },
    { "id": 19, "tasks": ["7.11"] },
    { "id": 20, "tasks": ["8"] }
  ]
}
```
