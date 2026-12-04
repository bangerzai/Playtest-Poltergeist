Kiro CLI, spec mode, model claude-opus-5.5, run 2 (resumed), 25 minutes, 82.59 credits, status success.

All tasks in `.kiro/specs/recorder-checks/tasks.md` are checked off. All four verification steps pass: `tsc`, the full Vitest run (64 files, 663 tests, 84 s), the new hook script and `npm run build`. Nothing is committed. A save inside the Kiro IDE has not been tried.

**Properties.** Case counts are per run, and each file ran at least twice. All 24 hold now. They are generated fixtures, not playtests.
1. **Frame number survives the picture** (P1, 300 cases; P2, 200): the real `paintFrameCode` paints, `readFrameCode` reads back, with noise of up to 60 either way, and the lead-in code never reads as an index. Held from the start.
2. **Zip** (P3–P5, 150 each; P6, 200, plus its never-throws half, 200): round trip, CRC-32 equals `zlib.crc32`, truncation refused, any one-byte directory change refused. P6 failed at first.
3. **Seeking** (P7 200, P8 150, P9 100, P10 100): kept frame exact, dropped frame gives the nearest earlier kept frame, newest request wins, bad index rejected. P7–P9 failed at first.
4. **Verdicts** (P11–P16, 150–200 each): exactly one state; outside exactly when no overlap; moving by the reported gaps makes them touch; fully drawn; no cover words without cover; screen space equals a unit-square world. P14 and P16 failed at first.
5. **"Later"** (P17, 200): equals a brute-force walk. It failed at first.
6. **Recorder writes what it was told** (P18–P21, 150 each). Held from the start.
- **Added from reading the code** (P22 `afterTime`, 300; P23 `sampleAt`, 200; P24 `worldExtent`, 200). Held from the start.

**Failures and changes.** Each smallest case is kept as a named test in a new `tests/capture/*.regression.test.ts` file.
- **Seeker, `src/capture/frameSeek.ts` (code was wrong).**
  - Smallest case: one frame, 10 ms gap, 367 ms lead-in. The seeker returned `{frame: 1048575, exact: false}`, which is the lead-in code passed off as a frame number.
  - Cause: each lead-in read moved only 50 ms, and it had 8 tries, so any frame more than about 350 ms late was never reached.
  - Fix: after the second lead-in read, jump past the latest time the frame can start (5.05 s), then halve back. A repeated later frame halves from the earliest possible start. A hit past the end of the video no longer teaches a false offset.
  - Dropped frames: a read of frame k−1 now steps 1.875 gaps. If that still shows k−1, frame k is provably absent and the seeker stops. This step relies on jitter being at most 40% of a gap.
  - The try limit went from 8 to 16. On a first request, a 2 ms frame can sit anywhere in about 7 s, and finding it needs about 12 halvings plus 3 aims. The worst case was 15 seeks over about 620,000 stress requests, with no wrong results.
  - The existing exact seek counts in `capture-video.test.ts` still pass unedited.
- **Zip, `src/capture/readFile.ts` (code was wrong).**
  - Smallest case: changing byte 4 ("version made by") of the `capture.json` central header from 0x14 to 0x15 was accepted. By reading, the stored CRC-32 and the DOS time and date were never checked either.
  - Fix: verify each entry's data against its CRC-32. Each central-header field must equal its local-header copy, or be what the recorder writes.
  - "Version made by" only has to match across entries, because an existing test builds a zip with value 0.
  - An exhaustive sweep, about 69,000 single-byte changes over two archives, refused every one.
- **Verdicts, `src/capture/reported.ts` (code was wrong in part).**
  - `verdictAt` called a rectangle that sticks out of the camera by 0.05% "fully drawn" when cover was 0. That is a false statement about what was on screen. "Fully drawn" now also requires the rectangle to lie fully inside the view, and `nextFullReport` got the same condition.
  - Where I judged the property wrong instead:
    - The cover tolerance of 0.001 is deliberate and pinned by an existing test, so P14 now reads "cover reported and 1 − cover ≥ 0.999". The smallest case was cover 5e-324.
    - P16: screen space gives gaps as a percentage of the screen, and an existing test pins that wording. The property now compares state, shares, directions and converted distances, and requires identical text in every state except "outside the view".
- **"Later" (the property was wrong, not the code).**
  - Smallest case: a screen track already fully inside the view at t=0, queried at t=0. The code gives null and the walk gave 0.
  - "Later" means strictly after the query. The UI text, `reportTable.ts` and an existing test all rely on that.
  - The brute-force walk now uses times after t, and counts camera samples only for world tracks.
- All corrections are marked in `requirements.md` and `design.md`. Requirement 2.1 now limits the zip round trip to non-empty video, because the reader refuses an empty video on purpose.

**Wrong or fragile, and not covered by the properties:**
- A dropped frame with no kept frame before it still returns the lead-in code. The capture screen (`captureDesk.ts`) shows that as "frame unavailable".
- The seeker's dropped-frame stop assumes jitter of at most 40% of a gap. An encoder with more jitter could make it settle early.
- A first seek can now take up to 16 tries, each waiting for `seeked` and up to 120 ms. That is a slower first jump.
- The zip reader is stricter. Zips re-saved by other tools are refused if they have comments, file attributes or mixed "version made by" values.
- The frame code is tested against synthetic noise only. No real canvas or video codec is involved.
- The seeker is tested against a model video, not a real `<video>` element.
- The P17 generator cannot produce a rectangle that is 99.9–100% inside the view. A regression test covers that case instead.
- Screen tracks ignore a y-up world, by design.
- Existing tests pin exact seek counts, so any future change to the seeker will break them.

**Hook.**
- `.kiro/hooks/capture-check.json` ("Capture check on save") fires on saves under `src/capture/` and `tools/poltergeist-recorder/`, with a 60 s timeout.
- It runs `scripts/capture-check-diag.mjs`, a sibling of `replay-check-diag.mjs` that goes through `scripts/vitest-run.mjs` to fix the lowercase drive letter. It finds `tests/capture/*.test.ts` and `tests/replay/capture-*.test.ts`, stops Vitest after 55 s, and writes `.kiro/hooks/capture-check.last.txt`.
- First run, saved as `capture-check-first-run.txt`: 21 files and 267 tests passed in about 4 s, exit 0. Earlier runs during development showed the failures above while fixes were in progress; their output wasn't kept.

**Test counts:**
- Full suite: 64 files, 663 tests, all passing.
- Capture set: 21 files, 267 tests.
- New: 7 property files with 24 properties (25 checks, about 4,450 cases per run) and 4 regression files. No existing test file was edited.

**Not done or not verified:**
- The hook has not fired from a real IDE save.
- I haven't checked that this branch merges cleanly with the two other branches. My changes avoid `captureDesk.ts`, its CSS, `manyRuns.ts` and `tools/playtest-poltergeist/`, but they do change `frameSeek.ts`, `readFile.ts` and `reported.ts`.
