# Design Document: agent-reads-captures

## Overview

The Playtest Poltergeist Power (`tools/playtest-poltergeist/`) gains four read-only MCP tools that read Poltergeist captures: `describe_capture`, `capture_moment`, `compare_captures` and `read_capture_frame`. The tools answer questions such as "at takeoff, was the landing on screen in each build?" for any game recorded with the drop-in recorder.

The design rests on one rule: the Power runs the app's own code. A build script copies five modules from `src/capture/` into `tools/playtest-poltergeist/lib/` as plain JavaScript, and a Vitest test fails when the copies go stale. A new module, `captures.mjs`, turns parsed captures into plain objects using only those copies. `server.mjs` adds thin MCP wrappers around `captures.mjs`, with path confinement taken from the existing journal code.

### Findings from reading the sources

These facts were checked against the working tree on Node v24.22.1 and shape the design.

- **TypeScript here has no transpile function.** The installed `typescript` is 7.0.2 (the native port) and `require('typescript').transpileModule` is `undefined`. Node's `module.stripTypeScriptTypes` exists (added in Node 22.13 / 23.2). The Lib_Builder therefore uses `module.stripTypeScriptTypes` and keeps a check for `transpileModule` first, as the brief asks. See [Node `module.stripTypeScriptTypes`](https://nodejs.org/api/module.html#modulestriptypescripttypescode-options).
- **The five modules run unmodified under plain Node once stripped.** A throwaway check in the system temp folder stripped `format.ts`, `readFile.ts`, `timeline.ts`, `pair.ts` and `reported.ts`, added `.js` to relative specifiers, and opened all four samples with `readCaptureFile(await fs.openAsBlob(path))`. Results at `takeoff`:
  - `demo-a` (version 1, 16 frames, frame index 6): `landing` is "outside the view" with text "30 px below the screen"; `player` is "fully drawn".
  - `demo-b`: `landing` is "fully drawn", text "on screen".
  - `webgl-a` (version 2, 116 frames, frame index 48): `landing` "outside the view", "30 px below the screen".
  - `webgl-b`: `landing` "fully drawn".
  - `matchMoment(webgl-a, webgl-b, takeoffA).sentence` is "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s." For the JPEG pair it is "Both at 'takeoff': build A after 1.6 s, build B after 1.6 s."
  - Both sample ZIPs store entries uncompressed (method 0), so `DecompressionStream` is not reached for them.
- **Node 20 compatibility of the generated code.** The stripped code uses `Blob`, `DataView`, `TextDecoder`, `TransformStream`, `Response` and `DecompressionStream`, all globals in Node 20. `fs.openAsBlob` exists from Node 19.8. The one gap: `DecompressionStream('deflate-raw')` arrived in Node 20.12, so a deflated ZIP needs Node 20.12 or later; stored ZIPs and version 1 files work on any Node 20. `readFile.ts` already refuses with "I need a browser with raw deflate support to open this zip." when the global is absent, and Node 20.0–20.11 throws a `TypeError` that `readCaptureFile` turns into `unreadableCaptureMessage`. No source change is needed for this; the README states the 20.12 note.
- **The report sentence is not in `reported.ts` today.** The words "landing: outside the view, 30 px below the screen, not fully drawn again in this capture" are assembled in `src/capture/reportTable.ts` (a DOM module): the target choice (`covered === undefined ? 'fully inside the view' : 'fully drawn'`), the timing phrase (`target + ' ' + seconds(delay) + ' later'` or `'not ' + target + ' again in this capture'`), the fact line (`name + ': ' + state + ', ' + text + (timing ? ', ' + timing : '')`) and the `'not reported'` label. The brief requires every word of a moment to come from `lib/reported.js`. The design moves those four pieces into `reported.ts` as small exported functions and has `reportTable.ts` call them. Existing tests in `tests/replay/capture-report-desk.test.ts` assert those exact strings, so they pin the move.
- **TypeScript checks the tests.** `tsconfig.json` includes `tests` with `strict`. A `.ts` test that imports an `.mjs` file needs a declaration beside it, as the repo already does with `build-id.mjs` and `build-id.d.mts`. The design adds `build-lib.d.mts` and `captures.d.mts`.
- **The test environment is jsdom.** jsdom replaces `Blob`, so tests that open samples with `fs.openAsBlob` declare `// @vitest-environment node` in their first comment.
- **Errors reach clients as `isError` results.** The MCP SDK's `McpServer` catches a thrown error in a tool handler and returns `{isError: true, content: [{type: "text", text: error.message}]}`. The existing protocol check already relies on this for journal refusals. The capture tools throw `Error` with the sentence as the message.

## Architecture

```mermaid
flowchart LR
  subgraph App["App sources (src/capture)"]
    F[format.ts]
    R[readFile.ts]
    T[timeline.ts]
    P[pair.ts]
    V[reported.ts]
    RT[reportTable.ts]
  end
  B[build-lib.mjs] -- strips types, adds .js --> L
  F & R & T & P & V --> B
  V --> RT
  subgraph Power["tools/playtest-poltergeist"]
    L["lib/*.js (generated)"]
    C[captures.mjs]
    J[journal.mjs]
    S[server.mjs]
    X[test.mjs]
  end
  L --> C
  J -- sourceFile --> C
  C --> S
  J --> S
  S <-- stdio MCP --> X
  S <-- stdio MCP --> K[Kiro / any MCP client]
  ST[tests/replay/playtest-lib.test.ts] -- generateLib in memory --> B
  UT[tests/replay/playtest-captures.test.ts] --> C
```

Request flow for `capture_moment`:

```mermaid
sequenceDiagram
  participant Client
  participant Server as server.mjs
  participant Cap as captures.mjs
  participant J as journal.mjs
  participant Lib as lib/*.js
  Client->>Server: callTool capture_moment {capture, mark, occurrence}
  Server->>Server: recordingRoot()
  Server->>Cap: loadCapture(root, capture)
  Cap->>J: sourceFile(root, path, 1 GiB)
  Cap->>Lib: readCaptureFile(await openAsBlob(file))
  Lib-->>Cap: {ok, capture} or {ok:false, message}
  Server->>Cap: captureMoment(capture, name, {mark, occurrence})
  Cap->>Lib: occurrence, frameIndexAt, positionText, sampleAt, verdictAt, nextFullReport, fullTarget, timingText, reportSentence
  Cap-->>Server: plain object with basis
  Server-->>Client: text content (JSON)
```

### Design decisions

| Decision | Alternatives | Reason |
| --- | --- | --- |
| Generate `lib/` from `src/capture` and commit the output | Import `.ts` at run time; bundle with Vite; hand-port the logic | The Power must run on Node 20 without flags, bundler or TypeScript, and must use the app's exact wording. Generation plus a stale test gives both. |
| `module.stripTypeScriptTypes` (mode `strip`) | `typescript.transpileModule` | TypeScript 7.0.2 has no `transpileModule`. The builder still prefers it when present, per the brief. Strip mode replaces types with spaces, so line numbers in stack traces match the source. |
| Rewrite specifiers with a regex limited to relative `from '...'` and `import('...')` | Parse an AST | The five modules use only `import ... from './x'` and `import type`. Type-only imports disappear after stripping. A narrow regex is enough and the stale test checks the output. |
| Move the sentence pieces into `reported.ts` | Rebuild the sentence in `captures.mjs`; import `reportTable.ts` | `reportTable.ts` needs the DOM. Copying the wording into `captures.mjs` would let it drift. Moving four small pure functions keeps one source and `reportTable.ts` shrinks by a few lines. |
| Export `sourceFile` from `journal.mjs` and reuse it | Copy the confinement code | "Confined exactly as journal paths are today" is met literally. The edit is one word. |
| Refuse `compare_captures` when shapes differ, with `shapeMismatch` | Compare anyway | The Capture_Screen refuses that pairing with the same message. |
| Do not filter by file extension | Require `.poltergeist.json` / `.zip` | The brief asks to pass on the app's own refusal for a file that is not a capture. `readCaptureFile` gives that message. |
| Declaration files `build-lib.d.mts`, `captures.d.mts` | `// @ts-expect-error` in tests; `allowJs` | Matches the repo's `build-id.d.mts` precedent and leaves `tsconfig.json` alone. |

## Components and Interfaces

### 1. `tools/playtest-poltergeist/build-lib.mjs` (new)

Runs on Node 22.13 or later (needs `module.stripTypeScriptTypes`). Its output runs on Node 20.

```js
// Exports
export const LIB_MODULES = ["format", "readFile", "timeline", "pair", "reported"];
export const REGENERATE = "node tools/playtest-poltergeist/build-lib.mjs";
/** Appends .js to relative specifiers in from '...' and import('...'); leaves bare and .js specifiers alone. */
export function rewriteSpecifiers(text: string): string;
/** Returns [{name: "format.js", source: "src/capture/format.ts", text}] without touching disk. */
export async function generateLib(): Promise<{name: string, source: string, text: string}[]>;
/** Writes generateLib() output to tools/playtest-poltergeist/lib/. */
export async function writeLib(): Promise<string[]>;
// When run as the main module (import.meta.url matches process.argv[1]), calls writeLib() and prints the written paths.
```

Steps per module:

1. Read `src/capture/<name>.ts` relative to the script (`new URL("../../src/capture/", import.meta.url)`), normalising CRLF to LF.
2. Strip types: if `(await import("typescript")).transpileModule` is a function, call it with `{module: ESNext, target: ES2022, verbatimModuleSyntax: false}`; otherwise call `module.stripTypeScriptTypes(text, {mode: "strip"})`. The `typescript` import is wrapped in `try` so a missing package falls through.
3. Rewrite relative specifiers: `/(\bfrom\s*|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"]+?)(?<!\.js)\2/g` → same with `.js` appended.
4. Prepend line 1: `// Generated from src/capture/<name>.ts by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: node tools/playtest-poltergeist/build-lib.mjs`.
5. Return text ending in a single `\n`.

`generateLib` is deterministic: same sources give byte-identical output. The builder writes with `writeFile(..., "utf8")` and creates `lib/` if missing. `module.stripTypeScriptTypes` may print an ExperimentalWarning on some Node versions; that is harmless and goes to stderr.

A `lib/package.json` is not needed: the Power's `package.json` already has `"type": "module"`, which covers `lib/*.js`.

### 2. `tools/playtest-poltergeist/build-lib.d.mts` and `captures.d.mts` (new)

Hand-written declarations for the exports used by tests, typed loosely enough to avoid importing app types into the Power (for `captures.d.mts`, the capture argument is typed as `import("../../src/capture/format").Capture` so tests get checking; this file is only read by `tsc` in this repo).

### 3. `src/capture/reported.ts` (small change) and `src/capture/reportTable.ts` (small change)

Added to `reported.ts`, all pure:

```ts
export const notReported = 'not reported';
/** The full report a non-full verdict waits for: drawn where cover was reported, inside the view otherwise. */
export function fullTarget(verdict: Verdict): FullReport | null; // null for 'fully drawn' and 'inside the view'
/** "fully drawn 0.9 s later" or "not fully drawn again in this capture"; delay in ms or null. */
export function timingText(target: FullReport, delay: number | null): string;
/** "landing: outside the view, 30 px below the screen, not fully drawn again in this capture", or "hook: not reported". */
export function reportSentence(name: string, verdict: Verdict | undefined, timing?: string): string;
```

`reported.ts` gains `import { seconds } from './timeline';` (no cycle: `timeline.ts` imports only types from `format.ts`).

`reportTable.ts` replaces its inline expressions with these calls:
- `v.state !== 'fully drawn' && v.state !== 'inside the view'` and the target ternary → `const target = fullTarget(v); if (target) { ... }`.
- The timing ternary → `timingText(target, Number.isFinite(cached.next) ? cached.next - t : null)`.
- `facts.push(track.name + ': ' + ...)` → `facts.push(reportSentence(track.name, v, timing))`; the missing-track fact → `reportSentence(names[i], undefined)`; `bold.textContent = 'not reported'` → `notReported`.

The existing desk tests assert "fully drawn 0.9 s later", "not fully drawn again in this capture", "not fully inside the view again in this capture" and "landing: outside the view, 30 px below the screen, fully drawn 0.9 s later", so behaviour is pinned. `captureDesk.ts` is not touched.

No other `src/capture` change is needed for plain Node.

### 4. `tools/playtest-poltergeist/journal.mjs` (one-word change)

`async function sourceFile(root, relativePath, maxBytes)` becomes `export async function sourceFile(...)`. Behaviour of the journal tools is unchanged.

### 5. `tools/playtest-poltergeist/captures.mjs` (new)

Imports only from `./lib/*.js`, `./journal.mjs` and `node:fs`/`node:path`.

```js
export const BASIS = "From the camera and positions the game reported. A thing is called drawn only where the game also reported what covers it. This says what was drawn, not what the player noticed.";
export const NEARBY_MS = 500;
export const CAPTURE_SCREEN = "?mode=judge&replay=capture";
export const MAX_CAPTURE_FILE = 1024 ** 3; // the reader's own ZIP limit

/** I/O: confine, open, parse. Throws Error(sentence). Returns {name, capture}. */
export async function loadCapture(root, relativePath);

/** Pure. Throws Error(sentence) for a bad selector. */
export function resolveMoment(capture, {mark, occurrence, t}); // -> {t, mark: {label, occurrence} | null}

/** Pure. One entry per tracked thing at time t. */
export function thingAt(capture, track, t);

/** Pure tool bodies. `name` is the workspace-relative path shown back to the caller. */
export function describeCaptureFile(name, capture);
export function captureMoment(name, capture, selector);
export function compareCaptures(a, b, selector); // a, b: {name, capture}
export function captureFrame(name, capture, selector); // -> {info, image?: {mimeType, data}}
```

`loadCapture(root, relativePath)`:
1. `sourceFile(root, relativePath, MAX_CAPTURE_FILE)` from `journal.mjs`. Its own messages pass through: "Use a workspace-relative path.", "Choose a recording inside this game workspace.", "Unsupported recording file or size."
2. An `ENOENT` from `realpath` becomes `Error("I find no file at <relativePath> in this game workspace.")`.
3. `readCaptureFile(await openAsBlob(file))`; when `ok` is false, `throw new Error(result.message)` with the app's message unchanged.

`resolveMoment(capture, {mark, occurrence = 1, t})`:
- Exactly one of `mark` and `t` must be given, else "Give either a mark label or a time in milliseconds, not both." / "Give a mark label or a time in milliseconds."
- Mark: walk `capture.marks` counting by label (same as `occurrence` in `lib/timeline.js`). Missing label → "This capture has no mark '<label>'. Its marks are 'takeoff' (1), 'landed' (1)." or "This capture has no marks." Too-high occurrence → "This capture has 1 mark 'takeoff', so there is no 2nd." (uses `ordinal`).
- Time: `0 <= t <= captureLength(capture)`, else "That time is outside this capture, which runs from 0 to 3.8 s." (uses `seconds`).

`thingAt(capture, track, t)`:
```js
const verdict = verdictAt(capture, track, t);
const target = fullTarget(verdict);
const untilFullMs = target ? nextFullReport(capture, track, t, target) : null;
const timing = target ? timingText(target, untilFullMs) : "";
return {name: track.name, space: track.space, state: verdict.state, text: verdict.text,
  sentence: reportSentence(track.name, verdict, timing), timing: timing || null,
  waitsFor: target, untilFullMs, gaps: verdict.gaps ?? null,
  onScreen: verdict.onScreen ?? null, visible: verdict.visible ?? null, covered: verdict.covered ?? null};
```

`describeCaptureFile`, `captureMoment`, `compareCaptures` and `captureFrame` return the shapes in Data Models.

`compareCaptures(a, b, selector)`:
1. `if (!sameShape(a.capture, b.capture)) throw new Error(shapeMismatch(a.capture, b.capture))`.
2. `tA` from `resolveMoment(a.capture, selector)`.
3. `m = matchMoment(a.capture, b.capture, tA)`.
4. For each name in `trackNames(a.capture, b.capture)`: per build, `thingAt` if the track exists, else `{state: notReported, sentence: reportSentence(name, undefined)}`.

`captureFrame(name, capture, selector)`:
- `index = frameIndexAt(capture, t)`; `info = {capture: name, version, t, frame: index + 1, frames: capture.frames.length, position: positionText(capture, t), basis: BASIS}`.
- Version 1: `image = {mimeType: "image/jpeg", data: frame.image.slice(frame.image.indexOf(",") + 1)}`.
- Version 2: `info.message = "The picture for frame <n> of <N> at <s> is inside this capture's video. Open the capture in the capture screen (?mode=judge&replay=capture) to see it."`; no image.

### 6. `tools/playtest-poltergeist/server.mjs` (additions)

- `new McpServer({name: "playtest-poltergeist", version: "1.1.0"})`.
- New zod fields:
  - `capture = z.string().min(1).describe("Path from the game workspace to a .poltergeist.json or .poltergeist.zip capture")`
  - `mark = z.string().min(1).max(200).optional()`, `occurrence = z.number().int().min(1).max(100000).optional()`, `t = z.number().nonnegative().optional()`.
- Registrations, each with the existing `annotations` object:
  - `describe_capture` `{capture}` → `result(describeCaptureFile(...))`.
  - `capture_moment` `{capture, mark, occurrence, t}` → `result(captureMoment(...))`.
  - `compare_captures` `{a: capture, b: capture, mark: z.string().min(1).max(200), occurrence}` → `result(compareCaptures(...))`.
  - `read_capture_frame` `{capture, mark, occurrence, t}` → version 1: `[{type: "text", text: JSON.stringify(info)}, {type: "image", mimeType: "image/jpeg", data}]`; version 2: `result(info)`.
- Each handler: `const root = await recordingRoot(); const loaded = await loadCapture(root, capture); ...`. Thrown errors surface as `isError` results.
- The three journal tools stay byte-for-byte as they are.

### 7. `tools/playtest-poltergeist/test.mjs` (extended)

Keeps all journal assertions. Adds, against `public/captures/`:
- `advertised` equals the seven names sorted: `capture_moment`, `compare_captures`, `compare_touch_runs`, `describe_capture`, `read_capture_frame`, `read_playtest_frame`, `review_touch_run`.
- `describe_capture` on `demo-a.poltergeist.json` (version 1) and `webgl-b.poltergeist.zip` (version 2): version, marks `takeoff`/`landed`, tracked names `player`/`landing`, `basis`.
- `capture_moment` at `takeoff` on `demo-a` and `demo-b`: `landing.state` and `landing.sentence` includes "30 px below the screen" for a; "fully drawn" for b.
- `compare_captures` on `webgl-a`/`webgl-b` at `takeoff`: both `landing` states and the Match_Sentence "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."
- `read_capture_frame` on `demo-a` at `takeoff`: an `image/jpeg` whose bytes equal the base64 payload of `frames[6].image` read straight from the JSON file; on `webgl-a`: no image, text containing `?mode=judge&replay=capture`.
- Refusals (each `isError` with the expected sentence fragment): `public/captures/missing.poltergeist.json`; `../outside.poltergeist.json`; `evidence/tidewire-touch-study-20261126/lark/gestures.json` (message "This isn’t one of my captures."); mark `liftoff` on `demo-a` (message lists `'takeoff'`).
- Prints one JSON summary with the existing journal fields plus `captures: {...}`.

### 8. Agent, skill, manifests and READMEs

- `.kiro/agents/playtest-reviewer.json`: append `"@*playtest*/describe_capture"`, `"@*playtest*/capture_moment"`, `"@*playtest*/compare_captures"`, `"@*playtest*/read_capture_frame"` to `tools` (before `use_kiro_power`). Append to `prompt`, after the existing text: when the designer gives a `.poltergeist.json` or `.poltergeist.zip` path, call `describe_capture` first, then `capture_moment` for one build or `compare_captures` for two at the named mark; quote each state word exactly as returned with the distance from its sentence; give build A and build B side by side; open the frame with `read_capture_frame` for a version 1 capture and point to the capture screen for version 2; quote the basis; state counts with denominators; make no claim about what a player noticed. The `description` gains "or a capture from any game recorded with the Poltergeist recorder".
- `SKILL.md`: description line mentions captures; new section "## Review a capture" in the same imperative, second-person voice.
- `plugin.json` and `package.json`: `version` 1.1.0; descriptions mention captures from any game recorded with the Poltergeist recorder; `plugin.json` keywords add `capture`, `poltergeist-capture`, `drawn on screen`, `build comparison`.
- `tools/playtest-poltergeist/README.md`: a section listing the four tools with inputs and outputs, the Node 20.12 note for deflated ZIPs, the `build-lib.mjs` regeneration note, and the example question "Use Playtest Poltergeist on public/captures/webgl-a.poltergeist.zip and webgl-b.poltergeist.zip. At takeoff, was the landing drawn in each build?"
- `tools/poltergeist-recorder/README.md`: one sentence under "File formats and replay" pointing to `tools/playtest-poltergeist/` for agent review over MCP.

### 9. Tests under `tests/replay/` (new)

- `playtest-lib.test.ts`: the stale-lib test.
- `playtest-captures.test.ts` (`// @vitest-environment node`): unit tests for `captures.mjs` plus the fast-check properties below.

Neither name matches `*.property.test.ts`, which belongs to the concurrent branch.

## Data Models

All tool results are JSON objects serialised with `JSON.stringify(value, null, 2)`, as the journal tools do.

### `describe_capture`

```json
{
  "capture": "public/captures/demo-a.poltergeist.json",
  "game": "ledge-hop", "build": "a", "version": 1,
  "startedAt": "2026-12-03T10:15:00.000Z",
  "lengthMs": 3800, "length": "3.8 s",
  "size": {"width": 480, "height": 270},
  "frames": 16, "fps": 4,
  "summary": "ledge-hop · build a · 3.8 s · 16 frames at 4 fps · 4 inputs (0 pointer, 4 key) · 2 marks, 2 tracked",
  "inputs": {"total": 4, "byKind": {"keydown": 2, "keyup": 2}},
  "marks": [{"label": "takeoff", "t": 1577.8, "time": "1.6 s", "occurrence": 1}],
  "tracks": [{"name": "landing", "space": "world", "samples": 1, "trail": false, "reportsCover": true}],
  "camera": {"reported": true, "samples": 1},
  "world": {"unit": "px", "reported": true, "yUp": false},
  "basis": "<Basis>"
}
```

`lengthMs` is `captureLength(capture)`; `length` is `seconds(lengthMs)`; `fps` is the recorded value; `summary` carries the app's rate wording (measured rate for version 2). `world.unit` is `capture.world?.unit ?? "px"`, the unit `verdictAt` uses. Values shown are illustrative except where they come from the samples.

### `capture_moment`

```json
{
  "capture": "public/captures/demo-a.poltergeist.json", "game": "ledge-hop", "build": "a",
  "t": 1577.8, "time": "1.6 s", "mark": {"label": "takeoff", "occurrence": 1},
  "frame": 7, "frames": 16, "position": "frame 7 of 16 · 1.6 s of 3.8 s",
  "inputsNearby": {"windowMs": 500, "count": 1, "of": 4, "inputs": [{"t": 1577.8, "kind": "keydown", "key": " "}]},
  "camera": {"x": 0, "y": 0, "width": 480, "height": 270},
  "things": [{
    "name": "landing", "space": "world", "state": "outside the view", "text": "30 px below the screen",
    "sentence": "landing: outside the view, 30 px below the screen, not fully drawn again in this capture",
    "timing": "not fully drawn again in this capture", "waitsFor": "fully drawn", "untilFullMs": null,
    "gaps": [{"direction": "below", "distance": "30 px"}], "onScreen": 0, "visible": 0, "covered": 0
  }],
  "basis": "<Basis>"
}
```

`camera` is `null` when no camera was reported. `mark` is `null` when the caller gave `t`.

### `compare_captures`

```json
{
  "a": {"capture": "public/captures/webgl-a.poltergeist.zip", "build": "a", "t": 3116.9, "frame": 49, "frames": 116},
  "b": {"capture": "public/captures/webgl-b.poltergeist.zip", "build": "b", "t": 1662.1, "frame": 49, "frames": 116},
  "match": {"sentence": "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s.",
            "anchor": {"label": "takeoff", "occurrence": 1}, "offsetMs": 0, "ended": false},
  "things": [{"name": "landing",
    "a": {"state": "outside the view", "sentence": "landing: outside the view, 30 px below the screen, ..."},
    "b": {"state": "fully drawn", "sentence": "landing: fully drawn, on screen"}}],
  "basis": "<Basis>"
}
```

Each side's thing entry is the full `thingAt` object, or `{"state": "not reported", "sentence": "<name>: not reported"}`.

### `read_capture_frame`

Version 1: content is `[{type: "text", text: JSON of info}, {type: "image", mimeType: "image/jpeg", data: "<base64>"}]` with `info = {capture, version: 1, t, frame, frames, position, basis}`.

Version 2: content is one text item with `info` plus `message`.

### Error sentences

| Condition | Sentence |
| --- | --- |
| Absolute path | "Use a workspace-relative path." (from `journal.mjs`) |
| Outside the workspace | "Choose a recording inside this game workspace." (from `journal.mjs`) |
| Not a regular file or over 1 GiB | "Unsupported recording file or size." (from `journal.mjs`) |
| No such file | "I find no file at <path> in this game workspace." |
| Not a capture | The `readCaptureFile` message unchanged, e.g. "This isn’t one of my captures. Choose a file saved by the Poltergeist recorder, ending in .poltergeist.json or .poltergeist.zip." |
| Unknown mark | "This capture has no mark '<label>'. Its marks are 'takeoff' (1), 'landed' (1)." / "This capture has no marks." |
| Occurrence too high | "This capture has <n> mark(s) '<label>', so there is no <ordinal>." |
| Both or neither of mark and t | "Give either a mark label or a time in milliseconds, not both." / "Give a mark label or a time in milliseconds." |
| Time out of range | "That time is outside this capture, which runs from 0 to <seconds>." |
| Shapes differ (compare) | `shapeMismatch(a, b)` unchanged |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT fits the pure layer of this feature: the specifier rewrite in `build-lib.mjs`, path confinement, and every function in `captures.mjs` that turns a parsed capture into a plain object. It does not fit the MCP transport, the prose files or the manifests, which are covered by the protocol check and example tests.

Reflection on the prework removed overlap. Mark lookup, occurrence defaults and occurrence refusals form one property (Property 3). The moment's frame number, camera, state, sentence, timing, unknown-cover and screen-space cases are one model-based property (Property 6), because each is "equals the lib function's output for the same input"; the unknown-cover and screen-space cases are generator requirements, not separate properties. Basis and denominator checks are folded into the properties for the results that carry them. Shape refusal stays separate from the comparison model because it is a different outcome (an error instead of a result).

Generators build raw capture documents and pass them through `parseCapture` from `lib/format.js`, so every generated capture is one the app accepts (sorted lists, sample times on listed frames, valid rectangles). Generators must include: captures with no tracks, no camera, and no world; world tracks with and without `covered`; screen-space tracks; `gone` samples; repeated mark labels; inputs of every kind.

### Property 1: Relative specifiers gain `.js` exactly once

*For any* module text built from `import ... from '<spec>'`, `export ... from '<spec>'` and `import('<spec>')` statements, where each `<spec>` is a relative path (`./x`, `../y/z`), a relative path already ending in `.js`, or a bare package name, rewriting SHALL make every relative specifier end in exactly one `.js`, leave every bare specifier unchanged, change no other character, and rewriting the result again SHALL give the same text.

**Validates: Requirements 1.3**

### Property 2: Capture paths stay inside the workspace

*For any* path string made of random segments, `..` segments and optional leading separators or drive prefixes, `loadCapture(root, path)` SHALL refuse with "Use a workspace-relative path." when the path is absolute, refuse with "Choose a recording inside this game workspace." when the path resolves to the root itself or outside it, and otherwise read only a file whose real path lies inside the root.

**Validates: Requirements 3.1, 3.3**

### Property 3: Mark resolution follows label occurrences

*For any* parsed capture and any label and occurrence `k`: if the capture has at least `k` marks with that label, `resolveMoment` SHALL return the time of the `k`-th such mark in time order and `{label, occurrence: k}`, with `k` defaulting to 1; if the label is absent, it SHALL throw a sentence that names the label and lists every distinct label in the capture with its count; if fewer than `k` such marks exist, it SHALL throw a sentence stating that count.

**Validates: Requirements 3.6, 3.7, 5.1**

### Property 4: Time selection accepts exactly the capture's span

*For any* parsed capture and any finite number `t`, `resolveMoment(capture, {t})` SHALL return `t` with `mark: null` when `0 <= t <= captureLength(capture)`, and SHALL throw a sentence giving `seconds(captureLength(capture))` otherwise.

**Validates: Requirements 3.9, 5.2**

### Property 5: Description counts agree with the capture

*For any* parsed capture, `describeCaptureFile` SHALL return `inputs.byKind` whose values sum to `inputs.total`, which equals the number of inputs, with each kind's count equal to the inputs of that kind; `marks` in capture order with each `occurrence` equal to `occurrence(capture.marks, i)`; one `tracks` entry per track with `samples` equal to its sample count and `reportsCover` true exactly when some sample has `covered`; `camera.reported` true exactly when the capture has a camera list; `world.unit` equal to `capture.world?.unit ?? "px"`; `summary` equal to `describeCapture(capture)`; and `basis` equal to `BASIS`.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 8.1, 8.4**

### Property 6: A moment is the lib's verdict, word for word

*For any* parsed capture and any time `t` in its span, `captureMoment` SHALL return `frame` equal to `frameIndexAt(capture, t) + 1` with `frames` equal to the frame count; `camera` equal to the rectangle of `sampleAt(capture.camera, t)` or `null`; and for each track, in capture order, `state` and `text` equal to `verdictAt(capture, track, t)`, `waitsFor` equal to `fullTarget(verdict)`, `untilFullMs` equal to `nextFullReport(capture, track, t, waitsFor)` when `waitsFor` is set and `null` otherwise, and `sentence` equal to `reportSentence(track.name, verdict, timingText(waitsFor, untilFullMs))` (or `reportSentence(track.name, verdict, "")` when `waitsFor` is null); and `basis` equal to `BASIS`.

**Validates: Requirements 5.3, 5.5, 5.6, 5.7, 5.10, 5.11, 5.12, 8.1**

### Property 7: Nearby inputs are exactly the half-second window

*For any* parsed capture and any time `t` in its span, `captureMoment(...).inputsNearby.inputs` SHALL equal, in order, the inputs whose time satisfies `|input.t - t| <= 500`, with `count` equal to their number and `of` equal to the total number of inputs.

**Validates: Requirements 5.4, 8.4**

### Property 8: A comparison is `matchMoment` plus both builds' verdicts

*For any* two parsed captures of the same shape and any mark label and occurrence present in capture a, `compareCaptures` SHALL return `a.t` equal to that mark's time, `b.t` and `match.sentence`, `match.anchor`, `match.offsetMs` and `match.ended` equal to the fields of `matchMoment(a, b, a.t)`; `things` named exactly `trackNames(a, b)` in that order; for each name and side, the `thingAt` entry at that side's time when the side has the track and `{state: "not reported", sentence: "<name>: not reported"}` when it does not; and `basis` equal to `BASIS`.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 8.1**

### Property 9: Comparison refuses exactly the pairs the capture screen refuses

*For any* two parsed captures and a mark present in capture a, `compareCaptures` SHALL throw an error whose message equals `shapeMismatch(a, b)` exactly when `sameShape(a, b)` is false, and SHALL return a result when it is true.

**Validates: Requirements 6.5**

### Property 10: Version 1 frame bytes round-trip

*For any* version 1 capture whose frames carry distinct random JPEG base64 payloads and any time `t` in its span, `captureFrame` SHALL return `image.mimeType` equal to `"image/jpeg"` and `image.data` equal to the base64 payload of `capture.frames[frameIndexAt(capture, t)].image`, so decoding `image.data` gives the stored bytes, with `info.frame` equal to that index plus one.

**Validates: Requirements 7.1, 7.2**

## Error Handling

- **Where errors come from.** Every refusal is an `Error` whose `message` is a complete sentence. `captures.mjs` throws them; `server.mjs` does not catch them, so the MCP SDK returns `{isError: true, content: [{type: "text", text: message}]}`, the same path the journal tools use today.
- **App messages pass through unchanged.** When `readCaptureFile` returns `{ok: false, message}`, `loadCapture` throws `new Error(message)`. This covers not-JSON, not-a-capture, unknown versions, broken ZIPs, oversize files and missing video entries, all in the app's own words. `shapeMismatch` passes through the same way.
- **Confinement messages come from `journal.mjs`.** The capture tools reuse `sourceFile`, so they refuse absolute paths, escapes and non-regular files with the same sentences as journal paths. The only translation is `ENOENT` (raw Node text with an absolute path) into "I find no file at <path> in this game workspace.", which also avoids echoing absolute paths.
- **Selector errors** are listed in Data Models. Zod rejects wrong types (a string `t`, a zero `occurrence`) before the handler runs; the SDK reports those as `isError` too.
- **Unexpected exceptions.** Anything else (for example a `TypeError` from a damaged file) is caught inside `readCaptureFile` and becomes `unreadableCaptureMessage`. `captures.mjs` adds no catch-all.
- **Workspace root.** `recordingRoot()` is reused unchanged, including its existing error when no single workspace root can be found.
- **Wording.** Messages describe files, marks and times. They make no statement about players.

## Testing Strategy

Both kinds of test are needed. Example tests pin the shipped samples, the protocol and the refusals. Property tests check that `captures.mjs` is a faithful, word-for-word wrapper around the generated lib across many generated captures.

### Property-based tests

- Library: `fast-check` (already a root devDependency, `^4.11.0`), run by Vitest. No new dependency.
- Location: `tests/replay/playtest-captures.test.ts` for Properties 2–10 and `tests/replay/playtest-lib.test.ts` for Property 1. Neither matches `*.property.test.ts`.
- Each property is one `fc.assert(fc.property(...), {numRuns: 100})` test (minimum 100 iterations), tagged with a comment `// Feature: agent-reads-captures, Property N: <title>`.
- Property 2 uses a temporary directory created in the test (`fs.mkdtemp` under `os.tmpdir()`) holding one sample copy, and removes it afterwards.
- Expected values come from the generated lib functions, which the existing app tests already cover; the properties check that `captures.mjs` composes them correctly.

### Example and unit tests

`tests/replay/playtest-lib.test.ts`:
- Stale-lib test: `generateLib()` output equals each file in `tools/playtest-poltergeist/lib/`; on mismatch the assertion message is `"<file> is stale. Run: node tools/playtest-poltergeist/build-lib.mjs"`. Reads only.
- Five names, header line for each, two runs identical.
- Each generated module imports under the Node environment.

`tests/replay/playtest-captures.test.ts` (`// @vitest-environment node`), using `loadCapture` on `public/captures/`:
- `describeCaptureFile` on `demo-a` (version 1) and `webgl-b` (version 2).
- `captureMoment` at `takeoff`: `demo-a` and `webgl-a` `landing` is "outside the view" with a sentence containing "30 px below the screen"; `demo-b` and `webgl-b` `landing` is "fully drawn".
- `compareCaptures` on both pairs, including the sentence "Both at 'takeoff': build A after 3.1 s, build B after 1.7 s."
- `captureFrame` on `demo-a` (image bytes equal the stored frame) and `webgl-a` (text naming `?mode=judge&replay=capture`, no image).
- Refusals: missing file, absolute path, `../` path, `gestures.json` (app message), unknown mark (lists marks), occurrence too high, both/neither selector, time out of range, shape mismatch.
- A capture with no tracks (built with `makeCapture` from `tests/replay/capture-fixture.ts`): empty `tracks` and `things`.
- A world track with no `covered`: state "inside the view" or "partly inside the view", sentence containing "cover not reported", `waitsFor` "fully inside the view".
- A screen-space track in a capture with no camera: a verdict other than "unknown".
- Existing desk tests (`capture-report-desk.test.ts`) run unchanged and pin the moved wording in `reported.ts`.

### Protocol check

`node tools/playtest-poltergeist/test.mjs` drives the real server over stdio as described in Components §7, including the advertised tool list, annotations on the four new tools, the samples and every refusal.

### Final verification

Run in order and fix what fails: `npx tsc --noEmit`, `npx vitest --run`, `node tools/playtest-poltergeist/test.mjs`, `npm run build`.

### Not verified by automation

- Running the Power on Node 20 itself; only Node 24 is installed here. The generated code uses only Node 20 globals, and the README records the Node 20.12 need for deflated ZIPs.
- Prose quality of the agent prompt, the skill and the READMEs, and adherence to the evidence steering, which are reviewed by reading.
