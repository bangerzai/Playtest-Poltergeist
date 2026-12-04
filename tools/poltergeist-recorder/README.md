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
