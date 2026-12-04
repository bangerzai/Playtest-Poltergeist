# Requirements Document

## Introduction

The capture screen (`src/capture/`, route `?mode=judge&replay=capture`) opens one recording from the drop-in recorder, or two builds side by side. A level designer usually has several recordings of the same level, for example six players, or three plays on each of two builds. This feature adds a view across recordings: the designer opens a set of 2 to 24 recordings, picks one named moment (a mark label and which occurrence of it), and sees the picture from every recording at that moment beside one table that counts, per tracked name and per build, how often each drawing state occurred, always with its denominator. An example answer: "at takeoff, the landing was outside the view in 3 of 3 recordings of build a, and fully drawn in 3 of 3 of build b".

The counting lives in a pure module, `src/capture/manyRuns.ts`. All state wording comes from `src/capture/reported.ts` (`verdictAt`, `nextFullReport` and their `Verdict['state']`, `Verdict['text']` and `FullReport` values) and is never re-worded. Following `.kiro/steering/replay-evidence.md`, every sentence describes what was on screen, never what a player noticed, and every count carries its denominator.

The source of these requirements is the brief in `evidence/kiro-features-20261204/across-recordings/prompt.md`. Requirement numbers 1 to 5 cover brief item 1, 6 covers item 2, 7 to 10 cover item 3, 11 covers item 4, 12 covers item 5, 13 covers item 6, 14 covers item 7, and 15 restates the brief's ground rules.

## Glossary

- **Capture**: A parsed recording of version 1 (`FramesCapture`, JPEG frames) or version 2 (`VideoCapture`, coded video), as defined in `src/capture/format.ts`.
- **Run**: One opened Capture together with its display name (the file name, or the sample file name).
- **Set**: An ordered list of 2 to 24 Runs opened together. Run indices start at 0 in opening order.
- **Build_Label**: The `build` string a Capture carries, such as `a` or `b`.
- **Moment**: A mark label together with an occurrence number (1 for the first mark with that label in a Run, 2 for the second, and so on). The default occurrence is 1.
- **Moment_Time**: For a Run that has the Moment, the time `t` in milliseconds of that occurrence of the mark label in the Capture's sorted `marks`.
- **Tracked_Name**: The `name` of a `ReportTrack` in a Capture's `tracks`.
- **Verdict_State**: The `state` field returned by `verdictAt` in `src/capture/reported.ts`: `fully drawn`, `partly drawn`, `fully covered`, `inside the view`, `partly inside the view`, `outside the view`, `unknown` or `absent`.
- **Set_State**: A Verdict_State, or `not reported` for a Run that has the Moment but no track with the Tracked_Name.
- **Full_Target**: The `FullReport` value from `src/capture/reported.ts` that a verdict is measured against: `fully inside the view` when the verdict's `covered` is undefined, otherwise `fully drawn`.
- **Not_At_Target**: A verdict whose Verdict_State is neither `fully drawn` nor `inside the view`, matching the rule the existing `reportTable` uses to show a later time.
- **Many_Runs**: The pure counting module `src/capture/manyRuns.ts`.
- **Set_Summary**: The value Many_Runs returns for a Set and a Moment.
- **Capture_Screen**: The existing screen started by `startCaptureDesk` in `src/capture/captureDesk.ts`.
- **Pair_Viewer**: The existing Build A and Build B slots, single-recording viewer and pair viewer on the Capture_Screen.
- **Set_Zone**: The third drop area on the Capture_Screen, below the two build slots, titled "Many recordings of one level".
- **Set_View**: The section with id `capture-set` that shows an open Set, placed between the slots and the Pair_Viewer's viewer.
- **Set_Grid**: The grid of figures in the Set_View, one figure per Run.
- **Set_Table**: The table with id `capture-set-reported` in the Set_View.
- **Outline_Preference**: The existing "Outline what the game reported" setting from `outlinePreference()` in `src/capture/reportTable.ts`.
- **Sample_Set_Recorder**: `tools/poltergeist-recorder/record-sample.mjs` run with the `--set` flag.
- **Set_Check**: The browser check script `tests/browser/capture-set.mjs`.
- **Ghost_Voice**: The first-person wording of the refusals in `src/capture/format.ts` and `src/capture/readFile.ts`, for example "I can open zip captures up to 1 GB."

## Requirements

### Requirement 1: Which recordings have the moment

**User Story:** As a level designer, I want to know which recordings contain the chosen moment and when, so that I can line every recording up at the same decision.

#### Acceptance Criteria

1. WHEN Many_Runs receives a Set and a Moment, THE Many_Runs SHALL return, for every Run in Set order, the Run index, its display name, its Build_Label and its Moment_Time, or no time when the Run lacks that occurrence of the label.
2. WHEN Many_Runs receives a Set and a Moment, THE Many_Runs SHALL return the indices of the Runs that have the Moment and the indices of the Runs that lack the Moment, so that every Run index appears in exactly one of the two lists.
3. WHEN Many_Runs receives a Moment without an occurrence number, THE Many_Runs SHALL use occurrence 1.
4. WHEN a Run contains fewer marks with the Moment's label than the Moment's occurrence number, THE Many_Runs SHALL count that Run as lacking the Moment.
5. THE Many_Runs SHALL compute its results from its arguments alone, without reading or changing the DOM, storage, the network or the clock.

### Requirement 2: Builds and per-build state counts

**User Story:** As a level designer, I want each tracked thing counted per build with a denominator, so that I can say "outside the view in 3 of 3 recordings of build a".

#### Acceptance Criteria

1. WHEN Many_Runs receives a Set, THE Many_Runs SHALL return the distinct Build_Labels in order of first appearance in the Set, each with the number of Runs of that build and the number of those Runs that have the Moment.
2. WHEN Many_Runs receives a Set, THE Many_Runs SHALL return every Tracked_Name in order of first appearance across the Runs in Set order and, within one Run, in the order of that Capture's `tracks`.
3. WHEN Many_Runs counts a Tracked_Name for a Build_Label, THE Many_Runs SHALL report as the denominator the number of Runs of that build that have the Moment.
4. WHEN Many_Runs counts a Tracked_Name for a Build_Label, THE Many_Runs SHALL report how many Runs of that build that have the Moment contain a track with that Tracked_Name.
5. WHEN Many_Runs counts a Tracked_Name for a Build_Label, THE Many_Runs SHALL report, for each Set_State that occurred at the Moment_Time, the number of Runs in that state, where each Verdict_State comes from `verdictAt(capture, track, momentTime)` unchanged.
6. WHEN a Run of a build has the Moment but has no track with the Tracked_Name, THE Many_Runs SHALL count that Run under the Set_State `not reported`.
7. THE Many_Runs SHALL list the Set_States of one count in this fixed order: `fully drawn`, `partly drawn`, `fully covered`, `inside the view`, `partly inside the view`, `outside the view`, `unknown`, `absent`, `not reported`, and SHALL omit Set_States with a count of zero.
8. WHEN Many_Runs counts a Tracked_Name, THE Many_Runs SHALL also return one count over all Runs that have the Moment regardless of build, computed by the same rules as the per-build counts.
9. FOR ALL Sets and Moments, the Set_State counts of one Tracked_Name and one build SHALL sum to that count's denominator.

### Requirement 3: Later becoming fully drawn

**User Story:** As a level designer, I want to know in how many recordings a thing became fully drawn after the moment, and how long that took, so that I can see whether the player was shown it in time.

#### Acceptance Criteria

1. WHEN a Run's verdict for a Tracked_Name at the Moment_Time is Not_At_Target, THE Many_Runs SHALL include that Run in the later summary for the verdict's Full_Target.
2. WHEN Many_Runs builds a later summary, THE Many_Runs SHALL take each Run's wait from `nextFullReport(capture, track, momentTime, target)`, where a `null` result means the Run never reaches the Full_Target after the Moment_Time.
3. WHEN Many_Runs builds a later summary for one Full_Target, THE Many_Runs SHALL return the number of included Runs as the denominator, the number that reach the Full_Target later, the shortest and the longest wait among those, and the number that never reach the Full_Target.
4. WHEN no included Run reaches the Full_Target later, THE Many_Runs SHALL return no shortest and no longest wait.
5. WHEN the included Runs of one count have both Full_Targets, THE Many_Runs SHALL return one later summary per Full_Target, `fully drawn` first.
6. THE Many_Runs SHALL leave Runs with the Set_State `not reported` out of every later summary.

### Requirement 4: Details of "outside the view"

**User Story:** As a level designer, I want the distances for "outside the view" grouped across recordings, so that I can see that the landing was "30 px below the screen" in all of them.

#### Acceptance Criteria

1. WHEN one or more Runs of a count have the Verdict_State `outside the view`, THE Many_Runs SHALL return each distinct verdict `text` of those Runs with the number of Runs that had it, in order of first appearance.
2. THE Many_Runs SHALL use the verdict `text` returned by `verdictAt` unchanged as the detail sentence.
3. FOR ALL counts, the detail counts SHALL sum to the count of the Set_State `outside the view`.

### Requirement 5: Mark labels across the set

**User Story:** As a level designer, I want to see which named moments the recordings share and how many have each, so that I can choose the moment to compare.

#### Acceptance Criteria

1. WHEN Many_Runs receives a Set, THE Many_Runs SHALL return every distinct mark label across the Runs with the number of Runs that contain the label at least once and the number of Runs in the Set.
2. THE Many_Runs SHALL order the mark labels by that number of Runs, most first, and SHALL order labels with equal numbers by first appearance across the Runs in Set order.
3. WHEN Many_Runs returns a mark label, THE Many_Runs SHALL also return the largest number of occurrences of that label within any single Run.

### Requirement 6: Opening a set

**User Story:** As a level designer, I want to open several recordings at once by choosing or dropping them, so that I can compare all my playtests of one level.

#### Acceptance Criteria

1. THE Capture_Screen SHALL show the Set_Zone below the two build slots, with the title "Many recordings of one level", a file input that accepts several files of the same types as the build slots, and the help sentence "Open several recordings to see one moment in all of them. Files stay in this browser."
2. WHEN files are dropped on the Set_Zone, THE Capture_Screen SHALL open the dropped files as a Set in the same way as files chosen in the Set_Zone's file input.
3. IF more than 24 files are chosen or dropped on the Set_Zone, THEN THE Capture_Screen SHALL refuse the whole Set with a Ghost_Voice sentence that states the number of files and the limit of 24, and SHALL read none of the files.
4. IF the chosen or dropped files weigh more than 1 GB together, THEN THE Capture_Screen SHALL refuse the whole Set with a Ghost_Voice sentence that states the total size and the limit of 1 GB, and SHALL read none of the files.
5. IF fewer than 2 files are chosen or dropped on the Set_Zone, THEN THE Capture_Screen SHALL refuse the Set with a Ghost_Voice sentence that asks for at least two recordings and points to build A for a single recording.
6. IF a file in the Set cannot be read as a Capture, THEN THE Capture_Screen SHALL name that file with the reader's own message, skip the file, and open the remaining Captures.
7. IF fewer than 2 files of the Set can be read as Captures, THEN THE Capture_Screen SHALL keep any open Set unchanged and SHALL state, with a denominator, how many of the files were Captures, in the Ghost_Voice.
8. WHEN a new Set opens while another Set is open, THE Capture_Screen SHALL replace the open Set with the new Set.
9. THE Capture_Screen SHALL use each Run's file name as its display name.

### Requirement 7: Set view heading and moments

**User Story:** As a level designer, I want a heading that counts the recordings per build and buttons for each named moment, so that I can see what I opened and pick the decision to compare.

#### Acceptance Criteria

1. WHILE no Set is open, THE Capture_Screen SHALL contain no element with id `capture-set`.
2. WHEN a Set opens, THE Capture_Screen SHALL insert the Set_View, with id `capture-set`, between the Set_Zone and the Pair_Viewer's viewer.
3. WHILE a Set is open, THE Set_View SHALL show a heading of the form "6 recordings · 3 of build a, 3 of build b", listing every Build_Label in order of first appearance with its number of Runs.
4. WHILE a Set is open and at least one Run has a mark, THE Set_View SHALL show one button per mark label in the order returned by Many_Runs, each with the text "<label> · <runs with the label> of <runs in the Set>", for example "takeoff · 6 of 6".
5. WHEN a Set opens, THE Set_View SHALL choose the first mark label returned by Many_Runs, at occurrence 1, and SHALL mark the chosen button with `aria-pressed="true"` and every other moment button with `aria-pressed="false"`.
6. WHEN the designer activates a moment button, THE Set_View SHALL choose that label at occurrence 1 and SHALL update the Set_Grid and the Set_Table to that Moment.
7. WHILE the chosen label occurs more than once in at least one Run, THE Set_View SHALL show a keyboard-operable occurrence stepper from 1 to the largest occurrence count of that label, with a line that states how many Runs of the Set have the chosen occurrence, for example "2nd 'takeoff' in 2 of 6 recordings".
8. WHEN the designer changes the occurrence stepper, THE Set_View SHALL update the Set_Grid and the Set_Table to the chosen occurrence.
9. IF no Run in the Set has any mark, THEN THE Set_View SHALL show, instead of the moment buttons, the Set_Grid and the Set_Table, the sentence "None of these recordings names a moment. A call such as mark('takeoff') in the game is what lines recordings up."

### Requirement 8: Pictures at the moment

**User Story:** As a level designer, I want the picture from every recording at the chosen moment, so that I can look at what was on each screen.

#### Acceptance Criteria

1. WHILE a Moment is chosen, THE Set_Grid SHALL show one figure per Run in Set order, each carrying `data-run` with the Run index and `data-build` with the Run's Build_Label.
2. WHILE a Moment is chosen and a version 1 Run has the Moment, THE Set_Grid SHALL show in that Run's figure an `<img>` of the frame at `frameIndexAt(capture, momentTime)`.
3. WHILE a Moment is chosen and a version 2 Run has the Moment, THE Set_Grid SHALL show in that Run's figure the existing `videoFigure` seeking to the frame at `frameIndexAt(capture, momentTime)`.
4. WHEN a Run's picture is on screen, THE Set_Grid SHALL set `data-frame` to the shown frame index and `data-exact` to whether that frame is the requested frame, with the same meaning as on the Pair_Viewer's figures.
5. WHILE a Run has the Moment, THE Set_Grid SHALL caption that Run's figure "<display name> · build <Build_Label> · after <seconds(momentTime)>", for example "ledge-hop-a-1.poltergeist.zip · build a · after 3.1 s".
6. WHILE a Run lacks the Moment, THE Set_Grid SHALL show in that Run's figure, instead of a picture, the placeholder "no '<label>' in this recording", or "no <ordinal> '<label>' in this recording" for an occurrence above 1, and SHALL remove `data-frame` and `data-exact` from that figure.
7. WHILE a Run's picture is on screen, THE Set_Grid SHALL draw that Run's outlines and edge arrows with the existing `pictureOverlay`, painted with the verdicts at the time of the picture shown.
8. WHILE the Outline_Preference is off, THE Set_Grid SHALL hide every outline layer in the Set_Grid.
9. THE Set_View SHALL show a toggle button with the text "Outline what the game reported" whose `aria-pressed` reflects the Outline_Preference, and WHEN either that toggle or the Pair_Viewer's toggle changes the Outline_Preference, THE Capture_Screen SHALL show the new setting on both the Set_Grid and the Pair_Viewer.
10. THE Set_Grid SHALL give every figure two buttons, "Open as build A" and "Open as build B".
11. WHEN the designer activates "Open as build A" or "Open as build B" on a figure, THE Capture_Screen SHALL load that Run into the matching Pair_Viewer slot through the same `open` path, with the same refusals and status sentences, as choosing that Run's file in that slot.

### Requirement 9: Table across recordings

**User Story:** As a level designer, I want one table that counts each state per tracked name and build, so that I can read one answer across all recordings.

#### Acceptance Criteria

1. WHILE a Moment is chosen and at least one Run has a track, THE Set_View SHALL show the Set_Table, with id `capture-set-reported` and the caption "What the game reported, across recordings".
2. THE Set_Table SHALL have one row per Tracked_Name in the order returned by Many_Runs, each row carrying `data-name` with the Tracked_Name.
3. THE Set_Table SHALL have one column per Build_Label, headed "Build <Build_Label>", with each cell carrying `data-build` with that Build_Label.
4. WHILE the Set contains more than one Build_Label, THE Set_Table SHALL add a last column headed "All", with each cell carrying `data-all="true"` and showing the count over all Runs that have the Moment.
5. THE Set_Table SHALL show in each cell one line per Set_State in the Many_Runs order, with the Set_State in bold followed by " · <count> of <denominator>", for example "outside the view · 3 of 3".
6. THE Set_Table SHALL give each state line `data-state` with the identifier from `stateId` in `src/capture/reportFigures.ts`, or `not-reported` for `not reported`, `data-count` with the count and `data-of` with the denominator.
7. WHEN a cell's count includes `outside the view`, THE Set_Table SHALL list after the state lines each distinct detail sentence as "<detail> in <count> of <denominator>", for example "30 px below the screen in 3 of 3".
8. WHEN a cell has a later summary in which some Runs reach the Full_Target, THE Set_Table SHALL show the line "<Full_Target> later in <n> of <m>, after <shortest> to <longest> s", using `seconds` from `src/capture/timeline.ts` and a single time when both round to the same tenth, followed by " · not again in <k> of <m>" when k is above zero, for example "fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3".
9. WHEN a cell has a later summary in which no Run reaches the Full_Target, THE Set_Table SHALL show the line "not <Full_Target> again in <m> of <m>".
10. WHEN no Run of a build has the Moment, THE Set_Table SHALL show in that build's cells the line "'<label>' in 0 of <runs of that build> recordings", for example "'landed' in 0 of 3 recordings", and no state lines.
11. THE Set_Table SHALL take every state word and detail sentence from Many_Runs, which takes them unchanged from `src/capture/reported.ts`.
12. WHILE the Set_Table is shown, THE Set_View SHALL show under the Set_Table the sentence "Counted from the camera and positions each recording's game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the players noticed."

### Requirement 10: Closing the set

**User Story:** As a level designer, I want to close the set and get the memory back, so that I can open another set or keep working in the pair viewer.

#### Acceptance Criteria

1. WHILE a Set is open, THE Set_View SHALL show a button with the text "Close the set".
2. WHEN the designer activates "Close the set", THE Capture_Screen SHALL destroy every `videoFigure` of the Set, remove the Set_View from the document and release its references to the Set's Captures.
3. WHEN the Set closes, THE Capture_Screen SHALL leave the Pair_Viewer's open builds, time and status unchanged.
4. WHEN the Set closes, THE Capture_Screen SHALL move keyboard focus to the Set_Zone's file input.

### Requirement 11: Leave the rest of the screen alone

**User Story:** As a level designer who uses the single and pair viewer, I want that viewer to behave as before, so that the new view does not disturb my existing work.

#### Acceptance Criteria

1. WHILE no Set has been opened, THE Capture_Screen SHALL render the Pair_Viewer with the same elements, ids, text and behaviour as before this feature, apart from the Set_Zone and the "Open the sample set" button.
2. THE Set_View and the Set_Zone SHALL take every colour and font from the existing CSS custom properties and classes of the capture screen and replay desk, and SHALL introduce no colour literal.
3. WHILE the viewport is 375 px wide, THE Set_Grid SHALL show one figure per row.
4. WHILE the viewport is 375 px wide, THE Set_Table SHALL scroll horizontally inside its own box, and THE Capture_Screen SHALL keep the document's scroll width within the viewport width.
5. WHEN a Set is replaced by another Set, THE Capture_Screen SHALL destroy every `videoFigure` of the replaced Set before showing the new Set.
6. WHEN the Capture_Screen is destroyed, THE Capture_Screen SHALL destroy every `videoFigure` of an open Set and SHALL ignore any Set file reads that finish afterwards.
7. WHEN a Set read finishes after a newer Set read has started, THE Capture_Screen SHALL discard the older read's result.
8. THE moment buttons, occurrence stepper, toggle, "Open as" buttons and "Close the set" button SHALL be native controls reachable and operable with the keyboard.

### Requirement 12: A sample set (optional)

**User Story:** As a judge without recordings of my own, I want a ready sample set, so that I can try the view across recordings in the browser without an account.

#### Acceptance Criteria

1. WHERE the Sample_Set_Recorder is run, THE Sample_Set_Recorder SHALL record six version 2 captures of `public/recorder-demo/webgl.html` into `public/captures/set/`, named `ledge-hop-a-1.poltergeist.zip`, `ledge-hop-a-2.poltergeist.zip`, `ledge-hop-a-3.poltergeist.zip`, `ledge-hop-b-1.poltergeist.zip`, `ledge-hop-b-2.poltergeist.zip` and `ledge-hop-b-3.poltergeist.zip`.
2. WHERE the Sample_Set_Recorder is run, THE Sample_Set_Recorder SHALL play the same three scripts on build a and on build b: play 1 is the existing script (walk, jump near the edge, land), play 2 jumps a little earlier and lands, and play 3 jumps much too early and falls short.
3. WHERE the Sample_Set_Recorder is run, IF the marks the game recorded show that play 1 or play 2 did not take off and land, or that play 3 did not take off and fall without landing, THEN THE Sample_Set_Recorder SHALL exit with a non-zero code and a message naming the build, the play and the recorded mark labels.
4. WHERE the Sample_Set_Recorder is not given `--set`, THE Sample_Set_Recorder SHALL behave as before this feature.
5. THE Capture_Screen SHALL show an "Open the sample set" button beside the two existing sample buttons.
6. WHEN the designer activates "Open the sample set", THE Capture_Screen SHALL fetch the six sample files and open them as a Set with the scripted-demo origin.
7. IF any of the six sample files is missing or damaged, THEN THE Capture_Screen SHALL state in the Ghost_Voice which file failed and that `node tools/poltergeist-recorder/record-sample.mjs --set` records the sample set, and SHALL keep any open Set unchanged.

### Requirement 13: A browser check (optional)

**User Story:** As a maintainer, I want a scripted browser check of the sample set, so that I can confirm the view works in a real browser with real video.

#### Acceptance Criteria

1. WHERE the Set_Check is run, THE Set_Check SHALL use the base URL from `POLTERGEIST_URL`, defaulting to `http://127.0.0.1:4173/`, and SHALL open the sample set on the capture screen.
2. WHERE the Set_Check is run, THE Set_Check SHALL assert the heading "6 recordings · 3 of build a, 3 of build b".
3. WHERE the Set_Check is run, THE Set_Check SHALL assert at `takeoff` that 6 of 6 Runs have the Moment, that the `landing` cell of build a has the state line `outside` with count 3 of 3, that the `landing` cell of build b has the state line `fully-drawn` with count 3 of 3, and that all six figures carry `data-exact="true"`.
4. WHERE the Set_Check is run, THE Set_Check SHALL assert at `landed` that 4 of 6 Runs have the Moment.
5. WHERE the Set_Check is run, THE Set_Check SHALL open one Run as build A and another as build B and assert that the Pair_Viewer's slot summaries name those two files.
6. WHERE the Set_Check is run, THE Set_Check SHALL assert that the document's scroll width stays within the viewport at 375 px wide.
7. WHERE the Set_Check is run, THE Set_Check SHALL save ordinary viewport screenshots of a tall window, such as 1280 by 2400, to the folder given with `--out`, without `fullPage: true`.
8. WHERE the Set_Check is run, THE Set_Check SHALL print one JSON line with its observations and failures, and SHALL exit with a non-zero code when any assertion fails.

### Requirement 14: Tell people

**User Story:** As a game developer reading the recorder docs, I want to learn that several recordings can be compared at once, so that I record my playtests with shared marks.

#### Acceptance Criteria

1. THE file `tools/poltergeist-recorder/README.md` SHALL contain a short section titled "Many recordings at once" that explains opening 2 to 24 recordings, choosing a moment by its mark label, reading the counts with denominators, and generating the sample set with `--set`.
2. THE root `README.md` SHALL contain one added sentence about the view across recordings in its paragraph about the recorder.

### Requirement 15: Change boundaries

**User Story:** As a maintainer merging three branches, I want this change to stay inside its own files, so that the other branches merge cleanly.

#### Acceptance Criteria

1. THE change SHALL leave unchanged `tools/playtest-poltergeist/`, `tests/replay/*.property.test.ts`, `.kiro/hooks/`, `.kiro/steering/`, `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `src/ui/ghostVoiceLines.ts`, and everything under `evidence/` except `evidence/kiro-features-20261204/across-recordings/`.
2. THE change SHALL leave every existing test file unchanged and passing.
3. THE change SHALL install or upgrade no dependency and SHALL perform no git operation.
4. THE change SHALL limit edits to existing source files to `src/capture/captureDesk.ts`, `tools/poltergeist-recorder/record-sample.mjs`, `tools/poltergeist-recorder/README.md` and `README.md`.
5. THE new test files SHALL use names that do not end in `.property.test.ts`.
