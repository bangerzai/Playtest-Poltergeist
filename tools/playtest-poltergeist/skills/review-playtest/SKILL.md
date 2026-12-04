---
name: review-playtest
description: Inspect the first missed hook in a TideWire touch recording, open the game screenshots, and compare recovery across supplied builds. Read Poltergeist captures (.poltergeist.json or .poltergeist.zip) from any game recorded with the Poltergeist recorder, and say what was drawn at a mark in each build.
---

# Review a recorded playtest

Start with the workspace-relative journal supplied by the designer. Call `review_touch_run` with the recovery window they specify. The journal numbers every step, including waits. Gesture numbers count deliberate inputs.

Open the saved first-miss and next-input screens with `read_playtest_frame`. Name the recorded control, quote the game's feedback, and cite the relative image paths. If a frame is missing, say which claim rests on the journal alone. Attribute written intentions to the pilot. Distinguish what the pilot tried from what the game registered.

For a comparison, pass the supplied journal paths and build assignments to `compare_touch_runs`. Count from each run's first eligible miss. Report the window, denominators and eventual attachment separately. Identify simulated pilots as such. A matching input supports a case study. An effect on recovery requires evidence across runs.

## Review a capture

Use these tools when the designer supplies a `.poltergeist.json` or `.poltergeist.zip` path, from any game recorded with the Poltergeist recorder. Paths are relative to the game workspace.

Start with `describe_capture`. It lists the game, build, format version, length, marks with their occurrences, and every tracked thing with whether the game ever reported what covers it. Pick the moment from the marks it lists.

Call `capture_moment` with a mark label (and `occurrence`, counting from 1) or a time `t` in milliseconds. Quote each thing's state word exactly as returned: fully drawn, partly drawn, fully covered, inside the view, partly inside the view, outside the view, unknown or absent. Give the distance or share from its sentence, such as "outside the view, 30 px below the screen", and the timing when it next becomes fully drawn or fully inside the view. Where cover was not reported, the tool says inside the view, not drawn. Keep that word. Report nearby inputs with their denominator, for example 2 of 41 inputs within half a second.

For two builds, call `compare_captures` with `a`, `b` and the mark. Quote the app's match sentence, then set each thing's state and sentence for build A and build B side by side. Write "not reported" where a build never tracked that name. Name each build and its frame number and time.

Open the picture with `read_capture_frame`. A version 1 capture returns the JPEG on screen at that moment. A version 2 capture keeps its pictures inside the video, so cite the frame number and time and point the designer to the capture screen (`?mode=judge&replay=capture`).

Quote the `basis` string with any statement about what was drawn. Describe what was drawn, never what a player noticed. Give every count with its denominator, such as frames, samples or runs. One pair of captures is a case study. If a tool refuses, pass its sentence on, including the list of marks the capture does have.
