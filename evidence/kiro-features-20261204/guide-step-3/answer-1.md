Kiro CLI, default mode, model claude-opus-5.5, run 1 (first), 11 minutes, 20.12 credits, status success.

Now the placement edits.
Now the spec.
Now the design document.
Step 3 now asks only for Compare cameras. When the comparison is already open, it asks for nothing and rings the lens's two pictures. All four checks pass, and nothing is committed.

**Changes by file**

- **`src/ui/ghostGuideLines.ts`**
  - Step 3's text and spoken line are now "Press Compare cameras. Same ghost, same moment, one change."
  - `GUIDE_STEP_3_OPEN` (`guide-3-open`) sits beside the four lines. Its text is "The comparison is open. Same ghost, same moment, one change." and its clip says "Same ghost, same moment, one change." The guide still has four steps, `guide-1` to `guide-4`.
- **`src/ui/ghostGuide.ts`**
  - Each step now picks its line, ring targets and boxes to avoid from the screen as it is. "Open" means `#belfry-preview` has `aria-pressed="true"`.
  - In the open form, step 3 rings `#belfry-lens .lens-glass` and keeps the card off it. Step 4 also keeps the card off the pictures while they show.
  - A press on `#belfry-preview` during step 3 is judged after the page has handled it. If the comparison is now open, the guide moves to step 4. If it is now closed, step 3 shows again in its ordinary form.
  - `placeCard` takes a fourth argument, `avoid`. It returns the first position that misses everything. If none does, it returns the first that misses the avoid boxes, and otherwise the bottom-right corner.
  - At phone width, a new `dockScroll` scrolls so the targets and the pictures sit above the docked card. If they don't all fit, only the pictures decide the scroll.
  - The card records which line it shows in `data-line`. A press of Compare cameras on any other step re-lays out the card.
- **`tests/replay/ghost-guide.test.ts`**
  - 10 new tests:
    - the new line;
    - the open form's text, clip, ring and that it asks for no press;
    - a press that closes the comparison stays on step 3 and returns it to the ordinary form;
    - a press that opens it moves to step 4;
    - `placeCard` misses the extra boxes and still returns a position when nothing fits;
    - `dockScroll`.
  - The button-name test mounts the real Belfry screen with the comparison closed and then open. It reads the `display:none` rules outside the media queries in `replayDesk.css`, and it also confirms the old wording would have failed.
  - The fake screen now opens and closes the comparison like the real one. One existing test had to change because a stray press during step 2 now really opens the comparison, so the test presses again to close it.
- **`tests/browser/guide-step-3.mjs`** (new): the browser check you specified, at 1280 and 375 px wide, including the path where the comparison is opened during step 1.
- **`.kiro/specs/ghost-guide/requirements.md` and `design.md`**: updated to describe what the guide now does. Each has a "Changed 2026-12-04" note saying the first wording asked for a press that does not exist on a wide screen.

**What the checks printed**

1. `npx tsc --noEmit`: no errors.
2. `npm test`: 75 of 75 files, 844 tests passed (834 before plus 10 new).
3. `npm run build`: built in 271 ms.
4. Browser check against `http://127.0.0.1:4193/`: "24 of 24 checks passed", 12 at each width. I also ran it against the old guide code, where it failed after 10 seconds waiting for the open form. I stopped my server by its process id (42024).

**Where I departed from the brief**

- **Server command:** `vite preview --port 4193 --strictPort` on its own listened only on `localhost`, so `127.0.0.1:4193` refused connections. I added `--host 127.0.0.1`.
- **Deriving the buttons from the DOM:** the Lower camera button does exist on the page at every width; only `replayDesk.css` hides it above 720 px. A test that only lists the screen's buttons would still find it, so the test also reads the stylesheet. The brief doesn't mention this.
- **Phone step 4:** when the pictures and the Recording label can't both fit above the docked card, the pictures come first. The Recording ring may then be scrolled above the top of the screen. This follows the brief's "miss the pictures before anything else", but it's a trade-off.

**Not verified**

- Audio: `guide-3-open.mp3` doesn't exist yet. Missing clips are handled the same way as before, but no test plays `guide-3-open` specifically. Until you replace it, the existing `guide-3.mp3` still speaks the old "then Lower camera" line.
- Screen sizes: only 1280×800 and 375×812 were checked. Whether the ring on step 4 at 375 px stays on screen was not checked.
