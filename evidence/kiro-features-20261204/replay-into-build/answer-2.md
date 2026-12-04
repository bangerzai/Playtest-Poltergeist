Kiro CLI, spec mode, model claude-opus-5.5, run 2 (resumed), 30 minutes, 41.66 credits, status success.

The replay command works end to end on the demo. It replays a capture's inputs into another build in headless Chrome, records that build, and reports how closely the replay followed. All 19 tasks in `.kiro/specs/replay-into-build/tasks.md` are ticked (12 leaf tasks and their 7 parent groups). The earlier cut-off run had finished task 6.1 without ticking it, and stopped partway through task 4.1 with 5 of 6 replays and no evidence file. I ticked 6.1 after checking the READMEs, and reran 4.1 in full.

**Verification**, all run in the order the brief gives:
- `npx tsc --noEmit` passed.
- `npx vitest --run` passed: 55 of 55 test files and 651 of 651 tests. The new tests are 14 in `replay-plan.test.ts` and 19 in `replay-compare.test.ts`, including 7 fast-check properties at 100 runs each. No existing test was changed.
- All six demo replays exited 0.
- `tests/browser/replay-check.mjs` passed against my own `vite preview` server. Both panels reached an exact frame at `takeoff`: frame 48 for the original, frame 47 for the replay.
- `npm run build` passed. It writes only to `dist/`, which git ignores.

**The six comparison lines** (full JSON is in `demo-replays.md`):
- **a into b, run 1: followed with drift.** Marks 2 of 2, largest 12.2 ms at `takeoff`. Player 9.57 px (0.032 of the view) apart at `landed`. Inputs 4 of 4, largest 13.4 ms.
- **a into b, run 2: followed closely.** Marks 2 of 2, largest 6.3 ms. Player 4.02 px (0.008) apart at `landed`. Inputs 4 of 4, largest 14.4 ms.
- **a into b, run 3: followed closely.** Marks 2 of 2, largest 5 ms. Player 2 px (0.004) apart at `takeoff`. Inputs 4 of 4, largest 8.7 ms.
- **b into a, run 1: followed closely.** Marks 2 of 2, largest 0.5 ms. Player 0.05 px apart. Inputs 4 of 4, largest 9.3 ms.
- **b into a, run 2: followed closely.** Marks 2 of 2, largest 0.7 ms. Player 0.03 px apart. Inputs 4 of 4, largest 5.3 ms.
- **b into a, run 3: followed closely.** Marks 2 of 2, largest 0.4 ms. Player 0.16 px apart. Inputs 4 of 4, largest 8.9 ms.

In total, 12 of 12 marks were found, all within 12.2 ms. The player was at most 4.01 px apart at takeoff. All 6 replays landed, and none had an extra mark. The browser check's own replay drifted more: 18.69 px (0.063 of the view) at `landed`, still "followed with drift".

**Files added:**
- `tools/poltergeist-recorder/`: `replay-plan.mjs` and `.d.mts`, `replay-compare.mjs` and `.d.mts`, `replay.mjs`
- `tests/replay/`: `replay-plan.test.ts`, `replay-compare.test.ts`, `capture-arbitrary.ts`
- `tests/browser/replay-check.mjs`
- `.kiro/specs/replay-into-build/`: `requirements.md`, `design.md`, `tasks.md`, `.config.kiro`
- `evidence/kiro-features-20261204/replay-into-build/`: `demo-replays.md` and the six replay zips

**Existing files changed:**
- **`public/recorder-demo/index.html` and `webgl.html`:** one added line each, `window.poltergeist = recorder;`. This makes both pages follow the convention the command waits for; `window.ledgeHop.recorder` still works.
- **`tools/poltergeist-recorder/README.md`:** the new section "Replay a recording into another build", appended after the existing sections.
- **Root `README.md`:** one sentence about the command in the recorder paragraph.

No forbidden file changed, and I ran no git command that writes.

**Decisions and fixes you should know about:**
- **Reading captures:** the command imports the app's own TypeScript reader directly in Node 24, using a small import hook that adds `.ts` to imports under `src/capture/`. There is no generated copy.
- **Waiting before recording:** `replay.mjs` waits until the page is about 2 s old before it starts the recorder, which the brief didn't ask for. Starting straight away on the demo sometimes produced a `fell` mark the original doesn't have. Each run reports the actual wait as `replay.pageAgeAtStartMs` (2,021 to 2,034 ms in the six runs), and both the README and the evidence file say so.
- **Slow exit, fixed:** a 120 s timeout in `replay.mjs` was never cleared, so every run took about 126 s. Runs now take about 7 to 8 s. The six demo replays were rerun after this fix.

**Not done or not verified:**
- `--inject` was only tried once, by hand on a temporary page outside the repo. No automated test covers it.
- `replay.mjs` has no type checking, since there is no `.d.mts` for the command itself.
- The replays were only tried on the demo game, not on TideWire.
- Helper scripts and logs are left in folders under `%TEMP%` named `pp-replay-*` and `pp-verify-71`. Every server and Chrome started was stopped by its process id, and no other process was touched.
