# How to record your own game: what was checked afterwards

Kiro CLI wrote this change from `prompt.md` (default mode, 25 minutes, 24.29 credits; `answer-1.md`). This note is the separate check made on its result before it was merged, on 4 December 2026.

## Why it was needed

The site ships a recorder that any canvas game can use, but a visitor only met it inside the demo games. The project's owner asked: "Can we explain or link to the explanation of how that works in the demo site, likely as part of the record flow. It can be low priority info but discoverable for someone wondering how you would actually use this outside of the demo example."

## What was run

- `npx tsc --noEmit`: exit 0. `npm test`: 77 files, 874 tests, all passed (860 before). `npm run build`: built.
- Kiro's browser check, `tests/browser/own-game-howto.mjs`: 39 of 39.
- A second browser check written without reading Kiro's: 114 of 115, in headless Chrome at 1280 and 375 px wide. It checks that the section on the capture screen is closed at first, sits directly after "No capture yet?", opens when its heading is pressed, names its limits, and does not make the page scroll sideways; that the download link serves the recorder; that arriving at `#capture-own-game` shows it open with focus on its heading; that both demo game pages and both play screens (the Belfry by **Play the crossing** and by **Record a playtest**, the Archive by **Record a playtest**) carry the line, and that following it lands on the capture screen with the section open.
- The same check does what the section's lines say, with the file the download link serves, on a canvas that is drawing: `createRecorder`, `start`, `mark('takeoff')`, `stop`, then the file. It got a video capture named `my-game-a.poltergeist.zip` with the mark and with pictures in it (96 and 149 at the two widths on the first run).
- The other browser checks on the same build: `moments-row` 129 of 129, `guide-step-3` 28 of 28, `home-link` 92 of 92, `capture-video` 32 of 32 frames exact, and the two earlier second checks 163 of 163 and 54 of 54.
- The pictures from the second check were looked at by eye at both widths.

## The one check that did not pass, and why it was left

At 1280 px the Archive's line is the last thing in the controls panel beside the game view, not under the game view, so it is not "below every other control" as the check measures it (line at 501, game view ends at 666). It is last in tab order and after every button. Kiro kept it in the panel because a third item in that two-column layout would have made a row of its own. Left as it is.

## What the check changed

A recording 1.4 seconds long, made with the section's own lines, saved a capture with no pictures: in headless Chrome the first video picture came 1.8 seconds after `start()` on first use, and 0.04 seconds on a later one. Step 3 now says to play for at least a few seconds. That sentence is the reviewer's, in its own commit.

## What Kiro corrected in the brief

- The first paragraph said the recorder records "the keys and pointer events that reach" the canvas. Keys are read from the canvas or from a `keyTarget` you choose; the text says so.
- The last comment in the lines now reads "(or .json)", because `save()` names a `.poltergeist.json` file where the browser cannot record video.
- The line is left off a play screen opened for a playtester, where Home is hidden too.

## Not checked

- Any browser but Chrome, a real phone, a screen reader.
- Whether the lines work in a game other than the test canvas above. The recorder's own trial on TideWire is in `evidence/recorder-v2-20261204/RESULT.md`.
- `tests/browser/judge-entry-evidence.mjs` fails 2 of 33 with and without this change, by Kiro's account: it still expects the Archive on the default address, which now opens the Belfry. Not run here.
- "See how" is green on the Archive's play screen and pale on the Belfry's. Not changed.
