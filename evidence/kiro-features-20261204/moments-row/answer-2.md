Kiro CLI, default mode, model claude-opus-5.5, run 2 (resumed), 7 minutes, 15.35 credits, status success.

Now extend the unit test's capture section.
The server on 4194 (pid 26668) is still serving `dist`, which was just rebuilt; now the browser checks.
I fixed both review items on the capture screen. Its timeline and moments row now come before the pictures, and its track draws a diamond pin for each moment. Everything passes. Nothing is committed.

**There is no `.kiro/specs/moments-row/tasks.md`.** The only task lists in `.kiro/specs/` belong to other features. I didn't create one, so nothing was checked off. I worked from `review-1.md` instead.

## What changed, file by file

### Earlier work, from before the cut-off (I checked each file is in this state)
- **`src/lantern/app.ts` (Archive replay):** the row under the timeline (`#la-comparison-actions`) now holds `Blocked sign` (`la-mark-reveal`) on the left and `la-compare` on the right. The button shows even with the comparison closed and fills when the playhead is on it. A second row, `#la-findings`, shows only while the comparison is open: the sentence about the revised level, `Play the changed room`, then `la-six-walks` at the right end. Every id is kept.
- **`src/lantern/walkStudy.ts` (Six walks):** the order is now level edit, timeline, moments row, stage. The finding buttons draw the diamond and fill when selected.
- **`src/ui/framePair.ts` (TideWire):** `Approach`, `Tap Hook` and `Rise` are now moment buttons in a row first under the heading. Ids and `aria-pressed` are kept. The file inputs on "Open your own game screenshots" are unchanged.
- **Styles:** `src/styles/replayDesk.css` is the one set of styles for the row. I removed the styles that only drew the old versions, from it, `src/capture/captureDesk.css` and `src/lantern/style.css`.
- **`.kiro/steering/replay-screens.md`:** the rule, written down.
- **Tests:** added `tests/replay/moments-row.test.ts` and `tests/browser/moments-row.mjs`. I updated `tests/browser/external-captures.mjs`, which looked for the old TideWire layout.

### This round
- **`src/capture/captureDesk.ts`:**
  - The timeline, its moments row and the keys hint now come first in the viewer, above the pictures.
  - The track draws one pin per mark of build A, using the same markup and styles as the other timelines. A pin fills when the playhead is at its mark. The orange input ticks are unchanged.
- **`src/capture/reportTable.ts`:** this was a one-line change. The report table used to be placed just above the timeline. It now goes just after the "Both at…" sentence, so it stays under the pictures where it was.
- **`tests/replay/capture-set-desk.test.ts`:** one existing test listed the capture screen's ids in the old order, with the timeline after the pictures. I updated it to the new order. The sample set view still sits directly above the viewer; its own test checks this and passes.
- **`tests/replay/moments-row.test.ts`:** two new tests:
  - the timeline comes before the first picture and the report comes after the pictures;
  - there is one pin per moment at its share of the track, and pressing a moment fills only its pin.
- **`tests/browser/moments-row.mjs`:** now also checks, on every screen with a timeline:
  - the pin count;
  - that each pin's centre is within 2 px of its moment's place on the track;
  - that pressing a moment fills that pin and no other.

  On the capture screen it also checks that the timeline is above the first picture. On Six walks the track shows one pin, for the walk on screen, so the check expects 1 there.
- **Steering file:** added a line saying each moment has a pin on the track and that the timeline and its row come before the pictures.

## What each check printed

1. `npx tsc --noEmit`: exit 0.
2. `npm test`: 76 files, 848 tests passed. That is 834 before the change plus 14 new; none were lost.
3. `npm run build`: built, exit 0.
4. `moments-row.mjs` on port 4194: 129 passed, 0 failed, 129 checks.
   - On the capture screen at 1280 px, the timeline ends at 762 px and the first picture starts at 844 px. At 375 px they are at 1271 and 1378 px.
   - Every pin's centre was 0.0 px from its place on the track.
5. The existing browser checks:
   - `belfry-evidence.mjs`: 27 of 27 passed.
   - `capture-video.mjs`: 32 of 32 frames exact, 0 failures.
   - `capture-tracked.mjs`: 4 states, 0 failures. In all four, build a's landing is outside the view and build b's is fully drawn.
   - `capture-set.mjs`: 0 failures. 6 of 6 pictures exact at takeoff and 4 at landed, no sideways scroll at 375 px.
   - `external-captures.mjs`: printed `poltergeist-tidewire-touch-035.png verified`.

All five also passed before my first change, so none needed updating for the layout except `external-captures.mjs`.

## Where I departed from the brief

- **The capture timeline still starts about 760 px down at 1280 × 900.** The file pickers, the sample-set zone and the status lines come before the viewer, and the review asked me to move only what is inside the viewer.
- **The filled pin sits partly under the ghost playhead on the capture track.** The ghost is centred on the playhead, and the pin shows just below it. On the other screens the slider's thumb overlaps a filled pin in the same way.
- **The server command:** I started it with `--host 127.0.0.1`. I stopped it by its own process id (26668).

## Not verified

- I didn't test a capture whose build A has no marks. In that case the row is hidden and no pins are drawn, but only the code says so.
- I didn't run the browser checks in any browser other than Chrome 158.
