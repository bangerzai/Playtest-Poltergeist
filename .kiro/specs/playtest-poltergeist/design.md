# Design Document

## Overview

Playtest Poltergeist is a static TypeScript + Vite site. A 2D canvas draws the room. HTML controls handle inspection. There is no backend, account or AI service. This milestone covers one room (revision A), one recorded run, one Ghost, and inspection of the original view at a chosen tick.

Core decisions, from HANDOFF.md and the requirements:

- The original view is the **displayed state saved at every 30 Hz tick**. Replay reads it and never re-simulates.
- The live view and the replay draw through **one shared renderer**.
- The key's **drawing state** (`fully drawn`, `partly drawn`, `fully covered`, `outside the viewport`) is computed from the drawn frame during the live run and stored per tick. **Collection** is a separate flag and event.
- Seek is a pure function of `(recording, tick)`.

## Architecture

```mermaid
flowchart LR
  Input[Keyboard input] --> Sim[sim: 30 Hz step]
  Sim --> PS[PresentationState]
  PS --> Scene[render: buildScene]
  Scene --> Draw[drawFrame to canvas]
  Scene --> Mask[classifyKey via id-buffer]
  Mask --> PS
  PS --> Rec[recording: Recorder]
  Rec --> Store[(localStorage / JSON file)]
  Store --> Seek[replay: stateAt]
  Seek --> Scene
  Seek --> UI[ui: controls and announcer]
```

Module layout under `src/`:

| Module | Contents |
| --- | --- |
| `sim/` | Room revision A data, fixed 30 Hz `step(state, input)`, door swing, pickup, exit rules. |
| `render/` | `buildScene(state, room)` returns an ordered list of draw commands. `drawFrame(ctx, presentationState, roomRevision)` executes them on a canvas. `classifyKey` executes the same commands into an id-buffer. One implementation serves live and replay. |
| `recording/` | Types, `Recorder`, `validate`, `serialize`/`parse`, localStorage store, JSON export/import, bundled fixture. |
| `replay/` | `stateAt(recording, tick)`, viewer state (selected tick, playing), revision and tick-gap checks, timeline markers. |
| `ui/` | HTML controls, inspector panel, overhead plan, `Announcer` (aria-live region), reduced-motion handling. |

## Components and Interfaces

```ts
drawFrame(ctx: CanvasRenderingContext2D, ps: PresentationState, room: RoomRevision): void
buildScene(ps: PresentationState, room: RoomRevision): DrawCommand[]   // pure; drawFrame executes these
classifyKey(ps: PresentationState, room: RoomRevision): KeyDrawingState // pure; id-buffer of buildScene
stateAt(rec: Recording, tick: number): Result<PresentationState, SeekError> // pure; reads rec only
```

`buildScene` is the single place that decides what is drawn. `drawFrame` maps commands to canvas calls. Tests run `buildScene` directly, so the comparison needs no browser.

### Geometry and viewport (revision A)

Logical viewport: **640 x 360**. World: 1280 x 360. Integer coordinates only, no anti-aliasing in the id-buffer. The camera is a 640-wide window at `camX = clamp(playerX - 320, 0, 640)`.

| Object | World rectangle (x, y, w, h) |
| --- | --- |
| Key | (440, 250, 24, 24) |
| Marked_Vantage_Point | player at (200, 300), so `camX = 0` and the key and door are both in view |
| Door_Leaf, closed | (600, 100, 16, 260) |
| Door_Leaf, open | (436, 240, 48, 120) |
| Door space (trigger) | (560, 280, 80, 80) |
| Exit | (1220, 280, 40, 80) |

The leaf pose interpolates linearly from closed to open over 10 ticks (333 ms, within the 500 ms limit). The leaf is drawn after the key, so it covers the key. At the open pose it covers the key completely. During the swing the key passes through `partly drawn`. When the player walks right the camera moves, and the key eventually leaves the viewport.

### Key drawing state

Computed once per tick during the live run, while the key is uncollected:

1. Run `buildScene`, then rasterize the commands into an id-buffer at the recorded viewport. Each pixel stores the id of the last object drawn there.
2. Let `K_all` be the key's pixel count with no clipping and no other object. Let `K_clip` be its count inside the viewport. Let `K_drawn` be the count of key ids left in the frame buffer.
3. Classify: `K_clip == 0` gives `outside the viewport`. Otherwise `K_drawn == 0` gives `fully covered`. Otherwise `K_drawn < K_all` gives `partly drawn`. Otherwise `fully drawn`.

Any drawn sliver therefore counts as `partly drawn`. There is no percentage threshold. The value is stored in `PresentationState`. Replay reads it. Once `keyCollected` is true the key is not drawn, `keyDrawingState` is `null`, and the inspector shows "collected at Tick N" instead.

### Seek, replay and announcer

- `stateAt` indexes `rec.ticks[tick]`. It holds no state between calls, so seek order cannot matter. Out-of-range or non-integer targets return an error and the viewer keeps its tick.
- Playback uses `setInterval` at `1000 / tickRate` ms. Each interval advances the tick with `stateAt`. It stops at the final tick.
- `Announcer` owns one `aria-live="polite"` region. It exposes `announce(tick, doorState, keyFact)` for deliberate steps and seeks, and `announceState('playing' | 'paused' | 'reached end')`. The playback loop never calls it per tick. A separate focusable text block always shows the current tick, door state, key drawing state and collected fact.
- If `matchMedia('(prefers-reduced-motion: reduce)')` matches, the viewer opens paused at tick 0 with the full path as a static trail, and the tick changes only on step or seek.
- Controls are native `button` and `input` elements with text labels. Focus uses a 2 px outline at 3:1 contrast.

### Revision mismatch

On import or open, the viewer looks up `rec.roomRevision` in the build's revision table (`{ "A": roomA }`). If it is missing, playback controls are disabled, no room geometry is drawn, the message names the required revision, and export stays enabled. The same disabled state applies if `ticks` has a gap, with the lowest missing tick named.

## Data Models

```ts
type KeyDrawingState = 'fully drawn' | 'partly drawn' | 'fully covered' | 'outside the viewport';
type DoorState = { open: number }; // 0 = closed ... 10 = open (swing step)

interface PresentationState {
  tick: number;
  position: { x: number; y: number };
  facing: 'up' | 'down' | 'left' | 'right';
  camera: { x: number; y: number };
  door: DoorState;
  keyCollected: boolean;
  keyDrawingState: KeyDrawingState | null; // null iff keyCollected
}

interface SemanticEvent {
  name: 'room_entered' | 'key_collected' | 'exit_reached' | 'run_ended';
  tick: number;
  seq: number; // 0.. within a tick
}

interface Recording {
  schemaVersion: 1;
  roomRevision: string;
  runId: string;
  runLabel: string;
  origin: 'human' | 'developer' | 'scripted-fixture';
  tickRate: 30;
  viewport: { width: 640; height: 360 };
  buildId?: string; // optional: legacy recordings lack it and display "unknown"
  ticks: PresentationState[]; // index === tick, 0..final
  events: SemanticEvent[];
}
```

### Reviewer mode, build identifier and objective text

- **Reviewer mode.** The page reads `?mode=reviewer` from `location.search` at load. When present, the Recorder tags new runs `developer` and a visible text banner "Reviewer mode" is shown. This works on the production build and does not depend on `import.meta.env.DEV`. Without the parameter, runs are tagged `human` and the run list and viewer show "unverified self-play". Counts or claims about playtests never include `human` recordings, and no recording is a consented playtest until a later consent step exists.
- **Build identifier.** `vite.config.ts` defines a global constant (for example `__BUILD_ID__`) from the package version plus a short git hash, or a build timestamp when git is unavailable. It contains no filesystem path. `Recorder` and the fixture generator write it to `buildId`. `validate` keeps `buildId` optional, and the viewer shows "unknown" when it is absent.
- **Objective text.** `index.html` holds the goal "Find the brass key and leave." as a visible paragraph beside the canvas. The canvas gets an `aria-label` and an `aria-describedby` pointing at that paragraph. Geometry, the original view and interactions are unchanged.

Storage: localStorage key `pp.recordings` holds an array of recordings. Export downloads one JSON file. Import parses, validates ranges, types and schema version, then checks the room revision separately.

### Presentation

Styling is CSS only. It changes no file in `src/render` or `src/recording`, so the Renderer, the recording format and Original_View pixels stay the same.

- **Tokens.** CSS custom properties on `:root` hold the palette (ink-dark background, ivory text, brass accent, ghost-blue for the ghost and trail), spacing and focus ring. Text pairs meet 4.5:1 and the focus ring meets 3:1 against adjacent colors.
- **Fonts.** A system font stack only. No remote fonts, scripts or images.
- **Layout.** CSS grid in `index.html` and one local stylesheet. Play screen order: canvas, objective, controls, Haunt my run. Replay screen: a title and four labeled regions (Original view, Overhead ghost trail, Timeline, Inspector). DOM order equals visual order, so no `order` or positive `tabindex` is used.
- **Responsive.** Canvases use `width: 100%` with `aspect-ratio: 16 / 9`; the canvas width and height attributes are untouched. At 1024 px and wider the time controls sit in a wrapping row inside the viewport. Below 640 px they stack.
- **Motion.** A `prefers-reduced-motion: reduce` media query removes non-essential animation and transitions.
- **Blind first run.** No trail or solution element is added to the play screen. The existing rule that trails appear only after the run ends is unchanged.

### Presentation versions

Requirement 13 adds an optional integer `presentationVersion` to the recording. A missing value means 1. New runs and the regenerated fixture store 2. Import rejects other values with a message naming the declared and supported versions (`{1, 2}`). The schema version is unchanged. The room is still revision A: art does not change movement, timings, coordinates or door geometry.

- **Dispatch.** `buildScene(state, presentationVersion)` and `drawFrame` select one path per version. Version 1 is the existing code, untouched, so its draw commands stay identical and existing snapshots stay unchanged. Version 2 is a separate pure function with no randomness, clock or remote asset. Live play and replay call the same function for the same version.
- **Silhouette-based coverage (version 2).** The Key is rasterized into the id-buffer as its actual silhouette (bow, shaft, teeth) and the Door_Leaf rect is rasterized after it. Key_Drawing_State counts key-id pixels that survive: all outside the viewport gives `outside the viewport`, none surviving gives `fully covered`, all of the silhouette surviving gives `fully drawn`, otherwise `partly drawn`. Version 1 keeps the bounding-rectangle rule. The stored per-tick value is what replay shows; replay does not recompute it.
- **Scene layering (version 2).** Paint order in `src/render/sceneV2.ts`, first to last: floor base tone over the whole viewport, wall band, lighter checkerboard floor tiles, wall panels (edge then inner), skirting, exit (fill, then lintel and jambs), door space and doorframe (lintel and jambs around the closed leaf column), player silhouette (body, head, facing marker), key (bow, shaft, teeth, then the bow hole in the floor tone), door leaf (leaf rect, then plank seams). The player is therefore drawn behind both the key and the door leaf, as in version 1. The door leaf is the same occluding rect geometry as version 1, drawn in front of the key. Background colors keep lower contrast than the key and door. No text commands are emitted.
- **Text.** The objective is only the HTML `#objective` element. No tick counter or debug number is drawn on the canvas in play. The selected tick appears only in the inspector outside the Original_View.

## Milestone 2: Two-ghost comparison

Requirement 15. Source files for Milestone 1 stay unchanged in behavior. Single-run viewing is the case of one ghost slot.

- **State model.** `ComparisonState` holds `slots: GhostSlot[]` (length 1 or 2), `selected: 0 | 1`, and `ended: boolean[]`. `GhostSlot = { recording: Recording, viewer: ViewerState }`, so each slot has its own tick, camera (read through `stateAt`), presentation version and origin. The Original_View, inspector, markers and export read only `slots[selected]`. Seek and step update only that slot.
- **Compatibility check.** `checkCompatible(a, b)` returns `{ ok: true }` when `a.roomRevision === b.roomRevision`, otherwise `{ ok: false, message }` naming both revisions. Incompatible recordings are listed as unavailable in the choice; nothing in slot 0 changes.
- **Shared-location finder.** `findSharedLocation(a, b)` is a pure function over two recordings. It indexes the ticks of `a` where `keyCollected` is false by `(x, y)` with the state, scans `b` the same way, and returns the first pair `{ tickA, tickB, x, y }` where the position is identical and one stored `keyDrawingState` is `fully drawn` and the other `fully covered`. Ties resolve by lowest `tickA`, then lowest `tickB`. It returns `null` when no pair exists. Positions come from the stored presentation states, never from constants.
- **Plan encodings.** Ghost 1: solid path, circle ghost marker, square endpoint. Ghost 2: dashed path (6 px on, 4 px off), diamond ghost marker, triangle endpoint. Text labels "Ghost 1" and "Ghost 2" with run label and origin sit beside the plan. Color is additional only. The selected ghost also gets a thicker outline.
- **Selection and focus order.** After the Haunt control opens the viewer: Compare control (shortcut C), run choice, Ghost_Selection radio group (arrow keys move, announces the selected ghost once), play/pause, step back, step forward, tick input, Jump to shared location, export. Choosing a run returns focus to the Ghost_Selection group.
- **Lockstep play.** One timer drives play. Each timer step advances every slot with `tick < finalTick` by one and marks a slot `ended` when it reaches its final tick, announcing that once. Step and seek buttons act on the selected slot only. Reduced motion: no timer start, static trails.
- **Second fixture generator.** A script drives `step` with a scripted input list through the same `Recorder` path as a live run. The player first stands where the first recording stood while the door was closed, opens the door, then returns to that spot. The result is tagged `scripted-fixture`. The shared location itself is found by `findSharedLocation`, not written into the fixture.
- **Blind play.** The comparison, trail and ghost elements are mounted only after the run has ended.

### Reachable scripted examples (Requirement 16)

- **Saved state.** On activation the viewer stores `{ previousRecordingId, previousTick, focusTarget }` once (a second activation while the examples are open does not overwrite it). `focusTarget` is the Scripted_Examples_Action control; the previously focused element is kept as a fallback if the control is gone.
- **Reuse.** The action calls `createComparison` with the two bundled fixtures (`fixture-door-and-key`, `fixture-door-first-return`), then `findSharedLocation` and sets each slot to its measured tick, paused. No tick or position is a constant.
- **Origin.** A banner near the plan reads "Scripted examples (not your run, not human playtests)". Each ghost label keeps its `scripted fixture` Origin_Tag text.
- **Return.** "Return to my run" restores the saved recording and tick, discards the examples comparison, moves focus, and announces once. Changes made inside the examples (selected ghost, ticks, run selects) do not alter the saved state.
- **Single live path.** The Announcer is the only live region. The visible Shared_Location_Status is plain text with no `aria-live` or `role=status`; a jump calls the Announcer once.
- **Stale status.** Any tick change of either slot (step, seek, marker, play, run selection) clears the status or sets "Positions changed since the jump". The jump control still follows `findSharedLocation` for the current pair, so arbitrary pairs stay disabled with the no-overlap reason.

### Replay evidence layout (Requirement 17)

- **Timeline in flow.** The Timeline_Controls move out of the sticky container to normal flow directly below the canvas row. Nothing is sticky or fixed over the canvases, so no scroll position can cover them.
- **Canvas row.** The Original_View and the overhead plan sit side by side at laptop widths (1024-1366 px) and stack below that. Each is scaled with CSS `width: 100%; height: auto` and its `aspect-ratio`. Canvas pixels, `src/render` and the recording format do not change.
- **Ghost_Switch.** The existing "Selected ghost" radio group is moved into the header of the canvas row. It is the same element, so keyboard behavior (arrow keys, focus, announcement) and state are unchanged. No second radio group is added.
- **Plan labels.** The plan draws "G1" and "G2" next to distinct marker shapes. When the two positions coincide, the labels are offset (G1 up-left, G2 down-right) so both stay readable. Recording names and origins are never drawn on the canvas.
- **Legend.** An HTML list below the plan gives, per ghost, the label, run label and Origin_Tag text. The plan canvas references it with `aria-describedby`.
- **Example mode.** The main run selector is labeled "My run (returns here): <label>" and disabled while the examples are open. The Return_Action label is built from the saved view: "Return to my run: <label>" for a single run, or "Return to my comparison: <label 1> and <label 2>" for a saved pair.
- **Evidence.** A browser script captures scrolled screenshots at 1366x768 and about 1280x924 of Ghost 1 at Tick 66 and Ghost 2 at Tick 126 (changed by pressing ArrowRight on the Ghost_Switch) and records the build identifier. This is a UI layout change, so no new correctness property is added; coverage is example tests and screenshots.

Testing: this milestone is mostly pure functions (`checkCompatible`, `findSharedLocation`, lockstep advance) tested with vitest and fast-check where a universal statement exists (for any two recordings the result, if non-null, satisfies the shared-location definition; lockstep keeps each slot within its range). UI is covered by example tests.

## Milestone 4: Blind playtest entry (Requirement 18)

- **Route detection.** `src/recording/mode.ts` reads `?mode=playtest` from `location.search` at load, like reviewer mode. The default route and `?mode=reviewer` keep starting the run on page load with no limit. Playtest mode tags runs `human`.
- **Start screen state machine.** `idle -> running -> ended`. In `idle` the start screen (goal text, controls, local-storage statement) is shown, the canvas is not drawn, no ticks are simulated or recorded, and game key handlers return early. The "Begin run" button is focused on load and is the only transition to `running`; it creates the Recorder and reveals the room. `ended` shows the existing post-run UI. Nothing is saved in `idle`.
- **Tick limit.** The game session counts simulated ticks while `running`. Tab-hidden or paused time adds none, because the count advances only when a tick is simulated. At tick 3,600 the session finishes the run once; a guard flag prevents a second finish from an exit or End run at the same tick.
- **Event order.** At the limit the Recorder appends `time_limit_reached` at the final tick, then `run_ended` at the same tick with the next `seq`. Early end writes `run_ended` only. Exit keeps `exit_reached`. `validate` adds `time_limit_reached` to the allowed names, so older recordings stay valid.
- **Ending kind.** A pure function derives the kind from events: `exit_reached` gives "Exit reached with the key", `time_limit_reached` gives "Time limit reached (2:00), key not collected" or "..., key collected but exit not reached" (by `key_collected`), and `run_ended` alone gives "Ended early by the player". A recording with no classifiable end shows "Ended". The text appears in the post-run end text, the inspector and the run list.
- **Labels.** Run labels are "Run N". Origin and consent wording are unchanged.
- **Facilitator script.** It lives in HANDOFF.md, not in the app.
- **Testing.** Example and unit tests for the state machine, the limit and the event order, plus a property test that any recording with or without `time_limit_reached` round-trips. A scripted local browser check covers idle, a timeout or early end, and reopening. PBT does not apply to the start-screen UI.

## Milestone 5: Crew wording and the replay-check save hook (Requirement 19)

- **Hook file.** `.kiro/hooks/replay-check.json`: `{ "version": "v1", "hooks": [{ "name": "Replay check", "trigger": "PostFileSave", "matcher": "(^|[\\\\/])src[\\\\/](ui[\\\\/]viewer\\.ts|replay[\\\\/].+)$", "action": { "type": "command", "command": "npm run test:replay:quick" } }] }`. The character class `[\\/]` matches both separators, the path is relative, and `npm run` works in PowerShell, cmd and POSIX shells without quoting or operators.
- **Why a quick script.** `test:replay` runs the whole `tests/replay/` folder. `test:replay:quick` runs only the seek-determinism and fixture-seek tests on the bundled fixtures, so a save gets a result in seconds. It has no network, clock or random seed, so a failure is a real regression.
- **Wording locations.** Export and Import text are two `<p>` elements with ids next to the buttons in `src/ui/viewer.ts`, linked by `aria-describedby`; button labels are untouched. The welcome sentence is added to the playtest welcome panel in `src/main.ts` (or its start-screen module). Only the development build changes; the Cohort_Copy on port 4174 is a separate directory and is not rebuilt.
- **Evidence.** Configured, manual run and fired are three separate states in HANDOFF.md. A fire needs host evidence of dispatch and a command result after a matching save. If the IDE must reload to discover the hook, HANDOFF.md says so and the files stay for a later save.
- **Testing.** Example tests (jsdom) for the text, ids, `aria-describedby`, unchanged names, consent notice and welcome sentence; the existing spoiler test stays. A unit test parses the hook JSON and checks the matcher against Windows and POSIX sample paths and against non-matching paths. PBT does not apply: this is UI text and configuration.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Seek is independent of seek order

For any recording and any sequence of 1 to 100 valid seek targets (always including tick 0, the final tick, and ticks adjacent to door-state and key-drawing-state changes), the state and draw output after seeking to tick t equal those captured live at t.

**Validates: Requirements 5.3, 8.1, 8.2, 8.5, 8.6**

### Property 2: Recording round trip

For any valid recording, parsing its serialized JSON yields a recording equal in every field and in tick and event order.

**Validates: Requirements 6.8, 7.2**

### Property 3: Recorder produces gapless, ordered ticks and events

For any sequence of simulated inputs, the finalized recording has one presentation state per tick from 0 to the final tick, and events ordered by tick then `seq` starting at 0.

**Validates: Requirements 2.2, 2.3, 2.4, 6.2, 6.5**

### Property 4: Key drawing state and collection are separate

For any recording, `keyDrawingState` is one of the four values exactly when `keyCollected` is false and is `null` when it is true, and `keyCollected` becomes true at the tick of the `key_collected` event.

**Validates: Requirements 2.9, 4.6, 4.7, 6.3**

### Property 5: Invalid imports are rejected without side effects

For any recording mutated to break one rule (bad JSON, missing field, out-of-range value, bad origin, unsupported version), import returns an error naming the failing field and leaves the store unchanged.

**Validates: Requirements 6.10, 7.4, 7.5**

### Property 6: Out-of-range seeks and steps stay in range

For any integer or non-integer target outside 0 to the final tick, seek is rejected and the current tick is unchanged. For any current tick, stepping forward or backward stays within the range.

**Validates: Requirements 5.6, 8.7, 9.3, 9.4, 9.8**

### Property 7: Unavailable revision or tick gap disables playback

For any recording whose room revision is not in the build, or whose ticks have a gap, playback is disabled and the message names the revision or lowest missing tick.

**Validates: Requirements 10.2, 10.5**

### Property 8: Playback announces only state changes

For any playback run over N ticks, the number of announcements equals the number of play, pause and reached-end changes, independent of N.

**Validates: Requirements 9.9, 9.10**

## Error Handling

| Condition | Behavior |
| --- | --- |
| localStorage save fails | Keep recording in memory, show reason, offer export. |
| Invalid or unsupported import | Reject, name the failing field or versions, store nothing. |
| Unknown room revision | Store the recording, disable playback, name the revision. |
| Missing tick data | Disable playback, name the lowest missing tick. |
| Unreadable state at a tick | Leave original view empty, show error, keep the previous tick. |
| Invalid typed or seek tick | Keep tick, show the valid range as readable text. |
| No 2D canvas | Show unsupported message, do not start the simulation. |

## Testing Strategy

Tools: vitest and fast-check (a property-based testing library; no custom implementation). `npm run test:replay` runs only the replay tests (the later hook calls it with `node --run test:replay`). Property tests run at least 100 iterations and carry the tag `Feature: playtest-poltergeist, Property N: <text>`. fast-check reports the failing seed and counterexample. The seek test reports the ordered tick sequence.

- **Required, live/replay comparison test (example).** Run the fixture scenario live and capture the draw-command log and `PresentationState` at the ticks before and after the door crosses the key. Serialize, reload, and seek forward then backward across the change. Assert equality of the saved and replayed logs. This compares serialized draw output, not screenshots. The browser screenshot comparison from HANDOFF.md is a later manual step.
- **Required, Property 1** (seek order independence), with the target generator described above.
- Optional extras: Properties 2 to 8 as property tests, unit tests for sim rules, `classifyKey` on the four states, vantage-point examples (`fully drawn` before the door opens, `fully covered` after), and importer rejections.
- UI keyboard, focus and reduced-motion behavior are covered by example tests with jsdom. Performance targets (100 ms seek, 5 s cold load) are checked by hand, not gated.
- **Browser scenario (task 14, scripted developer observation).** The real-browser live/replay comparison is a scripted developer observation, not a human playtest, and its recording is tagged `developer`. It reads the intrinsic 640x360 canvas pixel buffers (not CSS-scaled screenshots), runs in an isolated local browser profile with no stored recordings, and may use a controlled browser clock to make tick timing repeatable. It reports the run, build, and ticks compared, and the number of tick pairs compared out of the total.
