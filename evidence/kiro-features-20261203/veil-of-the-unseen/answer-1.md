Kiro CLI, model auto, run 1 (first), 6 minutes, 6.09 credits, status success.

Now app.ts edits.
Use the background option.
Listening on IPv6 only; use localhost.
The Belfry map now has a mist over everything the recorded view did not show, and the clear area follows the selected tick. `tsc --noEmit` and `npm run build` pass. The full Vitest run passes at 42 files and 354 tests, with 22 of them new in `tests/replay/veil.test.ts`.

**How it is layered**
- **Structure:** A `div.veil-stage` wraps the existing map canvas. A second canvas, `.veil-layer`, sits on top of it. That canvas is `aria-hidden` and has `pointer-events: none`. `drawMap` is untouched, so recorded draw output, the comparison image and the lens work as before.
- **Mist:** It has a dark base, two seeded noise textures for unevenness, and a slow drift. The colours come from `--ink`, `--ink-panel`, `--ivory-dim` and `--ghost`.
- **Clear areas:** The recorded view is cut out with a soft edge. With Compare cameras on, the proposed view is cut to a lighter mist and gets a dashed `--ghost` outline.
- **Caption:** The caption under the map reads "Mist covers what the player's screen did not show at this moment." It adds a sentence about the lighter patch while comparing.
- **Toggle:** The "Veil the unseen" button sits in the map's heading, with `aria-pressed` and a focus ring.
- **Preference:** The choice is stored under `poltergeist.veil`. `?veil=0` and `?veil=1` override it, and a storage error counts as on.
- **Motion:** Drift pauses under reduced motion and in a hidden tab, and the veil still draws at the selected tick.
- **Layout:** The caption has a fixed minimum height, so toggling does not shift the page.

**Files added**
- `src/belfry/veil.ts`
- `src/belfry/veil.css`
- `tests/replay/veil.test.ts`
- `.kiro/specs/veil-of-the-unseen/requirements.md`
- `.kiro/specs/veil-of-the-unseen/design.md`
- `.kiro/specs/veil-of-the-unseen/tasks.md`, with every task ticked

**File changed**
`src/belfry/app.ts` has 4 added lines and 2 changed lines:
- It imports the veil.
- It creates the preference once per `startBelfry`, so a toggle sticks when you switch recordings.
- It builds the veil in `replay()` and mounts it on the map figure.
- It calls `veil.update(camera, proposed)` inside `render`.
- It disposes the veil in cleanup.

`render.ts` needed no change.

**Checked by eye**
The laptop screenshot shows the mist, the clear recorded view, and the trail, ledges and Landing marker still readable under it. I did not open the phone screenshot. I did not check the Compare cameras state on screen, the drift, or the reduced-motion and hidden-tab pauses. Those are covered only by the unit tests. jsdom has no real canvas, so the mist's pixels are not asserted in tests.

**Other notes**
- The map's heading row is slightly taller than the "Player's view" heading beside it, because the toggle sits in it. The offset is constant, not a shift on toggle.
- The `replay-check` hook rewrote `.kiro/hooks/replay-check.last.txt` on my edits. I restored that file with `git checkout`. It may be rewritten again on the next edit.
- I stopped the preview server.
- I left the screenshots in `review/veil-kiro`, outside this workspace.
