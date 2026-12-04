Kiro CLI, spec mode, model claude-opus-5.5, run 1 (first), 38 minutes, 112.99 credits, status success.

Starting a new spec at `.kiro/specs/recorder-checks/`. The brief already fixes the entry point (requirements, then design, then tasks), so I'm delegating spec authoring requirements-first.
Nine tasks are ready. I'll start the first five.
Properties 1–2 hold, and 3–5 pass at write time. Properties 6 (literal), 7–9, 14, 16 and 17 fail. Each failure goes to its handling task. Next batch:
Task 7.1 was throttled before it started any work. Redispatching it:
Wave 0 is done. Next are the run tasks.
All three were throttled. I'll retry them one at a time.
I stopped partway through: the sub-agent service kept refusing new runs ("Too many requests, client has been throttled"). Task 5.2 failed four times, including after waits of 90 seconds and 5 minutes, and tasks 6.2 and 7.2 were refused once each. I haven't retried again. 8 of the 10 top-level tasks are unfinished, and so far no code has been fixed, the evidence file hasn't been written, and the final verification hasn't run.

**Done.** The spec is at `.kiro/specs/recorder-checks/` (requirements, design, tasks), and these new files are written:
- Seven property-test files in `tests/capture/`: `frame-code`, `zip-archive`, `frame-seeker`, `verdict`, `next-full-report`, `recorder-samples` and `sample-index`, all ending `.property.test.ts`.
- The launcher script `scripts/capture-check-diag.mjs`. It runs 15 capture test files in about 3.5 s, and also worked when started from a lowercase drive letter.
- The hook `.kiro/hooks/capture-check.json`, "Capture check on save", with a 60 s timeout. It fires on saves under `src/capture/` and `tools/poltergeist-recorder/`. A save in the Kiro IDE hasn't been tried.

**What the properties found so far.** Results come from two runs per file with fresh seeds, except where noted.
- **Properties that hold:**
  - Frame code survives painting and reading: 300 + 300 cases, plus 200 + 200 for "the lead-in code never reads as a frame index".
  - Zip round-trip, CRC-32 equal to Node's `zlib.crc32`, and truncation refused: 150 cases each.
  - Bad seek index rejected without seeking: 100 cases.
  - Verdicts: exactly one state, "outside the view" exactly when the rectangles don't overlap, moving the camera by the reported gaps makes them touch, and no "drawn"/"covered" when cover isn't reported: 150–200 cases each.
  - Recorder samples (task 6.1, one run so far): the latest value is written at each frame, no two equal samples in a row, times are frame times in order, and bad values never throw: 150 cases each.
  - Sample index (task 7.1, one run so far): `afterTime` (300 cases), `sampleAt` (200) and `worldExtent` (200).
- **Seeker defect in `src/capture/frameSeek.ts`.** This one is a real bug, not yet fixed.
  - When the seeker reads the lead-in code it moves only 50 ms later per try, and it gets 8 tries. A frame more than about 350 ms past its nominal time is never reached.
  - It then reports the lead-in code 1048575 as a frame number.
  - Smallest case: one frame, gap 10 ms, offset 0, lead-in 367 ms. The seeker returns `{frame: 1048575, exact: false}` instead of frame 0 exact.
  - This breaks the seeking properties for kept frames, dropped frames and the newest request.
- **Zip: changed directory bytes are accepted.**
  - Changing byte 4 of the `capture.json` central header ("version made by") from 0x14 to 0x15 is accepted instead of refused, so the brief's wording fails.
  - In 400 changed files, none threw or returned a different manifest or video.
  - Reading `readFile.ts`, the directory's stored CRC-32, DOS time and date, and attributes are also never checked. This is still to be decided: tighten the reader or restate the property.
- **Verdicts: "fully drawn" with a small cover.** `verdictAt` says "fully drawn" when cover is up to 0.001 (one case had cover `5e-324`), not only at 0. An existing example test expects that 0.001 cut-off, so it looks deliberate. Still to decide.
- **Verdicts: screen and world wording differ.** For things outside the view, screen space says "above the screen by 0% of its height" and a unit-square world says "0 px above the screen". The brief's "same wording" property fails on every outside-the-view case. I think the property is too strict here, but that's still to decide.
- **"Later" includes the query time.** `nextFullReport` looks only at times strictly after the query. The spec says "at or after". Smallest case: a screen track fully inside the view at t=0, queried at t=0, gets null. An existing test and `reportTable.ts` both rely on strictly-after, so the spec is probably what should change.
- **Type check fails.** `npx tsc --noEmit` fails at `tests/capture/verdict.property.test.ts` line 81 (TS2322, a fast-check generator type).

**Not done:**
- Task 5.2 never ran. Tasks 6.2 and 7.2 are marked in progress but only ran once, during writing.
- None of the tasks that keep each failure as a regression test and fix it (1.3–7.3) has run.
- I haven't saved the hook's first run to `capture-check-first-run.txt` (task 9).
- None of the final checks has run: `tsc`, the full `vitest`, the hook script, `npm run build` (task 10).

If you say continue once the throttling clears, I'll pick up from task 5.2.
