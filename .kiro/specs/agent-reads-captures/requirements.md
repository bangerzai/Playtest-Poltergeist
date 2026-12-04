# Requirements Document

## Introduction

Playtest Poltergeist ships a small MCP server, packaged as a Kiro Power in `tools/playtest-poltergeist/`, that lets an agent review a recorded playtest. Today the Power reads only TideWire's `gestures.json` touch journal and the screenshots beside it.

This feature teaches the Power to read the app's own recording format, written by the drop-in recorder in `tools/poltergeist-recorder/`: a `.poltergeist.json` (version 1, JPEG frames) or a `.poltergeist.zip` (version 2, `capture.json` plus video). A capture can carry what the game reported (camera, world unit and named tracked things). The app's `src/capture/reported.ts` works out from those reports whether each thing was fully drawn, partly drawn, fully covered or outside the view at a given moment. With this feature, Kiro or any MCP client can answer a question such as "at takeoff, was the landing on screen in each build?" from the files of any game recorded with the Poltergeist recorder.

The Power must reuse the app's parsing, timeline, pairing and verdict code exactly, through generated JavaScript copies, so that the tools and the capture screen use the same words. The Power must stay self-contained and run on Node 20 with no flags, bundler or TypeScript at run time.

Reference fact from the shipped samples in `public/captures/`: at the mark `takeoff`, build a's `landing` is "outside the view, 30 px below the screen" and build b's `landing` is "fully drawn". This holds for the version 1 pair (`demo-a`, `demo-b`) and the version 2 pair (`webgl-a`, `webgl-b`).

## Glossary

- **Power**: The self-contained directory `tools/playtest-poltergeist/`, installed by copying it into a game repository. It contains the Server, the Capture_Logic, the Generated_Lib, the skill, the manifests and the Protocol_Check.
- **Server**: `tools/playtest-poltergeist/server.mjs`, the stdio MCP server that registers the Power's tools.
- **Lib_Builder**: `tools/playtest-poltergeist/build-lib.mjs`, the script that writes the Generated_Lib from the app's TypeScript sources.
- **Generated_Lib**: The five files `tools/playtest-poltergeist/lib/format.js`, `readFile.js`, `timeline.js`, `pair.js` and `reported.js`, generated from the matching `src/capture/*.ts`.
- **Source_Modules**: The five app files `src/capture/format.ts`, `readFile.ts`, `timeline.ts`, `pair.ts` and `reported.ts`.
- **Capture_Logic**: `tools/playtest-poltergeist/captures.mjs`, the module whose functions take already-parsed Captures and return plain objects.
- **Capture**: A parsed recording returned by `readCaptureFile` in the Generated_Lib, either version 1 (frames with JPEG data URLs) or version 2 (frame times plus a video Blob).
- **Capture_File**: A file at a workspace-relative path that the Server is asked to read as a Capture.
- **Mark**: A labelled moment the game recorded, such as `takeoff`. The Occurrence of a Mark counts Marks with the same label from 1.
- **Occurrence**: The 1-based count of a Mark among Marks with the same label, as computed by `occurrence` in `timeline.ts`.
- **Moment**: A single time in a Capture, chosen by a Mark label with an Occurrence or by a time in milliseconds.
- **Tracked_Thing**: A named track in a Capture, in world or screen space, with timed rectangle samples and an optional covered share.
- **State_Word**: The `state` value returned by `verdictAt` in `reported.ts`: "fully drawn", "partly drawn", "fully covered", "inside the view", "partly inside the view", "outside the view", "unknown" or "absent".
- **Report_Sentence**: The sentence the capture screen shows for one Tracked_Thing at a Moment, of the form `<name>: <state>, <text>[, <timing>]`, for example "landing: outside the view, 30 px below the screen, not fully drawn again in this capture".
- **Timing_Text**: The part of a Report_Sentence that says when a Tracked_Thing next becomes fully drawn (or fully inside the view, where cover was not reported), for example "fully drawn 0.9 s later" or "not fully drawn again in this capture".
- **Match_Sentence**: The `sentence` returned by `matchMoment` in `pair.ts`, for example "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."
- **Basis**: The exact string "From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed."
- **Workspace_Root**: The game workspace directory the Server resolves at run time, the same root the existing journal tools use.
- **Capture_Screen**: The app's capture replay view at `?mode=judge&replay=capture`.
- **Protocol_Check**: `tools/playtest-poltergeist/test.mjs`, the script that starts the Server and talks to it as an MCP client.
- **Reviewer_Agent**: The Kiro agent defined in `.kiro/agents/playtest-reviewer.json`.
- **Skill**: `tools/playtest-poltergeist/skills/review-playtest/SKILL.md`.
- **Unit_Tests**: The Vitest tests added under `tests/replay/` by this feature.
- **Protected_Paths**: `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, the root `package.json`, `package-lock.json`, `.kiro/hooks/`, `.kiro/steering/`, `src/ui/ghostVoiceLines.ts`, `public/captures/` and everything under `evidence/` except `evidence/kiro-features-20261204/agent-reads-captures/`.
- **Concurrent_Paths**: Paths changed on other branches at the same time: `src/capture/captureDesk.ts`, its CSS, `src/capture/manyRuns.ts`, `tests/replay/*.property.test.ts` and `.kiro/hooks/`.

## Requirements

### Requirement 1: Generate the Power's library from the app's sources

**User Story:** As a maintainer of Playtest Poltergeist, I want the Power to run the app's own parsing and verdict code, so that the words an agent reports cannot drift from the words the Capture_Screen shows.

#### Acceptance Criteria

1. WHEN the Lib_Builder runs, THE Lib_Builder SHALL write `lib/format.js`, `lib/readFile.js`, `lib/timeline.js`, `lib/pair.js` and `lib/reported.js` inside `tools/playtest-poltergeist/`, each from the Source_Module with the same base name.
2. WHEN the Lib_Builder writes a Generated_Lib file, THE Lib_Builder SHALL remove all TypeScript type syntax from the Source_Module text.
3. WHEN the Lib_Builder writes a Generated_Lib file, THE Lib_Builder SHALL give every relative import and export specifier a `.js` extension.
4. WHEN the Lib_Builder writes a Generated_Lib file, THE Lib_Builder SHALL make the first line a comment stating that the file is generated, naming the Source_Module path, and giving the command `node tools/playtest-poltergeist/build-lib.mjs` to regenerate the file.
5. THE Lib_Builder SHALL strip types with the installed `typescript` package's transpile function when that function exists, and otherwise with Node's built-in `module.stripTypeScriptTypes`.
6. THE Generated_Lib SHALL be present in the working tree as the output of the Lib_Builder run against the current Source_Modules.
7. THE Generated_Lib SHALL load and run under Node 20 or later with no command-line flags, no bundler and no TypeScript at run time.
8. FOR ALL Source_Module texts, THE Lib_Builder output SHALL be identical across repeated runs on the same input (deterministic generation).
9. IF a Source_Module cannot run under plain Node as written, THEN THE Source_Module SHALL receive the smallest change that lets the same code run both in the browser app and under plain Node.

### Requirement 2: Detect a stale generated library

**User Story:** As a maintainer, I want the test suite to fail when the Generated_Lib no longer matches the Source_Modules, so that a change to the app's wording reaches the Power.

#### Acceptance Criteria

1. WHEN the Unit_Tests run, THE stale-lib test SHALL regenerate every Generated_Lib file in memory with the Lib_Builder's generation function and compare each result with the file on disk.
2. IF a Generated_Lib file on disk differs from its in-memory regeneration or is missing, THEN THE stale-lib test SHALL fail with a message naming the stale file and the command `node tools/playtest-poltergeist/build-lib.mjs`.
3. WHEN the stale-lib test regenerates the Generated_Lib, THE stale-lib test SHALL leave the files on disk unchanged.

### Requirement 3: Read Capture_Files safely from the workspace

**User Story:** As a level designer, I want the tools to open a capture by its workspace path and refuse anything else in plain words, so that a review only reads my game's files and tells me what went wrong.

#### Acceptance Criteria

1. WHEN a capture tool receives a Capture_File path, THE Server SHALL resolve the path against the Workspace_Root with the same confinement rules the journal tools apply to journal paths: relative paths only, lexical and real paths inside the Workspace_Root, and regular files only.
2. WHEN a Capture_File passes confinement, THE Server SHALL read the file through `readCaptureFile` in the Generated_Lib, using a file-backed Blob from `fs.openAsBlob`.
3. IF a Capture_File path is absolute or resolves outside the Workspace_Root, THEN THE Server SHALL return an error result whose text is a plain sentence asking for a path inside the game workspace.
4. IF no file exists at a Capture_File path, THEN THE Server SHALL return an error result whose text is a plain sentence naming the workspace-relative path that was not found.
5. IF `readCaptureFile` refuses a Capture_File, THEN THE Server SHALL return an error result whose text is the refusal message from the Generated_Lib, unchanged.
6. IF a requested Mark label does not occur in a Capture, THEN THE Server SHALL return an error result whose text is a plain sentence naming the missing label and listing every Mark label with its Occurrence count that the Capture does have.
7. IF a requested Occurrence exceeds the number of Marks with that label, THEN THE Server SHALL return an error result whose text is a plain sentence stating how many Marks with that label the Capture has.
8. IF a request supplies both a Mark label and a time, or neither, THEN THE Server SHALL return an error result whose text is a plain sentence asking for exactly one of the two.
9. IF a requested time lies outside the span from 0 to the Capture's length, THEN THE Server SHALL return an error result whose text is a plain sentence stating the Capture's length in seconds.

### Requirement 4: Describe a capture

**User Story:** As a level designer, I want an agent to summarise a capture, so that I know which builds, marks and tracked things I can ask about.

#### Acceptance Criteria

1. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return the Capture's game, build, format version, start time and length in seconds.
2. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return the picture size, the frame count and the frame rate.
3. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return the input count for each input kind together with the total input count.
4. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return every Mark with its label, its time and its Occurrence.
5. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return every Tracked_Thing with its name, its space (world or screen), its sample count and whether any sample reported cover.
6. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return whether a camera was reported and the world unit that verdicts use.
7. WHEN `describe_capture` is called with a Capture_File, THE Server SHALL return the one-line summary that `describeCapture` in the Generated_Lib produces.
8. WHEN `describe_capture` is called with a Capture that has no Tracked_Things, THE Server SHALL return an empty list of Tracked_Things and the same summary fields.

### Requirement 5: Report one moment of a capture

**User Story:** As a level designer, I want to ask what the game reported at one moment, so that I can see whether a thing was drawn when the player acted.

#### Acceptance Criteria

1. WHEN `capture_moment` is called with a Mark label, THE Server SHALL select the time of that label's Occurrence, with Occurrence 1 when none is given.
2. WHEN `capture_moment` is called with a time in milliseconds, THE Server SHALL select that time.
3. WHEN `capture_moment` selects a Moment, THE Server SHALL return the selected time and the 1-based frame number on screen at that time, as given by `frameIndexAt` in the Generated_Lib, together with the frame count.
4. WHEN `capture_moment` selects a Moment, THE Server SHALL return every input whose time lies within 500 ms before or after the selected time, inclusive.
5. WHILE a Capture reports a camera, THE Server SHALL include in a `capture_moment` result the camera rectangle in effect at the selected time.
6. WHEN `capture_moment` selects a Moment, THE Server SHALL return for every Tracked_Thing its State_Word, its Report_Sentence and its Timing_Text, each produced by functions in `lib/reported.js`.
7. WHILE a Tracked_Thing's State_Word is neither "fully drawn" nor "inside the view", THE Server SHALL include in the Tracked_Thing's entry the milliseconds until the Tracked_Thing next becomes fully drawn (or fully inside the view where cover was not reported), or null when that does not happen in the Capture.
8. WHEN `capture_moment` is called on build a's sample at Mark `takeoff`, THE Server SHALL return State_Word "outside the view" for `landing` and a Report_Sentence containing "30 px below the screen".
9. WHEN `capture_moment` is called on build b's sample at Mark `takeoff`, THE Server SHALL return State_Word "fully drawn" for `landing`.
10. WHERE a Tracked_Thing reported no cover at the selected time, THE Server SHALL return the State_Word and Report_Sentence that `verdictAt` gives for unknown cover ("inside the view" or "partly inside the view" with "cover not reported").
11. WHERE a Tracked_Thing is in screen space, THE Server SHALL compute its State_Word against the whole screen without requiring a reported camera.
12. FOR ALL Captures and selected times, THE State_Word and Report_Sentence in a `capture_moment` entry SHALL equal the output of the Generated_Lib's verdict and sentence functions for the same Capture, Tracked_Thing and time (model-based consistency).

### Requirement 6: Compare the same moment in two builds

**User Story:** As a level designer, I want an agent to put two builds side by side at the same mark, so that I can see whether a level change put the thing on screen.

#### Acceptance Criteria

1. WHEN `compare_captures` is called with captures a and b and a Mark label, THE Server SHALL select the time of that label's Occurrence in capture a and match capture b's time with `matchMoment` in the Generated_Lib.
2. WHEN `compare_captures` matches a Moment, THE Server SHALL return the Match_Sentence produced by `matchMoment`, unchanged.
3. WHEN `compare_captures` matches a Moment, THE Server SHALL return for every Tracked_Thing name in either Capture, in the order of `trackNames`, build a's and build b's State_Word and Report_Sentence side by side.
4. IF a Tracked_Thing name appears in only one Capture, THEN THE Server SHALL give "not reported" as the State_Word for the Capture that lacks it.
5. IF the two Captures' picture shapes differ by more than the tolerance `sameShape` allows, THEN THE Server SHALL return an error result whose text is the `shapeMismatch` message from the Generated_Lib.
6. WHEN `compare_captures` is called on the `demo-a` and `demo-b` samples at Mark `takeoff`, THE Server SHALL return `landing` as "outside the view" for build a and "fully drawn" for build b.
7. WHEN `compare_captures` is called on the `webgl-a` and `webgl-b` samples at Mark `takeoff`, THE Server SHALL return the Match_Sentence "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."

### Requirement 7: Read the picture on screen at a moment

**User Story:** As a level designer, I want an agent to open the frame on screen at a moment, so that the agent's description of the screen rests on the recorded picture.

#### Acceptance Criteria

1. WHEN `read_capture_frame` is called on a version 1 Capture, THE Server SHALL return the JPEG on screen at the selected Moment as an MCP image with MIME type `image/jpeg`, together with text giving the 1-based frame number, the frame count and the time.
2. FOR ALL version 1 Captures and selected Moments, THE image bytes returned by `read_capture_frame` SHALL equal the base64-decoded payload of the frame chosen by `frameIndexAt` (round trip).
3. WHEN `read_capture_frame` is called on a version 2 Capture, THE Server SHALL return text stating that the picture is inside the capture's video, giving the 1-based frame number, the frame count and the time, and naming the Capture_Screen at `?mode=judge&replay=capture` as the place that shows the picture.
4. THE Server SHALL answer `read_capture_frame` from data already in the Capture, with no child process.

### Requirement 8: State the basis and keep to the evidence

**User Story:** As a level designer, I want every answer about drawing to say what it rests on, so that nobody mistakes a drawing report for a statement about what the player noticed.

#### Acceptance Criteria

1. WHEN `describe_capture`, `capture_moment` or `compare_captures` returns a result, THE Server SHALL include a `basis` field whose value is exactly the Basis string.
2. WHEN `read_capture_frame` returns a result, THE Server SHALL include the Basis string in the result's text.
3. THE Server SHALL describe Captures in terms of what was drawn, reported or input, and SHALL attribute attention or intent to a player only by quoting the player's own recorded statement.
4. WHEN a capture tool reports a count, THE Server SHALL report the denominator with the count (for example inputs of a kind out of all inputs, frame number out of frame count).

### Requirement 9: Keep the existing journal tools and the shared annotations

**User Story:** As a designer who already reviews TideWire journals, I want the existing tools to behave as before, so that my journal reviews keep working.

#### Acceptance Criteria

1. THE Server SHALL keep registering `review_touch_run`, `read_playtest_frame` and `compare_touch_runs` with their current inputs, outputs and messages.
2. THE Server SHALL register `describe_capture`, `capture_moment`, `compare_captures` and `read_capture_frame` with the annotations `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true` and `openWorldHint: false`.
3. THE Server SHALL advertise exactly seven tools: the three journal tools and the four capture tools.
4. THE Server SHALL report version 1.1.0 in its MCP server information.

### Requirement 10: Tell the reviewer and the designer about captures

**User Story:** As a level designer using Kiro, I want the reviewer agent, the skill and the READMEs to explain the capture tools, so that I can ask about any recorded game without reading the code.

#### Acceptance Criteria

1. THE Reviewer_Agent definition SHALL list the four capture tools in its tool allow-list alongside the existing entries.
2. THE Reviewer_Agent prompt SHALL tell the agent to use the capture tools when the designer supplies a `.poltergeist.json` or `.poltergeist.zip` path.
3. THE Reviewer_Agent prompt SHALL tell the agent to report State_Words exactly as returned, to give the distance from the Report_Sentence, to set both builds side by side for a comparison, and to make no claim about what a player noticed.
4. THE Reviewer_Agent prompt SHALL keep every instruction it currently gives about journals.
5. THE Skill SHALL include a section on reviewing captures, written in the same voice as the existing sections, and its description line SHALL mention captures.
6. THE Power's `plugin.json` and `package.json` SHALL state version 1.1.0, describe reading captures from any game recorded with the Poltergeist recorder, and include keywords for captures.
7. THE Power's `README.md` SHALL document the four capture tools and give one example question a designer could ask.
8. THE recorder's `tools/poltergeist-recorder/README.md` SHALL contain one sentence pointing to the Power for agent review of captures.

### Requirement 11: Check the tools over the MCP protocol

**User Story:** As a maintainer, I want one script that drives the Server as a real MCP client, so that I know the installed Power answers correctly.

#### Acceptance Criteria

1. WHEN the Protocol_Check runs, THE Protocol_Check SHALL assert that the advertised tool list is exactly the seven tool names.
2. WHEN the Protocol_Check runs, THE Protocol_Check SHALL call `describe_capture` on a version 1 sample and a version 2 sample and assert the version, the marks and the tracked names.
3. WHEN the Protocol_Check runs, THE Protocol_Check SHALL call `capture_moment` at Mark `takeoff` on build a and build b, asserting `landing` is "outside the view" with a Report_Sentence containing "30 px below the screen" for build a and "fully drawn" for build b.
4. WHEN the Protocol_Check runs, THE Protocol_Check SHALL call `compare_captures` on a sample pair and assert both `landing` states and the Match_Sentence.
5. WHEN the Protocol_Check runs, THE Protocol_Check SHALL call `read_capture_frame` on a version 1 sample, asserting an `image/jpeg` image whose bytes equal the stored frame, and on a version 2 sample, asserting text that names the Capture_Screen.
6. WHEN the Protocol_Check runs, THE Protocol_Check SHALL assert an error result for a missing file, a path outside the workspace, a file that is not a capture and a Mark the capture does not have.
7. WHEN the Protocol_Check runs, THE Protocol_Check SHALL keep every existing journal assertion and print a JSON summary of the journal and capture results.
8. WHEN `node tools/playtest-poltergeist/test.mjs` runs on the finished branch, THE Protocol_Check SHALL exit with code 0.

### Requirement 12: Unit-test the capture logic

**User Story:** As a maintainer, I want unit tests for the Capture_Logic without the MCP layer, so that failures point at the logic rather than the transport.

#### Acceptance Criteria

1. THE Unit_Tests SHALL include the stale-lib test of Requirement 2.
2. THE Unit_Tests SHALL cover, through the Capture_Logic functions, the ground of the Protocol_Check: describing a version 1 and a version 2 sample, the `takeoff` moment in build a and build b, the comparison of a sample pair, the frame result for both versions, and each refusal of Requirement 3.
3. THE Unit_Tests SHALL cover a Capture with no Tracked_Things.
4. THE Unit_Tests SHALL cover a Tracked_Thing with unknown cover.
5. THE Unit_Tests SHALL cover a Tracked_Thing in screen space.
6. THE Unit_Tests SHALL live under `tests/replay/` with names that do not match `*.property.test.ts`.

### Requirement 13: Respect the ground rules of the branch

**User Story:** As the owner of the repository, I want this change to merge cleanly with the work on other branches and leave protected files alone, so that the submission stays intact.

#### Acceptance Criteria

1. THE change SHALL leave every Protected_Path unmodified.
2. THE change SHALL leave every Concurrent_Path unmodified.
3. THE change SHALL keep edits to existing files limited to the lines needed for this feature.
4. THE change SHALL leave every existing test file unchanged, and every existing test SHALL pass.
5. THE change SHALL add no dependency and upgrade no dependency, in the root project or in the Power.
6. THE change SHALL perform no git commit, push, branch switch, stash or git configuration change.
7. WHEN the change is complete, THE commands `npx tsc --noEmit`, `npx vitest --run`, `node tools/playtest-poltergeist/test.mjs` and `npm run build` SHALL each exit with code 0.
8. THE capture tools, Reviewer_Agent prompt, Skill and READMEs SHALL follow `.kiro/steering/replay-evidence.md`: describe what was on screen, attribute attention or intent only to the player who stated it, and report observed counts with denominators.
