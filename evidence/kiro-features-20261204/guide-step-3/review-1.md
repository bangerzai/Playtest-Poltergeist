# Review of the step 3 change, from trying it

Your change does what the brief asked. A second browser check, written without reading yours, passes 54 of 54 at 1280, 1920 and 375 px wide, including the owner's path. The corrected clip and `guide-3-open.mp3` are now in `public/voice/` (cut from the existing recording); leave them as they are.

One thing to fix. It was there before your change, and the live site does the same, but it is in the step this change is about and you named the risk yourself.

## At phone width, step 4 points at a control that is off the top of the screen

Measured at 375 × 812 on a first visit, pressing Next, Next, then Compare cameras:

| | page scroll | Recording label (top, bottom) | ring |
| --- | --- | --- | --- |
| step 1 | 0 | 189, 233 | on Play and the track |
| step 2 | 224 | −35, 9 | |
| step 3 | 224 | −35, 9 | on Compare cameras |
| step 4 | 224 | −35, 9 | −39 to 13: above the screen |

The page scrolls down at step 2 to bring the player's view above the docked card, and nothing ever scrolls it back. Step 4 then says "Choose another haunting under Recording" with Recording out of sight. With the page scrolled so that Recording is at the top of the screen, the lens's pictures sit at about 328 to 477, still clear of the card at 645, so both fit.

What should hold:

- When a step is **first shown** (not on later scroll or resize events, so the guide never fights a person who is scrolling), if any of its ring targets is above the top of the screen, the page scrolls up just far enough to bring it on screen. Then the existing downward scroll runs as now.
- If the targets and the pictures cannot all fit above the docked card, keep your existing rule (the pictures decide).
- The same for the wide layout: a ring target above the top of the screen when a step is first shown is brought on screen.

Add a unit test for the scroll decision and extend `tests/browser/guide-step-3.mjs`: at 375 px, on step 4 after pressing Compare cameras, the ring round Recording is inside the screen and above the card, and the lens's pictures are above the card. Run the whole verification again (`npx tsc --noEmit`, `npm test`, `npm run build`, the browser check on port 4193 with `--host 127.0.0.1`) and give the numbers. Do not commit.
