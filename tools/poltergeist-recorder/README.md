# Poltergeist recorder

One small ES module that records what a browser game's canvas drew, so Playtest Poltergeist can rewind it with the sheet ghost and pair two builds at the same moment. It has no dependencies and sends nothing over the network: `save()` downloads a file to the player's device.

Open the file in Poltergeist at `?mode=judge&replay=capture`, or choose **Open a capture from your own game…** in a Recording menu.

## Example

Copy `poltergeist-recorder.js` next to your game and import it.

```js
import { createRecorder } from './poltergeist-recorder.js';

const canvas = document.querySelector('canvas');
const recorder = createRecorder(canvas, { game: 'ledge-hop', build: 'a', keyTarget: window });

startButton.onclick = () => recorder.start();
// In your game, at the moment you care about:
recorder.mark('takeoff');
saveButton.onclick = () => { recorder.stop(); recorder.save(); }; // ledge-hop-a.poltergeist.json
```

`public/recorder-demo/index.html` is a complete game that uses it this way.

## API

`createRecorder(canvas, options)` returns a recorder.

| Option | Default | Meaning |
| --- | --- | --- |
| `game` | `document.title` | Name stored in the file and used for the file name |
| `build` | `'dev'` | Build label, such as `'a'` or a commit hash |
| `fps` | `4` | Frames copied per second |
| `maxSeconds` | `120` | The recorder stops by itself after this long |
| `maxWidth` | `640` | Frames are scaled down to this width, keeping their shape |
| `quality` | `0.6` | JPEG quality from 0 to 1 |
| `keyTarget` | the canvas | Where key events are heard. Pass `window` if your game listens there, or give the canvas `tabindex="0"` and focus |
| `onStop` | none | Called with `{ reason, error, capture }` when recording ends: `'stopped'`, `'time limit'` or `'error'` |

| Method | Does |
| --- | --- |
| `start()` | Clears any earlier recording, copies the first frame, then one every `1000 / fps` ms |
| `stop()` | Stops and returns the capture |
| `mark(label)` | Names the current moment, for example `'takeoff'` or `'tapped Hook'` |
| `capture()` | Returns the capture so far as a plain object |
| `save(filename?)` | Downloads the capture as `<game>-<build>.poltergeist.json` and returns the file name |
| `recording`, `error` | Whether it is recording, and why it stopped itself, if it did |

`poltergeist-recorder.d.ts` has the types for TypeScript games.

## Format

A capture is one JSON object, `poltergeist-capture` version 1:

```text
{
  format: "poltergeist-capture",
  version: 1,
  game: "ledge-hop",
  build: "a",
  startedAt: "2026-12-03T10:15:00.000Z",
  size: { width: 480, height: 270 },
  fps: 4,
  frames: [{ t: 0, image: "data:image/jpeg;base64,..." }],
  inputs: [{ t: 812, kind: "keydown", key: " " }, { t: 900, kind: "pointerdown", x: 0.42, y: 0.8 }],
  marks:  [{ t: 812, label: "takeoff" }]
}
```

- `t` is milliseconds from `start()`.
- `size` is the pixel size of every stored frame. `image` is a JPEG data URL at that size.
- `kind` is `pointerdown`, `pointermove` (at most one every 50 ms), `pointerup`, `keydown` (repeats skipped) or `keyup`.
- `x` and `y` run from 0 to 1 across the canvas, left to right and top to bottom. `key` is `KeyboardEvent.key`.

Poltergeist validates files in `src/capture/format.ts`, which documents the same format.

## Pairing two builds

Poltergeist shows two captures at the same moment. If both have a mark with the same label, the nth occurrence in one build matches the nth in the other, and times after it keep the same distance from it. Without a shared mark it matches the same elapsed time. Mark the moment you want to compare in both builds with the same label.

Both captures must have the same frame shape (aspect ratio within 1%).

## Limits

- A capture shows what the canvas drew and which inputs reached it. It records nothing about what a player noticed or meant.
- Only the canvas is recorded. HTML overlays, CSS effects and sound are not.
- A canvas tainted by a cross-origin image cannot be read. The recorder stops, sets `error` and calls `onStop`. Serve images from your own origin, or with CORS headers and `crossOrigin = "anonymous"`.
- WebGL canvases need `preserveDrawingBuffer: true`, otherwise frames may be blank.
- Frames are copied on a timer, not at your game's frame boundaries, so a frame may show the canvas at any point between two of your draws.
- At the defaults a two-minute capture is roughly 10 to 25 MB. Poltergeist refuses files over 64 MB. Lower `fps`, `maxWidth` or `quality` for longer sessions.
