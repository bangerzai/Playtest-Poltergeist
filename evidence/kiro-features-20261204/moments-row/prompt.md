# The buttons that jump to a moment sit in a different place on every replay

## What a person hit

The project's owner used the live demo, moved between replays with the Recording menu, and wrote, with three screenshots:

> The navigation to points on the timeline seems to be laid out differently between replays? It is confusing

The entry is judged today. Keep this to moving and restyling what is there. No new features.

## What is true now (read from the code and the live site at 1280 px wide)

| Screen | Address | Where the moment buttons are |
| --- | --- | --- |
| Belfry replay (`src/belfry/app.ts`) | `?mode=judge` | One row directly under the timeline: `Takeoff`, `Landing appears` on the left with a diamond mark, `Compare cameras` on the right. Row class `replay-actions`, buttons `replay-mark`, toggle `replay-compare`. |
| Archive replay: Robin, the pillar crossing, a person's own run (`replay()` in `src/lantern/app.ts`) | `?mode=judge&replay=lantern&walk=robin`, `?mode=judge&replay=lantern` | Under the timeline the row starts with the comparison toggle on the **left** (`Compare a level change` / `Close comparison`), then `Test an edit on six walks`. The one moment button, `Jump to the blocked sign`, is at the far **right**, has no diamond, and only exists while the comparison is open, although the timeline shows its pin all the time. |
| Six walks (`src/lantern/walkStudy.ts`) | `?mode=judge&replay=study` | The moment buttons (`Cedar loses 3.00 s`, `Robin gains 1.10 s`) are **above** the timeline, with their own diamond drawn a different way (`.study-findings` in `src/styles/replayDesk.css`). |
| TideWire screenshots (`src/ui/framePair.ts`) | `?mode=judge&replay=tidewire` | No timeline. `Approach`, `Tap Hook`, `Rise` sit under the heading as plain buttons with no diamond (`.capture-controls`). |
| Capture screen (`src/capture/captureDesk.ts`) | `?mode=judge&replay=capture`, then **Open the video sample pair** | Mark buttons float **above** the timeline at their time positions (`.capture-marks`, absolutely positioned in `src/capture/captureDesk.css`). |

## The one rule to build

On every replay screen there is one **moments row**, directly under the timeline. Where a screen has no timeline (TideWire), the row is the first thing under the heading, where the timeline would be.

- **Left:** the buttons that jump to a moment, in time order, each drawn the same way: the outlined diamond that the Belfry uses, filled when the playhead is at that moment or that moment is the selected one.
- **Right:** the comparison toggle, where the screen has one, drawn as the Belfry's is (`+` closed, `−` open).
- Nothing else is in that row.

Use the Belfry's classes (`replay-actions`, `replay-mark`, `replay-compare`) so there is one set of styles, and remove the styles that only existed to draw the other versions.

Screen by screen:

1. **Belfry:** the reference. Do not change it.
2. **Archive replay:** the row becomes `Blocked sign` on the left (the same button, id `la-mark-reveal`, now always shown when the walk has that moment, with the diamond, and filled when the playhead is on it), and the toggle `la-compare` on the right. The things that belong to the comparison move to a second row shown only while it is open, laid out like the Belfry's row under its comparison (`replay-camera-actions`): the sentence about the revised level, `Play the changed room`, and `Test an edit on six walks` at the right end. Keep every id.
3. **Six walks:** the timeline comes first, then the row with the finding buttons, then the stage. The `Level edit` row stays above the timeline: it chooses what is being compared, not a moment.
4. **TideWire:** the three step buttons become moment buttons in a moments row. Keep `aria-pressed` and the ids. The file inputs on the "Open your own game screenshots" screen are not moments: leave them as they are.
5. **Capture screen:** the mark buttons become an ordinary moments row under the timeline, in time order, no longer floating at their time positions. The pins on the track already show where they are. If this needs more than moving the row and dropping the absolute positioning, stop and say so instead of redesigning the screen.

Then write the rule down once as a short steering file, `.kiro/steering/replay-screens.md`, so the next screen follows it.

## What must not change

- Any id, any label the submission's instructions name (`Compare cameras`, `Test a sign edit on six walks`, `Move the sign`, `Repeat the sign`, `Approach`, `Tap Hook`, `Rise`, `Record a playtest`, `Open the sample pair`, `Open the sample set`), what any address opens, and what any button does.
- The ghost guide (`src/ui/ghostGuide*.ts`, `src/ui/ghostGuide.css`) and its targets on the Belfry screen. Another change is being made there at the same time: do not edit those files.
- `.kiro/steering/replay-evidence.md`.

## Layout that must hold

At 1280 px and at 375 px wide, on each address in the table (and on the capture screen after opening the video sample pair):

- Where there is a timeline, the moments row is the next visible thing under it.
- The first moment button's left edge is at the timeline's left edge, within 1 px.
- At 1280 px, where there is a comparison toggle, it is in the same row and its right edge is at the timeline's right edge, within 1 px.
- No button overlaps another, the page does not scroll sideways, and at 375 px every button in the row is at least 44 px tall.
- Every moment button shows the diamond.

## Checks to write

- Unit tests beside the existing ones in `tests/replay/` for each screen's order (timeline, then moments row), the classes, the Archive replay's moment button being present with the comparison closed, and the second row's contents appearing only with the comparison open. Update any existing test that asserted the old order, and say which.
- One browser check, `tests/browser/moments-row.mjs`, written like `tests/browser/capture-set.mjs` (puppeteer-core, `POLTERGEIST_URL`), that measures the list under "Layout that must hold" at both widths and also presses each moment button once and checks the timeline moved to that moment (or, on TideWire, that the pictures changed). One line per check, a final count, non-zero exit on any failure.

## Verification, in this order

1. `npx tsc --noEmit`
2. `npm test` (834 tests passed before this change; none may be lost)
3. `npm run build`
4. Serve the build with `node node_modules/vite/bin/vite.js preview --port 4194 --strictPort` and run the new browser check against `http://127.0.0.1:4194/`.
5. Against the same server run the existing browser checks that touch these screens and say what each printed: `tests/browser/belfry-evidence.mjs`, `tests/browser/capture-video.mjs`, `tests/browser/capture-tracked.mjs`, `tests/browser/capture-set.mjs`, `tests/browser/external-captures.mjs`. Where one fails only because it asserted the old layout, update it and say so; where one failed before your change too, say that and leave it.

Other work on this machine uses other ports: stop only the server you started, by its own process id, and never stop a process by name.

## Final answer

Say what you changed file by file, what each check printed (numbers, not adjectives), anything in this brief you judged wrong and why, and anything you could not verify. Do not commit: leave the changes in the working tree.
