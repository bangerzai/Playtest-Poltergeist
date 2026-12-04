# Review of the moments row, from trying it

Your change does what the brief asked. A second browser check, written without reading yours, passes 139 of 139 at 1280 and 375 px wide across the Belfry, both Archive replays (comparison closed and open), six walks, TideWire and the capture screen, and the pictures look right at both widths. Keeping the Belfry's phone grid for the Belfry only was the right call.

Two things on the capture screen, both about the same complaint ("laid out differently between replays"). You were right that the brief was wrong about its pins.

## 1. The capture screen's timeline is below the pictures; everywhere else it is above them

On the Belfry, the Archive, and six walks the order is: heading, timeline, moments row, pictures. On the capture screen (`?mode=judge&replay=capture`, then **Open the video sample pair**) the pictures, the maps, the "Both at…" sentence, the outline button and the table all come first, and the timeline and its moments row are last: at 1280 × 900 the timeline sits about 740 px down, under the table.

Put the capture screen's timeline, its moments row and its keys hint first in the viewer, above the pictures, as on the other replays. Nothing else moves. Check the sample set view (`captureSet`) still sits where it did.

## 2. The capture screen's track shows no pins for its moments

Before your change the mark buttons floated at their times, so a person could see where each moment was. Now nothing shows that. The other timelines draw a diamond pin on the track at each moment (`.replay-pins` in `replayTransport`, `src/ui/replayDesk.ts`), filled when the playhead is on it.

Draw the same pins on the capture screen's track, one per mark of build A at its time, using the same markup and styles, filled when the playhead is at that mark. Keep the orange input ticks as they are.

## Checks

- Extend `tests/replay/moments-row.test.ts` and `tests/browser/moments-row.mjs`: on the capture screen the timeline is above the first picture; there is one pin per moment button; each pin's centre is at its mark's share of the track, within 2 px; pressing a moment button fills that pin.
- Run the whole verification again (`npx tsc --noEmit`, `npm test`, `npm run build`, the browser check on port 4194 with `--host 127.0.0.1`, and `capture-video.mjs`, `capture-tracked.mjs`, `capture-set.mjs`) and give the numbers. Do not commit.

If either item needs more than a small change, stop and say so.
