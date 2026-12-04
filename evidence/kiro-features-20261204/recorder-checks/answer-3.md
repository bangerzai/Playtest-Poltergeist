Kiro CLI, spec mode, model claude-opus-5.5, run 3 (resumed), 24 minutes, 81.23 credits, status success.

The review asks for two fixes that the current tasks don't cover. I'll add them to the spec as new tasks first, then run them.
I've made both fixes from review-1, and every task in `tasks.md` is now checked off, including new tasks 11–13 for the review. The verification passes: `npx tsc --noEmit` is clean, `npx vitest --run` passed 66 files and 671 tests in 86 s, the hook script passed, and `npm run build` succeeded with no warnings. Nothing is committed, and a save inside the Kiro IDE has not been tried.

**Properties** (cases per run; each file ran at least twice; all are generated fixtures):
1. **The frame number survives the picture:** P1, 300 cases, holds with noise up to ±60. P2, 200 cases, the lead-in code never reads as an index.
2. **The zip is a zip:**
   - P3 round trip, P4 CRC-32 equals `zlib.crc32`, and P5 truncation refused: 150 cases each.
   - P6 is restated after review-1 and runs 200 cases on recorder zips plus 200 on zips written the way other tools write them. Any one-byte directory change is refused in a sentence or gives back exactly the original content, and nothing throws.
   - New: P25 (200), archives as other tools write them open with the original content. P26 (150), ZIP64 is still refused. P27 (200), a changed data byte is refused or gives back the original. Three examples: stored with attributes and a comment, deflated, and deflated with data descriptors.
3. **Seeking finds the frame:** P7 (200) kept frame exact within the try limit, P8 (150) dropped frame gives the nearest earlier kept frame, P9 (100) the newest request wins, P10 (100) a bad index is rejected.
4. **A verdict is a fact about rectangles:** P11–P16, 150–200 cases each.
5. **"Later" is right:** P17, 200 cases.
6. **The recorder writes what it was told:** P18–P21, 150 cases each.
- **Added from reading the code:** P22 `afterTime` (300), P23 `sampleAt` (200), P24 `worldExtent` (200).

**Failures found, their smallest cases, and what I changed.** Each smallest case is kept as a named test in a `tests/capture/*.regression.test.ts` file.
- **Seeker, in `src/capture/frameSeek.ts`.**
  - Smallest case: one frame, 10 ms gap, 367 ms lead-in. It returned `{frame: 1048575, exact: false}`, which is the lead-in code reported as a frame number.
  - Cause: each lead-in read moved only 50 ms, with 8 tries.
  - Fix: after a second lead-in read, jump past the latest time the frame can start (5.05 s) and halve back. A read of frame k−1 steps 1.875 gaps, and a second such read proves frame k is absent.
  - The try limit is now 16. On a first request a 2 ms frame can be anywhere in about 7 s, which needs about 12 halvings plus 3 aims. The worst case over about 620,000 stress requests was 15 seeks, with no wrong results. The existing example tests pass unedited.
- **Zip reader, in `src/capture/readFile.ts`.**
  - Smallest case: changing "version made by" from 0x14 to 0x15 was accepted. The real gap was that the reader never checked the CRC-32, so it now checks each entry's bytes against it.
  - My first fix also refused any directory that differed from what the recorder writes. Review-1 showed that this rejects valid re-zipped captures from Explorer, Finder, 7-Zip or Python. The brief's wording "every flip is refused" was the wrong property.
  - The reader now accepts comments, attributes, any "version made by" and data descriptors (sizes and CRC are taken from the central directory when bit 3 is set). It still checks the CRC-32 and refuses ZIP64.
  - P27 then found that damaged deflate data reached the user as "The browser would not hand me that file ()", which blames the browser. Smallest case: a 1-byte deflated video with data byte 0 changed from 0x63 to 0x62. It is now refused with the checksum sentence. A real file-read error still gets the browser sentence.
- **Verdicts, in `src/capture/reported.ts`.** A rectangle sticking 0.05% out of the camera with cover 0 was called "fully drawn". "Fully drawn" now also requires the rectangle to be wholly inside the view, in `verdictAt` and in `nextFullReport`.
- **Where I judged the property wrong rather than the code:**
  - P14: the 0.001 cover tolerance is deliberate and pinned by an existing test (smallest case: cover 5e-324).
  - P16: screen gaps are given as a percentage of the screen by design.
  - P17: "later" means strictly after the query time. Smallest case: a track already fully inside at t=0, queried at t=0.
  - Requirement 2.1 now limits the round trip to non-empty video, because the reader refuses an empty video on purpose.
  - Each correction is noted in `requirements.md` and `design.md`.

**Checksum speed.** `crc32` now uses an indexed loop in `src/capture/readFile.ts`, `tools/poltergeist-recorder/poltergeist-recorder.js` and `public/recorder-demo/poltergeist-recorder.js`. On a 64 MB buffer in Node v24.22.1 (median of 5):

| Copy | `for…of` | Indexed |
|---|---|---|
| Recorder | 504.9 ms | 109.2 ms |
| Reader | 501.7 ms | 109.5 ms |

The two recorder copies have the same SHA-256. The existing test in `tests/replay/capture-recorder.test.ts` compares them as UTF-8 text, not bytes, which in practice comes to the same thing.

**Wrong or fragile, and not covered by the properties:**
- A dropped frame with no kept frame before it still returns the lead-in code. The capture screen shows that as "frame unavailable".
- The seeker's dropped-frame stop assumes jitter of at most 40% of a gap.
- A first seek can now take 16 tries, each waiting for `seeked` plus up to 120 ms.
- The frame code is tested against synthetic noise, not a real codec. The seeker is tested against a model video, not a real `<video>`.
- P17's generator cannot produce a rectangle that is 99.9–100% inside the view; a regression test covers that case.
- Existing tests pin exact seek counts, so any future change to the seeker will trip them.

**Hook.**
- `.kiro/hooks/capture-check.json`, "Capture check on save", fires on saves under `src/capture/` and `tools/poltergeist-recorder/` with a 60 s timeout. It runs `scripts/capture-check-diag.mjs`, a sibling of `replay-check-diag.mjs` that uses the same drive-letter launcher and stops Vitest at 55 s.
- First run (`capture-check-first-run.txt`, unchanged): 21 files, 267 tests passed, about 4 s, exit 0.
- After review-1 the counts changed, so I added `capture-check-second-run.txt`: 23 files, 275 tests passed, about 4 s, exit 0.

**Test counts.**
- Full suite: 66 files, 671 tests, all passing.
- New: 8 property files with 27 properties, 5 regression files, and two helper modules (`zip-writer.ts`, `zip-cases.ts`). No existing test file was edited.

**Not done or not verified:**
- The hook has not fired from a real IDE save.
- I haven't tried merging with the two parallel branches. My changes avoid `captureDesk.ts`, its CSS, `manyRuns.ts` and `tools/playtest-poltergeist/`. They do change `frameSeek.ts`, `readFile.ts`, `reported.ts` and both recorder copies.
