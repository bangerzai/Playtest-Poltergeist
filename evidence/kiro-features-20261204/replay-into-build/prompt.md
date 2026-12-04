# Brief for Kiro: replay a recording into another build

Playtest Poltergeist's promise is "same ghost, same moment, one change". For its two built-in levels that is literal: the level is re-simulated from the recorded inputs with one edit applied. For a game recorded with the drop-in recorder (`tools/poltergeist-recorder/`) it is not: comparing two builds needs two separate recordings, and two plays are never the same play.

Every capture already stores the keys and pointer events the player made, with their times. Build a command that plays those exact inputs into another build of the game in a headless browser, records that build with the same recorder, and then says honestly how closely the replay followed the original. During the jam this was done by hand for TideWire; make it one command.

## Ground rules

- This checkout is the branch `replay-into-build` (Vite + TypeScript, Vitest with jsdom, Node 24, `puppeteer-core` already installed, Chrome at the usual path or in `CHROME_PATH`). Three other changes are being made at the same time on other branches: a view of many recordings (`src/capture/captureDesk.ts`, a new `src/capture/manyRuns.ts`), agent tools that read captures (`tools/playtest-poltergeist/`), and extra checks on the recorder (`tests/replay/*.property.test.ts`, `.kiro/hooks/`). Each must merge cleanly with yours: add new files, and keep edits to existing files to the README sections named below and, if needed, one line in the demo pages.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, `src/ui/ghostVoiceLines.ts`, `public/captures/` or anything under `evidence/` except your own folder `evidence/kiro-features-20261204/replay-into-build/`.
- Follow `.kiro/steering/replay-evidence.md`. In particular: a replay that drifts from the original must say so, with numbers. Never present a drifted replay as the same play.
- Work spec first. Before any code, write `.kiro/specs/replay-into-build/requirements.md` (user stories and EARS-style acceptance criteria), `design.md` and `tasks.md` (a checkbox list in the order below). Then do the tasks, ticking each as it is done.
- Existing tests must keep passing unchanged.
- Do not stop or kill any process you did not start yourself. Stop a server or browser you started by its own process id.

Read first: `tools/poltergeist-recorder/` (the recorder, its README, `record-sample.mjs`, `download.mjs`), `src/capture/format.ts`, `readFile.ts`, `pair.ts`, `reported.ts`, `public/recorder-demo/` (both pages and `ledge-hop.js`), `tests/browser/capture-video.mjs`.

## What to build, in this order

1. **The plan, as a pure module.** `tools/poltergeist-recorder/replay-plan.mjs` (plain JavaScript, with a `.d.mts` beside it): from a parsed capture, the ordered list of input actions to perform, each with its time in milliseconds from the start: key down and key up by `key`, pointer down, move and up at positions 0 to 1 across the canvas. Unit-tested: ordering, keys still held at the end are released, pointer positions kept, an empty input list, and inputs after the last frame.
2. **The comparison, as a pure module.** `tools/poltergeist-recorder/replay-compare.mjs`: given the original capture and the replayed one, for each mark of the original (label and occurrence) whether the replay has it and how many milliseconds apart; for each thing both captures tracked, the largest difference in its reported position at the original's marks, in the world's unit or as a share of the screen; marks only one of them has; and one overall line chosen by stated thresholds: "followed closely", "followed with drift" or "did not follow", with the numbers that decided it. Unit-tested on built captures, including a mark that never happens in the replay.
3. **The command.** `tools/poltergeist-recorder/replay.mjs`:
   `node tools/poltergeist-recorder/replay.mjs --capture <file> --url <page of the other build> --out <file> [--build <label>] [--inject] [--canvas <selector>] [--settle <ms>]`
   - Reads a version 1 or version 2 capture (the app's own reader must not be duplicated by hand: use Node's ability to import it if that works here, or a small generated copy made the way you judge safest, and say which).
   - Opens the page in headless Chrome at the original's canvas aspect, waits for the game's recorder. A page exposes its recorder as `window.poltergeist`; make both demo pages do that (keep `window.ledgeHop.recorder` working), and document the convention. With `--inject`, the command instead loads `poltergeist-recorder.js` into the page and creates a recorder on the canvas, for a game that has none; a game recorded that way reports no marks or tracked things of its own, and the output must say so.
   - Starts the recorder, performs the planned inputs with real browser input at their recorded times (measured from the moment recording started in the page), waits `--settle` after the last one (default: the original's remaining length), stops, and writes the page's capture file to `--out`.
   - Prints the comparison from step 2 as one JSON line and as a short table for a person, and exits non-zero only for failures to run, not for drift.
4. **Try it on the demo and write down what happened.** Serve `public/` on a free local port. Replay `public/captures/webgl-a.poltergeist.zip` into `recorder-demo/webgl.html?build=b`, and `webgl-b` into build `a`, three times each. Put the six comparison lines and a five-line summary in `evidence/kiro-features-20261204/replay-into-build/demo-replays.md`: how far apart the marks were, how far apart the player was at takeoff, and whether any replay failed to land. The demo steps its physics by frame time, so some drift is expected; report what you measure, whatever it is.
5. **A browser check.** `tests/browser/replay-check.mjs`: does one replay as in step 4 against a served build (`POLTERGEIST_URL`, default `http://127.0.0.1:4173/`), opens the original and the replay as a pair in the capture screen (`?mode=judge&replay=capture`), asserts both show an exact frame at `takeoff`, and prints one JSON line. Ordinary screenshots only, in a tall window, never `fullPage: true` (a full-page screenshot in headless Chrome does not repaint a paused video's current frame).
6. **Tell people.** A section "Replay a recording into another build" in `tools/poltergeist-recorder/README.md`: the command, the `window.poltergeist` convention, `--inject`, what the comparison means, and the plain limit that this only reproduces a play in a game that behaves the same way given the same inputs. One sentence in the root `README.md` paragraph about the recorder.

## Tests

Vitest, under `tests/replay/`, for the two pure modules. Use fast-check for at least one property of each: for any capture, the plan is in time order and every key pressed is released; and comparing a capture with itself gives zero difference everywhere and "followed closely".

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then the replays in step 4, then your browser check against your own served build, then `npm run build`. Fix what fails.

## Final answer

Plain text, concise: what works end to end, which tasks are ticked and which are not, files added, files changed with the reason for each change to an existing file, test counts, the six comparison lines, and anything not done or not verified.
