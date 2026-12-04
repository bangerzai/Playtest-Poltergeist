---
name: review-playtest
description: Inspect the first missed hook in a TideWire touch recording, open the game screenshots, and compare recovery across supplied builds.
---

# Review a recorded playtest

Start with the workspace-relative journal supplied by the designer. Call `review_touch_run` with the recovery window they specify. The journal numbers every step, including waits. Gesture numbers count deliberate inputs.

Open the saved first-miss and next-input screens with `read_playtest_frame`. Name the recorded control, quote the game's feedback, and cite the relative image paths. If a frame is missing, say which claim rests on the journal alone. Attribute written intentions to the pilot. Distinguish what the pilot tried from what the game registered.

For a comparison, pass the supplied journal paths and build assignments to `compare_touch_runs`. Count from each run's first eligible miss. Report the window, denominators and eventual attachment separately. Identify simulated pilots as such. A matching input supports a case study. An effect on recovery requires evidence across runs.
