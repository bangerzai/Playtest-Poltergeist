# Review of the first run, from trying it in a browser

Your first run was cut off at the runner's time limit with the sample set, the browser check, the README sentences and the final verification unfinished. Before you carried on, the work as it stood was built and opened in headless Chrome 158 at 1280 px wide, with the sample set you recorded.

## What worked

- "Open the sample set" opened six recordings: "6 recordings · 3 of build a, 3 of build b".
- Moments: "takeoff · 6 of 6", "landed · 4 of 6", "fell · 2 of 6".
- At takeoff all six pictures reported `data-exact="true"`.
- The table read: landing, build a, "outside the view · 3 of 3", "30 px below the screen in 3 of 3", "not fully drawn again in 3 of 3"; build b, "fully drawn · 3 of 3". At landed, build a's player was "partly drawn · 1 of 2" and "outside the view · 1 of 2".
- `npx tsc --noEmit` passed and your four new test files passed (49 tests).

## What to fix

1. **A sliver of the frame-number rows shows under some video pictures.** In the grid's second row at 1280 px, short white dashes sit along the bottom-left edge of the pictures for `ledge-hop-b-2` and `ledge-hop-b-3`. They are the top pixel of the eight code rows that every version 2 video carries below its picture, which must never be visible. The first row did not show it, so it is a rounding matter at that size. Fix it where the video is clipped (the wrapper `videoFigure` builds and its CSS), so it cannot happen at any width, in the grid or in the pair viewer, and add a test that would have caught it if one can be written without a real browser.
2. **A scratch test was left behind.** `tests/replay/tmp-grid-smoke.test.ts` reads as a throwaway. Fold anything worth keeping into `tests/replay/capture-set-desk.test.ts` and delete the file.

## Still to do from the brief

The browser check (`tests/browser/capture-set.mjs`), the two README additions, and the final verification. A built copy is being served at `http://127.0.0.1:4174/` for a while; do not rely on it, serve your own build on another free port.
