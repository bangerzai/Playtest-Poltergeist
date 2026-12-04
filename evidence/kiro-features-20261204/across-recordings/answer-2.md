Kiro CLI, spec mode, model claude-opus-5.5, run 2 (resumed), 12 minutes, 31.75 credits, status success.

The view across recordings works end to end in headless Chrome. "Open the sample set" opens six recordings. At `takeoff`, the `landing` cell reads outside the view in 3 of 3 for build a and fully drawn in 3 of 3 for build b. At `landed`, 4 of 6 recordings have the moment. "Open as build A" and "Open as build B" load recordings into the pair viewer, and the page does not overflow sideways at 375 px.

**Tasks:** all 25 in `.kiro/specs/across-recordings/tasks.md` are ticked, including the optional sample-set and browser-check tasks.

**Fixes from review-1:**
- **White dashes under video pictures:** I clipped the video's bottom code rows plus one picture row, using the capture's own size. In the real browser that was not enough: at about 0.6 px per source row, the screen row at the bottom edge still picked up the code row. So the wrapper is also clipped by 2 px. This changes the pair viewer too, which loses about 2 px at the bottom of every video picture. A jsdom test checks both clips, and the browser check finds 0 bright pixels in the bottom 3 px of all 6 pictures.
- **Scratch test:** `tests/replay/tmp-grid-smoke.test.ts` is deleted. `capture-set-desk.test.ts` already covered everything it checked.

**Verification:**
- `npx tsc --noEmit` passes.
- `npx vitest --run` passes 672 of 672 tests in 57 of 57 files, with no unhandled errors.
- `npm run build` succeeds.
- No existing test was changed.

**Sample set, really run:** `node tools/poltergeist-recorder/record-sample.mjs --set` exited 0. It wrote six version 2 captures, 57 to 64 KB each, to `public/captures/set/`.
- Plays 1 and 2 (jump after 1150 ms and 1100 ms) recorded `takeoff` and `landed`.
- Play 3 (jump after 800 ms) recorded `takeoff` and `fell`.
- The demo pages already called `mark('fell')`, so they were not edited.

**Browser check, really run:** I served `dist` with `vite preview` on port 4175 and stopped it afterwards by its own PID. The final run exited 0 and printed one JSON line with `"failures":[]`, including:
- heading "6 recordings · 3 of build a, 3 of build b"
- "takeoff · 6 of 6", with all six pictures reporting `data-exact="true"`
- `landing`: `outside` 3 of 3 for build a and `fully-drawn` 3 of 3 for build b
- "landed · 4 of 6"
- both pair-viewer slots naming `ledge-hop-a-1` and `ledge-hop-b-1`
- at 375 px, `scrollWidth` and `clientWidth` both 375

Screenshots are in `evidence/kiro-features-20261204/across-recordings/browser-check/`. The `dist` that `npm run build` later produced comes from the same source.

**Files added:**
- Spec: `.kiro/specs/across-recordings/` (`requirements.md`, `design.md`, `tasks.md`)
- Code: `src/capture/manyRuns.ts`, `src/capture/captureSet.ts`, `src/capture/captureSet.css`
- Tests: `tests/replay/capture-many-runs.test.ts`, `capture-set-desk.test.ts`, `capture-set-video.test.ts`, `capture-video-clip.test.ts`, and the browser check `tests/browser/capture-set.mjs`
- Sample set: the six files in `public/captures/set/`

**Existing files changed:**
- `src/capture/captureDesk.ts`, a few lines:
  - places the set area after the build slots;
  - shares the outline toggle with the set;
  - sends "Open as" through the existing `open`;
  - adds the "Open the sample set" button;
  - closes the set when the screen closes.
- `src/capture/videoFigure.ts`: the code-row clip from review-1.
- `tools/poltergeist-recorder/record-sample.mjs`: the `--set` option and its check of each play's outcome. Runs without `--set` behave as before.
- `tools/poltergeist-recorder/README.md`: the "Many recordings at once" section.
- `README.md`: one sentence in the recorder paragraph.

**Rules broken by sub-agents:**
- In the first run, `npx tsx` was used once, which downloaded `tsx` into npx's cache. `package.json` and `package-lock.json` are unchanged.
- One read-only `git status` was run.

Neither changed anything in the workspace.

**Not verified:**
- The 2 px wrapper clip in the pair viewer itself was not checked by eye. Only the grid pictures were measured.
- The 375 px check confirmed there is no sideways overflow. It did not inspect the layout beyond that.
