# The moments row: what was checked afterwards

Kiro CLI wrote this change from `prompt.md` (default mode, 17 minutes, 32.97 credits; `answer-1.md`), then did what `review-1.md` asked (7 minutes, 15.35 credits; `answer-2.md`). This note is the separate check made on its result before it was merged, on 4 December 2026.

## Why it was needed

The project's owner, looking at the Archive replay, the six-walks screen and the TideWire screen, wrote: "The navigation to points on the timeline seems to be laid out differently between replays? It is confusing". The buttons that jump to a moment sat in a different place and were drawn differently on each screen. The rule they now follow is in `.kiro/steering/replay-screens.md`.

## What was run

- `npx tsc --noEmit`: exit 0. `npm test`: 76 files, 848 tests, all passed (834 before). `npm run build`: built.
- Kiro's browser check, `tests/browser/moments-row.mjs`: 129 of 129.
- A second browser check written without reading Kiro's: 163 of 163, in headless Chrome at 1280 and 375 px wide, on the Belfry, the Archive's Robin replay (comparison closed and open), the Archive's pillar replay, six walks, TideWire and the capture screen with the video sample pair. On each screen it checks that the moment buttons are there and drawn with the diamond; that their row is directly under the timeline with nothing between; that the first button starts at the timeline's left edge; that the comparison toggle, where the screen has one, is in the same row and ends at the timeline's right edge; that the timeline and the row are above the first picture; that the track has one pin per moment button; that nothing else is in the row, no button overlaps another, the page does not scroll sideways, the buttons are at least 44 px tall at phone width, and the page reports no errors. On the capture screen it also presses the last moment and checks that its pin and its button fill.
- The existing browser checks on the same build: `capture-video` 32 of 32 frames exact, `capture-tracked` no failures, `capture-set` no failures, `external-captures` verified, `belfry-evidence` 27 of 27, `home-link` 92 of 92.
- The pictures from the second check were looked at by eye at both widths.

## What the first check found, and its fix

After the first run the capture screen still differed from the others: its timeline was under its pictures and its table, about 740 px down at 1280 × 900, and its track showed no pins for its moments. After the review the timeline is at 697 to 762, the moments row at 767 to 803 and the first picture at 878; the track has two pins for the sample pair's two moments, and pressing "landed" fills the second pin and its button.

## Left as it is

- TideWire has no timeline, so its moments row comes first under the heading.
- At phone width the Belfry keeps its own three-column row; the other rows wrap.
- The capture screen's timeline still starts about 700 px down at 1280 × 900, because its file pickers and sample buttons come before the viewer.
- On six walks the track shows one pin, for the walk on screen, while the row holds one button per finding. The second check does not count pins there.

## Not checked

- Any browser but Chrome, a real phone, a screen reader.
- A capture whose build A has no marks, a Belfry run with one moment, an Archive walk with no blocked-sign moment.
