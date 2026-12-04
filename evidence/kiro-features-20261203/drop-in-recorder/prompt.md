# Brief for Kiro: a drop-in recorder for other games

Playtest Poltergeist replays a recorded playtest as a sheet ghost so a level designer can see what the player saw. Today only its own two levels are recorded properly. For any other game the designer must take two screenshots of the same moment by hand, which the project's write-up lists as a limit. Remove that limit: give any browser game one small script that records what its canvas showed, and let Poltergeist open the result, rewind it with the ghost, and pair two builds at the same moment.

## Ground rules

- This checkout is the branch `drop-in-recorder` (Vite + TypeScript, Vitest with jsdom, Node 24). Four other changes are being made at the same time on other branches (a guided first run, a mist over the Belfry map, a recolour, a layout pass). Each must merge on its own, so keep to the files this brief names and change as few existing lines as you can.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies: the recorder and the viewer use the browser only. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, the existing spec in `.kiro/specs/playtest-poltergeist`, or anything under `evidence/`.
- Follow `.kiro/steering/replay-evidence.md`: a capture shows what the game drew. The tool reports that, with counts and times, and makes no claim about what a player noticed.
- Work spec first. Before any code, write `.kiro/specs/drop-in-recorder/requirements.md` (user stories and EARS-style acceptance criteria), `design.md` and `tasks.md` (a checkbox list in the order below; mark the sample-capture task optional with `*`). Then do the tasks in order and tick each one off in `tasks.md` as you finish it. Each task should leave the build passing, so the work is useful even if it stops early.
- Existing tests must keep passing unchanged. Add Vitest tests under `tests/replay/` for the format, the pairing and the timeline arithmetic.

## What to build, in this order

1. **The capture format.** `src/capture/format.ts`: a versioned JSON document, documented in the file and in the recorder's README.
   `{ format: "poltergeist-capture", version: 1, game, build, startedAt, size: { width, height }, fps, frames: [{ t, image }], inputs: [{ t, kind, x?, y?, key? }], marks: [{ t, label }] }`
   `t` is milliseconds from the start. `image` is a JPEG data URL. `x` and `y` are 0 to 1 across the canvas. `parseCapture(text)` validates it and returns either the capture or a message in the ghost's voice that says what is wrong and what to do (first person, dry, plain words, no exclamation marks), in the style of `src/ui/importMessage.ts`. Reject files that are too large to hold in memory comfortably and say so.
2. **The recorder.** `tools/poltergeist-recorder/poltergeist-recorder.js`: one dependency-free ES module, about 150 lines, that any canvas game can import.
   `createRecorder(canvas, { game, build, fps = 4, maxSeconds = 120, maxWidth = 640, quality = 0.6 })` returns `{ start(), stop(), mark(label), capture(), save(filename?) }`. It copies the canvas to a smaller offscreen canvas at the given rate and stores JPEG frames with their times; records pointer and key events on the canvas with their times; `mark` names a moment (for example "takeoff" or "tapped Hook"); it stops by itself at `maxSeconds`; `save` downloads `<game>-<build>.poltergeist.json`. Nothing leaves the browser. Handle a canvas that cannot be read (a cross-origin image has tainted it) by stopping and reporting why. Add `tools/poltergeist-recorder/README.md`: what it is, a ten-line example, the format, and the limits.
3. **Open one capture.** A new screen, `src/capture/captureDesk.ts`, reached at `?mode=judge&replay=capture`: choose or drop a `.poltergeist.json` file, then see its frame at the selected time, a timeline with the sheet ghost (`public/art/sheet-ghost-portrait.webp`) as the playhead, the named marks as labelled markers that jump to their moment, the recorded inputs as small ticks, Play and Pause, and arrow keys to step a frame at a time. Show the game, build, length and counts in words. Style it with the classes and colour variables the existing screens use (`src/styles/app.css`, `src/styles/replayDesk.css`) so it looks like part of the same tool.
4. **Pair two builds.** Open a second capture beside the first ("Build A" and "Build B"). The two frames are shown side by side at the same moment: the same named mark when both captures have it (the nth occurrence matches the nth), otherwise the same elapsed time. Selecting a mark or scrubbing moves both. Say in one plain sentence how the moment was matched and when each build reached it, for example: "Both at 'takeoff': build A after 4.2 s, build B after 3.9 s." Refuse to pair captures whose frame sizes differ in shape, and say why.
5. **Find it from the tool.** Add "Open a capture from your own game…" to the Recording menus that already offer "Open your own game screenshots…", leading to the new screen. Route `replay=capture` where the other `replay` values are routed (`src/main.ts`), loading the new screen lazily as the screenshot comparison is loaded.
6. **A game to try it on.** `public/recorder-demo/index.html`: a tiny self-contained canvas game (well under 200 lines, no assets) that uses the recorder exactly as its README says: Start recording, play for a few seconds, the game calls `mark` at its key moment, Save capture. `?build=a` and `?build=b` differ in one visible way (for example where the camera sits), so two captures of the same moment can be compared. Link to it from the capture screen ("No capture yet? Record one in the demo game.").
7. **A sample pair (optional).** `public/captures/demo-a.poltergeist.json` and `demo-b.poltergeist.json`, small (a few seconds, under 400 KB each), and an "Open the sample pair" button on the capture screen that loads them. If you can script the demo game in headless Chrome with the `puppeteer-core` already installed (Chrome is at `C:/Program Files/Google/Chrome/Application/chrome.exe`), add `tools/poltergeist-recorder/record-sample.mjs` that produces them; otherwise leave this task unticked and say so.
8. **Tell people.** In `README.md`, extend the existing section "Use a capture from another game" with the recorder: three or four sentences and the example.

## Files

- New: everything under `src/capture/`, `tools/poltergeist-recorder/`, `public/recorder-demo/`, optionally `public/captures/`, tests under `tests/replay/`, and the three spec files.
- Existing, smallest possible edits: `src/main.ts` (one more `replay` value in the existing branch), the files that build the Recording menus (one more option beside "Open your own game screenshots…"), and `README.md` (the one section).

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then `npm run build`. Fix what fails. If you can, also try it for real: `npx vite preview --port 4312` in the background, record a capture in the demo game with headless Chrome, open it at `?mode=judge&replay=capture`, and stop the preview afterwards.

## Final answer

Plain text, concise: what works end to end, which tasks are ticked and which are not, files added, files changed with the reason for each change to an existing file, test counts, and anything not done or not verified.
