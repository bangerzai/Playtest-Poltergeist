Kiro CLI, spec mode, model claude-opus-5.5, run 2 (resumed), 14 minutes, 43.67 credits, status success.

Files match the recorded state: 7.1–7.4 are in the test file and 7.5–7.11 are not. Continuing with 7.5.
Task 7.4's checkbox was lost in the cut-off even though its test block is in the file. Let me check which other tasks are in the same state.Only 7.4 has a mismatch. Its Property 3 block is at line 461 of the test file and its run reported 28 of 28 passing, so I'm restoring the tick. The full suite in task 8 runs it again.
The Power now reads Poltergeist captures, and all four verification commands passed: `npx tsc --noEmit`, `npx vitest --run`, `node tools/playtest-poltergeist/test.mjs` and `npm run build`. Over MCP, the tools answer "at takeoff, was the landing on screen in each build?" for the samples. Build a's `landing` is "outside the view" ("landing: outside the view, 30 px below the screen, not fully drawn again in this capture"). Build b's is "fully drawn" ("landing: fully drawn, on screen"). The webgl pair matches with "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."

**Tasks:** all 31 of 31 in `.kiro/specs/agent-reads-captures/tasks.md` are ticked. When I resumed, 7.4's tick had been lost in the cut-off even though its test was in the file and its run had passed. I re-ticked it, and the full Vitest run passed it again. 7.5 to 7.11 and 8 were done in this session.

**Files added:**
- The spec: `.kiro/specs/agent-reads-captures/` (`requirements.md`, `design.md`, `tasks.md`, plus `.config.kiro` and `tasks.meta.json`).
- In `tools/playtest-poltergeist/`: `build-lib.mjs`, `build-lib.d.mts`, `captures.mjs` and `captures.d.mts`.
- In `tools/playtest-poltergeist/lib/`: `format.js`, `readFile.js`, `timeline.js`, `pair.js` and `reported.js`. These are generated from `src/capture` by `build-lib.mjs`.
- Tests: `tests/replay/playtest-lib.test.ts` and `tests/replay/playtest-captures.test.ts`.
- `evidence/kiro-features-20261204/agent-reads-captures/answer-1.md` also exists in my own folder. It appears to come from the earlier, cut-off run; I didn't change it.

**Files changed, and why:**
- **`src/capture/reported.ts`** (+20 lines): adds `notReported`, `fullTarget`, `timingText` and `reportSentence`, and imports `seconds` from `./timeline`. The per-thing sentence used to be assembled inside `reportTable.ts`, which needs a browser page and can't run in Node. Moving it here means the Power's wording comes from the same code the app uses.
- **`src/capture/reportTable.ts`** (15 lines): its inline wording now calls those helpers. Behaviour is unchanged; the existing `capture-report-desk.test.ts` checks those strings and still passes.
- No `src/capture` change was needed to run under plain Node. `fs.openAsBlob` works with `readFile.js` as it stands.
- **`journal.mjs`**: `sourceFile` is now exported (one keyword), so capture paths are confined to the workspace by the same code as journal paths.
- **`server.mjs`**: version 1.1.0 and the four read-only tools. The three journal tools are unchanged.
- **`test.mjs`**: the protocol check is extended. Its expected tool list grew from three names to seven; every journal assertion is kept.
- **Agent, skill, manifests and READMEs:**
  - `playtest-reviewer.json`: the four tools are allowed, and new prompt text after the unchanged journal text says when to use them and how to report.
  - `SKILL.md`: a "Review a capture" section, and the description line mentions captures.
  - `plugin.json` and the Power's `package.json`: version 1.1.0, descriptions that mention captures, and capture keywords in `plugin.json`. No dependency changed.
  - The Power README documents the four tools and the example question. The recorder README gets one sentence pointing to the Power.

No existing test, protected path or path used by the other two branches changed, and no dependency was added. `npm run build` wrote only to `dist/`, which git ignores.

**Test counts:** 55 of 55 test files and 659 of 659 tests passed. Of those, `playtest-lib.test.ts` has 6, including the stale-lib check (`lib/` is current), and `playtest-captures.test.ts` has 35.

**What the protocol check printed** (exit 0):
- **Server:** `playtest-poltergeist` 1.1.0, with 7 tools. All four new tools carry `readOnlyHint: true`.
- **Journal results:** unchanged (miss at step 11, next step 12 on "Lower", 17 gestures to attachment).
- **`describe_capture`:**
  - `demo-a` (version 1): 16 frames at 4 fps, 4 inputs (0 pointer, 4 key), marks `takeoff` and `landed`.
  - `webgl-b` (version 2): 116 frames at 30 fps, 4 inputs.
- **`capture_moment` at takeoff:** `demo-a`'s `landing` is "outside the view" with "30 px below the screen". `demo-b`'s is "fully drawn".
- **`compare_captures`** on `webgl-a`/`webgl-b`: the match sentence above, with `landing` "outside the view" in build A and "fully drawn" in build B.
- **`read_capture_frame`:**
  - `demo-a`: frame 7 of 16 as a JPEG, byte-identical to the stored frame.
  - `webgl-a`: frame 49 of 116 as text only, pointing to `?mode=judge&replay=capture`.
- **Refusals:**
  - Missing file: "I find no file at public/captures/missing.poltergeist.json in this game workspace."
  - Path outside the workspace: "Choose a recording inside this game workspace."
  - TideWire `gestures.json`: the app's own message ("This isn’t one of my captures…").
  - Mark `liftoff`: "This capture has no mark 'liftoff'. Its marks are 'takeoff' (1), 'landed' (1)."

**Not verified:**
- Node 20 itself. This machine has only Node v24.22.1, so everything ran on that.
- Deflated ZIPs need Node 20.12 or later; both sample ZIPs are stored uncompressed, so that path wasn't exercised. The Power README notes the requirement.
- The build script needs Node 22.13 or later, because the installed TypeScript 7 has no transpile function and it uses `module.stripTypeScriptTypes` instead. It prints Node's "experimental feature" warning when it runs; the output is unaffected.
