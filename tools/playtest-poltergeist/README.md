# Playtest Poltergeist for Kiro

This Power lets a designer ask what appeared on screen after a missed TideWire hook and check what the pilot pressed next. It reads the game's `gestures.json` and the screenshots beside it. The adapter understands the TideWire touch journal format.

Place this directory at `tools/playtest-poltergeist` in the game workspace. From the workspace root, use Node 20 or later and run:

```sh
npm ci --prefix tools/playtest-poltergeist --ignore-scripts
kiro-cli powers install ./tools/playtest-poltergeist
```

Open the game workspace in Kiro and ask “Use Playtest Poltergeist on my recording. Show the first missed hook, open the two screens, and tell me what the pilot pressed next.” Include the workspace-relative path to the journal. To compare builds, supply each journal's build assignment and a recovery window in gestures.

The Power reads the single workspace root advertised by its MCP client. For Kiro CLI on Windows, set `$env:PLAYTEST_WORKSPACE = (Get-Location).Path` in PowerShell from the game directory before starting `kiro-cli chat`. In a POSIX shell use `export PLAYTEST_WORKSPACE="$PWD"`. This tells the installed Power where the game keeps its recordings. The workspace reviewer is supplied in `.kiro/agents/playtest-reviewer.json`.

The Power exposes three read-only MCP tools: `review_touch_run`, `read_playtest_frame` and `compare_touch_runs`. Frame paths resolve against the recording's directory. The server limits reads to the current workspace. A screenshot may be absent even when the corresponding gesture was recorded.

## Captures from any game

The Power also reads captures saved by the Poltergeist recorder (`tools/poltergeist-recorder/`) from any game: `.poltergeist.json` (version 1, JPEG frames) and `.poltergeist.zip` (version 2, video and `capture.json`). Four more read-only tools cover them. Capture paths are relative to the workspace root and are confined to it in the same way as journal paths.

| Tool | Inputs | Returns |
| --- | --- | --- |
| `describe_capture` | `capture` | Game, build, format version, start time, length, picture size, frame count and rate, input counts by kind out of all inputs, every mark with its time and occurrence, every tracked thing (world or screen, sample count, whether it ever reported cover), whether a camera was reported, and the world unit. |
| `capture_moment` | `capture`, and either `mark` (with `occurrence`, default 1) or `t` in milliseconds | The time, the frame on screen out of the frame count, the inputs within 500 ms either side out of all inputs, the reported camera rectangle, and for each tracked thing its state word from the app (such as `fully drawn`, `outside the view`, or `inside the view` when the game did not report cover), the sentence the capture screen shows, and, if it is not already, when it next becomes fully drawn (fully inside the view where cover was not reported). |
| `compare_captures` | `a`, `b`, `mark`, optional `occurrence` | The same mark in both captures, matched as the capture screen matches them, with the app's own match sentence and each tracked thing's state and sentence for build A and build B side by side. A name one build never tracked is `not reported`. |
| `read_capture_frame` | `capture`, and either `mark` (with `occurrence`) or `t` | For version 1, the JPEG on screen as an image with its frame number and time. For version 2 the picture is inside the video, so it returns the frame number and time and points to the capture screen at `?mode=judge&replay=capture`. |

Every result that states what was drawn carries this basis: "From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed." The tools describe what was drawn and input. They say nothing about what a player noticed.

Example question: “Use Playtest Poltergeist on `public/captures/webgl-a.poltergeist.zip` and `webgl-b.poltergeist.zip`. At takeoff, was the landing on screen in each build?” `compare_captures` matches the scripted sample pair with “Both at 'takeoff': build A after 3.1 s, build B after 1.7 s.” Both moments are frame 49 of 116. In build a the landing is “outside the view, 30 px below the screen, not fully drawn again in this capture”. In build b it is “fully drawn, on screen”. The player is fully drawn in both.

Errors are plain sentences: a missing file, a path outside the workspace, a file the app's reader refuses (with its own message), and a mark the capture lacks (with the marks it has).

### Shared code and Node versions

The files in `lib/` are generated from the app's `src/capture/format.ts`, `readFile.ts`, `timeline.ts`, `pair.ts` and `reported.ts`, so the Power uses the capture screen's own parsing and wording. Do not edit them. After changing any of those sources, run `node tools/playtest-poltergeist/build-lib.mjs` from the repository root. A Vitest test regenerates `lib/` in memory and fails, naming that command, when the files are stale. The build script needs Node 22.13 or later for `module.stripTypeScriptTypes`. Its output runs on Node 20 without flags or a bundler.

Version 1 captures and ZIPs with stored entries open on any Node 20. A ZIP with deflated entries needs Node 20.12 or later, the first Node 20 release with `DecompressionStream('deflate-raw')`.
