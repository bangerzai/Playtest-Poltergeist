# Requirements Document

## Introduction

Playtest Poltergeist promises "same ghost, same moment, one change". For its two built-in levels that is literal, because the level is re-simulated from the recorded inputs with one edit applied. For a game recorded with the drop-in recorder (`tools/poltergeist-recorder/`) it is not: comparing two builds needs two recordings, and two plays are never the same play.

Every capture already stores the keys and pointer events the player made, with their times. This feature adds one command that plays those inputs into another build of the game in headless Chrome, records that build with the same recorder, and says how closely the replay followed the original, with the numbers that decided it. During the jam this was done by hand for TideWire.

A replay is a separate, scripted run of the same inputs. It reproduces a play only in a game that behaves the same way given the same inputs. The command reports drift with numbers and never presents a drifted replay as the same play (`.kiro/steering/replay-evidence.md`).

The brief is `evidence/kiro-features-20261204/replay-into-build/prompt.md`. Requirements 1 to 6 follow its build items in order. Requirements 7 to 10 cover its tests, verification, ground rules and the steering rules.

## Glossary

- **Capture**: a `poltergeist-capture` document, version 1 (JSON with JPEG frames) or version 2 (ZIP with `capture.json` and a video), as defined in `src/capture/format.ts`.
- **Original**: the Capture whose inputs are replayed.
- **Replay_Capture**: the Capture recorded from the other build while the Replay_Command plays the Original's inputs.
- **Input**: one entry of a Capture's `inputs` list: `keydown` or `keyup` with `key`, or `pointerdown`, `pointermove` or `pointerup` with `x` and `y` from 0 to 1 across the canvas, each with time `t` in milliseconds from the start of recording.
- **Mark**: a named moment in a Capture (`{ t, label }`). A **Mark_Ref** is a label plus its occurrence number (1 for the first mark with that label, 2 for the second).
- **Tracked_Thing**: a named track in a Capture's `tracks` list, reported in `world` or `screen` space.
- **Capture_Length**: the latest time of any frame, Input or Mark in a Capture (`captureLength` in `src/capture/timeline.ts`).
- **Replay_Plan**: the pure module `tools/poltergeist-recorder/replay-plan.mjs` with its declarations `replay-plan.d.mts`.
- **Plan**: the ordered list of Actions that the Replay_Plan returns for a Capture.
- **Action**: one entry of a Plan: key down or key up by `key`, or pointer down, move or up at `x` and `y` from 0 to 1 across the canvas, with time `t` in milliseconds from the start of recording.
- **Release_Action**: an Action that the Replay_Plan adds to release a key or pointer button still held after the last Input.
- **Replay_Compare**: the pure module `tools/poltergeist-recorder/replay-compare.mjs` with its declarations `replay-compare.d.mts`.
- **Comparison**: the result Replay_Compare returns for an Original and a Replay_Capture.
- **Verdict**: the overall line of a Comparison: exactly one of "followed closely", "followed with drift" or "did not follow".
- **View_Share**: a position difference measured as a share of the view: the larger of the horizontal difference divided by the view width and the vertical difference divided by the view height. The view is the Original's recorded camera for a world track and the whole canvas for a screen track.
- **Replay_Command**: `tools/poltergeist-recorder/replay.mjs`, run with Node.
- **Capture_Reader**: the app's own capture reader, `readCaptureFile` in `src/capture/readFile.ts` with `parseCapture` in `src/capture/format.ts`.
- **Page_Recorder**: a recorder object, as returned by `createRecorder`, that a game page assigns to `window.poltergeist`.
- **Injected_Recorder**: a recorder that the Replay_Command creates on the page's canvas from `poltergeist-recorder.js` when run with `--inject`.
- **Demo_Pages**: `public/recorder-demo/index.html` and `public/recorder-demo/webgl.html`.
- **Demo_Run**: the six replays of step 4 of the brief and their evidence file `evidence/kiro-features-20261204/replay-into-build/demo-replays.md`.
- **Browser_Check**: `tests/browser/replay-check.mjs`.
- **Capture_Screen**: the app screen at `?mode=judge&replay=capture`.
- **Exact_Frame**: a Capture_Screen figure whose `data-frame` equals its `data-requested` and whose `data-exact` is `true`.
- **Change_Set**: every file this feature adds or changes in the working tree.
- **Implementer**: the agent carrying out the tasks of this spec.

## Requirements

### Requirement 1: The plan, as a pure module

**User Story:** As a tool developer, I want the inputs of a capture turned into an ordered list of browser actions by a pure function, so that I can test the replay order without a browser.

#### Acceptance Criteria

1. THE Replay_Plan SHALL export a function that takes a parsed Capture and an optional settle time in milliseconds and returns a Plan, the time of the last Input, and the end time of the replay.
2. THE Replay_Plan SHALL produce one Action for each key Input with a `key` and for each pointer Input with a position, carrying the Input's time, kind and `key` or `x` and `y`.
3. THE Replay_Plan SHALL order Actions by time, keeping the recorded order of Inputs that share a time.
4. THE Replay_Plan SHALL keep each pointer Input's `x` and `y` exactly as recorded.
5. IF a key is pressed and not released by the last Input, THEN THE Replay_Plan SHALL add one Release_Action key up for that key at the end time.
6. IF a pointer button is pressed and not released by the last Input, THEN THE Replay_Plan SHALL add one Release_Action pointer up at the last recorded pointer position at the end time.
7. THE Replay_Plan SHALL place Release_Actions after every other Action.
8. WHEN no settle time is given, THE Replay_Plan SHALL set the end time to the Capture_Length of the Capture.
9. WHEN a settle time is given, THE Replay_Plan SHALL set the end time to the time of the last Input plus the settle time.
10. IF the settle time is negative or not a finite number, THEN THE Replay_Plan SHALL throw a RangeError that names the settle time.
11. WHEN the Capture has an empty Input list, THE Replay_Plan SHALL return an empty Plan, a last Input time of 0 and an end time equal to the Capture_Length.
12. WHEN Inputs are recorded after the last frame, THE Replay_Plan SHALL include their Actions and SHALL set an end time no earlier than the latest of them.
13. IF a key Input has no `key`, or a pointer Input has no position and no earlier pointer position exists, THEN THE Replay_Plan SHALL leave the Input out of the Plan and list it as skipped with its index, time, kind and reason.

### Requirement 2: The comparison, as a pure module

**User Story:** As a level designer, I want a replay compared with its original mark by mark and position by position, so that I know how closely the replay followed before I compare two builds with it.

#### Acceptance Criteria

1. THE Replay_Compare SHALL export a function that takes the Original, the Replay_Capture and an optional `injected` flag and returns a Comparison.
2. THE Replay_Compare SHALL list each Mark of the Original by Mark_Ref with its time in the Original, the time of the same Mark_Ref in the Replay_Capture or null when the Replay_Capture lacks that Mark_Ref, and the milliseconds between the two times.
3. THE Replay_Compare SHALL list the Marks only the Original has and the Marks only the Replay_Capture has, each by Mark_Ref and time.
4. THE Replay_Compare SHALL list each Tracked_Thing whose name appears in both Captures with its space, its unit and, for each Mark_Ref that both Captures have, the difference of its reported rectangle position sampled at that Mark's time in each Capture.
5. THE Replay_Compare SHALL report a world Tracked_Thing's position difference as a distance in the Original's world unit and as a View_Share of the Original's camera at the Mark.
6. THE Replay_Compare SHALL report a screen Tracked_Thing's position difference as a View_Share of the canvas.
7. THE Replay_Compare SHALL report, for each Tracked_Thing, the largest difference and the Mark_Ref where the largest difference occurred.
8. IF a Tracked_Thing is reported at a shared Mark in one Capture and absent at that Mark in the other, THEN THE Replay_Compare SHALL record that the Tracked_Thing is present in only one Capture at that Mark_Ref.
9. IF no camera is reported at a shared Mark for a world Tracked_Thing, THEN THE Replay_Compare SHALL report the world-unit distance, report the View_Share as null and exclude that Tracked_Thing from the Verdict with the reason "no camera reported".
10. THE Replay_Compare SHALL exclude screen Tracked_Things from the Verdict and SHALL state that a build that moves the camera changes screen positions by design.
11. THE Replay_Compare SHALL pair each `keydown`, `keyup`, `pointerdown` and `pointerup` Input of the Original with the Input of the same kind and key in the same position of that kind and key's sequence in the Replay_Capture, and SHALL report the number paired out of the number in the Original, the Original Inputs with no partner, the extra Inputs in the Replay_Capture, the largest time difference and the largest pointer View_Share difference.
12. THE Replay_Compare SHALL report the counts of `pointermove` Inputs in both Captures without pairing them.
13. THE Replay_Compare SHALL decide a marks part as "followed closely" when every Mark of the Original has its Mark_Ref in the Replay_Capture, no Mark appears only in the Replay_Capture, and the largest Mark difference is at most 50 ms.
14. THE Replay_Compare SHALL decide the marks part as "followed with drift" when every Mark of the Original has its Mark_Ref in the Replay_Capture and the largest Mark difference is at most 250 ms, and the marks part is not "followed closely".
15. THE Replay_Compare SHALL decide the marks part as "did not follow" when a Mark of the Original is missing from the Replay_Capture or the largest Mark difference exceeds 250 ms.
16. THE Replay_Compare SHALL decide a positions part from the world Tracked_Things with a View_Share at every compared Mark: "followed closely" when the largest View_Share is at most 0.02, "followed with drift" when the largest View_Share is above 0.02 and at most 0.10, and "did not follow" when the largest View_Share exceeds 0.10 or a judged Tracked_Thing is present in only one Capture at a shared Mark.
17. THE Replay_Compare SHALL decide an inputs part: "followed closely" when every paired Original Input has a partner, the largest time difference is at most 25 ms and the largest pointer View_Share difference is at most 0.01; "followed with drift" when every Original Input has a partner, the largest time difference is at most 100 ms and the largest pointer View_Share difference is at most 0.05; and "did not follow" otherwise.
18. THE Replay_Compare SHALL set the Verdict to the worst Verdict of the parts it decided, in the order "followed closely", "followed with drift", "did not follow".
19. THE Replay_Compare SHALL give one overall line that starts with the Verdict and states, for each decided part, the count compared out of the count in the Original, the largest difference with its unit, the Mark_Ref where a largest position difference occurred, and the threshold the difference was judged against.
20. THE Replay_Compare SHALL export the thresholds of criteria 13 to 17 as one constant and include them in the Comparison.
21. WHERE the `injected` flag is set, THE Replay_Compare SHALL leave Marks and Tracked_Things out of the Verdict, list the Original's Marks as not reported by the Injected_Recorder, decide the Verdict from the inputs part only, and state that the Replay_Capture's recorder was injected and reports no marks or tracked things of its own.
22. WHEN the Verdict is decided from the inputs part only, THE Replay_Compare SHALL state that only Inputs were compared and that the Comparison shows the Inputs arrived, not that the game did the same thing.
23. THE Replay_Compare SHALL export a function that formats a Comparison as a short plain-text table for a person, listing each Mark, each Tracked_Thing and the Input counts with denominators.

### Requirement 3: Reading captures without a second reader

**User Story:** As a maintainer, I want the command to read captures with the app's own reader, so that a format change cannot leave the command reading files differently from the Capture_Screen.

#### Acceptance Criteria

1. THE Replay_Command SHALL read version 1 and version 2 Captures by calling the Capture_Reader from `src/capture/`.
2. THE Change_Set SHALL contain no hand-written copy of the Capture_Reader's parsing or ZIP reading code.
3. THE design document SHALL state whether Node imports the TypeScript Capture_Reader directly or imports a generated copy, and why.
4. IF the Capture_Reader rejects a file, THEN THE Replay_Command SHALL stop with the Capture_Reader's message and the file path.

### Requirement 4: The command

**User Story:** As a game developer, I want one command that plays a capture's inputs into another build and records it, so that I can compare two builds on the same inputs without playing twice.

#### Acceptance Criteria

1. THE Replay_Command SHALL accept `--capture <file>`, `--url <page of the other build>`, `--out <file>` and the optional `--build <label>`, `--inject`, `--canvas <selector>` and `--settle <ms>`.
2. IF `--capture`, `--url` or `--out` is missing, an unknown option is given, or `--settle` is not a non-negative number, THEN THE Replay_Command SHALL print the usage and the problem and exit with code 2.
3. WHEN started, THE Replay_Command SHALL open the page in headless Chrome, using `CHROME_PATH` when set and the usual Chrome path otherwise, with a viewport whose aspect ratio equals the Original's canvas aspect ratio.
4. WHILE `--inject` is not given, THE Replay_Command SHALL wait up to 30 seconds for the page to expose a Page_Recorder as `window.poltergeist`.
5. IF no Page_Recorder appears within 30 seconds, THEN THE Replay_Command SHALL stop with a message naming the `window.poltergeist` convention and the `--inject` option, and exit with code 1.
6. WHERE `--inject` is given, THE Replay_Command SHALL load `tools/poltergeist-recorder/poltergeist-recorder.js` into the page and create an Injected_Recorder on the canvas chosen by `--canvas`, with the `--build` label as its build.
7. IF `--inject` is given and the page already exposes `window.poltergeist`, THEN THE Replay_Command SHALL stop with a message saying the page has its own recorder, and exit with code 1.
8. THE Replay_Command SHALL use the element matched by `--canvas`, defaulting to the first `canvas` element, to map pointer positions and to check the canvas shape.
9. IF the canvas aspect ratio differs from the Original's by more than 1%, THEN THE Replay_Command SHALL stop with both sizes and exit with code 1.
10. IF the `--out` extension does not match the recorder's format (`.json` for version 1 frames, `.zip` for version 2 video), THEN THE Replay_Command SHALL stop with the expected extension and exit with code 2.
11. WHEN the recorder is ready, THE Replay_Command SHALL start the recorder and perform each Action of the Plan with real browser keyboard and mouse input at the Action's time measured from the moment recording started in the page.
12. THE Replay_Command SHALL map each pointer Action's `x` and `y` to page coordinates across the canvas element's on-screen rectangle.
13. THE Replay_Command SHALL wait the settle time after the last Input before performing Release_Actions, using `--settle` when given and the Original's remaining length (Capture_Length minus the time of the last Input) otherwise.
14. WHEN the Release_Actions are done, THE Replay_Command SHALL stop the recorder, save the page's capture file through the recorder's `save()`, and write that file to `--out`.
15. IF the recorder reports an error, the page fails to load, or no capture file arrives within 120 seconds, THEN THE Replay_Command SHALL stop with the reason and exit with code 1.
16. WHEN the Replay_Capture is written, THE Replay_Command SHALL read the Replay_Capture with the Capture_Reader and compare the Replay_Capture with the Original using Replay_Compare.
17. THE Replay_Command SHALL print the Comparison as one JSON line on standard output, followed by the table from Replay_Compare.
18. THE Replay_Command SHALL report in the JSON line how late each Action was delivered relative to its planned time, as the largest and median lateness in milliseconds.
19. THE Replay_Command SHALL exit with code 0 after printing a Comparison, whatever the Verdict.
20. IF the Replay_Command fails to run, THEN THE Replay_Command SHALL print one JSON line with `ok: false` and the reason on standard output and exit with a non-zero code.
21. WHERE `--inject` is given, THE Replay_Command SHALL state in the JSON line and the table that the Injected_Recorder reports no marks or tracked things of its own.
22. WHEN the Replay_Command exits, THE Replay_Command SHALL have closed the browser it launched and removed its temporary download folder.

### Requirement 5: The `window.poltergeist` convention on the demo pages

**User Story:** As a game developer, I want one documented place where a page exposes its recorder, so that the command can drive any game that follows it.

#### Acceptance Criteria

1. THE Demo_Pages SHALL each assign the recorder they create to `window.poltergeist`.
2. THE Demo_Pages SHALL keep `window.ledgeHop.recorder` referring to the same recorder.
3. THE Change_Set SHALL change each Demo_Page by at most one line and SHALL leave `public/recorder-demo/ledge-hop.js` unchanged.
4. THE `public/recorder-demo/index.html` page SHALL stay under 200 lines.

### Requirement 6: Demo replays and their evidence

**User Story:** As a judge, I want the command tried on the bundled demo with the results written down, so that I can see how closely a replay follows in practice.

#### Acceptance Criteria

1. THE Demo_Run SHALL serve `public/` on a free local port.
2. THE Demo_Run SHALL replay `public/captures/webgl-a.poltergeist.zip` into `recorder-demo/webgl.html?build=b` three times and `public/captures/webgl-b.poltergeist.zip` into `recorder-demo/webgl.html?build=a` three times.
3. THE Demo_Run SHALL write the six JSON comparison lines and a summary of five lines to `evidence/kiro-features-20261204/replay-into-build/demo-replays.md`.
4. THE summary SHALL state the measured mark differences, the measured player position difference at `takeoff`, and how many of the six replays have a `landed` mark, each with a denominator.
5. THE evidence file SHALL label the originals as scripted fixtures recorded by `record-sample.mjs --webgl` in headless Chrome and the replays as scripted replays, with no human play.
6. THE evidence file SHALL report the measured numbers whatever they are, including drift.
7. THE Demo_Run SHALL write Replay_Captures only inside `evidence/kiro-features-20261204/replay-into-build/` or a temporary folder.

### Requirement 7: A browser check

**User Story:** As a maintainer, I want an automated browser check that a replay opens as a pair in the Capture_Screen, so that the end-to-end path stays working.

#### Acceptance Criteria

1. THE Browser_Check SHALL read the served build address from `POLTERGEIST_URL`, defaulting to `http://127.0.0.1:4173/`.
2. THE Browser_Check SHALL replay `public/captures/webgl-a.poltergeist.zip` into `recorder-demo/webgl.html?build=b` on the served build with the Replay_Command.
3. WHEN the replay is written, THE Browser_Check SHALL open the Original as build A and the Replay_Capture as build B in the Capture_Screen.
4. WHEN the designer control for the `takeoff` Mark is selected, THE Browser_Check SHALL assert that both figures show an Exact_Frame at the frame of each Capture's `takeoff` Mark.
5. THE Browser_Check SHALL take only ordinary viewport screenshots in a window at least 1,800 pixels tall, without `fullPage: true`.
6. THE Browser_Check SHALL print one JSON line with the Verdict, the frames reached in both figures and any failures.
7. IF any assertion fails, THEN THE Browser_Check SHALL list the failure in the JSON line and exit with code 1.

### Requirement 8: Tell people

**User Story:** As a game developer, I want the replay command documented beside the recorder, so that I can use it on my own game and know its limit.

#### Acceptance Criteria

1. THE `tools/poltergeist-recorder/README.md` file SHALL gain a section "Replay a recording into another build" that shows the command with its options.
2. THE README section SHALL document the `window.poltergeist` convention.
3. THE README section SHALL document `--inject` and that an Injected_Recorder reports no marks or tracked things of its own.
4. THE README section SHALL explain the Verdicts, the parts that decide them and their thresholds.
5. THE README section SHALL state that a replay reproduces a play only in a game that behaves the same way given the same inputs.
6. THE root `README.md` SHALL gain one sentence about the Replay_Command in its paragraph about the recorder.

### Requirement 9: Tests and verification

**User Story:** As a maintainer, I want the pure modules covered by unit and property tests and the whole feature verified, so that I can trust the numbers it reports.

#### Acceptance Criteria

1. THE Change_Set SHALL include Vitest tests under `tests/replay/` for the Replay_Plan covering ordering, release of keys still held at the end, kept pointer positions, an empty Input list and Inputs after the last frame.
2. THE Change_Set SHALL include Vitest tests under `tests/replay/` for the Replay_Compare on built Captures, including a Mark that never happens in the Replay_Capture.
3. THE Replay_Plan tests SHALL include a fast-check property that, for any Capture, the Plan is in time order and every key pressed is released.
4. THE Replay_Compare tests SHALL include a fast-check property that, for any Capture, comparing the Capture with itself gives zero difference everywhere and the Verdict "followed closely".
5. THE Change_Set SHALL name its test files so that they do not match `tests/replay/*.property.test.ts`.
6. WHEN the tasks are complete, THE Implementer SHALL have run `npx tsc --noEmit`, `npx vitest --run`, the Demo_Run, the Browser_Check against a build the Implementer served, and `npm run build`, in that order, and fixed what failed.
7. THE Change_Set SHALL leave every existing test file unchanged, and every existing test SHALL pass.

### Requirement 10: Ground rules and honest reporting

**User Story:** As a maintainer merging three parallel branches, I want this change confined to new files and named sections, and its reports honest, so that it merges cleanly and never overstates a replay.

#### Acceptance Criteria

1. THE Change_Set SHALL consist of new files plus edits to the section "Replay a recording into another build" of `tools/poltergeist-recorder/README.md`, the recorder paragraph of `README.md`, and at most one line in each Demo_Page.
2. THE Change_Set SHALL leave `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, `src/ui/ghostVoiceLines.ts`, `public/captures/`, `src/capture/captureDesk.ts` and every file under `evidence/` outside `evidence/kiro-features-20261204/replay-into-build/` unchanged.
3. THE Implementer SHALL perform no commit, push, branch switch, stash or git configuration change.
4. THE Implementer SHALL install or upgrade no dependency.
5. THE Implementer SHALL stop only processes the Implementer started, each by its own process id.
6. WHEN a Replay_Capture's Verdict is "followed with drift" or "did not follow", THE Replay_Command, the Browser_Check and the evidence file SHALL state the Verdict with the numbers that decided it.
7. THE Replay_Command table SHALL state that the Replay_Capture is a separate scripted run of the Original's inputs and not the original play.
8. THE Replay_Command JSON line SHALL label the Original as a recorded capture whose player is not recorded in the file, and the Replay_Capture as a scripted replay in headless Chrome.
9. THE Replay_Command JSON line SHALL tie each reported difference to the Original's file and build, the replayed page and build label, the replay's start time, and the Mark_Ref or Input time where it occurred.
