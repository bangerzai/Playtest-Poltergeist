# Design: drop-in recorder for other games

## Overview

Three pieces, each usable alone:

1. A **recorder** (`tools/poltergeist-recorder/poltergeist-recorder.js`) that any canvas game imports. It writes one JSON file.
2. A **format module** (`src/capture/format.ts`) that validates that file and holds the timeline and pairing arithmetic as pure functions, so they are tested without a browser.
3. A **capture screen** (`src/capture/captureDesk.ts`) that opens one or two captures, loaded lazily at `?mode=judge&replay=capture`.

A demo game (`public/recorder-demo/index.html`) and an optional sample pair (`public/captures/`) let a judge try it with no game of their own.

Nothing is uploaded. The recorder downloads a file; the screen reads it with `File.text()`.

## Capture format (version 1)

```text
{
  format: "poltergeist-capture", version: 1,
  game: string, build: string, startedAt: ISO 8601 string,
  size: { width, height },            // pixels of the stored frames
  fps: number,                        // requested frame rate
  frames: [{ t, image }],             // t ms from start, image "data:image/jpeg;base64,..."
  inputs: [{ t, kind, x?, y?, key? }],// kind: pointerdown | pointermove | pointerup | keydown | keyup
  marks:  [{ t, label }]
}
```

- `parseCapture(text)` returns `{ ok: true, capture }` or `{ ok: false, message }`. It checks size first (64 MB of text), then JSON, then `format`, `version`, and each field. Arrays are returned sorted by `t` (stable). At least one frame is required.
- Messages follow `src/ui/importMessage.ts`: first person, short, plain, ending in what to do. None of them match an existing line in `src/ui/ghostVoiceLines.ts`, so the ghost does not speak a wrong clip; a test checks this.
- `tooLargeMessage(bytes)` is shared by the file check (before reading) and the text check.

## Timeline arithmetic (`src/capture/timeline.ts`)

- `captureLength(c)`: the latest `t` of any frame, input or mark.
- `frameIndexAt(c, t)`: the last frame with `frame.t <= t`, or 0 before the first frame (binary search).
- `stepFrame(c, t, ±1)`: the time of the neighbouring frame of the one shown at `t`.
- `seconds(ms)`: "4.2 s". `describeCapture(c)`: game, build, length and counts in words, for example "ledge-hop · build a · 6.1 s · 25 frames at 4 fps · 31 inputs (29 pointer, 2 key) · 2 marks".
- `occurrence(marks, i)`: which occurrence of its label mark `i` is (1-based).

## Pairing (`src/capture/pair.ts`)

- `sameShape(a, b)`: aspect ratios within 1%. Otherwise `shapeMismatch(a, b)` explains the refusal with both sizes.
- `matchMoment(a, b, tA)`: Build A is the reference timeline. Find the latest mark in A at or before `tA` whose nth occurrence also exists in B (the anchor). With an anchor, `tB = bMark.t + (tA − aMark.t)`; without one, `tB = tA`. `tB` is clamped to B's length. Returns `{ tA, tB, anchor, offset, ended, sentence }`.
- Sentences (one each):
  - at a shared mark: "Both at 'takeoff': build A after 4.2 s, build B after 3.9 s."
  - after one: "Both 0.8 s after 'takeoff': build A after 5.0 s, build B after 4.7 s."
  - none yet: "Same elapsed time, no shared mark yet: both after 1.5 s."
  - no shared marks at all: "No mark in both captures, so I match elapsed time: both after 1.5 s."
  - B shorter: the clause for B becomes "build B ended after 3.0 s and holds its last frame".
  - nth occurrence > 1 is written "the 2nd 'takeoff'".

Alternative considered: match only when the playhead sits exactly on a mark and use elapsed time elsewhere. Rejected because scrubbing one frame past a mark would make Build B jump by the two builds' offset.

## Capture screen

Mounted like `startFramePair`: a `section#lantern` inside the lantern host, `mountReplayMasthead`, `.replay-desk`, `.replay-heading` with `recordingPicker('capture-recording', 'capture', …)`. New styles live in `src/capture/captureDesk.css` and use the desk variables (`--desk-linen`, `--desk-soft`, `--desk-line`, `--desk-mint`, `--desk-brass`).

- **Loading.** Two slots, Build A and Build B, each a drop zone with a file input (`accept=".json,application/json"`). Dropping two files on Build A fills both. The file size is checked before reading. Errors go to a `role=status` line.
- **Frames.** `.replay-views` with one figure (A) or two (A and B). Each figure is an `<img>` with the frame data URL, a caption naming the build, and "frame n of N · t s".
- **Timeline.** A range input (milliseconds, `aria-valuetext` "4.2 s of 6.1 s, frame 17 of 25") over a track. The sheet ghost image (`art/sheet-ghost-portrait.webp`) sits at the playhead's percentage. Marks are buttons positioned along the track; selecting one seeks there and announces the pairing sentence. Inputs are `aria-hidden` ticks, with their counts in the summary text.
- **Keys.** On the range input: ←/→ step one frame of Build A, Home/End go to the ends. These are handled before the browser's default.
- **Play/Pause.** `requestAnimationFrame`, advancing by wall-clock time so playback runs at the recorded pace whatever the motion preference. Pause holds the time. Reaching the end stops; Play from the end restarts.
- **Sample pair and demo link.** "Open the sample pair" fetches the two bundled captures. "No capture yet? Record one in the demo game." links to `recorder-demo/index.html`.
- **Evidence wording.** Files say nothing about who played, so the screen labels a user file "Capture from your game · who played is not recorded in the file" and the sample "Scripted demo capture (headless Chrome)". A fixed note says the frames show what the game drew, not what a player noticed.

## Recorder

- Offscreen canvas sized at `start()`: width `min(canvas.width, maxWidth)`, height scaled to match.
- `setInterval(grab, 1000 / fps)` plus a first grab at `t = 0`. `grab` draws the canvas and calls `toDataURL('image/jpeg', quality)`. A thrown `SecurityError` (tainted canvas) stops the recorder, sets `error` and calls `onStop`.
- Pointer events on the canvas: `pointerdown`, `pointerup`, and `pointermove` at most every 50 ms. Key events: `keydown` (not repeats) and `keyup` on `keyTarget` (default the canvas; games that listen on `window` pass `keyTarget: window`).
- `setTimeout(stop, maxSeconds * 1000)` stops it by itself.
- `save()` makes a `Blob`, clicks a temporary `<a download>`, and revokes the URL.
- A hand-written `poltergeist-recorder.d.ts` gives TypeScript games and the tests types.
- The demo game needs the module at a URL the built site serves, so `public/recorder-demo/poltergeist-recorder.js` is a byte-for-byte copy. A test fails if the copies differ.

## Routing and menus

- `src/main.ts`: one `else if` beside the `frames`/`tidewire` branch, `import('./capture/captureDesk')` with the same failure text pattern.
- `src/ui/replayDesk.ts`: one option after "Open your own game screenshots…" and `capture` added to the values that navigate.

## Testing

- `tests/replay/capture-format.test.ts`: valid parse and sorting, each rejection, the size limit, voice rules (first person, no "!", no clash with the ghost's spoken lines).
- `tests/replay/capture-timeline.test.ts`: length, frame lookup, stepping, wording.
- `tests/replay/capture-pair.test.ts`: shape check, mark matching with occurrences, offsets after a mark, elapsed-time fallback, clamping, sentences.
- `tests/replay/capture-recorder.test.ts`: the recorder in jsdom with stubbed canvas methods: frames, inputs, marks, auto-stop, tainted canvas, output passes `parseCapture`, and the public copy is identical.
- `tests/replay/capture-desk.test.ts`: the screen renders, opens a capture, steps with arrows, pairs and refuses mismatched shapes.

## Version 2, added after the jam and written outside Kiro

The automatic scheduler flips a fixed sentinel's width in requestAnimationFrame and samples from its ResizeObserver callback before paint. Calling frame() selects manual sampling. A timer serves environments missing either scheduling API. An 8 × 8 alpha probe checks for blank or tainted input until it sees the first picture.

Video mode records a separate 2D canvas with captureStream(0) and requests one stream frame per grab. An eight-row strip below the even-sized picture identifies the manifest index in twenty bits. The all-ones code covers encoder lead-in. The recorder collects one-second chunks, drains the last paint, waits for the encoder's stop event and computes the ZIP CRC incrementally across chunks.

The stored ZIP contains capture.json followed by video.webm or video.mp4. The reader locates entries through the end record and central directory, slices stored data and streams raw deflate when needed. Version 1 keeps its original JSON representation. Both capture types use the same timestamp timeline and mark-pairing functions.

Each video figure clips the strip and reads its code after a seek. A controller uses the difference between the wanted and decoded frame times to learn an offset, retries up to five times and coalesces outstanding requests. The figure exposes the decoded frame index and whether the seek was exact. It releases the blob URL on replacement or teardown.

Both manifest versions can carry a world coordinate convention, camera rectangles and named world or screen tracks. Only listed frames receive changed samples. A removal holds until the name returns. Replay intersects each reported rectangle with the recorded camera or unit canvas, then applies the game's reported cover to the on-screen share. Camera and track sample times determine exactly when a rectangle becomes fully drawn.
