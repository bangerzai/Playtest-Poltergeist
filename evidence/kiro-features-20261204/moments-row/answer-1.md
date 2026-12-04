Kiro CLI, default mode, model claude-opus-5.5, run 1 (first), 17 minutes, 32.97 credits, status success.

Baseline run of the five existing browser checks before any change.
Now the Archive replay.
Now the shared styles in `replayDesk.css`.
Now the verification sequence.
Every replay screen now has the same moments row directly under the timeline: moment buttons with the Belfry diamond on the left, the comparison toggle on the right. All the checks pass. Nothing is committed.

## What changed, file by file

- **`src/lantern/app.ts` (Archive replay):** `#la-comparison-actions` is now the moments row (`replay-actions`). It holds `la-mark-reveal` on the left and `la-compare` (`replay-compare`) on the right.
  - `la-mark-reveal` is relabelled `Blocked sign` and gets the `replay-mark` class. It shows whenever the walk has that moment and fills when the playhead is on it.
  - `#la-findings` became a second row (`replay-camera-actions`) right after the moments row: the sentence, `Play the changed room`, then `la-six-walks` at the right end. It is still hidden while the comparison is closed.
  - All ids and the toggle's `aria-controls` are unchanged.
- **`src/lantern/walkStudy.ts` (Six walks):** the order is now level edit, timeline, moments row, stage. The finding buttons are `replay-mark`, and `at-moment` follows `aria-pressed`. I gave the row the id `study-findings` so the checks can find it.
- **`src/ui/framePair.ts` (TideWire):** the three step buttons are now a moments row, first under the heading, with ids and `aria-pressed` kept. The "Open your own game screenshots" screen still uses `capture-controls` for its file inputs.
- **`src/capture/captureDesk.ts` (Capture screen):** the row moved from above the transport to under it, with class `replay-actions`. Buttons are sorted by time and no longer get an inline `left`. The `capture-mark` class stays on the buttons, with no styles, because four existing tests select it. This only needed the move and dropping the absolute positioning.
- **`src/styles/replayDesk.css`:**
  - Removed the styles that drew the old versions: `#la-compare`, `#la-findings`, `.study-findings` and `#lantern .capture-controls button[aria-pressed]`.
  - Added `#lantern .replay-desk` versions of the `replay-mark` and `replay-compare` rules. Without them, the existing `#lantern button` rule would override the shared styles on the Archive, Six walks and TideWire screens.
  - Added `.replay-next` so the six-walks button sits at the right end, as Belfry's link does.
  - On phones, other moments rows wrap and keep 44 px targets.
- **`src/capture/captureDesk.css` and `src/lantern/style.css`:** removed `.capture-marks` / `.capture-mark` and `#la-comparison-actions`.
- **`.kiro/steering/replay-screens.md`:** new, with the rule.
- **`tests/replay/moments-row.test.ts`:** new, 12 tests covering every screen's order and classes, `Blocked sign` with the comparison closed, and the second row appearing only while it is open. 10 of them fail on the old code.
- **`tests/browser/moments-row.mjs`:** new. It measures the layout list at both widths and presses each moment button.
- **`tests/browser/external-captures.mjs`:** this is the one existing test I updated for the old layout. It looked for `.capture-controls + [role=status]` and now looks for `.capture-pair > .replay-actions + [role=status]`. No unit test had asserted the old order.

## What each check printed

1. `npx tsc --noEmit`: exit 0.
2. `npm test`: 76 files, 846 passed, up from 834 before the change. None were lost and 12 are new.
3. `npm run build`: built, exit 0.
4. `moments-row.mjs`: 117 passed, 0 failed, 117 checks.
5. The existing browser checks passed both before my change and after it:
   - `belfry-evidence`: 27 of 27 passed.
   - `capture-video`: 32 of 32 frames exact, no failures.
   - `capture-tracked`: 4 states, 0 failures.
   - `capture-set`: 0 failures, and no sideways scroll at 375 px (375 of 375).
   - `external-captures`: printed `poltergeist-tidewire-touch-035.png verified`.

## Where I departed from the brief

- **The server command:** `vite preview --port 4194 --strictPort` listened only on `localhost`, which resolved to IPv6 here, so `127.0.0.1:4194` refused connections. I added `--host 127.0.0.1`. I stopped each server I started by its own process id.
- **Belfry on phones:** at 375 px Belfry's row is a fixed three-column grid. Applied to the other screens, it left an empty column or broke their rows into threes. I kept that grid for `#belfry` only, so Belfry is unchanged, and let the other rows wrap. The steering file names this one exception.
- **Capture pins:** the brief says "the pins on the track already show where they are", but that is not true for the Capture screen. Its track shows input ticks (key presses in orange), not mark pins. The marks' positions now show only through the playhead when a button is pressed. I added no pins, since that would be a new feature.
- **Hook output:** the save hook rewrote `.kiro/hooks/replay-check.last.txt` with its latest run (6 files, 43 tests passed). I left it as the hook wrote it.

## Not verified

- I didn't test Belfry runs with only one moment, or an Archive walk that has no blocked-sign moment. Both are covered only by the code path: the button is hidden and the toggle stays at the right.
- I didn't run the browser checks in browsers other than Chrome 158.
