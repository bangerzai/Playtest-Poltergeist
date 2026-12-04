# Replay screens: the moments row

Every replay screen has one **moments row**, directly under the timeline (`.replay-transport`). A screen without a timeline puts the row first under its heading, where the timeline would be. The timeline and its row come before the pictures.

- **On the track:** one `.replay-pins i` per moment at its share of the track, `at-moment` when the playhead is on it (as `replayTransport` in `src/ui/replayDesk.ts` draws them).
- **Left:** the buttons that jump to a moment, in time order. Each is a `button.replay-mark`, which draws the outlined diamond. Add `at-moment` when the playhead is on that moment or the moment is the selected one; that fills the diamond.
- **Right:** the comparison toggle, where the screen has one: `button.replay-compare`, with `aria-pressed`. It draws `+` closed and `−` open and sits at the row's right end.
- Nothing else goes in the row. Things that belong to an open comparison go in a second row under it, `.replay-camera-actions`, hidden while the comparison is closed.
- The row is a `div.replay-actions` inside a `.replay-desk`, so there is one set of styles in `src/styles/replayDesk.css`. Do not add a screen-specific variant of the row, the buttons or the diamond. The one exception is the Belfry's three-column row on phones (`#belfry .replay-desk .replay-actions`), kept so the reference screen did not change; other rows wrap with the toggle at the right.
- Controls that choose what is compared (a level edit, file inputs) are not moments. They stay outside the row.

The measured layout (row under the timeline, first button at the timeline's left edge, toggle at its right edge at 1280 px, 44 px targets at 375 px) is checked by `tests/browser/moments-row.mjs`. Add each new replay screen to its `SCREENS` list and to `tests/replay/moments-row.test.ts`.
