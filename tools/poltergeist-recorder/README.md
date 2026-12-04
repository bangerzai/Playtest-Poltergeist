# Poltergeist recorder

Copy `poltergeist-recorder.js` beside your browser game. This dependency-free ES module records the game canvas, inputs and named moments. Open the saved file in the capture screen at `?mode=judge&replay=capture`. Recording, saving and replay all run locally. To have Kiro or another MCP agent review a saved capture, use the Playtest Poltergeist Power in `tools/playtest-poltergeist/`.

## Record a game

```js
import { createRecorder } from './poltergeist-recorder.js';

const canvas = document.querySelector('canvas');
const recorder = createRecorder(canvas, { game: 'ledge-hop', build: 'a', keyTarget: window });

startButton.onclick = () => recorder.start();
player.onTakeoff = () => recorder.mark('takeoff');
saveButton.onclick = async () => {
  await recorder.stop();
  await recorder.save();
};
```

`mode: 'auto'` (the default) selects video when the browser has MediaRecorder, canvas captureStream and a supported encoder. It tries VP9 WebM, VP8 WebM, WebM, then MP4. Otherwise it selects frames. Read `recorder.mode` for the selection. Explicit `mode: 'video'` throws at creation if those capabilities are missing. Choose `mode: 'frames'` for version 1 JSON.

| Option | Frames | Video |
| --- | --- | --- |
| `fps` | 4 | 30 |
| `maxSeconds` | 120 | 900 |
| `maxWidth` | 640 px | 960 px |
| `quality` | JPEG quality 0.6 | — |
| `videoBitsPerSecond` | — | 1,000,000 |

`game` defaults to the document title, `build` to `'dev'`. Keys are recorded on the canvas unless you pass another `keyTarget`. Focus the canvas with `tabindex="0"` or use the target your game already listens on. Video picture dimensions are even, with a minimum width of 160 pixels.

### WebGL

The recorder normally reads the canvas after the game's animation callbacks, in a resize observation before paint. On browsers without both APIs it samples on a timer. The WebGL demo in `public/recorder-demo/webgl.html` uses the automatic path with the default WebGL context settings.

For an engine that presents at a different time, call `frame()` immediately after each completed draw. The first call switches this recorder to manual sampling, including subsequent sessions. The recorder still respects `fps`.

```js
const gl = canvas.getContext('webgl');
const recorder = createRecorder(canvas, { game: 'my-game', build: 'b' });

function render(time) {
  drawScene(gl, time);
  recorder.frame();
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
```

A WebGL canvas can only be read in a frame the game drew. In a frame it did not draw (a paused game, a menu that renders once), the read comes back empty. In video mode the recorder keeps the last picture through those frames, which is what the player still sees. A game whose canvas has see-through parts is wiped before each draw instead; the recorder works that out from the first picture, or pass `transparent: true` or `false` to say so.

If every frame is empty or black for two seconds, the recorder sets `recorder.warning`, logs it once and keeps recording, because a game can also be showing nothing. The warning clears when a picture appears. A game that was already paused when recording started stays empty until it draws again; to record it from the first moment, create the context with `preserveDrawingBuffer: true`. If the game was drawing a moving picture, call `frame()` after each draw. A tainted canvas also stops recording. Serve textures and images from the same origin, or use CORS headers and `crossOrigin = "anonymous"`.

## API

| Member | Behavior |
| --- | --- |
| `start()` | Starts a fresh recording. Wait for a previous video stop to finish before restarting. |
| `frame()` | Samples now if due. Call after each game draw when using manual sampling. |
| `mark(label)` | Records the current time and a nonempty label while recording. |
| `capture()` | Returns the current JSON metadata, including JPEGs in frames mode. |
| `stop()` | Returns version 1 immediately or resolves to version 2 after the encoder stops. |
| `file()` | Resolves to `{ name, blob }` for upload or storage. In video mode this finalizes an active recording. |
| `save(filename?)` | Triggers the download and returns the filename, asynchronously in video mode. |
| `mode`, `recording`, `error` | Report the selected mode, whether new frames are being grabbed, and the reason for a recording error. |
| `warning` | Set for sustained empty or black pictures, or when position samples reach their limit. Recording carries on. |

The optional `onStop({ reason, error, capture })` fires once on completion, after the last video chunk arrives. Reasons are `'stopped'`, `'time limit'` and `'error'`. TypeScript declarations ship alongside the module.

## Tell the ghost what matters

After `start()`, a 2D game can name its world units once. Report the camera and the rectangles used for the current draw before the recorder samples it.

```js
recorder.world({ unit: 'px', yUp: false });
function drawFrame() {
  drawGame();
  recorder.camera({ x: cameraX, y: cameraY, width: 480, height: 270 });
  recorder.track('player', playerBounds, { trail: true });
  recorder.track('landing', landingBounds);
  recorder.frame(); // when using manual sampling
}
```

World coordinates default to pixels measured from the top left, with y increasing downward. With `yUp: true`, give the bottom-left corner of each rectangle. The map uses these units for the recorded view, track outlines and trails. Call `untrack('landing')` when the landing leaves the game. The same name can return in the same space.

A 3D game can report a projected rectangle directly. Here `ndc` is the projected centre of a target in front of the camera, and its projected width and height are measured in canvas fractions. Keep off-screen coordinates unclamped so the ghost can measure the gap.

```js
const x = (ndc.x + 1) / 2;
const y = (1 - ndc.y) / 2;
recorder.track('hook', { screen: {
  x: x - width / 2, y: y - height / 2, width, height,
} }, { covered: wallCoverage });
```

The recorder accepts rectangles only. Leave `covered` out and the capture screen will only say whether the thing was inside the view. Pass `0` when nothing can be in front of it. If the game can measure cover, pass the share of the on-screen portion hidden behind something in front. The ghost multiplies the share inside the screen by the uncovered share. It records `false` as zero and `true` as one (fully covered).

Each listed frame stores only changed positions, including the latest values from video startup on the first listed frame. Both formats allow 64 named tracks, up to 60 characters per name, and 200,000 camera and track samples combined. At the limit, position sampling stops and `recorder.warning` explains why. Starting another recording clears the reports.

## File formats and replay

**Version 1** saves `<game>-<build>.poltergeist.json`. Each frame has a millisecond timestamp `t` and a JPEG data URL `image`. A two-minute capture at the defaults typically occupies 10–25 MB. The reader accepts JSON files up to 64 MiB.

**Version 2** saves `<game>-<build>.poltergeist.zip`. The archive stores `capture.json` and `video.webm` or `video.mp4`. Each frame in the manifest has just `t`. At the default target bitrate, budget about 7.5 MB per minute or 113 MB for 15 minutes, plus metadata. Actual size depends on the encoder and scene. The reader accepts ZIP files up to 1 GiB with manifests up to 16 MiB and can also open deflated entries.

The bottom eight rows of the raw video encode each frame's list index in twenty black or white blocks, least significant bit first. All white identifies encoder lead-in. The capture screen hides those rows and checks the decoded index after each seek. If the encoder dropped a frame, the figure reports the frame it reached. Picture dimensions in `size` exclude the code rows.

Both formats use milliseconds since `start()` for frames, inputs and marks. In video mode the frame list begins when the encoder signals start. Inputs and marks during startup keep their original times. Pointer coordinates run from 0 to 1 across the canvas. Pointer moves are throttled to one per 50 ms and repeated keydowns are skipped.

To compare two builds, use the same mark label in each, such as `takeoff`. The viewer matches occurrences of that label and preserves elapsed time after each match. Before a shared mark it pairs by elapsed time. JPEG and video captures can be paired when their aspect ratios agree within 1%.

## Many recordings at once

On the capture screen, "Many recordings of one level" opens 2 to 24 recordings, up to 1 GB together. The files stay in the browser. Choose a moment by its mark label. A mark such as `mark('takeoff')`, recorded in every play, is what lines the recordings up. Each picture shows that recording's frame at the moment. For each tracked name, the table counts each drawing state per build as "n of m", for example `outside the view · 3 of 3`. "Open as build A" and "Open as build B" put a recording in the pair viewer.

Run `node tools/poltergeist-recorder/record-sample.mjs --set` to record the six-file sample set into `public/captures/set/`. It plays three scripted runs of the WebGL demo on builds a and b. The first two land; the third jumps early and falls short. "Open the sample set" loads those files. Against a running preview, `node tests/browser/capture-set.mjs` opens the sample set and checks the counts, pictures and pair viewer.

## Demos and limits

- `public/recorder-demo/index.html` demonstrates JPEG captures. The linked WebGL page demonstrates automatic mode. Both support `?build=a` and `?build=b`.
- Run `node tools/poltergeist-recorder/record-sample.mjs --webgl` to generate the video sample pair in `public/captures/`. Omit the flag for the original JPEG pair. Set `CHROME_PATH` to override the browser executable.
- Against a running preview, `node tests/browser/capture-video.mjs --seconds 8` checks a real download, replay seeks and screenshots. Set `POLTERGEIST_URL` to override the preview URL, or use `--seconds 600` for a ten-minute recording.
- Browser verification of the WebGL sampling and coded-video seeking design has been limited to Chromium. The output contains only the game canvas. It has no audio, HTML overlays or CSS effects.

## Replay a recording into another build

Two recordings of two builds are two different plays. To compare builds on the same play, replay one capture's recorded keys and pointer events into the other build. The command does this in headless Chrome, records that build with the same recorder and reports how closely the replay followed the original.

```sh
node tools/poltergeist-recorder/replay.mjs --capture <file> --url <page of the other build> --out <file>
  [--build <label>] [--inject] [--canvas <selector>] [--settle <ms>]
```

| Option | Meaning |
| --- | --- |
| `--capture` | The original capture, version 1 `.poltergeist.json` or version 2 `.poltergeist.zip`. |
| `--url` | The page of the build to replay into. |
| `--out` | Where to write the replay capture: `.json` for a frames recorder, `.zip` for a video recorder. It must not be the original. |
| `--build` | Build label for an injected recorder (default `replay`). |
| `--inject` | Load `poltergeist-recorder.js` into a page that has no recorder of its own. |
| `--canvas` | CSS selector of the game canvas (default: the first `canvas`). |
| `--settle` | Milliseconds to wait after the last input before stopping. By default the replay runs to the original's length. |

Run it from this repository with Node 24: it reads captures with the capture screen's own reader in `src/capture/`. Set `CHROME_PATH` to override the browser executable.

The command opens the page at the original canvas's aspect ratio and refuses a canvas more than 1% off it. It waits until the page is about two seconds old before starting the recorder; starting immediately on the Ledge Hop demo produced a spurious `fell` while the game was still finishing its first frames. The output reports the page's age at start as `replay.pageAgeAtStartMs`. Each input is then performed with real browser input at its recorded time, measured from the moment recording started in the page. Pointer positions are mapped from 0–1 onto the canvas. Keys still held and a pointer button still down at the end are released. Then the recorder stops and its file is written to `--out`.

### `window.poltergeist`

A page exposes the recorder it creates as `window.poltergeist`:

```js
const recorder = createRecorder(canvas, { game: 'ledge-hop', build: 'b', keyTarget: window });
window.poltergeist = recorder;
```

The command waits up to 30 seconds for it, then calls `start()`, `stop()` and `save()` itself. Both pages in `public/recorder-demo/` follow this convention.

For a game with no recorder, pass `--inject`. The command loads `poltergeist-recorder.js` into the page and creates a recorder on the `--canvas` element with keys on `window`. If the page already has `window.poltergeist`, the command stops. An injected recorder reports no marks or tracked things of its own, so only inputs are compared and the output says so.

### What the comparison means

The command prints one JSON line, then a short table for a person. The JSON has the overall `verdict` and `line`, both captures with their builds and start times, delivery lateness, the plan, inputs it could not perform, page errors, each difference with where it occurred, and the full comparison. The replay is labelled as a scripted run of the original's inputs, not the original play.

Three parts are judged. The overall verdict is the worst of the parts that apply: "followed closely", "followed with drift" or "did not follow".

| Part | Followed closely | Followed with drift | Did not follow |
| --- | --- | --- | --- |
| Marks: each original mark (label and occurrence) against the same mark in the replay | none missing, none extra, all within 50 ms | none missing, all within 250 ms | a mark missing, or more than 250 ms apart |
| Positions: each world track both captures report, at the original's marks, as a share of the original camera view | at most 0.02 | at most 0.10 | more than 0.10, or reported in one capture only |
| Inputs: key and pointer button events paired by order | all paired, within 25 ms and 0.01 of the canvas | all paired, within 100 ms and 0.05 | an input with no partner, or beyond those |

Screen tracks and world tracks with no reported camera are listed but not judged: a build that moves the camera changes screen positions by design. Pointer moves are counted, not paired. When marks and positions are not judged, the line says only inputs were compared, which shows the inputs arrived and not that the game did the same thing.

Exit code 0 means a comparison was made, whatever the verdict. Drift is a result, not a failure. Exit code 1 means the run failed (unreadable capture, page or recorder missing, canvas shape mismatch, save error), and 2 means a usage problem. A failure prints `{"ok":false,"reason":…}` as its JSON line.

A replay reproduces a play only in a game that behaves the same way given the same inputs. A game that steps physics by frame time, uses unseeded randomness or depends on load timing will drift even between two replays into the same build, and the numbers will show it.
