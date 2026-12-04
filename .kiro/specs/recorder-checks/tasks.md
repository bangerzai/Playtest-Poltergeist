# Implementation Plan: recorder-checks

## Overview

Add seven new property-test files under `tests/capture/`, then a second save hook and its sibling launcher script, then run and verify. Each property file is one top-level task with three sub-tasks: write the properties, run them, and handle any failure under the design's failure policy. No existing test file is edited; product code changes only when a property surfaces a real defect. Language is TypeScript (tests) against the existing recorder ES module and `src/capture/` modules; fast-check and jsdom are already installed.

Tasks 11 to 13 were added after review-1 (`evidence/kiro-features-20261204/recorder-checks/review-1.md`): the zip reader accepts what other zip tools write without returning changed content, `crc32` walks bytes by index in both copies, and the verification is run again. Tasks 1 to 10 are unchanged.

## Tasks

- [x] 1. Frame code round-trip property file
  - [x] 1.1 Write `tests/capture/frame-code.property.test.ts`
    - Add a `paintStrip(width, index, noise?)` helper: a mock 2D ctx writing a `width × 8` `Uint8ClampedArray` (lit 230, dark 15), then `readFrameCode`.
    - **Property 1: the frame number survives the picture under noise** (even width 160..1920, index 0..1048574, per-channel noise -60..60), runs 300.
    - **Property 2: the lead-in is never a frame index** (paint `LEAD_IN`, read back with/without noise, equals `LEAD_IN`, outside 0..1048574), runs 200.
    - Tag each `// Feature: recorder-checks, Property N: ...`; print the seed on failure.
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 1.2 Run the frame-code properties
    - `node scripts/vitest-run.mjs --run tests/capture/frame-code.property.test.ts`.
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 1.3 Handle any frame-code failure under the failure policy
    - Keep the shrunk case as a named regression test in a new `tests/capture/frame-code.regression.test.ts`; make the smallest fix to `paintFrameCode`/`readFrameCode`; or record that the property was wrong and correct it. Do not weaken the property.
    - _Requirements: 1.1, 1.2, 1.3_

- [x] 2. Zip archive property file
  - [x] 2.1 Write `tests/capture/zip-archive.property.test.ts`
    - Valid v2 manifest arbitrary (passes `parseCapture`), random video bytes, random chunk boundaries; `storedZipBytes` helper reads the central directory for each entry's CRC/offset; import `crc32` from `node:zlib`.
    - **Property 3: the archive round-trips** (manifest deep-equal, bytes equal), runs 150, `fc.asyncProperty`.
    - **Property 4: the stored CRC-32 is Node's CRC-32** (each entry equals `zlib.crc32`; incremental split composes), runs 150.
    - **Property 5: truncation is refused in a sentence and never throws** (any cut length < full), runs 150.
    - **Property 6: a one-byte directory change is refused or harmless, never a throw** (flip any byte of central directory + EOCD), runs 200.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 2.2 Run the zip-archive properties
    - `node scripts/vitest-run.mjs --run tests/capture/zip-archive.property.test.ts`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_
  - [x] 2.3 Handle any zip-archive failure under the failure policy
    - Regression test in a new `tests/capture/zip-archive.regression.test.ts`; smallest fix to `captureZip`/`crc32`/`readFile.ts`; or record the property as wrong and correct it. If P6 shows a flip that is accepted yet corrupts data, that is a defect to fix; a harmless accepted flip is not.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 3. Frame seeker property file
  - [x] 3.1 Write `tests/capture/frame-seeker.property.test.ts`
    - Add `modelVideo({ gaps 10..100, offset -2000..2000, jitter up to 40% of gap, leadIn 0..3000, dropped })` returning `{ frames, seekTo, readCode }`; count `seekTo` calls per request.
    - **Property 7: every kept frame is shown exactly within the try budget** (<= the controller's MAX_TRIES (now 16) seeks, `exact`), runs 200, async. (Corrected after review, task 3.3: this said <= 8 seeks; the seeker fix raised `MAX_TRIES` from 8 to 16.)
    - **Property 8: a dropped frame resolves to the nearest earlier kept frame** (`exact: false`), runs 150, async.
    - **Property 9: the newest overlapping request wins** (batch against one held seek), runs 100, async.
    - **Property 10: a bad index is rejected without seeking** (non-integer / out of range), runs 100, async.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - [x] 3.2 Run the frame-seeker properties
    - `node scripts/vitest-run.mjs --run tests/capture/frame-seeker.property.test.ts`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - [x] 3.3 Handle any frame-seeker failure under the failure policy
    - Regression test in a new `tests/capture/frame-seeker.regression.test.ts`; smallest fix to `createFrameSeeker` (for example `MAX_TRIES` or the narrowing) only if a real regime exceeds the budget; or record the property as wrong and correct it.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 4. Verdict property file
  - [x] 4.1 Write `tests/capture/verdict.property.test.ts`
    - Generators for rect/camera/cover in y-down, y-up and screen space at bounded magnitude; an independent axis-aligned overlap predicate.
    - **Property 11: exactly one drawing state**, runs 200.
    - **Property 12: outside the view exactly when the rectangles do not overlap**, runs 200.
    - **Property 13: the reported gaps close the view to touching** (translate camera by reported distance/direction), runs 150.
    - **Property 14: fully drawn exactly when inside the camera with cover reported 0**, runs 200.
    - **Property 15: cover omitted hides the words "drawn" and "covered"**, runs 150.
    - **Property 16: screen space equals a world with the unit-square camera**, runs 150.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_
  - [x] 4.2 Run the verdict properties
    - `node scripts/vitest-run.mjs --run tests/capture/verdict.property.test.ts`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_
  - [x] 4.3 Handle any verdict failure under the failure policy
    - Regression test in a new `tests/capture/verdict.regression.test.ts`; smallest fix to `verdictAt` in `reported.ts`; or record the property as wrong and correct it.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [x] 5. Next-full-report property file
  - [x] 5.1 Write `tests/capture/next-full-report.property.test.ts`
    - Add `bruteNextFull(capture, track, t, target)` walking every distinct sample time >= t with `verdictAt`; generate camera and track histories and a query from the union of sample times.
    - **Property 17: the next-full-report delay equals an exhaustive walk** (both `fully drawn` and `fully inside the view`, null exactly when none), runs 200.
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 5.2 Run the next-full-report property
    - `node scripts/vitest-run.mjs --run tests/capture/next-full-report.property.test.ts`.
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 5.3 Handle any next-full-report failure under the failure policy
    - Regression test in a new `tests/capture/next-full-report.regression.test.ts`; smallest fix to `nextFullReport` in `reported.ts`; or record the property as wrong and correct it.
    - _Requirements: 5.1, 5.2, 5.3_

- [x] 6. Recorder samples property file
  - [x] 6.1 Write `tests/capture/recorder-samples.property.test.ts`
    - Reuse the fake-timer harness from `capture-report-recorder.test.ts` (frames mode, `ResizeObserver` undefined, mocked `getContext`/`toDataURL`); add a `referenceRecorder()` keeping latest-per-frame; generate op scripts over a small name pool and malformed ops.
    - **Property 18: each written sample is the latest value at its frame**, runs 150.
    - **Property 19: no two equal samples in a row**, runs 150.
    - **Property 20: sample times are listed frame times in order**, runs 150.
    - **Property 21: bad values never throw and the last good value survives**, runs 150.
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - [x] 6.2 Run the recorder-samples properties
    - `node scripts/vitest-run.mjs --run tests/capture/recorder-samples.property.test.ts`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  - [x] 6.3 Handle any recorder-samples failure under the failure policy
    - Regression test in a new `tests/capture/recorder-samples.regression.test.ts`; smallest fix to the reporting block of `poltergeist-recorder.js`; or record the property as wrong and correct it.
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 7. Sample index and world extent property file
  - [x] 7.1 Write `tests/capture/sample-index.property.test.ts`
    - Generate sorted `{t}` lists with repeats and `gone` markers, and captures mixing world and screen tracks; independent min/max fold for the extent.
    - **Property 22: afterTime equals a linear scan**, runs 300.
    - **Property 23: sampleAt returns the in-force positioned sample**, runs 200.
    - **Property 24: worldExtent is the tightest world bounds**, runs 200.
    - _Requirements: 7.1, 7.2, 7.3_
  - [x] 7.2 Run the sample-index properties
    - `node scripts/vitest-run.mjs --run tests/capture/sample-index.property.test.ts`.
    - _Requirements: 7.1, 7.2, 7.3_
  - [x] 7.3 Handle any sample-index failure under the failure policy
    - Regression test in a new `tests/capture/sample-index.regression.test.ts`; smallest fix to `afterTime`/`sampleAt`/`worldExtent` in `reported.ts`; or record the property as wrong and correct it.
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 8. Capture check save hook and launcher script
  - [x] 8.1 Write the launcher script `scripts/capture-check-diag.mjs`
    - Sibling of `scripts/replay-check-diag.mjs`, reusing its uppercase-drive-letter launch approach and short outcome record; run the capture tests, including the new `tests/capture/*.property.test.ts`, in under a minute (for example a focused `vitest --run tests/capture/ tests/replay/capture-*.test.ts`); write a sibling `.kiro/hooks/capture-check.last.txt`; do not edit `scripts/replay-check-diag.mjs`.
    - _Requirements: 8.2, 8.3_
  - [x] 8.2 Write the hook `.kiro/hooks/capture-check.json`
    - A `PostFileSave` hook named "Capture check on save" whose matcher fires on `src/capture/` and `tools/poltergeist-recorder/` saves and not on the replay-check paths; action runs `node scripts/capture-check-diag.mjs`; timeout set to match the under-a-minute run.
    - _Requirements: 8.1, 8.3_

- [x] 9. Save the hook's first run to evidence
  - Run `node scripts/capture-check-diag.mjs` once from the command line and save its output to `evidence/kiro-features-20261204/recorder-checks/capture-check-first-run.txt`, noting that a save inside the Kiro IDE has not been tried.
  - _Requirements: 8.4_

- [x] 10. Final verification
  - Run `npx tsc --noEmit`, then `npx vitest --run`, then `node scripts/capture-check-diag.mjs`, then `npm run build`. Fix what fails under the failure policy.
  - _Requirements: 1.1, 2.1, 3.1, 4.1, 5.1, 6.1, 7.1, 8.3_

- [x] 11. Zip reader accepts what other zip tools write, without returning changed content
  - [x] 11.1 Restate P6 and write the interoperability property file
    - Write the Test_Zip_Writer as a new helper module `tests/capture/zip-writer.ts` (local headers, entry data, optional Data_Descriptors, central headers and end record written by hand; `deflateRawSync` and `crc32` from `node:zlib`; returns the data and directory offsets).
    - In `tests/capture/zip-archive.property.test.ts`, this spec's own file: remove the strict P6 test and turn the "refused or harmless" test into **Property 6: a one-byte directory change is refused in a sentence or gives back the original content, never a throw**, over archives from `captureZip` and from the Test_Zip_Writer, runs 200 per writer, with a comment citing review-1.
    - Write `tests/capture/zip-interop.property.test.ts`: **Property 25: archives written as other zip tools write them give back the original content**, runs 200; **Property 26: ZIP64 stays refused**, runs 150; **Property 27: changed entry data is refused or gives back the original content, never a throw**, runs 200; and examples E1 (stored with attributes, differing "version made by" and a file comment), E2 (deflated) and E3 (deflated with Data_Descriptors).
    - Wrap archives in `Blob` from `node:buffer`, as `tests/replay/capture-video.test.ts` does; confirm `DecompressionStream` is defined under jsdom, otherwise use `// @vitest-environment node` in the new file.
    - Tag each `// Feature: recorder-checks, Property N: ...`; print the seed on failure.
    - _Requirements: 2.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_
  - [x] 11.2 Relax the reader's directory checks to the minimum and correct the over-strict regression tests
    - In `src/capture/readFile.ts`, remove the same-"version made by", zero-comment, zero-attribute and byte-for-byte local-copy checks; keep the local signature, method and name checks; compare local CRC-32 and sizes with the central ones only when general purpose bit 3 is clear, and take them from the central header when it is set; keep the CRC-32 and size verification of returned entries, the encryption and method refusals, and every ZIP64 refusal (design, "Reader checks after review-1").
    - Decide which tests in `tests/capture/zip-archive.regression.test.ts`, this spec's own file, encoded the over-strict rule ("version made by" 0x14 -> 0x15, central DOS date) and change each to expect the original content, with a header note citing review-1; keep the central CRC-32 and video-bytes cases as refusals.
    - If an existing example test under `tests/replay/` expects a refusal the relaxed reader no longer gives, report the conflict to the user and do not edit that file.
    - _Requirements: 2.4, 9.1, 9.2, 9.6, 9.7_
  - [x] 11.3 Run the zip properties and regressions
    - `node scripts/vitest-run.mjs --run tests/capture/zip-archive.property.test.ts tests/capture/zip-archive.regression.test.ts tests/capture/zip-interop.property.test.ts tests/replay/capture-video.test.ts`.
    - Handle any failure under the failure policy: keep the shrunk case as a named regression test in a new `tests/capture/zip-interop.regression.test.ts`, make the smallest fix to `readFile.ts`, or record that the property was wrong and correct it. Do not weaken a property.
    - _Requirements: 2.4, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7_

- [x] 12. Indexed-loop CRC-32 in both copies, timed, with the recorder-demo copy kept identical
  - [x] 12.1 Time, change and copy the CRC-32 loop
    - Before any change, time the recorder's exported `crc32` and a verbatim copy of the `readFile.ts` loop on one 64 MB buffer in Node with an inline `node --input-type=module -e` command (no file saved); record the Node version and each time.
    - Change `crc32` in `tools/poltergeist-recorder/poltergeist-recorder.js` and in `src/capture/readFile.ts` from `for (const byte of bytes)` to an indexed loop over `bytes.length`, and nothing else in either function.
    - Copy `tools/poltergeist-recorder/poltergeist-recorder.js` over `public/recorder-demo/poltergeist-recorder.js`, then time both copies again the same way; keep the before and after timings for the final answer.
    - _Requirements: 10.1, 10.2, 10.4, 10.5_
  - [x] 12.2 Run the CRC-32 equality and byte-identity checks
    - `node scripts/vitest-run.mjs --run tests/capture/zip-archive.property.test.ts tests/replay/capture-recorder.test.ts`: Property 4 checks equality with `zlib.crc32`, and the existing test in `tests/replay/capture-recorder.test.ts` checks that `public/recorder-demo/` matches `tools/poltergeist-recorder/`. No new test file is needed because that test exists.
    - _Requirements: 10.3, 10.5_

- [x] 13. Re-run verification after review-1
  - [x] 13.1 Run the type check and the full test suite
    - `npx tsc --noEmit`, then `npx vitest --run`. Fix what fails under the failure policy.
    - _Requirements: 2.4, 9.1, 10.3_
  - [x] 13.2 Run the hook script and keep the first-run evidence untouched
    - `node scripts/capture-check-diag.mjs`. Write `evidence/kiro-features-20261204/recorder-checks/capture-check-second-run.txt`, in the format of the first-run file and still noting that a save in the Kiro IDE has not been tried, ONLY if its test file or test counts differ from `capture-check-first-run.txt`. Do not change `capture-check-first-run.txt`.
    - _Requirements: 8.3, 8.5_
  - [x] 13.3 Run the production build
    - `npm run build`. Fix what fails.
    - _Requirements: 10.5_

## Notes

- Every task is required; none is optional.
- Property files are the deliverable, so the property sub-tasks are not marked optional.
- Each task references specific sub-requirements for traceability.
- A failing property is kept and fixed, never weakened; its shrunk case becomes a named regression test in a new file.
- No existing test file, and none of the do-not-touch files listed in the design, is edited. The exception, after review-1, is this spec's own `tests/capture/zip-archive.property.test.ts` and `tests/capture/zip-archive.regression.test.ts`, corrected in tasks 11.1 and 11.2 with a note.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1", "4.1", "5.1", "6.1", "7.1", "8.1", "8.2"] },
    { "id": 1, "tasks": ["1.2", "2.2", "3.2", "4.2", "5.2", "6.2", "7.2"] },
    { "id": 2, "tasks": ["1.3", "2.3", "3.3", "4.3", "5.3", "6.3", "7.3"] },
    { "id": 3, "tasks": ["9"] },
    { "id": 4, "tasks": ["10"] },
    { "id": 5, "tasks": ["11.1", "12.1"] },
    { "id": 6, "tasks": ["11.2"] },
    { "id": 7, "tasks": ["11.3", "12.2"] },
    { "id": 8, "tasks": ["13.1"] },
    { "id": 9, "tasks": ["13.2"] },
    { "id": 10, "tasks": ["13.3"] }
  ]
}
```
