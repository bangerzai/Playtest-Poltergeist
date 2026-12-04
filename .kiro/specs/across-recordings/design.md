# Design Document: across-recordings

## Overview

The capture screen gains a view across recordings. The designer opens a set of 2 to 24 captures, picks a named moment (a mark label and its occurrence), and sees every recording's picture at that moment above one table that counts each drawing state per tracked name and build, with denominators.

The work splits into three pieces:

1. `src/capture/manyRuns.ts`: a pure module that takes the opened runs and a moment and returns a `SetSummary`, plus the pure wording helpers for the set view's counted lines and refusals. It calls `verdictAt` and `nextFullReport` from `src/capture/reported.ts` for every state, detail and wait, so no state is ever re-worded.
2. `src/capture/captureSet.ts` and `src/capture/captureSet.css`: the Set_Zone (file input and drop area), the Set_View section `#capture-set` (heading, moment buttons, occurrence stepper, grid, table, footnote, close button), the "Open the sample set" button and the resource lifecycle of the set's pictures and videos.
3. A small wiring edit in `src/capture/captureDesk.ts` that places the zone and the sample button, shares the outline preference, routes "Open as build A/B" into the existing `open` path, and destroys the set with the screen.

Optional pieces follow the same seams: `--set` in `tools/poltergeist-recorder/record-sample.mjs`, the browser check `tests/browser/capture-set.mjs`, and documentation in the two READMEs.

### What was read and what it implies

- `src/capture/reported.ts` already decides every state. `verdictAt(capture, track, t)` returns `{ state, text, covered, gaps, screen, ... }`; `nextFullReport(capture, track, t, target, before?)` returns the wait in milliseconds or `null`. `Verdict['state']` and `FullReport` are the only state words the set may print. `trackNames(a, b?)` covers two captures only, so Many_Runs computes its own ordered union over many runs without editing `reported.ts`.
- `src/capture/reportTable.ts` shows a later time only when `v.state !== 'fully drawn' && v.state !== 'inside the view'`, with target `'fully inside the view'` when `v.covered === undefined`, else `'fully drawn'`. Many_Runs copies that rule exactly so the set table and the pair table agree. Its `not reported` literal is reused.
- `src/capture/reportFigures.ts` exports `pictureOverlay(capture)` (an SVG layer with `paint(Map<name, Verdict>)`) and `stateId(state)` (`fully-drawn`, `outside`, ...). The set grid reuses both.
- `src/capture/videoFigure.ts` exports `videoFigure(capture, label, shown, failed)` returning `{ wrapper, show(index), image(), destroy() }`. `destroy()` aborts seeks, unloads the video and revokes its object URL. The set owns one per version 2 run.
- `src/capture/timeline.ts` gives `frameIndexAt`, `occurrence`, `ordinal` and `seconds` ("3.1 s"). `src/capture/pair.ts` gives the `MarkRef { label, occurrence }` type, reused as the moment type.
- `src/capture/readFile.ts` `readCaptureFile(blob)` returns `{ ok, capture }` or `{ ok: false, message }` in the ghost's voice. The set reader calls it per file and names the file in front of the message.
- `src/capture/captureDesk.ts` builds the slots, viewer and sample buttons in one closure. `open(slot, capture, origin, name)` is the single entry used by file choice, drop and samples; `loadFiles` bumps `loadGeneration` before reading. "Open as build A/B" calls the same `open` after bumping `loadGeneration`, so it behaves exactly like choosing the file in that slot, including "Open build A first, then I’ll pair build B with it." and `shapeMismatch`.
- `src/capture/captureDesk.css` scopes state colours to `.capture-viewer [data-state]`. The set section sits outside `.capture-viewer`, so `captureSet.css` maps the same custom properties (`--desk-mint`, `--desk-brass`, `--desk-soft`) for `#capture-set [data-state]`. No colour literal is added.
- `public/recorder-demo/webgl.html` and `index.html` already call `recorder.mark('fell')` when the player falls below y = 520, so the demo pages need no edit. `ledge-hop.js` walks at 120 px/s from x = 40, jumps with vy = −330 and gravity 900, platform 1 spans x 0–200 at y = 200, platform 2 spans x 290–420 at y = 300. Build b's camera sits 80 px lower, so at takeoff the landing is "30 px below the screen" in build a and fully drawn in build b, whatever the jump timing.
- `tests/replay/capture-report-desk.test.ts` and `tests/replay/capture-desk.test.ts` query `.capture-picture`, `.capture-outlines`, `.capture-report button`, `.capture-mark` and `#capture-reported`. The set uses distinct classes (`capture-set-*`) and ids so those first-match queries stay correct whether or not a set is open.
- `tests/browser/capture-tracked.mjs` shows the browser-check conventions: `POLTERGEIST_URL`, `--out`, `CHROME_PATH`, a tall viewport instead of `fullPage`, one JSON line, `process.exitCode = 1` on failure.

### Constraints restated

- Do not touch `tools/playtest-poltergeist/`, `tests/replay/*.property.test.ts`, `.kiro/hooks/`, `.kiro/steering/`, `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`, `package.json`, `package-lock.json`, `src/ui/ghostVoiceLines.ts`, or anything under `evidence/` except `evidence/kiro-features-20261204/across-recordings/`.
- No git operations (commit, push, branch switch, stash, config). No dependency installs or upgrades; `fast-check`, `vitest`, `jsdom` and `puppeteer-core` are already in `devDependencies`.
- Existing tests stay unchanged and passing. New property tests live inside `tests/replay/capture-many-runs.test.ts`, never in a file ending `.property.test.ts`, because that pattern belongs to another branch.
- Edits to existing files are limited to `src/capture/captureDesk.ts` (wiring), `tools/poltergeist-recorder/record-sample.mjs` (`--set`), `tools/poltergeist-recorder/README.md` and `README.md` (docs).
- Describe what was on screen, never what a player noticed; every count shows its denominator; state words come only from `reported.ts`.
- Do not stop any process this work did not start; stop a started server or browser by its own process id.

## Architecture

```mermaid
flowchart TD
  subgraph Existing
    RF[readFile.ts readCaptureFile]
    REP[reported.ts verdictAt / nextFullReport]
    FIG[reportFigures.ts pictureOverlay / stateId]
    VID[videoFigure.ts]
    TL[timeline.ts frameIndexAt / occurrence / ordinal / seconds]
    RT[reportTable.ts outlinePreference / reportTable]
    DESK[captureDesk.ts startCaptureDesk / open]
  end
  subgraph New
    MR[manyRuns.ts pure counting + wording]
    CS[captureSet.ts zone, view, lifecycle]
    CSS[captureSet.css]
  end
  MR --> REP
  MR --> TL
  CS --> MR
  CS --> RF
  CS --> FIG
  CS --> VID
  CS --> TL
  CS --> RT
  CS --> CSS
  DESK -->|creates, places, destroys| CS
  CS -->|openAs slot, run| DESK
```

Data flow for one set:

```mermaid
sequenceDiagram
  participant D as Designer
  participant Z as Set_Zone (captureSet)
  participant R as readCaptureFile
  participant M as manyRuns
  participant V as Set_View
  participant P as captureDesk.open
  D->>Z: choose or drop 2–24 files
  Z->>Z: setRefusal(files) (count, size)
  loop each file, in order
    Z->>R: readCaptureFile(file)
    R-->>Z: capture or message (named, skipped)
  end
  Z->>V: close old set, mount new runs
  V->>M: markCounts(runs), summariseSet(runs, label, occurrence)
  M-->>V: SetSummary
  V->>V: heading, buttons, grid (img / videoFigure + overlay), table
  D->>V: Open as build A
  V->>P: bump loadGeneration, then open(0, capture, origin, name)
  D->>V: Close the set
  V->>V: destroy every videoFigure, remove #capture-set
```

### Design decisions

- **Pure counting, thin view.** All counts, orderings and wording of counted lines live in `manyRuns.ts`, so every number and denominator is unit- and property-tested without the DOM. `captureSet.ts` renders a `SetSummary` and owns resources; it computes no counts.
- **A separate module for the view.** Putting the set into `captureSet.ts` keeps `captureDesk.ts` edits to a handful of lines, which keeps the merge with the other two branches clean.
- **Set_View inserted, not hidden.** The section is created when a set opens and removed when it closes, so "nothing of the set appears until a set is opened" is checkable as `#capture-set` being absent.
- **Own outline toggle, one shared preference.** The existing toggle lives inside `reportTable`, which exists only while the pair viewer shows tracked captures. The set view therefore gets its own button with the same text, and both buttons drive one `sharedOutlines` wrapper around `outlinePreference()`. The wrapper's `toggle(source?)` notifies listeners; the set repaints its layers on every change, and the desk rebuilds its report table only when the change came from the set (`source === 'set'`), so focus stays on the pair toggle when that one is used. `reportTable` itself is not edited; the wrapper is structurally compatible with `ReturnType<typeof outlinePreference>`.
- **Pictures persist across moments.** Each run's figure, `<img>` or `videoFigure`, is created once per set. Switching moment calls `show(index)` or swaps the `src`; this avoids re-creating up to 24 video elements per click.
- **All-column identity.** Build cells carry `data-build`; the "All" cells carry `data-all="true"` and no `data-build`, so a build literally named `all` cannot be confused with the aggregate.
- **Denominators.** State lines and detail lines use the cell's denominator (runs of that build that have the moment). Later lines use the number of runs included in that later summary, as in the brief's example "fully drawn later in 2 of 3 · not again in 1 of 3".

## Components and Interfaces

### `src/capture/manyRuns.ts` (new, pure)

```ts
import type { Capture } from './format';
import type { MarkRef } from './pair';
import { nextFullReport, verdictAt, type FullReport, type Verdict } from './reported';
import { ordinal, seconds } from './timeline';

export const MIN_SET_FILES = 2;
export const MAX_SET_FILES = 24;
export const MAX_SET_BYTES = 1024 ** 3;

export interface Run { capture: Capture; name: string }
export type SetState = Verdict['state'] | 'not reported';
export const SET_STATE_ORDER: readonly SetState[];   // fully drawn … absent, not reported

/** Moment_Time of ref in capture, or null. Occurrence counts marks with the same label in sorted order. */
export function momentTime(capture: Capture, ref: MarkRef): number | null;

/** Every distinct label: runs containing it, set size, largest per-run occurrence. Most first, ties by first appearance. */
export function markCounts(runs: readonly Run[]): MarkCount[];

/** Ordered union of tracked names across runs (Set order, then each capture's tracks order). */
export function setTrackNames(runs: readonly Run[]): string[];

/** The whole answer for one moment. occurrence defaults to 1. */
export function summariseSet(runs: readonly Run[], label: string, occurrence?: number): SetSummary;

// Wording of counted lines. Each takes state words and details from the summary unchanged.
export function setHeading(builds: readonly BuildCount[], total: number): string;
//   "6 recordings · 3 of build a, 3 of build b"; "1 recording" singular is never reached (min 2)
export function momentButtonText(mark: MarkCount): string;            // "takeoff · 6 of 6"
export function occurrenceLine(ref: MarkRef, have: number, total: number): string;
//   "2nd 'takeoff' in 2 of 6 recordings"
export function stateLine(count: StateCount): string;                  // "outside the view · 3 of 3"
export function detailLine(detail: DetailCount): string;               // "30 px below the screen in 3 of 3"
export function laterLine(later: LaterCount): string;
//   "fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3"
//   "fully drawn later in 3 of 3, after 0.4 s"
//   "not fully inside the view again in 2 of 2"
export function missingMoment(ref: MarkRef): string;                   // "no 'takeoff' in this recording", "no 2nd 'takeoff' in this recording"
export function noMomentInBuild(ref: MarkRef, runs: number): string;   // "'landed' in 0 of 3 recordings"
export function runCaption(run: Run, t: number): string;               // "ledge-hop-a-1.poltergeist.zip · build a · after 3.1 s"
export const NO_MARKS: string;
//   "None of these recordings names a moment. A call such as mark('takeoff') in the game is what lines recordings up."
export const SET_FOOTNOTE: string;
//   "Counted from the camera and positions each recording's game reported. A thing is called drawn only where the game also reported what covers it. It shows what was drawn, not what the players noticed."

/** Ghost-voice refusal before any file is read, or null when the set may be read. */
export function setRefusal(files: readonly { size: number }[]): string | null;
/** Ghost-voice sentence when fewer than two files were captures. */
export function tooFewCaptures(captures: number, files: number): string;
```

`laterLine` details: the range uses `seconds(shortest)` when `seconds(shortest) === seconds(longest)`, otherwise `seconds(shortest).slice(0, -2) + ' to ' + seconds(longest)` ("0.4 to 0.9 s"). The target words are the `FullReport` value unchanged.

Refusal sentences (Ghost_Voice, modelled on `format.ts` and `readFile.ts`):

| Case | Sentence |
| --- | --- |
| fewer than 2 files | "Open at least two recordings to see one moment in all of them. For one recording, open it as build A above." |
| more than 24 files | "That is {n} recordings. I line up at most 24 at once. Open 24 or fewer." |
| more than 1 GB | "Those recordings weigh {x.x} GB together. I hold up to 1 GB for a set. Open fewer or shorter recordings." |
| fewer than 2 captures | "Only {k} of those {n} files {is/are} a capture, so I have nothing to line up." |
| a skipped file | "I skipped {file name}: {reader message}" (one line per file, the reader's message unchanged) |
| sample set missing | "I could not load {file} from captures/set/. Run node tools/poltergeist-recorder/record-sample.mjs --set to record the sample set." |
| sample set damaged | "The sample recording {file} is damaged: {reader message}" |

`setRefusal` checks count first (fewer than 2, then more than 24), then the total of `size`. Sizes are shown with one decimal in GB (`(bytes / 1024 ** 3).toFixed(1)`).

### `src/capture/captureSet.ts` (new, DOM)

```ts
import type { CaptureOrigin } from './captureDesk';   // type-only, no runtime cycle
import { outlinePreference } from './reportTable';

export interface OpenedRun extends Run { origin: CaptureOrigin }
export type OutlineSource = 'set' | undefined;
export interface SharedOutlines {
  readonly enabled: boolean;
  toggle(source?: OutlineSource): void;
  onChange(listener: (source: OutlineSource) => void): () => void;
}
export function sharedOutlines(preference?: ReturnType<typeof outlinePreference>): SharedOutlines;

export const SAMPLE_SET: readonly string[];   // captures/set/ledge-hop-{a,b}-{1,2,3}.poltergeist.zip

export interface CaptureSetOptions {
  base: string;                                   // import.meta.env.BASE_URL
  before: HTMLElement;                            // the desk's .capture-viewer; #capture-set is inserted before it
  outlines: SharedOutlines;
  openAs(slot: 0 | 1, run: OpenedRun): void;      // the desk routes this into open()
}
export interface CaptureSetHandle {
  zone: HTMLElement;                              // the Set_Zone, placed by the desk after .capture-slots
  sampleButton: HTMLButtonElement;                // "Open the sample set", class capture-sample
  openRuns(runs: OpenedRun[]): void;              // mount a set (replaces any open set); used by tests and samples
  close(): void;                                  // "Close the set"
  destroy(): void;                                // screen teardown
}
export function captureSet(options: CaptureSetOptions): CaptureSetHandle;
```

DOM produced (ids and attributes are the test contract):

```text
div.capture-slot.capture-set-zone                      (Set_Zone; reuses slot styling and data-over)
  label "Many recordings of one level"
    input#capture-set-files[type=file][multiple][accept=<same as slots>]
  p.capture-summary  "Open several recordings to see one moment in all of them. Files stay in this browser."
  p#capture-set-status.capture-status[role=status]    (refusals, skipped files)

section#capture-set.capture-set                        (only while a set is open)
  h3#capture-set-heading  "6 recordings · 3 of build a, 3 of build b"
  div.capture-set-moments[role=group][aria-label="Moments in these recordings"]
    button.capture-set-moment[aria-pressed]  "takeoff · 6 of 6"     (one per label)
  label.capture-set-occurrence  "Which 'takeoff' "  input#capture-set-occurrence[type=number][min=1][max=N]
  p#capture-set-occurrence-line  "2nd 'takeoff' in 2 of 6 recordings"   (stepper and line only when N > 1)
  p.capture-set-empty  NO_MARKS                                         (only when no run has a mark)
  button.capture-set-outlines[aria-pressed]  "Outline what the game reported"
  div.capture-set-grid
    figure.capture-set-run[data-run][data-build][data-frame][data-exact][data-requested]
      figcaption  runCaption(...)
      div.capture-set-picture  (img | videoFigure.wrapper) + pictureOverlay layer
      p.capture-set-missing  missingMoment(...)                         (instead of the picture)
      div.capture-set-open  button "Open as build A"  button "Open as build B"
  div.capture-set-scroll
    table#capture-set-reported
      caption "What the game reported, across recordings"
      thead: th "Tracked name", th "Build a", th "Build b", th "All"
      tbody tr[data-name]
        th[scope=row] name
        td[data-build="a"] | td[data-all="true"]
          p[data-state][data-count][data-of]  <strong>state</strong> " · 3 of 3"
          small.capture-set-detail  detailLine(...)
          small.capture-set-later   laterLine(...)
          p.capture-set-none        noMomentInBuild(...)                (when the build has 0 runs with the moment)
  p.capture-set-note  SET_FOOTNOTE
  button.capture-set-close  "Close the set"
```

Behaviour:

- **Reading.** `change` on `#capture-set-files` and `drop` on the zone collect `File[]`, call `setRefusal`, then read files one at a time with `readCaptureFile` under a set-local `generation` counter. Each failure adds "I skipped …" to the status. If fewer than two captures remain, `tooFewCaptures` is shown and an open set stays. Otherwise `openRuns` mounts the runs with origin `'file'` and file names as display names. The input's `value` is reset after each choice, as the slots do.
- **Mounting.** `openRuns` calls the internal `release()` for any open set, creates the section, figures and players, computes `markCounts`, chooses `marks[0]` at occurrence 1 and calls `render()`. With no marks it shows `NO_MARKS` and skips grid and table.
- **Choosing a moment.** `render()` calls `summariseSet(runs, label, occurrence)`, updates `aria-pressed`, the stepper (`max` = `mark.most`, shown when `most > 1`), each figure, and replaces the table body.
- **A figure at the moment.** For a run with time `t`: `index = frameIndexAt(capture, t)`. Version 1 sets `img.src = frames[index].image`, `data-frame = data-requested = index`, `data-exact = "true"`. Version 2 calls `player.show(index)`; the `shown({ frame, exact }, requested)` callback sets `data-requested`, `data-frame`, `data-exact` and repaints the overlay when `requested` is still the wanted index. The overlay paints `verdictAt` of every track at the picture time, computed as in `captureDesk.paintReport`: `t` when the shown frame is the desired frame, else that frame's own `t`. A run without the moment hides the picture, shows `missingMoment`, and removes `data-frame`, `data-exact` and `data-requested`.
- **Outlines.** Each overlay layer is hidden with `style.display = 'none'` while `outlines.enabled` is false. The set's toggle calls `outlines.toggle('set')`; the set's `onChange` listener re-applies visibility and `aria-pressed`.
- **Open as.** Each button calls `options.openAs(slot, run)`. The desk does `++loadGeneration; open(slot, run.capture, run.origin, run.name)`.
- **Failure of a video.** The `failed` callback writes "{display name}: {message}" to `#capture-set-status`.
- **Close.** `close()` runs `release()`, then focuses `#capture-set-files`. `release()` destroys every player, removes every overlay and the section, empties the run list, and bumps `generation` only from `destroy()`.
- **Destroy.** `destroy()` sets `closed`, bumps `generation`, runs `release()` and unsubscribes from `outlines`.
- **Sample set.** `sampleButton` fetches `SAMPLE_SET` in parallel under `generation`. It treats a non-OK response or `text/html` content type as missing (as the existing sample buttons do), reads each blob with `readCaptureFile`, and mounts the six runs with origin `'sample'` and the file names as display names.

### `src/capture/captureDesk.ts` (existing, minimal edit)

The planned edits, about ten lines:

1. Import `captureSet` and `sharedOutlines` from `./captureSet`.
2. Replace `let outlines: ReturnType<typeof outlinePreference> | undefined;` with `const outlines = sharedOutlines(outlinePreference());` and `outlines ??= outlinePreference()` with `outlines` in `paint()`. Subscribe once: `outlines.onChange(source => { if (source === 'set' && opened[0]) { reportsChanged = true; paint(); } })`.
3. After the viewer is built: `const set = captureSet({ base, before: viewer, outlines, openAs: (slot, run) => { ++loadGeneration; open(slot, run.capture, run.origin, run.name); } });`.
4. `desk.append(head, slots, set.zone, start, status, evidence, viewer)`, which places the zone directly below the slots.
5. `start.append(' ', sampleButton(false), ' ', sampleButton(true), ' ', set.sampleButton)`.
6. In `destroy()`, call `set.destroy()` before `host.replaceChildren()`.

Nothing in `open`, `show`, `paint`, `layout` or the pair logic changes. The desk handle's public interface is unchanged.

### `src/capture/captureSet.css` (new)

- `.capture-set` grid layout using the same gap tokens as `.capture-viewer`.
- `.capture-set-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); }` and, inside `@media (max-width: 720px)`, `grid-template-columns: minmax(0, 1fr)`.
- `.capture-set-scroll { max-width: 100%; overflow-x: auto; }`, and `#capture-set-reported` cell rules mirroring `#capture-reported` (`var(--desk-line)` borders, `overflow-wrap: anywhere`).
- `#capture-set [data-state]` maps `--report-color` exactly as `.capture-viewer [data-state]` does, so outlines and bold state words use `--desk-mint`, `--desk-brass` and `--desk-soft`.
- `.capture-set-picture` mirrors `.capture-picture` (relative, overflow hidden, radius) so `.capture-outlines` positions over it. `min-width: 0` on every grid child keeps the page from overflowing at 375 px.
- Only `var(--…)` values, `inherit`, `currentColor` and `transparent` appear as colours. A unit test asserts that the file contains no `#hex`, `rgb(`, `hsl(` or named colour literal.

### `tools/poltergeist-recorder/record-sample.mjs` (existing, optional `--set`)

- Parse `--set`. It implies the WebGL page and video mode and writes into `public/captures/set/` (created with `mkdir -p`).
- Factor the current play into `play(page, { jumpAfter, holdAfter })` without changing the default timings (`400`, `1150`, `1300`, `900` ms), so runs without `--set` behave as before.
- Plays for each build `a`, then `b`:

| Play | Jump after walking starts | Expected marks | Physics check |
| --- | --- | --- | --- |
| 1 | 1150 ms (existing) | `takeoff`, `landed`, no `fell` | takeoff at x ≈ 178, lands near x = 294 on platform 2 |
| 2 | 1100 ms | `takeoff`, `landed`, no `fell` | takeoff at x ≈ 172, lands near x = 288 (needs x + 14 > 290) |
| 3 | 800 ms | `takeoff`, `fell`, no `landed` | takeoff at x ≈ 136, clears platform 1 (back at y = 200 near x = 224) and falls short of x = 290 |

  These timings are starting values derived from `ledge-hop.js` (walk 120 px/s, jump −330 px/s, gravity 900 px/s², platform 1 x 0–200, platform 2 x 290–420). The play-3 window is roughly 600 to 1000 ms; the play-2 window is roughly 1050 to 1330 ms.
- After each stop, read `window.ledgeHop.recorder.capture().marks`, which the game emits from its own physics step, and throw `build {b} play {n}: expected …, got [labels]` on a mismatch. The script exits non-zero through the unhandled rejection, as the current script does.
- Download each capture with the existing `downloadCapture` into a temporary folder and rename it to `ledge-hop-{build}-{n}.poltergeist.zip`.
- The demo pages already mark `fell`, so no demo edit is needed.

### `tests/browser/capture-set.mjs` (new, optional)

Structured like `capture-tracked.mjs`: puppeteer-core, `CHROME_PATH`, `POLTERGEIST_URL` (default `http://127.0.0.1:4173/`), `--out` required. Steps: viewport 1280×2400, open `?mode=judge&replay=capture`, click "Open the sample set", wait for `#capture-set-reported`, assert the heading, click the `takeoff` moment button, assert its text ends "6 of 6", assert the `landing` cells (`[data-build="a"] [data-state="outside"][data-count="3"][data-of="3"]`, `[data-build="b"] [data-state="fully-drawn"][data-count="3"][data-of="3"]`), wait until all six `figure.capture-set-run` carry `data-exact="true"`, screenshot; click `landed`, assert "4 of 6", screenshot; click "Open as build A" on run 0 and "Open as build B" on run 3, wait for `#capture-summary-a` and `#capture-summary-b` to contain `ledge-hop-a-1` and `ledge-hop-b-1`, screenshot; set the viewport to 375×812 and assert `document.documentElement.scrollWidth <= innerWidth`, screenshot. No `fullPage`. Print `{ states, failures }` as one JSON line and set `process.exitCode = 1` on failure.

### Documentation

- `tools/poltergeist-recorder/README.md`: a section "Many recordings at once" after "File formats and replay": open 2 to 24 recordings (up to 1 GB together) in "Many recordings of one level"; choose a moment by its mark label; every count reads "n of m"; "Open as build A/B" moves one recording into the pair viewer; `node tools/poltergeist-recorder/record-sample.mjs --set` records the six-file sample set.
- `README.md`: one sentence added to the recorder paragraph saying that several recordings of one level can be opened together to count, at one named moment, what each recording's game drew.

## Data Models

```ts
/** One run at the chosen moment. */
export interface RunMoment {
  run: number;            // index in the Set
  name: string;           // display name
  build: string;          // capture.build
  t: number | null;       // Moment_Time, or null when the run lacks the moment
}

export interface BuildCount {
  build: string;          // in order of first appearance
  runs: number;           // runs of this build in the Set
  withMoment: number;     // of those, runs that have the moment
}

export interface StateCount { state: SetState; count: number; of: number }

export interface DetailCount { text: string; count: number; of: number }   // text = Verdict['text'] unchanged

export interface LaterCount {
  target: FullReport;     // 'fully drawn' | 'fully inside the view'
  of: number;             // runs included (Not_At_Target with this target)
  later: number;          // runs whose nextFullReport is a number
  shortest: number | null;// ms, null when later = 0
  longest: number | null; // ms, null when later = 0
  never: number;          // runs whose nextFullReport is null; later + never = of
}

export interface CellCount {
  build: string | null;   // null for the All column
  of: number;             // runs of this build (or all) that have the moment
  reported: number;       // of those, runs with a track of this name
  states: StateCount[];   // SET_STATE_ORDER, zero counts omitted; counts sum to `of`
  outside: DetailCount[]; // first appearance order; counts sum to the outside-the-view count
  later: LaterCount[];    // at most two, 'fully drawn' first
}

export interface NameCount {
  name: string;
  builds: CellCount[];    // same order as SetSummary.builds
  all: CellCount;         // over every run with the moment; the view shows it only with 2+ builds
}

export interface MarkCount {
  label: string;
  count: number;          // runs containing the label at least once
  of: number;             // runs in the Set
  most: number;           // largest occurrence count of the label in one run
}

export interface SetSummary {
  moment: MarkRef;        // { label, occurrence }
  total: number;          // runs in the Set
  runs: RunMoment[];      // Set order
  withMoment: number[];   // run indices, ascending
  without: number[];      // run indices, ascending; disjoint from withMoment, union = all
  builds: BuildCount[];
  names: NameCount[];     // setTrackNames order
  marks: MarkCount[];     // markCounts order
}
```

View-side state in `captureSet.ts`:

```ts
interface RunView {
  run: OpenedRun;
  figure: HTMLElement;                         // figure.capture-set-run
  img: HTMLImageElement;                       // version 1 picture (hidden for version 2)
  player: ReturnType<typeof videoFigure> | null;
  overlay: ReturnType<typeof pictureOverlay>;
  wanted: number | null;                       // frame index requested at the current moment
  t: number | null;                            // Moment_Time at the current moment
}
interface OpenSet { runs: RunView[]; marks: MarkCount[]; label: string; occurrence: number; section: HTMLElement }
```

Resource lifecycle:

```mermaid
stateDiagram-v2
  [*] --> Empty
  Empty --> Reading: choose / drop / sample
  Reading --> Empty: refusal or fewer than 2 captures, no set was open
  Reading --> Open: 2+ captures, generation still current
  Open --> Reading: new choice (old set stays until the new one mounts)
  Reading --> Open: replace (release old players, then mount), or refusal (old set kept)
  Open --> Empty: Close the set (release, focus input)
  Open --> Destroyed: screen destroy (release, ignore late reads)
  Reading --> Destroyed: screen destroy
  Destroyed --> [*]
```

`release()` is the only place that frees resources: for each `RunView`, `player?.destroy()` (aborts seeks, unloads the `<video>`, revokes its object URL), `overlay.layer.remove()`, `img.removeAttribute('src')`; then `section.remove()` and the run list is emptied so the captures and their video blobs can be collected. Version 1 pictures are data URLs and own no object URL.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below apply to the pure module `manyRuns.ts`. The DOM, the browser check and the sample recorder are covered by example and integration tests in the Testing Strategy. Where a property says "a naive reference", the test computes the expected value with a direct loop over runs, calling `verdictAt` and `nextFullReport` itself, and compares it with the module's output.

### Property 1: Moment rows match the nth mark and partition the set

For any set of runs, any label and any occurrence from 1 to 4, `summariseSet(runs, label, occurrence).runs[i].t` equals the time of the occurrence-th mark with that label in run i's sorted marks, or `null` when there are fewer, and `run`, `name` and `build` are copied from run i. `withMoment` and `without` are ascending, disjoint, their union is every index, and `withMoment` holds exactly the indices whose `t` is not `null`. `summariseSet(runs, label)` deep-equals `summariseSet(runs, label, 1)`.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4**

### Property 2: Summaries are deterministic and leave their inputs unchanged

For any set of runs and any moment, calling `summariseSet` twice yields deep-equal results, and the runs and captures deep-equal a copy taken before the calls.

**Validates: Requirements 1.5**

### Property 3: Builds and tracked names keep first-appearance order

For any set of runs, `summary.builds` lists each distinct `capture.build` once, in order of first appearance, with `runs` equal to the number of runs of that build and `withMoment` equal to the number of those with a non-null `t`. `summary.names` and `setTrackNames(runs)` equal the naive ordered union of track names (runs in set order, each capture's `tracks` in order).

**Validates: Requirements 2.1, 2.2**

### Property 4: Every cell's counts add up to its denominator

For any set of runs and any moment, every cell (each build cell and the All cell) satisfies: `of` equals the number of runs of that build (or all runs) with the moment; every `StateCount.of` equals the cell's `of`; every count is above zero; the states appear in `SET_STATE_ORDER` order without repeats; the counts sum to `of`; `reported` equals `of` minus the `not reported` count; and the `outside` detail counts sum to the `outside the view` count, with every `DetailCount.of` equal to the cell's `of`.

**Validates: Requirements 2.3, 2.7, 2.9, 4.3**

### Property 5: Cell states and details equal a naive tally of `verdictAt`

For any set of runs and any moment, for every tracked name and build, the multiset of `(state, count)` pairs in the cell equals a naive tally over the runs of that build with the moment, where a run without the track counts as `not reported` and a run with it counts as `verdictAt(capture, track, t).state`. The `outside` list equals the naive grouping of `verdictAt(...).text` over the runs in `outside the view`, with counts, in order of first appearance.

**Validates: Requirements 2.4, 2.5, 2.6, 4.1, 4.2**

### Property 6: Later summaries follow the report table's rule and `nextFullReport`

For any set of runs and any moment, for every cell, the later summaries equal a naive computation that includes each run with the track whose verdict state is neither `fully drawn` nor `inside the view`, under target `fully inside the view` when the verdict's `covered` is undefined and `fully drawn` otherwise, and takes its wait from `nextFullReport(capture, track, t, target)`. Each summary has `later + never = of`; `shortest` and `longest` are the minimum and maximum of the non-null waits, or both `null` when `later = 0`; targets are unique with `fully drawn` first; and the sum of the summaries' `of` equals the cell's `of` minus the counts of `not reported`, `fully drawn` and `inside the view`.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 7: The All column is the sum of the build columns

For any set of runs and any moment, for every tracked name, the All cell's `of`, `reported`, per-state counts, per-detail counts, and per-target `of`, `later` and `never` equal the sums over the build cells, and its `shortest` and `longest` are the minimum and maximum over the build cells' non-null values.

**Validates: Requirements 2.8**

### Property 8: Reordering the runs changes no count

For any set of runs, any moment and any permutation of the runs, every `(name, build)` cell of the permuted summary has the same `of`, `reported`, states, outside details as a multiset and later summaries as the original. Each mark label keeps its `count`, `of` and `most`.

**Validates: Requirements 2.3, 2.4, 2.5, 5.1, 5.3**

### Property 9: Mark counts are complete and ordered most first

For any set of runs, `markCounts(runs)` lists each distinct mark label exactly once, with `count` equal to the number of runs containing it, `of` equal to the set size, and `most` equal to the largest number of marks with that label in one run. The counts are non-increasing, and labels with equal counts appear in order of first appearance across the runs in set order.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 10: Set refusals depend only on count and total size

For any list of file sizes, `setRefusal` returns `null` exactly when the list has 2 to 24 entries and their sum is at most 1024³ bytes. Otherwise it returns a sentence that starts with "Open at least two" for fewer than 2 entries, contains the entry count and "24" for more than 24, and contains the total in GB and "1 GB" for an oversized total.

**Validates: Requirements 6.3, 6.4, 6.5**

### Property 11: Counted lines keep the state words and show their denominators

For any `StateCount`, `stateLine` equals `state + ' · ' + count + ' of ' + of`. For any `DetailCount`, `detailLine` equals `text + ' in ' + count + ' of ' + of`. For any list of build counts with a positive total, `setHeading` equals `total + ' recordings · '` followed by each build's `runs + ' of build ' + build`, joined by `', '` in order. For any `MarkCount`, `momentButtonText` equals `label + ' · ' + count + ' of ' + of`.

**Validates: Requirements 7.3, 7.4, 9.5, 9.7**

### Property 12: Later lines state the target, the range and the never count

For any `LaterCount` with `later + never = of` and `of > 0`: when `later > 0`, `laterLine` starts with `target + ' later in ' + later + ' of ' + of + ', after '`, contains `seconds(longest)`, contains `seconds(shortest)` without its unit when the two round to different tenths, and ends with `' · not again in ' + never + ' of ' + of` exactly when `never > 0`. When `later = 0`, it equals `'not ' + target + ' again in ' + of + ' of ' + of`.

**Validates: Requirements 9.8, 9.9**

## Error Handling

| Situation | Where | Behaviour |
| --- | --- | --- |
| Fewer than 2, more than 24, or over 1 GB of files | `setRefusal` in `manyRuns.ts`, called by `captureSet.ts` before reading | Ghost_Voice sentence in `#capture-set-status`; no file is read; any open set stays. |
| A file is not a capture (bad JSON, wrong format, damaged zip, unreadable) | `readCaptureFile` result `{ ok: false, message }` | "I skipped {name}: {message}" added to the status; the remaining files are read. |
| Fewer than 2 files were captures | `tooFewCaptures(k, n)` | Ghost_Voice sentence with "k of those n files"; any open set stays. |
| A newer choice, drop or sample load starts while files are read | set-local `generation` counter | The older read's results are discarded. |
| The screen is destroyed during a read | `closed` flag and `generation` bump in `destroy()` | Late results are ignored; nothing is mounted into a removed host. |
| A sample file is missing (non-OK or HTML response) or damaged | "Open the sample set" handler | Ghost_Voice sentence naming the file and `record-sample.mjs --set`; any open set stays. |
| A video cannot be decoded or a frame cannot be found | `videoFigure` `failed` callback; `shown` with `exact: false` | "{display name}: {message}" in the set status; the figure keeps `data-exact="false"` and the overlay uses the shown frame's own time, as the pair viewer does. |
| "Open as build B" with no build A, or a shape mismatch | existing `open()` | Existing status sentences ("Open build A first, then I’ll pair build B with it.", `shapeMismatch`); the set is unaffected. |
| No run has any mark | `markCounts` returns `[]` | `NO_MARKS` sentence; no grid, no table. |
| A chosen occurrence is absent in some runs | `summariseSet` | Those runs show the placeholder; build cells with zero runs show `noMomentInBuild`. |
| No run has any track | `setTrackNames` returns `[]` | The grid shows; the table and footnote are omitted. |
| Sample recorder outcome does not match the play | `record-sample.mjs --set` | Throws `build {b} play {n}: expected …, got [labels]`; the process exits non-zero; the temporary download folder is removed in `finally`. |

## Testing Strategy

Vitest with jsdom, under `tests/replay/`, run by `npx vitest --run`. Property tests use `fast-check` (already a dev dependency), with at least 100 runs each (`fc.assert(..., { numRuns: 100 })`). No test file name ends in `.property.test.ts`.

### `tests/replay/capture-many-runs.test.ts` (pure module)

Generators:

- A run is built with `makeCapture` from `tests/replay/capture-fixture.ts` (frames every 250 ms), a random `build` from a small pool (`a`, `b`, `c`), a random display name, random marks drawn from a small label pool (`takeoff`, `landed`, `fell`) at frame times, an optional camera list, an optional `world` (unit, `yUp`), and up to four tracks from a name pool (`landing`, `player`, `hook`, `door`) in world or screen space, with samples at frame times that may include `covered` (0, 0.5, 1 or absent), `gone` samples and rectangles placed inside, across and outside the camera.
- A set has 0 to 8 runs for the module properties (the 2-to-24 limit belongs to the view); the moment is a label from the pool and an occurrence from 1 to 4.

Each property test carries a comment tag in the form **Feature: across-recordings, Property {n}: {title}**, and each design property is implemented by exactly one property test (Properties 1 to 12).

Example tests, each with literal expected values:

- Six runs, three of build a and three of build b, landing 30 px below the camera in build a and on screen in build b at `takeoff`: cells read `outside the view · 3 of 3` with `30 px below the screen in 3 of 3`, and `fully drawn · 3 of 3`.
- A run without the moment: its `t` is `null`, it is in `without`, and the denominator drops by one.
- A name not reported in some runs: `not reported · 1 of 3`, `reported` 2.
- Unknown cover: `inside the view` and `partly inside the view` with the later target `fully inside the view`.
- The later summary with mixed outcomes: "fully drawn later in 2 of 3, after 0.4 to 0.9 s · not again in 1 of 3"; a single time when both round to the same tenth; "not fully drawn again in 3 of 3".
- Occurrences: the 2nd `takeoff` present in 2 of 6 runs; `occurrenceLine` reads "2nd 'takeoff' in 2 of 6 recordings"; `missingMoment` reads "no 2nd 'takeoff' in this recording".
- Mark ordering with a tie broken by first appearance.
- One build (no All column needed) and three builds.
- Refusal and skip sentences, including singular and plural in `tooFewCaptures`.

### `tests/replay/capture-set-desk.test.ts` (screen, jsdom)

Uses `startCaptureDesk` on `#lantern-host` as the existing desk tests do. Version 1 fixtures from `makeCapture` are fed through `File` objects on `#capture-set-files` (as `capture-desk.test.ts` does for the slots). For version 2, `vi.mock('../../src/capture/videoFigure')` returns a fake with a `wrapper` div, a `show` spy that calls `shown({ frame: index, exact: true }, index)`, and a `destroy` spy.

- Nothing of the set renders before a set opens: `#capture-set` is absent; the zone, its label, `multiple` input, accept list and help sentence are present; "Open the sample set" sits beside the two sample buttons.
- Opening a set by `change` and by `drop`; refusals for 1 file, 25 files and over 1 GB (sizes faked with `Object.defineProperty`), with a `readCaptureFile` spy showing no read; a non-capture named and skipped while the rest open; fewer than two captures keeps the open set.
- The heading text; moment buttons' text, order and `aria-pressed`; switching moment; the occurrence stepper appearing only for a repeated label and changing the grid; the no-marks sentence.
- The grid: one figure per run with `data-run` and `data-build`; `<img>` `src` of the frame at the moment, `data-frame` and `data-exact="true"`; captions; placeholders with their text and without `data-frame`; overlays present and hidden when the set's toggle turns outlines off, with the pair viewer's layers hidden too; the pair toggle hiding the set's layers.
- The table: id, caption, row `data-name` order, `data-build` cells, the All column only with two or more builds, state lines with `data-state`, `data-count`, `data-of`, bold state words equal to `verdictAt` states, details, later lines, `noMomentInBuild`, and the footnote sentence.
- "Open as build A" and "Open as build B" fill `#capture-summary-a` and `#capture-summary-b` with the run's file name, and "Open as build B" before A shows the existing refusal.
- "Close the set" removes `#capture-set`, calls every fake player's `destroy`, leaves the pair viewer's summaries untouched and focuses `#capture-set-files`; replacing a set destroys the old players first; `desk.destroy()` destroys open players and a read finishing afterwards mounts nothing.
- The sample set with a stubbed `fetch` serving version 1 fixtures, and the missing-file sentence for a 404.
- `src/capture/captureSet.css` contains no colour literal, and contains the one-column rule inside `@media (max-width: 720px)` and `overflow-x: auto` on `.capture-set-scroll`.

### Existing tests

All existing files under `tests/` stay unchanged. `capture-desk.test.ts` and `capture-report-desk.test.ts` exercise the pair viewer and must keep passing; the set's distinct class names and ids keep their first-match selectors unaffected.

### Integration (optional)

- `node tools/poltergeist-recorder/record-sample.mjs --set` writes the six sample files and fails loudly on a wrong outcome.
- `node tests/browser/capture-set.mjs --out <folder>` against `vite preview` (or any static server on `dist`) checks the real videos, `data-exact`, the counts, "Open as" and the 375 px layout.

### Verification

`npx tsc --noEmit`, then `npx vitest --run`, then `npm run build`.
