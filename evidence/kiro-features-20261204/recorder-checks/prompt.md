# Brief for Kiro: check the recorder that was written without you

On 3 December you wrote the first drop-in recorder and the capture screen from a spec (`.kiro/specs/drop-in-recorder/`). That night other coding agents took it further, with no spec and no checks of yours:

- The recorder (`tools/poltergeist-recorder/poltergeist-recorder.js`) now reads a WebGL canvas safely, records video, paints each frame's number into eight rows at the bottom of the picture, and saves a zip. A game can also report its camera and named things.
- The app (`src/capture/`) reads that zip (`readFile.ts`), seeks to an exact frame by reading the number back (`frameSeek.ts`, `videoFigure.ts`), and says what was drawn (`reported.ts`, shown by `reportTable.ts` and `reportFigures.ts`).
- What was measured is in `evidence/recorder-v2-20261204/RESULT.md` and `evidence/tracked-things-20261204/RESULT.md`. Its tests are examples the same agents chose.

This is the situation the project's whole method is for: code that looks right from where its author sat. Earlier you pinned the replay engine with a property the examples could not cover (`tests/replay/seek-order.property.test.ts`, with fast-check) and a save hook. Do the same for this code. Read it as a reviewer who did not write it, state what must always hold, and test that with generated cases.

## Ground rules

- This checkout is the branch `kiro-checks-recorder` (Vite + TypeScript, Vitest with jsdom, Node 24, fast-check already installed). Two other changes are being made at the same time on other branches: a view of many recordings at once (`src/capture/captureDesk.ts`, its CSS, a new `src/capture/manyRuns.ts`) and agent tools that read captures (`tools/playtest-poltergeist/`). Each must merge cleanly with yours. Add new test files; do not edit existing test files.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/steering`, `src/ui/ghostVoiceLines.ts`, `public/captures/` or anything under `evidence/` except your own folder `evidence/kiro-features-20261204/recorder-checks/`.
- Work spec first. Before any test, write `.kiro/specs/recorder-checks/requirements.md` (what must always hold, as EARS-style acceptance criteria, each one a property you can test), `design.md` (how each property is generated and checked, and what it cannot show) and `tasks.md` (a checkbox list). Then do the tasks, ticking each as it is done.
- If a property fails, do not weaken it to pass. Keep the smallest failing case as a named regression test, then fix the code with the smallest change that makes it hold, and record in your final answer which file you changed and why. If you believe the code is right and the property was wrong, say that instead and explain.
- Follow `.kiro/steering/replay-evidence.md`.
- Do not stop or kill any process you did not start yourself.

## What must hold: at least these, and add any you find by reading the code

1. **The frame number survives the picture.** For any even picture width from 160 to 1920 and any index below 2^20 - 1, painting the code (`paintFrameCode` in the recorder) into a pixel buffer and reading it back (`readFrameCode` in `src/capture/frameSeek.ts`) returns the index, also after noise is added to every channel of up to 60 either way, as lossy video would. The lead-in code never reads as a frame index.
2. **The zip is a zip.** For any `capture.json` content and any video bytes split into any chunks, `captureZip` (recorder) followed by `readCaptureFile` (app) returns the same manifest and the same bytes. Each entry's CRC-32 equals Node's own (`zlib.crc32`). Truncating the file anywhere, or flipping any one byte of the directory, is refused in a sentence and never throws out of `readCaptureFile`.
3. **Seeking finds the frame it was asked for.** Model a video as a list of frames with start times, and the controller from `createFrameSeeker` as the thing under test. For any frame times with gaps from 10 to 100 ms, any constant offset within 2 s either way, any per-frame jitter up to 40% of the gap, a lead-in of any length up to 3 s, and any set of dropped frames: every kept frame is shown exactly, within the controller's own limit of tries; a dropped frame reports the nearest earlier kept frame with `exact: false`; and a newer request made mid-seek is the one that ends up shown.
4. **A verdict is a fact about rectangles.** For any tracked rectangle, camera and cover value, in y-down and y-up worlds and in screen space: exactly one state comes back; it is "outside the view" exactly when the rectangles do not overlap, and then moving the camera by the reported distance in the reported direction makes them touch; it is "fully drawn" exactly when the thing lies inside the camera and cover is a reported 0; with cover not reported the words "drawn" and "covered" never appear; and the wording of a screen-space thing equals that of the same thing in a world whose camera is the unit square.
5. **"Later" is right.** For any history of camera and track samples, `fullyDrawnLater` equals what a brute-force walk over every sample time finds.
6. **The recorder writes what it was told.** For any interleaving of `camera`, `track`, `untrack` and frame grabs, every written sample equals the latest value at its frame, no track has two equal samples in a row, sample times are frame times in order, and bad values never throw.

Use at least 100 generated cases per property (more where it is cheap), with the seed printed on failure as fast-check does.

## Then put it on the hook

`.kiro/hooks/replay-check.json` holds the hook you rely on: on a save under the replay core, the levels or the viewer, it runs `node scripts/replay-check-diag.mjs`. Saves under `src/capture/` and `tools/poltergeist-recorder/` run nothing. Add a second hook, "Capture check on save", that runs the capture tests, the new property tests among them, on a save to either place. Reuse the launcher approach of `scripts/replay-check-diag.mjs` (it exists because Kiro starts a hook with a lowercase drive letter on Windows) in a sibling script instead of changing that one. Keep the run under a minute and set the timeout to match. Run the script yourself, save its output as `evidence/kiro-features-20261204/recorder-checks/capture-check-first-run.txt`, and say that a save in the Kiro IDE has not been tried.

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then your new hook script, then `npm run build`. Fix what fails.

## Final answer

Plain text, concise: each property in one line with how many cases ran; every failure you found, its smallest case, and what you changed in the code (file and reason), or that there were none; anything in the code you think is wrong or fragile that your properties do not cover; the hook you added and what its first run printed; test counts; and anything not done or not verified.
