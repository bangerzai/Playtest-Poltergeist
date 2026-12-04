# Requirements Document

## Introduction

Playtest Poltergeist is a static browser tool for indie level designers who want to know why first-time players walked past a clue. This first milestone covers one playable room (the foyer, revision A), recording one run, selecting **Haunt my run**, and inspecting the player's original view at a chosen tick, including backward seeking across the door opening over the brass key.

**Milestone 1: one-room single-run loop (Requirements 1-14, complete).** One room revision, one developer recording, one ghost.

**Milestone 2: two-ghost comparison of room A recordings (this milestone).** Requirement 15 lets the designer open two recordings of the same Room_Revision side by side as two Ghosts and inspect each one's Original_View, with a measured shared world location.

Revision B, results tables, blind-playtest metrics, heatmaps, a room editor, additional rooms and human playtests remain deferred (see Out of Scope).

"What was on screen" statements describe what the game drew. The tool does not state what a player noticed or intended. A visible sliver tells us what the game drew; only the player can tell us whether they noticed it.

The Kiro tooling work (hook, Crew review) is not covered here.

## Open Question / Ambiguity

### OQ-1: What does "the key is visible" mean, and what defines the original view? (Resolved)

**Decision (from HANDOFF.md, first working session):**

1. The original view is defined by the **displayed state saved at every 30 Hz Tick**. The live view and the replay draw that state through the **same renderer**. Replay never re-simulates from inputs.
2. The Key is described by a **Key_Drawing_State** with exactly four values: `fully drawn`, `partly drawn`, `fully covered`, `outside the viewport`. It records what the renderer drew for the Key. It does not record what the player noticed. There is no percentage cutoff.
3. **Collection is a separate fact.** A `key_collected` Semantic_Event and a per-Tick collected flag record it. The inspector shows Key_Drawing_State and collection as two separate facts.
4. The Key_Drawing_State is computed once during the live run, saved with each Tick, and read back during replay.
5. **Update (Requirement 13):** For Presentation_Version 2, the Key_Drawing_State is silhouette-based: it is computed from the drawn key silhouette (bow, shaft and teeth) in the id-buffer, not from the key's bounding rectangle. Presentation_Version 1 keeps the rectangle rule. The four values and the absence of a percentage cutoff are unchanged.

## Glossary

- **Game**: The playable foyer room, rendered on a 2D canvas, in which a player moves and collects the brass key.
- **Renderer**: The single drawing routine that draws a Presentation_State for a Room_Revision. The Game and the Replay_Viewer both use it.
- **Recorder**: The component that captures per-Tick Presentation_State and Semantic_Events while the Game runs.
- **Recording**: The saved result of one run, conforming to the Recording_Schema.
- **Recording_Schema**: The versioned JSON structure of a Recording, as defined in Requirement 6.
- **Replay_Viewer**: The component that renders a Recording at a selected Tick, including the Ghost, the overhead plan and the Original_View.
- **Ghost**: The silhouette that moves along a Recording's path on the overhead plan.
- **Haunt_Control**: The control labeled "Haunt my run" that opens the Replay_Viewer for the most recent Recording.
- **Original_View**: The reconstruction of what the player's screen showed at one Tick: the camera frame, the drawn room objects and the Door_Leaf. Labels and notes are drawn outside it.
- **Presentation_State**: The data drawn for one Tick: position, facing, camera, door state, the Key's collected flag and the Key_Drawing_State.
- **Tick**: One step of the fixed simulation at 30 Hz. Tick numbers start at 0.
- **Room_Revision**: An immutable identifier of a room layout. This milestone has one revision, "A".
- **Presentation_Version**: An integer that selects one drawing path for the same Room_Revision. Version 1 is the original appearance. Version 2 is the illustrated foyer. A Recording stores it in the optional field `presentationVersion`; a missing value means 1.
- **Run_Label**: An anonymous label for a Recording, containing no personal information.
- **Origin_Tag**: One of `human`, `developer` or `scripted-fixture`. The tag `human` means ordinary self-play of unknown provenance, shown as "unverified self-play". The tag does not record consent.
- **Unverified_Self_Play_Label**: The text "unverified self-play", shown wherever the Origin_Tag `human` is shown.
- **Reviewer_Mode**: A deliberate local mode of the production build, opened by the user through the URL query parameter `mode=reviewer` (design detail in design.md), in which new Recordings are tagged `developer`. A visible on-screen indicator shows that the mode is active.
- **Build_Identifier**: A string injected at build time that names the build (package version plus a short source-control hash or a build timestamp), containing no machine path.
- **Consented_Playtest**: A Recording whose player gave consent in a separate, later step. This milestone has no consent step, so no Recording is a Consented_Playtest.
- **Semantic_Event**: A named event (`room_entered`, `key_collected`, `exit_reached`, `run_ended`, and, since Requirement 18, the optional `time_limit_reached`) with an explicit Tick and a sequence number.
- **Key**: The brass key the player must find.
- **Door_Leaf**: The door panel that swings and can cover the Key.
- **Marked_Vantage_Point**: A fixed position in the room, marked on the overhead plan, from which the Key is `fully drawn` while the door is closed.
- **Key_Drawing_State**: One of `fully drawn`, `partly drawn`, `fully covered` or `outside the viewport`, describing what the Renderer drew for the uncollected Key at one Tick.
- **Key_Collected_Flag**: A per-Tick boolean that is true from the Tick of the `key_collected` event onward.
- **Seek**: Moving the Replay_Viewer to a chosen Tick, forward or backward.
- **Local_Store**: Browser storage on the user's device that holds Recordings.
- **Importer**: The component that reads a Recording from a JSON file and validates it.
- **Exporter**: The component that writes a Recording to a JSON file.
- **Comparison**: A Replay_Viewer state that holds two Ghosts, each with its own Recording and its own selected Tick, camera, Presentation_Version and Origin_Tag.
- **Ghost_Selection**: The designer's choice of which of the two Ghosts in a Comparison the Original_View, inspector, timeline markers, Seek, step and export act on.
- **Shared_Location**: A pair of Ticks, one per Recording, at which the player's world position is identical (same x and y), the Key_Collected_Flag is false in both, and the stored Key_Drawing_State is `fully drawn` in one Recording and `fully covered` in the other.

- **Scripted_Examples_Action**: The post-run control labeled "Compare two scripted examples" that opens the bundled fixtures `fixture-door-and-key` (Ghost 1) and `fixture-door-first-return` (Ghost 2) in a paused Comparison at their measured Shared_Location Ticks, independent of the currently selected Recording.
- **Return_Action**: The control labeled "Return to my run" that leaves the Scripted_Examples_Action view and restores the previous single Recording, its selected Tick and keyboard focus.
- **Shared_Location_Status**: The visible text that reports the Ticks and positions of the last "Jump to shared location", and that is not a live region.
- **Ghost_Switch**: A compact control placed in the header of the row that holds the Original_View and the overhead plan, which is the existing "Selected ghost" radio group (the same elements and keyboard behavior, not a second copy of the state), so that Ghost_Selection can be changed without scrolling away from the images.
- **Timeline_Controls**: The group of the Seek control, step controls, play control and timeline markers of the Replay_Viewer.
- **Plan_Label**: A short text marker ("G1" or "G2") drawn on the overhead plan with a marker shape for each Ghost.
- **Ghost_Legend**: An HTML list outside the canvas that gives, for each Plan_Label, the Recording name, run label and Origin_Tag text.
- **Playtest_Mode**: The page state selected by the URL query `?mode=playtest`, used to prepare the first blind revision-A cohort (Milestone 4).
- **Begin_Run**: The button labeled "Begin run" on the Playtest_Mode start screen, which is the sole start of the Recorder and of the room reveal.
- **Time_Limit**: The active-play limit of 3,600 Ticks at 30 Hz (two minutes of active play), counted in simulated Ticks and not in wall-clock time.
- **Replay_Check_Hook**: The project-local IDE hook file `.kiro/hooks/replay-check.json` that runs the npm script `test:replay:quick` after a save of a matching file (Milestone 5).
- **Cohort_Copy**: The frozen, read-only copy of build 0.0.0+20261125T0137Z served on port 4174 for the first cohort. It is never modified.
- **Ending_Kind**: One of three end states of a run: "Exit reached with the key", "Ended early by the player", or "Time limit reached (2:00)", derived from the Recording's Semantic_Events.

## Requirements

### Requirement 1: Play the foyer room

**User Story:** As a player, I want to play a short puzzle room with a clear goal, so that I can complete a run before seeing any solution or history.

#### Acceptance Criteria

1. WHEN the page loads, THE Game SHALL place the player character at the foyer start position, display the goal text "Find the brass key and leave." as semantic HTML text (a heading or paragraph) near the canvas and not only as canvas drawing, and set the Tick counter to 0 within 1 second of page load.

2. WHEN the page loads, THE Game SHALL display the movement controls (up, down, left and right) and an end-run action within 1 second of page load.
3. WHILE a movement key is held during an active run, THE Game SHALL move the player character one step in the direction of that key at each Tick, and SHALL leave the player character in place if the destination is a wall or other blocked space.
4. WHEN the player character enters the door space, THE Game SHALL swing the Door_Leaf from closed to open within 500 milliseconds.
5. WHEN the player character is within 1 step of the Key and the player activates pickup, THE Game SHALL set the Key_Collected_Flag, stop drawing the Key and record a `key_collected` Semantic_Event within 100 milliseconds.
6. IF the player activates pickup while the player character is more than 1 step from the Key, THEN THE Game SHALL leave the Key uncollected and drawn.
7. WHEN the player character reaches the exit while the Key is collected, THE Game SHALL end the run and record the Tick at which the exit was reached.
8. IF the player character reaches the exit while the Key is not collected, THEN THE Game SHALL keep the run active and leave the player character's position and the Key state unchanged.
9. WHEN the player activates the end-run action during an active run, THE Game SHALL end the run at the current Tick.
10. WHILE a run has not ended, THE Game SHALL hide every ghost trail and every recorded solution.
11. THE Game SHALL operate without an account, a network service or an AI service.
12. THE Game SHALL give the canvas an accessible name and an accessible description that state its purpose and refer to the goal text.

### Requirement 2: Record a run

**User Story:** As a designer, I want every run recorded, including runs that end early, so that I can inspect any attempt.

#### Acceptance Criteria

1. WHEN a run starts, THE Recorder SHALL begin a Recording with a run ID that differs from the run ID of every Recording already in the Local_Store, and with the Room_Revision of the loaded room.
2. WHILE a run is in progress, THE Recorder SHALL append exactly one Presentation_State entry for each Tick, in ascending Tick order, with no skipped or duplicated Tick numbers.
3. WHEN a Semantic_Event occurs, THE Recorder SHALL append it with the Tick number at which it occurred, ordered after the Presentation_State entry of that same Tick.
4. WHEN the player ends the run before collecting the Key, THE Recorder SHALL finalize a Recording that contains exactly one `run_ended` event and a Presentation_State entry for every Tick from the first Tick through the end Tick, inclusive.
5. WHEN a run ends, THE Recorder SHALL save the finalized Recording to the Local_Store within 2 seconds, so that the saved Recording is identical to the finalized Recording.
6. IF saving to the Local_Store fails, THEN THE Recorder SHALL keep the finalized Recording in memory, display an error message that states the save failed and the reason, and offer the Exporter as an alternative, within 1 second of the failure.
7. WHERE Reviewer_Mode is not active, THE Recorder SHALL tag each Recording created by live play in the browser with the Origin_Tag `human`.
8. WHERE Reviewer_Mode is active, THE Recorder SHALL tag each Recording created by live play in the browser with the Origin_Tag `developer`, in the production build as well as in the Vite development server.
10. WHILE Reviewer_Mode is active, THE Game SHALL display a visible text indicator that Reviewer_Mode is active.
11. THE Game SHALL label every Recording with the Origin_Tag `human` as "unverified self-play" in the run list and in the Replay_Viewer, and SHALL exclude those Recordings from every playtest count and every playtest claim, because no Recording becomes a Consented_Playtest merely by being played.
9. WHEN the Recorder appends a Presentation_State for a Tick, THE Recorder SHALL store the Key_Drawing_State computed from the frame the Renderer drew for that Tick, provided the Key_Collected_Flag is false at that Tick.

### Requirement 3: Haunt my run

**User Story:** As a player who has just finished a run, I want to select "Haunt my run", so that I can follow my own ghost through the room I just experienced.

#### Acceptance Criteria

1. WHEN a run ends for any reason, including the player ending it before collecting the Key, THE Game SHALL display the Haunt_Control within 500 ms, operable by pointer and by keyboard (Enter or Space when focused).
2. WHEN the player activates the Haunt_Control and the Recording's Room_Revision is available, THE Replay_Viewer SHALL open the overhead plan of the room at that Room_Revision within 1 second.
3. WHEN the Replay_Viewer opens, THE Replay_Viewer SHALL display the player's complete path from Tick 0 to the Recording's final Tick and exactly one Ghost positioned at the Recording's Tick 0.
4. WHILE playback is running, THE Replay_Viewer SHALL advance the Ghost by one Tick of the Recording every 1/tick-rate seconds of the Recording's tick rate (33.3 ms +/- 5 ms at 30 Hz), and SHALL pause playback with the Ghost at the final Tick when it reaches that Tick.
5. WHERE the player's reduced-motion preference is enabled, THE Replay_Viewer SHALL open with playback paused at Tick 0, the full path displayed as a static trail, and the Ghost advancing only through manual stepping.
6. THE Replay_Viewer SHALL display the Recording's Run_Label and Origin_Tag as text within the Ghost's list entry.
7. THE Replay_Viewer SHALL display the Origin_Tag of every Recording it shows as a text label with one of the values "unverified self-play" (Origin_Tag `human`), developer, or scripted fixture, not conveyed by color alone.
8. IF the Recording's Room_Revision is unavailable, THEN THE Game SHALL leave the Replay_Viewer closed, display a message identifying the required Room_Revision, and retain the Recording unchanged.

### Requirement 4: Inspect the original view at a chosen tick

**User Story:** As a designer, I want to see what was on the player's screen at a chosen tick, so that I can tell what the game drew for the key from where the player stood.

#### Acceptance Criteria

1. WHEN a Tick within the Recording's tick range is selected, THE Replay_Viewer SHALL render the Original_View from the Presentation_State saved for that Tick, using the Recording's initial viewport and the camera saved for that Tick.
2. IF the Presentation_State or camera for the selected Tick is missing or cannot be read, THEN THE Replay_Viewer SHALL leave the Original_View area empty, SHALL display an error indicating that the Tick cannot be rendered, and SHALL keep the previously selected Tick and the Recording loaded.
3. THE Original_View SHALL show the camera frame, every room object whose bounds overlap the camera frame, and the Door_Leaf in its saved state for the selected Tick.
4. THE Replay_Viewer SHALL draw labels, notes, the Key_Drawing_State and the collected fact outside the Original_View area, so that none of these pixels overlaps the Original_View area.
5. THE Replay_Viewer SHALL render the Original_View with the same Renderer that the Game uses to draw the live view.
6. WHILE the Key_Collected_Flag is false at the selected Tick, THE Replay_Viewer SHALL display the Key_Drawing_State saved for that Tick as one of `fully drawn`, `partly drawn`, `fully covered` or `outside the viewport`, and SHALL display the collected fact as "not collected".
7. WHILE the Key_Collected_Flag is true at the selected Tick, THE Replay_Viewer SHALL display the collected fact as "collected at Tick N", where N is the Tick of the `key_collected` event, and SHALL NOT display a Key_Drawing_State, because the Renderer does not draw a collected Key.
8. THE Replay_Viewer SHALL present Key_Drawing_State and collection as two separate facts and SHALL NOT use any text outside the four Key_Drawing_State values to describe drawing.
9. WHEN the Original_View is shown, THE Replay_Viewer SHALL describe the result as what the game drew, SHALL NOT state or imply the player's attention or intent as fact, and SHALL present any statement about attention or intent only when attributed to the player's own account.
10. WHEN the Original_View is shown, THE Replay_Viewer SHALL display the Recording's build identifier and Room_Revision beside the Original_View, and IF either value is absent from the Recording, THEN THE Replay_Viewer SHALL display "unknown" in place of the absent value. The Build_Identifier field stays optional in the Recording_Schema so that legacy Recordings without it remain readable.

### Requirement 5: Seek backward and forward across the door opening

**User Story:** As a designer, I want to scrub across the instant the door swings over the key and back again, so that I can see the key's drawing state change and return exactly as the player's screen showed it.

#### Acceptance Criteria

1. WHEN the selected Tick is before the first Tick at which the Door_Leaf begins to open and the player is at the Marked_Vantage_Point, THE Replay_Viewer SHALL display the Key_Drawing_State as `fully drawn`.
2. WHEN the selected Tick is after the Tick at which the Door_Leaf finishes opening, the player is at the Marked_Vantage_Point and the Key_Collected_Flag is false, THE Replay_Viewer SHALL display the Door_Leaf covering the Key and SHALL display the Key_Drawing_State as `partly drawn` or `fully covered`.
3. WHEN the user seeks backward to a Tick at which the Door_Leaf state or the Key_Drawing_State changes, THE Replay_Viewer SHALL render an Original_View and display a Key_Drawing_State identical to those produced when the same Tick was reached by a forward seek from Tick 0 of the same Recording.
4. WHEN the user seeks to any Tick in the range 0 to the final Tick, THE Replay_Viewer SHOULD finish rendering the Original_View within 100 ms of the seek request on a desktop browser released in 2020 or later (design target, not a pass/fail gate).
5. WHEN the user requests a seek to Tick 0 or to the final Tick of the Recording, THE Replay_Viewer SHALL set the current Tick to the requested value and render the Original_View for that Tick.
6. IF the requested Tick is not an integer from 0 to the final Tick inclusive, THEN THE Replay_Viewer SHALL keep the current Tick, keep the current Original_View unchanged, and display a message that states the valid range as 0 to the final Tick value.
7. THE Replay_Viewer SHALL display on the timeline one marker at each Tick at which the Door_Leaf state changes and one marker at each Tick at which the Key_Drawing_State changes, with the two marker types visually distinguishable from each other.

### Requirement 6: Recording contract

**User Story:** As a designer, I want a stable, validated recording format, so that a run can be stored, shared and replayed faithfully.

#### Acceptance Criteria

1. THE Recording SHALL contain a schema version (integer from 1 to 999), an immutable Room_Revision, a run ID (unique string of 1 to 64 characters), a tick rate (integer from 1 to 240 Ticks per second), an initial viewport (width and height in whole pixels, each from 1 to 16384), an Origin_Tag and a Run_Label (string of 1 to 64 characters).
2. THE Recording SHALL contain, for every Tick from 0 to the final Tick inclusive, exactly one Presentation_State with position, facing, camera, door state, Key_Collected_Flag and Key_Drawing_State, with no missing or duplicate Ticks.
3. THE Recording SHALL contain a Key_Drawing_State equal to one of the four defined values in every Presentation_State whose Key_Collected_Flag is false, computed during the live run, and SHALL contain no Key_Drawing_State in a Presentation_State whose Key_Collected_Flag is true.
4. THE Recording SHALL contain Semantic_Events, each with an explicit Tick number (integer from 0 to the final Tick inclusive), and a maximum of 100,000 Semantic_Events per Recording.
5. WHEN two or more Semantic_Events share a Tick, THE Recorder SHALL store them with a sequence number (integer starting at 0 and increasing by 1 in the order the events occurred) that gives a stable order within that Tick.
6. THE Recording SHALL contain only gameplay state and an anonymous Run_Label, and SHALL exclude names, account identifiers, free-text personal information and device identifiers.
7. THE Recorder SHALL assign exactly one Origin_Tag to each Recording, with a value from the set `human`, `developer` and `scripted-fixture`.
8. WHEN a Recording is serialized to JSON and parsed back, THE Importer SHALL produce a Recording equal to the original in every field, including the order of Presentation_States and Semantic_Events (round-trip property).
9. THE Exporter SHALL write a Recording as a JSON file that contains every field in this Requirement.
10. IF the Importer reads a file that is not valid JSON, lacks a required field, contains a field value outside the ranges in this Requirement, has an Origin_Tag outside the allowed set, or has a schema version it does not support, THEN THE Importer SHALL reject the file, SHALL return an error indicating the failing reason and field, and SHALL leave any previously loaded Recording unchanged.
11. IF the Exporter fails to write the JSON file, THEN THE Exporter SHALL return an error indicating the write failure and SHALL leave no partially written file at the target location.
12. THE Recorder SHALL store the Build_Identifier of the running build in every new Recording, and the bundled fixture Recording SHALL carry the Build_Identifier of the build that bundles it.
13. THE Recording_Schema SHALL treat the Build_Identifier as optional, and THE Importer SHALL accept a Recording without it.

### Requirement 7: Local storage, export and import

**User Story:** As a designer, I want to keep runs locally and exchange them as JSON, so that I can share consented playtests and bundle examples for the public demo.

#### Acceptance Criteria

1. THE Local_Store SHALL keep Recordings on the user's device and SHALL send 0 Recordings to any server.
2. WHEN the user activates export for a Recording, THE Exporter SHALL download one JSON file that contains that Recording and its schema version.
3. WHEN the user selects a JSON file to import, THE Importer SHALL validate the schema version and the field types, and SHALL store the Recording in the Local_Store only if both validations pass. Room_Revision availability is handled by Requirement 10.
4. IF an imported file is not valid JSON or does not match the Recording_Schema, THEN THE Importer SHALL reject the file, store no Recording, leave existing Recordings unchanged, and display a message that names the first failing field, or states that the file is not valid JSON.
5. IF an imported file declares a schema version that the Importer does not support, THEN THE Importer SHALL reject the file, store no Recording, leave existing Recordings unchanged, and display the declared version and the supported versions.
6. IF an imported file is otherwise valid but declares a Room_Revision that is not available in the build, THEN THE Importer SHALL store the Recording unchanged, mark playback as unavailable as described in Requirement 10, and display a message that names the declared Room_Revision.
7. THE Game SHALL include at least one bundled Recording with Origin_Tag `scripted-fixture` or `developer` that contains at least one door-opening event and at least one Key-pickup event, so that the demo works without recording a run first.
8. WHEN the Replay_Viewer displays a bundled or imported Recording, THE Replay_Viewer SHALL show the Origin_Tag value of that Recording as a text label on screen for the whole time the Recording is displayed.
9. THE Game SHALL offer the import file control only in the post-run Replay_Viewer, as a labeled keyboard-operable button ("Import a recording (JSON)") that opens the file chooser with Enter and Space, and SHALL NOT offer it in the blind room before a run ends.
10. WHEN a file is chosen, THE Replay_Viewer SHALL validate it with the existing Importer, and SHALL display and announce once either "Imported <label> (<origin text>) as <run ID>" or "Import failed: <message>", where the failure message names the first failing field (for example `ticks[2].position`) or states that the file is empty or not valid JSON, and SHALL move focus to the import button.
11. IF an import fails or the file chooser is cancelled, THEN THE Replay_Viewer SHALL leave the selected run, the selected tick, the run list and the saved Recording count unchanged.
12. WHEN an import succeeds, THE Replay_Viewer SHALL add the Recording to the run list (and to the second-run list while a comparison choice is open) without changing the run or tick being shown, and SHALL keep it after a page reload.
13. THE Importer SHALL give an imported Recording a run ID distinct from every bundled example and every stored Recording (a `-impN` suffix), so that a bundled example and an imported copy that declared the same run ID are both selectable.
14. THE Replay_Viewer SHALL leave an imported Recording's Origin_Tag unchanged and SHALL label origin `human` as "unverified self-play", with the self-play note shown when that Recording is selected.
15. THE Replay_Viewer SHALL state that importing a Recording is not consent to use it in a public demo.

### Requirement 8: Seek-determinism property (required)

**User Story:** As a designer, I want the replayed view at any tick to match what the player's live screen drew at that tick, so that I can trust my conclusions about what was on screen.

#### Acceptance Criteria

1. FOR ALL Recordings and FOR ALL sequences of 1 to 100 valid Seek targets, WHEN the Replay_Viewer completes a Seek to Tick t, THE Replay_Viewer SHALL produce a Presentation_State equal, field by field with no tolerance, to the Presentation_State captured live at Tick t, regardless of the Seeks performed before (seek-determinism property).
2. THE seek-determinism property test SHALL include Tick 0, the final Tick, every Tick adjacent (Tick-1 and Tick+1) to a Door_Leaf state change and every Tick adjacent to a Key_Drawing_State change in its generated seek targets, and SHALL run at least 100 generated seek sequences per execution.
3. THE seek-determinism property test SHALL be a required task in the implementation plan and SHALL NOT be marked optional.
4. IF the seek-determinism property test fails, THEN THE test suite SHALL report the failing seed and the ordered Tick sequence that reproduced the failure, and SHALL mark the test as failed.
5. WHEN the Replay_Viewer derives the Presentation_State for a Tick, THE Replay_Viewer SHALL use only the saved Recording, SHALL NOT re-simulate from inputs, and SHALL NOT read state left by earlier Seeks.
6. FOR ALL Recordings, WHEN a Recording is serialized, reloaded, and then sought forward and backward across a Door_Leaf state change, THE Replay_Viewer SHALL yield draw output equal, with no tolerance, to the draw output captured live at the Tick immediately before and the Tick immediately after that change.
7. IF a Seek target is outside the range from Tick 0 to the final Tick, THEN THE Replay_Viewer SHALL reject the Seek, SHALL display an error indication that the target is out of range, and SHALL keep the current Tick and Presentation_State unchanged.

### Requirement 9: Keyboard access, reduced motion and announcements

**User Story:** As a keyboard user, a screen-reader user or a user who prefers reduced motion, I want to select a run, pause and step playback with labeled controls and hear only meaningful announcements, so that I can inspect a run without a pointer, animation or announcement noise.

#### Acceptance Criteria

1. THE Replay_Viewer SHALL provide a control for each of the following actions: selecting a run, play and pause, stepping one Tick forward, stepping one Tick backward, and seeking to a typed Tick. Each control SHALL have a visible text label or an accessible name that states its action. Each control SHALL be reachable with the Tab key and operable with the Enter or Space key, without a pointer.
2. WHEN a control receives keyboard focus, THE Replay_Viewer SHALL display a focus indicator around that control. The indicator SHALL have a contrast ratio of at least 3:1 against adjacent colors and a thickness of at least 2 CSS pixels.
3. WHEN the user activates the step-forward control, THE Replay_Viewer SHALL move the selected Tick forward by exactly 1 Tick. If the selected Tick is the last Tick of the run, THEN THE Replay_Viewer SHALL keep the selected Tick unchanged.
4. WHEN the user activates the step-backward control, THE Replay_Viewer SHALL move the selected Tick back by exactly 1 Tick. If the selected Tick is Tick 0, THEN THE Replay_Viewer SHALL keep the selected Tick unchanged.
5. WHEN the user activates the pause control during playback, THE Replay_Viewer SHALL stop advancing the Ghost within 100 ms and keep the Tick that was selected at the moment of activation.
6. WHERE the user's system setting prefers reduced motion, THE Replay_Viewer SHALL open each run with playback paused, the full path shown as a static trail and the Ghost at Tick 0.
7. WHERE the user's system setting prefers reduced motion, THE Replay_Viewer SHALL change the selected Tick only when the user activates a step or seek control, and SHALL NOT advance the Tick automatically.
8. IF the user submits a typed Tick that is not a whole number from 0 to the last Tick of the run, THEN THE Replay_Viewer SHALL keep the selected Tick unchanged, keep the typed value editable, and show an error message indicating the valid Tick range as text readable by assistive technology.
9. WHEN the user performs a deliberate step, a Seek, or a playback state change (play, pause, or reaching the end), THE Replay_Viewer SHALL update, within 100 ms, a live-region announcement that states the selected Tick, the door state, and either the Key_Drawing_State or the collected fact.
10. WHILE playback is running continuously, THE Replay_Viewer SHALL send no per-Tick announcement to assistive technology, and SHALL announce only the playback state changes play, pause and reached end.
11. THE Replay_Viewer SHALL display the selected Tick, the door state, the Key_Drawing_State and the collected fact as focusable text that the user can inspect at any time, including during playback.
12. THE Game SHALL provide movement, pickup, end-run and Haunt_Control actions that are each operable with the keyboard alone, with no action requiring a pointer.
13. THE Game SHALL expose the goal text "Find the brass key and leave." as readable HTML text that assistive technology can reach, and SHALL give the canvas an accessible name and description.

### Requirement 10: Mismatched room revision and unavailable playback

**User Story:** As a designer, I want a clear message when a recording belongs to a different room revision, so that I never see a run drawn over the wrong room.

#### Acceptance Criteria

1. WHEN a Recording is imported or opened, THE Replay_Viewer SHALL compare the Recording's Room_Revision identifier with the identifiers of all Room_Revisions available in the build, and SHALL complete the comparison before the first frame of playback is rendered.
2. IF the Recording's Room_Revision is not available in the build, THEN THE Replay_Viewer SHALL disable the playback controls for that Recording, render no room geometry for it, and display a message within 500 ms that states the required Room_Revision identifier.
3. IF the Recording's Room_Revision is not available in the build, THEN THE Replay_Viewer SHALL keep the Recording's metadata visible and the export action enabled, and SHALL export the Recording unchanged.
4. WHILE a Recording is displayed, THE Replay_Viewer SHALL render it only over the room geometry of the Recording's own Room_Revision and SHALL NOT substitute any other Room_Revision.
5. IF a Recording's tick data is missing one or more Ticks between Tick 0 and its final Tick, THEN THE Replay_Viewer SHALL disable the playback controls for that Recording, keep its metadata and export action available, and display a message within 500 ms that states the lowest missing Tick number.
6. WHILE a room is displayed on the overhead plan, THE Replay_Viewer SHALL show the Room_Revision identifier of that room as text on the overhead plan.

### Requirement 11: Delivery constraints

**User Story:** As a judge, I want to open the tool in a browser with nothing to install or sign into, so that I can try the whole loop immediately.

#### Acceptance Criteria

1. THE Game SHALL be delivered as a static site built with TypeScript and Vite, drawing the room on a 2D canvas and the inspection controls as HTML elements.
2. THE Game SHALL run in the latest stable release of Chrome, Edge, Firefox and Safari on a desktop operating system without requiring an account, a backend service, inference credits, or any software installation beyond the browser.
3. THE Game SHALL use one fixed logical viewport, with dimensions set in the design phase and stored in every Recording, and a fixed simulation tick rate of 30 Ticks per second, for both the live view and the Replay_Viewer.
4. WHEN the first playable loop is complete, THE Game SHALL let a user walk through the door, pick up the Key, end the run, activate the Haunt_Control and scrub backward until the Key's Key_Drawing_State returns to `fully drawn`, using one Recording and without reloading the page.
5. IF the browser does not support the 2D canvas, THEN THE Game SHALL display a message indicating that the browser is unsupported and SHALL NOT start the simulation.
6. WHEN the Game is first opened in a supported browser with a cold cache, THE Game SHOULD display the playable room within 5 seconds on a 10 Mbps connection (design target, not a pass/fail gate).

### Requirement 12: Presentation polish

**User Story:** As a designer or player, I want a legible, atmospheric interface, so that the room, objective, controls and replay groups are easy to find.

#### Acceptance Criteria

1. THE Game SHALL place the room canvas, the objective text, the controls and the Haunt_Control first in the play screen, before any other content.
2. THE Replay_Viewer SHALL show a replay title and SHALL present the Original_View, the overhead ghost trail, the timeline and the inspector as four separate regions, each with a visible label.
3. WHILE the viewport is 1024 px wide or wider, THE Replay_Viewer SHALL keep the time controls reachable without horizontal scrolling, and WHILE the viewport is narrower than 640 px, THE Replay_Viewer SHALL stack the time controls vertically.
4. THE Game SHALL keep the visual order of controls equal to their keyboard focus order, SHALL show a focus indicator with a contrast ratio of at least 3:1 against adjacent colors, and SHALL render text with a contrast ratio of at least 4.5:1 against its background.
5. WHILE the user's reduced-motion preference is set, THE Game SHALL suppress non-essential animation and transitions.
6. WHEN a canvas is scaled to fit its container, THE Game SHALL keep the 16:9 logical aspect ratio of that canvas using CSS scaling only, and the Renderer, the Recording_Schema and the Original_View pixels SHALL remain unchanged.
7. THE Game SHALL load fonts, scripts and images only from the local build, and WHILE a first run is in progress or before it ends, THE Game SHALL show no trails and no solutions.
8. THE Game SHALL contain no decorative filler text.

### Requirement 13: Illustrated foyer and presentation versions

**User Story:** As a designer, I want new runs drawn as an illustrated haunted-manor foyer without changing the room or the old recordings, so that the tool looks like a game while earlier evidence still replays exactly as it was drawn.

#### Acceptance Criteria

1. WHEN a new run is drawn, THE Renderer SHALL draw an illustrated haunted-manor foyer with paneled walls, a patterned floor, a doorway, a readable player silhouette and a brass key with a recognizable bow and teeth, SHALL keep the background contrast lower than the contrast of the Key and the Door_Leaf so that the Key and the door remain the most salient shapes, and SHALL draw no decorative text.
2. THE Renderer SHALL keep the revision A movement, timings, room coordinates and Door_Leaf occlusion geometry unchanged, and a change of art alone SHALL NOT create a new Room_Revision.
3. THE Recording_Schema SHALL define an optional integer field `presentationVersion`, and a Recording without the field SHALL be treated as Presentation_Version 1.
4. WHEN the Recorder finalizes a new run, or the fixture generator regenerates the bundled fixture, THE Recorder SHALL store `presentationVersion` 2.
5. IF an imported Recording declares a Presentation_Version that the build does not support, THEN THE Importer SHALL reject the Recording with a message that names the declared version and the supported versions, and SHALL leave the store unchanged.
6. THE Recording_Schema SHALL keep its schema version unchanged, with `presentationVersion` as its only addition, and every Recording that was valid before this change SHALL remain valid.
7. THE Renderer SHALL provide one deterministic local drawing path per Presentation_Version, with `buildScene` and `drawFrame` selecting the path from the Presentation_Version.
8. THE Game and the Replay_Viewer SHALL use the same drawing function for the same Presentation_Version.
9. WHEN a Recording of Presentation_Version 1 is drawn, THE Renderer SHALL produce draw commands identical to those produced before this change.
10. THE Renderer SHALL draw Presentation_Version 2 without randomness, clock values or remote assets.
11. WHILE the Presentation_Version is 2, THE Renderer SHALL compute the Key_Drawing_State from the drawn silhouette of the Key (bow, shaft and teeth) in the id-buffer, and WHILE the Presentation_Version is 1, THE Renderer SHALL compute it from the bounding rectangle of the Key.
12. WHEN the Replay_Viewer shows a Tick, THE Replay_Viewer SHALL show the Key_Drawing_State stored with that Tick.
13. WHILE the Presentation_Version is 2, THE Renderer SHALL draw no text on the game canvas.
14. WHILE the Presentation_Version is 2, THE Game SHALL expose the objective only as the semantic HTML element `#objective`.
15. WHILE a run is in progress, THE Game SHALL draw no Tick counter and no other debugging number on the canvas.
16. WHEN the Replay_Viewer shows the selected Tick, THE Replay_Viewer SHALL show it only in the inspector outside the Original_View.
17. WHEN the focused tests run, THE test suite SHALL verify that a Presentation_Version 1 Recording, including one without the field, replays with exactly the previous draw commands.
18. WHEN the focused tests run, THE test suite SHALL verify that the draw output of a live Presentation_Version 2 run equals the draw output of the same run after it is saved, reloaded and replayed at every Tick, and that Seek order does not change the output.

### Requirement 15: Two-ghost comparison

**User Story:** As a designer, I want to open two recordings of the same room as two ghosts and inspect each one's original view, so that I can see what the game drew for the key at the same world location in two runs.

#### Acceptance Criteria

1. WHEN the Replay_Viewer opens after Haunt my run, THE Replay_Viewer SHALL display a control labeled "Compare with another run" with the visible keyboard shortcut hint "C", operable by Tab, Enter, Space and the C key, that opens a labeled choice of the other available Recordings (stored, imported and bundled).
2. WHEN the choice lists a Recording whose Room_Revision differs from the Room_Revision of the first Recording, THE Replay_Viewer SHALL list that Recording as unavailable with a message naming both Room_Revisions, SHALL offer comparison only for Recordings of the same Room_Revision, and SHALL keep single-run viewing unchanged.
3. WHILE a Comparison is open, THE Replay_Viewer SHALL draw both paths on the overhead plan with distinct non-color encodings: a different dash pattern per path, a different marker shape per Ghost and per path endpoint, and the text labels "Ghost 1" and "Ghost 2" each followed by the Run_Label and the Origin_Tag, so that the two paths remain distinguishable in monochrome.
4. WHILE a Comparison is open, THE Replay_Viewer SHALL provide a labeled, keyboard-operable Ghost_Selection control (a radio group with one option per Ghost), and THE Replay_Viewer SHALL show the Original_View, the inspector, the timeline markers and the export action for the selected Ghost's own Recording, using that Ghost's own selected Tick, camera, Presentation_Version and Origin_Tag, while the other Ghost keeps its own Tick.
5. WHILE a Comparison is playing, THE Replay_Viewer SHALL advance both Ghosts one Tick per step in lockstep, SHALL hold the Ghost with the shorter Recording at its final Tick, SHALL label that Ghost as "ended" on screen and announce it once, and SHALL apply Seek and step actions to the selected Ghost only.
6. WHILE a Comparison is open, THE Replay_Viewer SHALL keep the single-run behavior for reduced motion (no automatic advance, static trails) and for announcements (no per-Tick announcements), and WHEN the designer changes the Ghost_Selection, THE Replay_Viewer SHALL announce the selected Ghost once.
7. THE test suite SHALL produce a second Recording labeled with the Origin_Tag `scripted-fixture` by driving the real simulator through the same step function and Recorder path as a live run, without hand-written Ticks, in which the player opens the door and then returns to a location that the first Recording's player occupied while the door was closed.
8. WHEN the designer selects a control labeled "Jump to shared location", THE Replay_Viewer SHALL set each Ghost to the Ticks of a Shared_Location measured from the two Recordings (not a hard-coded position or Tick) and SHALL display both world positions and both Ticks as text; IF no Shared_Location exists for the two Recordings, THEN THE Replay_Viewer SHALL disable the control and display an explanation.
9. WHILE a run is in progress and before it has ended, THE Game SHALL display no trail, no Comparison control and no Ghost control.
10. THE Replay_Viewer SHALL word every Comparison statement as what the game drew on screen and SHALL NOT state what a player noticed or intended.

### Requirement 16: Reachable scripted-example comparison

**User Story:** As a judge or designer who ended an ordinary run, I want one obvious action that opens the measured two-fixture comparison and one that brings me back, so that I can reach the demonstration without changing both run selectors by hand.

#### Acceptance Criteria

1. WHEN a run has ended, THE Replay_Viewer SHALL display a labeled, keyboard-operable (Tab, Enter, Space) control "Compare two scripted examples", available in single-run mode and in Comparison mode and independent of which Recording is currently selected.
2. WHEN the designer activates the Scripted_Examples_Action, THE Replay_Viewer SHALL open `fixture-door-and-key` as Ghost 1 and `fixture-door-first-return` as Ghost 2 in a paused Comparison, SHALL set each Ghost to the Tick of the Shared_Location computed by `findSharedLocation` from the saved Recordings (not a hard-coded Tick), and SHALL display the Shared_Location_Status text.
3. WHILE the Scripted_Examples_Action view is open, THE Replay_Viewer SHALL display, near the overhead plan, the text "Scripted examples (not your run, not human playtests)" and, in the label of each Ghost, the `scripted fixture` Origin_Tag text.
4. WHEN the designer activates the Return_Action "Return to my run", THE Replay_Viewer SHALL restore the previous single Recording and its previously selected Tick, SHALL move keyboard focus to the Scripted_Examples_Action control or, if that control is absent, to the previous focus target if it still exists, and SHALL announce the return once, regardless of any change of selected Ghost, Tick or run selection made inside the examples.
5. THE Return_Action SHALL be operable by Tab, Enter and Space.
6. WHEN the designer selects any pair of Recordings, THE Replay_Viewer SHALL keep "Jump to shared location" disabled with the no-overlap explanation if `findSharedLocation` returns null for that pair, including after the Scripted_Examples_Action has been used.
7. WHILE a run is in progress and before it has ended, THE Game SHALL display no Scripted_Examples_Action and no Return_Action.
8. WHEN the designer activates "Jump to shared location", THE Replay_Viewer SHALL produce exactly one announcement through the Announcer, and THE Shared_Location_Status SHALL NOT be a live region.
9. WHEN either Ghost's Tick changes by step, Seek, timeline marker, play, or selection of another run, THE Replay_Viewer SHALL clear the Shared_Location_Status or replace it with the text "Positions changed since the jump".

### Requirement 17: Legible replay evidence layout

**User Story:** As a judge or designer comparing two ghosts at the shared spot on a laptop, I want both canvases fully visible with the controls out of the way and the two ghosts clearly labeled, so that I can see the difference between Ghost 1 and Ghost 2 with two key presses and trust what each image shows.

Origin: Crew finding (room A, build 2326Z). At the shared spot Crew saw the key and closed door in Ghost 1 at Tick 66. ArrowRight selected Ghost 2 at Tick 126 with visible focus. The inspector reported "fully covered". In a viewport about 924 px high the sticky timeline covered the lower half of both canvases even after scrolling 300 px, and long ghost labels covered the path where the two ghosts overlapped.

#### Acceptance Criteria

1. THE Timeline_Controls SHALL be in normal document flow (neither `position: sticky` nor `position: fixed`), or SHALL reserve their actual rendered height in the layout, so that the Timeline_Controls do not overlap the Original_View or the overhead plan at any scroll position at viewport sizes of 1366x768 and 1280x924.
2. WHILE the viewport width is between 1024 px and 1366 px, THE Replay_Viewer SHALL allow the Original_View canvas and the overhead plan canvas each to be scrolled completely into view and SHALL render each at a width of at least 480 px, or at the full available width if that is narrower.
3. WHILE a Comparison is open, THE Replay_Viewer SHALL display the Ghost_Switch adjacent to the Original_View and the overhead plan, so that two presses of ArrowRight or ArrowLeft on the focused Ghost_Switch change the displayed Original_View from Ghost 1 to Ghost 2 and back without scrolling.
4. THE Ghost_Switch SHALL be the existing "Selected ghost" radio group, and WHEN the designer changes the Ghost_Selection through the Ghost_Switch, THE Replay_Viewer SHALL apply the same selection, focus, announcement and state change as before this requirement.
5. THE Replay_Viewer SHALL draw on the overhead plan one Plan_Label per Ghost ("G1" and "G2"), each with a distinct marker shape, so that Ghosts are distinguishable without colour.
6. WHEN the two Ghosts are at the same world position, THE Replay_Viewer SHALL offset the two Plan_Labels so that both remain readable.
7. THE Replay_Viewer SHALL show the Recording name, run label and Origin_Tag text of each Ghost only in the Ghost_Legend and not on the overhead plan canvas.
8. THE Replay_Viewer SHALL associate the Ghost_Legend with the overhead plan through an accessible description.
9. THE Replay_Viewer SHALL scale the Original_View by CSS only, and SHALL leave the Original_View canvas pixels, the Renderer and the Recording format unchanged.
10. WHILE the Scripted_Examples_Action view is open, THE Replay_Viewer SHALL label the main run selector as "My run (returns here)" followed by the label of the Recording that the Return_Action will restore, and SHALL disable the main run selector so that it cannot be mistaken for the selector of Ghost 1.
11. WHILE the Scripted_Examples_Action view is open, THE Replay_Viewer SHALL label each Ghost in the Ghost_Legend with its own run label and the `scripted fixture` Origin_Tag text.
12. WHEN the designer activates the Return_Action from a single-run view, THE Replay_Viewer SHALL restore the exact previous view and label the Return_Action "Return to my run: <label>".
13. WHEN the designer activates the Return_Action and the saved view was a Comparison, THE Replay_Viewer SHALL restore the previous pair, each Ghost's Tick, and the Ghost_Selection, and SHALL label the Return_Action "Return to my comparison: <label 1> and <label 2>".
14. WHEN the acceptance evidence for this requirement is produced, THE evidence SHALL consist of screenshots of the actual page, scrolled, at 1366x768 and at about 1280x924, of each Ghost at the Shared_Location (Ghost 1 at Tick 66 and Ghost 2 at Tick 126 for the bundled fixtures), showing both canvases unobstructed by the Timeline_Controls and the Ghost_Switch operable, and SHALL be tied to the build identifier.

## Milestone 4: First blind revision-A cohort preparation

Requirement 18 prepares one opt-in route for a facilitator to run first-time players through revision A. It is separate from Milestone 1 (one-room loop), Milestone 2 (two-ghost comparison) and Milestone 3 (post-run import). It runs no study and collects no data by itself.

### Requirement 18: Opt-in blind playtest entry (?mode=playtest)

**User Story:** As a facilitator, I want an opt-in route that starts a run only when the participant chooses to, with the same two-minute limit for everyone and an unambiguous ending, so that first-time players can be observed on revision A without hints and without a timeout being read as a success.

#### Acceptance Criteria

1. WHEN the page loads with the query `?mode=playtest`, THE Game SHALL show a start screen before any run starts, containing the goal text "Find the brass key and leave." as the only goal text, the movement, pickup and end-run controls, and a statement that anonymous movement and interactions are kept on this device and that exporting is optional.
2. WHILE the start screen is shown, THE Game SHALL omit the room drawing, the Haunt my run control, any ghost, replay, import or comparison control, and any hint about the door, the key position or what the replay shows.
3. WHEN the start screen loads, THE Game SHALL move keyboard focus to a button labeled "Begin run" that activates on Enter and on Space.
4. THE Begin_Run button SHALL be the sole start of the Recorder and of the room reveal.
5. WHILE the Begin_Run button has not been activated, THE Game SHALL simulate no Tick, record no Tick, ignore all game keys and leave the room canvas undrawn.
6. IF the start screen stays open without Begin_Run being activated, THEN THE Game SHALL leave the saved-run count unchanged and SHALL create no Recording.
7. WHILE a Playtest_Mode run is in progress, THE Game SHALL count active play in simulated Ticks, so that wall-clock time with the tab hidden or the run paused adds no Ticks.
8. WHEN a Playtest_Mode run reaches 3,600 simulated Ticks (the Time_Limit, the same for every participant), THE Game SHALL finish the run exactly once and save the Recording.
9. WHEN the player activates End run in Playtest_Mode, THE Game SHALL finish the run as in Requirement 2.4.
10. WHEN the player reaches the exit with the key in Playtest_Mode, THE Game SHALL finish the run as before this requirement.
11. WHEN a Playtest_Mode run ends, THE Game SHALL show one Ending_Kind text in the post-run end text, in addition to the existing text that the run is saved on this device: "Exit reached with the key" for a successful exit, "Ended early by the player" for End run, and "Time limit reached (2:00), key not collected" or "Time limit reached (2:00), key collected but exit not reached" for the Time_Limit, as appropriate.
12. THE Game SHALL NOT present a Time_Limit ending as a success.
13. WHEN a run reaches the Time_Limit, THE Recorder SHALL append a `time_limit_reached` Semantic_Event at the final Tick, followed by the `run_ended` event at the same Tick with the next sequence number.
14. WHEN a run ends early, THE Recorder SHALL record `run_ended` without `time_limit_reached`, and WHEN a run ends by exit, THE Recorder SHALL keep `exit_reached` as before.
15. THE Recording_Schema SHALL accept `time_limit_reached` as an allowed event name, and THE Importer SHALL continue to accept Recordings that do not contain it.
16. THE Replay_Viewer SHALL show, for the selected Recording in the inspector and in the run list, the Ending_Kind text derived from the Recording's events, and SHALL show "Ended" without an Ending_Kind claim for Recordings that have no `exit_reached` or `time_limit_reached` event and whose end cannot be classified from events.
17. THE Recorder SHALL tag Recordings from Playtest_Mode with origin `human`, so that the "unverified self-play" label, the origin and consent semantics, importing, exporting and the wording that importing is not consent for a public demo stay unchanged.
18. THE Game SHALL label each Playtest_Mode run in the run list anonymously as "Run N", where N is a positive integer, and SHALL show no participant name.
19. WHEN the page loads without `?mode=playtest`, including the default route and `?mode=reviewer`, THE Game SHALL start the run on page load and apply no 3,600-Tick limit, as before this requirement.
20. THE Game SHALL leave room geometry, Presentation_Version 2 appearance, existing Recordings and the Recording_Schema unchanged, apart from the added optional event name.
21. THE Game SHALL include no recruitment feature and no remote transfer of Recordings, and THE repository SHALL contain no participant data.
22. WHEN the acceptance evidence for this requirement is produced, THE evidence SHALL consist of a scripted local browser check tied to the Build_Identifier that covers (a) idle before Begin_Run, with no run and no Recording after a wait, (b) a Time_Limit ending or an early end, and (c) reopening that run through Haunt my run and the saved run list.

## Milestone 5: Crew-driven wording and the replay-check save hook

Requirement 19 applies two wording fixes from the Crew feedback (12:06 and 12:34 Sydney, recorded in HANDOFF.md) to the development build and adds a project-local save hook that runs a quick replay check. It changes no room geometry, drawing, Recording or Recording_Schema. The frozen cohort build is never modified.

### Requirement 19: Crew-driven wording and the replay-check save hook

**User Story:** As a designer and facilitator, I want the Export and Import controls and the playtest welcome panel to say what they do, and a save hook that re-runs the replay check, so that nobody has to guess what a control does or when the two minutes start, and so that a broken replay is caught when I save the viewer or replay code.

#### Acceptance Criteria

1. THE Replay_Viewer SHALL display, adjacent to the Export control, visible text stating that Export downloads the selected replay's recording as a JSON file, SHALL associate that text with the Export control through `aria-describedby`, and SHALL keep the Export control's accessible name unchanged.
2. THE Replay_Viewer SHALL display, adjacent to the Import control, visible text stating that Import adds a recording to this browser only and that the current replay stays open, SHALL associate that text with the Import control through `aria-describedby`, and SHALL keep the Import control's accessible name unchanged.
3. WHEN a Recording is imported, THE Replay_Viewer SHALL keep the current replay open and SHALL send 0 Recordings to any server, as the Import text states.
4. THE Replay_Viewer SHALL keep the sentence "Importing a recording is not consent to use it in a public demo." visible near the Import control.
5. WHILE the page is in Playtest_Mode and the run has not begun, THE Game SHALL display in the welcome panel the sentence "Choosing Begin starts two minutes of play.".
6. WHILE the page is in Playtest_Mode and the run has not begun, THE Game SHALL keep in the welcome panel the neutral goal text, the list of controls, the statement that play is anonymous and stays local, and the optional-export statement, and SHALL contain no hint about the key location or the door.
7. THE development build SHALL be the only build changed by criteria 1 to 6, and THE Cohort_Copy of build 0.0.0+20261125T0137Z, served read-only on port 4174, SHALL remain byte-identical to its state before this requirement.
8. THE repository SHALL contain a tracked file `.kiro/hooks/replay-check.json` that defines one Replay_Check_Hook with version `v1`, event `PostFileSave`, a file-path matcher regular expression that matches `src/ui/viewer.ts` and every file in the `src/replay` module with both `/` and `\` path separators, and a command that runs the npm script `test:replay:quick`.
9. THE Replay_Check_Hook file SHALL contain no machine-specific path and no shell-specific syntax.
10. THE npm script `test:replay:quick` SHALL run a deterministic replay and seek check that uses the bundled scripted fixtures, no network, no wall-clock time and no random seed, and SHALL exit with a non-zero code when the check fails.
11. THE hook evidence SHALL separate three states: configured (the file exists and the IDE lists it), manually run (the command run by hand succeeded), and fired (the IDE ran the hook after a matching save).
12. WHEN a hook fire is claimed, THE hook evidence SHALL cite host evidence that a save of a matching file dispatched the Replay_Check_Hook and that the hook's command produced a result, and SHALL name the saved file and the time.
13. IF the IDE session must be reloaded to discover the Replay_Check_Hook, THEN THE hook evidence SHALL state that the reload is needed and that the hook is not yet fired, and the hook file and the wording edits SHALL stay in place for a later matching save.
14. THE HANDOFF.md file SHALL record the Crew feedback (12:06 and 12:34 Sydney), the actual hook trigger evidence, the verified build identifier, and the limits of that evidence.
15. WHEN the focused tests run, THE test suite SHALL verify the visible Export and Import text, the `aria-describedby` links, the unchanged accessible names, the retained consent notice, the new welcome sentence, the retained welcome content, the unchanged spoiler test, and the shape and matcher of the hook file against sample Windows and POSIX paths.

## Out of Scope for This Milestone

- More than two simultaneous Ghosts, and silhouettes for several runs.
- Room revision B, the Key moved to the lit coat rack, and any revision comparison or results table.
- Blind-playtest metrics (unaided key collections over all starters, median time to first pickup) and the sample-size reporting they need.
- Heatmaps, a room editor and additional rooms.
- Claims about what a player noticed or intended.
- The Kiro hook task (now Milestone 5, Requirement 19, only for the replay-check save hook).
- Publication and deployment of the site.
- Human playtests.
- Crew review.
- Milestone 3 (done, 25 November 2026): post-run JSON file picker for importing shared playtests (Requirement 7.3-7.6 and 7.9-7.15 in the post-run UI).

## The Belfry Drop – the 2D judge demonstration

A level designer can see a lower landing on the full map. Could the player see any of its top surface when they left the upper ledge? Answer this for one recorded crossing.

1. A visitor can play a short crossing or inspect a clearly labelled scripted attempt. Both paths use the playable room’s simulation and renderer.
2. At takeoff the designer can inspect the full level, the recorded path, the player’s camera bounds and the original player view at the same tick. Stepping or scrubbing updates them together.
3. Derive when the landing surface first enters the recorded viewport from the saved frames and room geometry. Report the time relative to takeoff. Handle a run ending before takeoff or before the landing enters view.
4. Let the designer preview a lower camera at that exact tick. Identify it as a proposed framing. The saved movement, level geometry and original camera remain available for comparison.
5. The archived foyer and its recordings remain accessible. The frozen foyer study is separate from the new demonstration.

## The Midnight Archive

Can the player see a wall seal long enough to identify the matching door? In this top-down case, the seal's ink wakes on a repeating pulse. A flashlight beam reveals it, and stone columns interrupt the beam.

1. Movement and aim are independent. A player can walk around the occluder, aim again, wait for another pulse, and try either marked exit.
2. Record the actual position, aim, tick and layout. The player’s replay uses the same renderer that drew the live room. Distinguish a dormant seal, a beam that misses, a blocked beam, partial illumination and full illumination.
3. A designer can step through a recorded crossing, see the pillar's shadow, and compare a remounted seal at the same position, aim and clock time. Derive continuous fully illuminated intervals from the frames.
4. Identify scripted examples and the layout used during play. Preserve existing Belfry and foyer links.
5. Level-edit fidelity. A level edit, such as the remounted seal or a proposed Belfry camera, may change what is visible. It must not change the recorded run. At any tick, and in any seek order, the recorded movement, aim, original camera and original player view are repeatable. Evidence: tests/replay/level-edit-fidelity.test.ts, on the exported Cedar and Robin original-room recordings and the Belfry fixture.
