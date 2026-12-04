# The guide's third step tells a person to press something that is not a button

## What a person hit

The project's owner opened the live demo on a wide screen, followed the ghost guide, and sent a screenshot of step 3 with this question:

> where is "lower camera" which I am instructed to press? is this asking me to read the section called lower camera?

The card read: "Press Compare cameras, then Lower camera. Same ghost, same moment, one change." The comparison was already open: the button the ring was on read **Back to ghost trail**, and the card sat on top of the lens, covering "Save comparison image" and the corner of the Lower camera picture.

The entry is judged today, so this has to be right and small.

## What is true (checked in the code)

- `src/ui/ghostGuideLines.ts` holds the line. It came from the brief the guide was written from (`evidence/kiro-features-20261203/ghost-guide/prompt.md`), not from you: that brief was wrong.
- "Lower camera" is a button only at 720 px wide and under: `inspectionLens` in `src/ui/inspectionLens.ts` builds a two-button switch, and `src/styles/replayDesk.css` shows it only at phone width. Even there it is already selected (`show(1)`), so there is nothing to press. On a wider screen both pictures are side by side and "Lower camera" is the caption of the right-hand one.
- Step 3's plan in `src/ui/ghostGuide.ts` points only at `#belfry-preview` and moves on when that button is clicked, whichever way the click goes. If the comparison is already open when step 3 shows (the person opened it during step 1 or 2 and pressed Next, or pressed Back from step 4), the card says "Press Compare cameras" while the button says "Back to ghost trail"; pressing it closes the comparison and the guide moves on to "That's the trick".
- The card is placed clear of the step's targets only (`placeCard`). With the comparison open it lands on the lens.

## What to build

1. **The line.** Step 3 reads, and its clip says: "Press Compare cameras. Same ghost, same moment, one change."
2. **When the comparison is already open** (`#belfry-preview` has `aria-pressed="true"`) step 3 asks for nothing. It reads "The comparison is open. Same ghost, same moment, one change." Its clip id is `guide-3-open` and the clip says only "Same ghost, same moment, one change." Keep this second line beside the four in `ghostGuideLines.ts` without making it a fifth step: the guide still has four steps.
   - In this form the ring goes round the lens's two pictures (`#belfry-lens .lens-glass`), not round the button.
   - Next moves on. Pressing **Back to ghost trail** closes the comparison and step 3 changes to its ordinary form (ring on the button, "Press Compare cameras…"), without moving on.
3. **Moving on.** A press on `#belfry-preview` during step 3 moves to step 4 only when that press opens the comparison.
4. **The card must not cover the comparison.** While the lens is showing, on step 3's open form and on step 4, the card misses the lens's pictures (`#belfry-lens .lens-glass`) as well as the step's targets. Give `placeCard` a second list of boxes to miss that get no ring. If no candidate position misses everything, miss the pictures before missing anything else. At phone width the card is docked to the bottom as now; make sure the scroll that keeps targets above it still works with the new target.
5. **The spec.** Update `.kiro/specs/ghost-guide/requirements.md` and `design.md` so they say what the guide now does, and note beside the change that the first wording asked for a press that does not exist on a wide screen.

## What must not change

- The other three lines, the number of steps, the step ids `guide-1` to `guide-4`, the storage key, the URL switches, the Guide me button.
- `src/belfry/app.ts` and everything outside the guide: read the screen through the ids and attributes it already has.
- `public/voice/`: I am cutting `guide-3.mp3` and `guide-3-open.mp3` from the existing recording in the same voice. The guide must still work when a clip is missing, as it does now.

## Checks to write

- Unit tests beside the existing ones in `tests/replay/ghost-guide.test.ts`: the new line; no line names a control that the Belfry replay screen does not have as a button at desktop width (derive this from the screen's own buttons, do not list them by hand); the open form's text, clip id, ring target and that it asks for no press; a press that closes the comparison does not move on and returns step 3 to its ordinary form; a press that opens it moves to step 4; `placeCard` misses the extra boxes and still returns a position when nothing fits.
- One browser check, `tests/browser/guide-step-3.mjs`, written like `tests/browser/capture-set.mjs` (puppeteer-core, `POLTERGEIST_URL`). The guide hides from automated pages, so open `?mode=judge&guide=1`. At 1280 and at 375 px wide: walk to step 3 with Next and check the text and that the ring is on Compare cameras; press Compare cameras and check step 4 shows and the card's rectangle does not intersect the lens's pictures; press Back and check the open form's text, that the ring is round the lens's pictures and the card does not intersect them; press Back to ghost trail and check step 3 is still showing in its ordinary form. Also the owner's path: open the comparison during step 1, press Next twice, and check the open form. Print one line per check and a final count; exit non-zero on any failure.

## Verification, in this order

1. `npx tsc --noEmit`
2. `npm test` (834 tests passed before this change; none may be lost)
3. `npm run build`
4. Serve the build with `node node_modules/vite/bin/vite.js preview --port 4193 --strictPort` and run the browser check against `http://127.0.0.1:4193/`. Other work on this machine uses other ports: stop only the server you started, by its own process id, and never stop a process by name.

## Final answer

Say what you changed file by file, what each check printed (numbers, not adjectives), anything in this brief you judged wrong and why, and anything you could not verify. Do not commit: leave the changes in the working tree.
