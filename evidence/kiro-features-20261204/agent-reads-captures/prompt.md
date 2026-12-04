# Brief for Kiro: let your own review tools read captures

`tools/playtest-poltergeist/` is a small MCP server, packaged as a Kiro Power, that lets you review a recorded playtest. Today it reads one game's format only: TideWire's `gestures.json` touch journal and the screenshots beside it.

The app now has its own recording format, written by the drop-in recorder (`tools/poltergeist-recorder/`): a `.poltergeist.json` (version 1, JPEG frames) or a `.poltergeist.zip` (version 2, video and `capture.json`). A capture can carry what the game reported: its camera and named things, from which `src/capture/reported.ts` works out whether each thing was fully drawn, partly drawn, fully covered or outside the view at any moment. Teach the tools to read those captures, so that you, or any agent that speaks MCP, can answer "at takeoff, was the landing on screen in each build?" from the files of any recorded game.

## Ground rules

- This checkout is the branch `agent-reads-captures` (Vite + TypeScript, Vitest with jsdom, Node 24). Two other changes are being made at the same time on other branches: a view of many recordings at once (`src/capture/captureDesk.ts`, its CSS, a new `src/capture/manyRuns.ts`) and extra checks on the recorder (`tests/replay/*.property.test.ts`, `.kiro/hooks/`). Each must merge cleanly with yours, so do not touch those places, and keep edits to existing files small.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies: the Power's own packages are already installed in `tools/playtest-poltergeist/node_modules`. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, the root `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, `src/ui/ghostVoiceLines.ts`, `public/captures/` or anything under `evidence/` except your own folder `evidence/kiro-features-20261204/agent-reads-captures/`.
- Follow `.kiro/steering/replay-evidence.md`: describe what was on screen, never what a player noticed, and report observed counts with denominators.
- Work spec first. Before any code, write `.kiro/specs/agent-reads-captures/requirements.md` (user stories and EARS-style acceptance criteria), `design.md` and `tasks.md` (a checkbox list in the order below). Then do the tasks, ticking each as it is done.
- Existing tests must keep passing unchanged. If one truly has to change, say which and why in your final answer.
- Do not stop or kill any process you did not start yourself.

Read first: `tools/playtest-poltergeist/` (all of it), `src/capture/format.ts`, `readFile.ts`, `timeline.ts`, `pair.ts`, `reported.ts`, `tools/poltergeist-recorder/README.md`, `.kiro/agents/playtest-reviewer.json`. Sample captures to test against are in `public/captures/` (`demo-a` and `demo-b` are version 1; `webgl-a` and `webgl-b` are version 2). In them, at the mark `takeoff`, build a's `landing` is "outside the view, 30 px below the screen" and build b's is "fully drawn".

## What to build, in this order

1. **One source of truth for the logic.** The Power is installed by copying its folder into another game's repository, so it must be self-contained and run on Node 20 with no flags, no bundler and no TypeScript at run time. It must also use exactly the app's own parsing and verdict code, so the wording cannot drift.
   - Add `tools/playtest-poltergeist/build-lib.mjs`. It writes `tools/playtest-poltergeist/lib/format.js`, `readFile.js`, `timeline.js`, `pair.js` and `reported.js` from the matching `src/capture/*.ts`: types stripped, relative import specifiers given a `.js` extension, and a first-line comment saying the file is generated, from which source, and how to regenerate it. Use whatever is reliable here to strip types (the installed `typescript` package's transpile function if it has one, or Node's built-in `module.stripTypeScriptTypes`). The build script may need a recent Node; its output may not.
   - Run it and leave the generated files in place.
   - Add a Vitest test that regenerates in memory and fails, naming the command to run, when `lib/` is stale.
   - If one of those modules cannot run under plain Node as it stands, make the smallest change to the `src/capture` source that fixes it for both, and say so in your final answer. `readFile.ts` works on a `Blob`; in Node, `fs.openAsBlob(path)` gives a file-backed one.
2. **The logic behind the tools**, in a new module `tools/playtest-poltergeist/captures.mjs`: functions that take already-parsed captures and return plain objects, so they can be unit-tested without the MCP layer.
3. **Four read-only tools in `server.mjs`.** Keep the three existing tools and their behaviour. New tools use the same annotations (`readOnlyHint` and so on). Capture paths are relative to the workspace root and are confined to it exactly as journal paths are today.
   - `describe_capture({ capture })`: game, build, format version, when it started, length in seconds, picture size, frame count and rate, input counts by kind, every mark (label, time, which occurrence of that label), every tracked thing (name, world or screen, sample count, whether it ever reported cover), whether a camera was reported, and the world unit.
   - `capture_moment({ capture, mark, occurrence, t })`: one moment, given either a mark label (with `occurrence`, default 1) or a time in milliseconds. Returns the time, the frame number on screen then, the inputs within half a second either side, the camera rectangle if any, and for every tracked thing its state word, the full sentence the app would show, and when it next becomes fully drawn (or fully inside the view) if it is not. Every word of that comes from `lib/reported.js`.
   - `compare_captures({ a, b, mark, occurrence })`: the same moment in two captures, matched the way the capture screen matches them (`matchMoment` in `lib/pair.js`), with each tracked thing's state and sentence side by side, "not reported" where one build never tracked that name, and the app's own sentence for the match ("Both at 'takeoff': build A after 3.1 s, build B after 1.7 s.").
   - `read_capture_frame({ capture, mark, occurrence, t })`: for a version 1 capture, the JPEG on screen at that moment as an MCP image, with its frame number and time as text. For a version 2 capture the picture is inside the video: return text saying so, with the frame number and time, and that the capture screen (`?mode=judge&replay=capture`) shows it. Do not shell out to anything.
   - Every result that states what was drawn carries a `basis` string: "From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed."
   - Errors are plain sentences: a missing file, a path outside the workspace, a file that is not a capture (pass on the app's own refusal message), a mark the capture does not have (list the marks it does have).
4. **The things around the tools.**
   - `.kiro/agents/playtest-reviewer.json`: add the four tools to the allow-list and extend the prompt so the reviewer knows when to use them (a `.poltergeist.json` or `.poltergeist.zip` path) and how to report: the state words exactly as returned, the distance, both builds side by side for a comparison, and no claim about what a player noticed. Keep everything it already says about journals.
   - `tools/playtest-poltergeist/skills/review-playtest/SKILL.md`: add a section for captures in the same voice, and update its description line.
   - `tools/playtest-poltergeist/plugin.json` and `package.json`: version 1.1.0 and descriptions that mention captures from any game recorded with the Poltergeist recorder, with fitting keywords.
   - `tools/playtest-poltergeist/README.md`: document the four tools, with one example question a designer could ask. `tools/poltergeist-recorder/README.md`: one sentence pointing to the Power.
5. **The protocol check.** `tools/playtest-poltergeist/test.mjs` starts the server and talks to it as an MCP client. Extend it: the advertised tool list, `describe_capture` on a version 1 and a version 2 sample, `capture_moment` at `takeoff` for build a and build b (assert the state, and that build a's sentence contains "30 px below the screen"), `compare_captures` on the pair, `read_capture_frame` on both versions, and each refusal in the last bullet of step 3. Run it with `node tools/playtest-poltergeist/test.mjs` and make it pass.

## Tests

Vitest, under `tests/replay/`: the stale-lib test, and unit tests for `captures.mjs` covering the same ground as the protocol check through the functions, plus a capture with no tracks, a thing with unknown cover, and a screen-space thing.

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then `node tools/playtest-poltergeist/test.mjs`, then `npm run build`. Fix what fails.

## Final answer

Plain text, concise: what works end to end, which tasks are ticked and which are not, files added, files changed with the reason for each change to an existing file (especially anything under `src/capture`), test counts, what the protocol check printed, and anything not done or not verified.
