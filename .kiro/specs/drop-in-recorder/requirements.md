# Requirements: drop-in recorder for other games

## Introduction

Playtest Poltergeist records its own two levels properly. For any other game the designer must take two screenshots of the same moment by hand. This feature gives any browser canvas game one small script that records what its canvas drew, and lets Poltergeist open the result, rewind it with the sheet ghost, and pair two builds at the same moment.

A capture shows what the game drew, when, and which inputs and named moments were recorded. The tool reports that with counts and times. It makes no claim about what a player noticed (`.kiro/steering/replay-evidence.md`).

## Glossary

- **Capture**: a `poltergeist-capture` JSON document, version 1, written by the recorder.
- **Recorder**: `tools/poltergeist-recorder/poltergeist-recorder.js`, a dependency-free ES module.
- **Capture screen**: the screen at `?mode=judge&replay=capture`.
- **Mark**: a named moment in a capture, such as `takeoff`.
- **Build A / Build B**: the first and second capture opened on the capture screen. Build A is the reference timeline.

## Requirement 1: capture format

**User story:** As a tool developer, I want one versioned, documented capture format, so that any game's recorder and the Poltergeist viewer agree on what a file means.

1. THE capture format SHALL be a JSON object `{ format: "poltergeist-capture", version: 1, game, build, startedAt, size: { width, height }, fps, frames: [{ t, image }], inputs: [{ t, kind, x?, y?, key? }], marks: [{ t, label }] }`, where `t` is milliseconds from the start, `image` is a JPEG data URL, and `x` and `y` run from 0 to 1 across the canvas.
2. WHEN `parseCapture(text)` receives a valid capture THE parser SHALL return the capture with frames, inputs and marks in time order.
3. IF the text is not JSON, is not a `poltergeist-capture`, has another version, or has a missing or malformed field, THEN THE parser SHALL return a message in the ghost's voice (first person, dry, plain words, no exclamation marks) that names what is wrong and what to do.
4. IF the text or file is larger than the in-memory limit (64 MB), THEN THE screen SHALL refuse it before parsing and say how large it is, what the limit is, and how to make a smaller capture.
5. THE format SHALL be documented in `src/capture/format.ts` and in the recorder's README.

## Requirement 2: recorder

**User story:** As a game developer, I want to import one small script into my canvas game, so that I can record what the canvas showed without installing anything.

1. THE recorder SHALL export `createRecorder(canvas, { game, build, fps = 4, maxSeconds = 120, maxWidth = 640, quality = 0.6 })` returning `{ start(), stop(), mark(label), capture(), save(filename?) }`.
2. WHILE recording THE recorder SHALL copy the canvas to an offscreen canvas no wider than `maxWidth` at `fps` frames per second and store each frame as a JPEG data URL with its time.
3. WHILE recording THE recorder SHALL store pointer and key events on the canvas with their times, pointer positions as fractions of the canvas.
4. WHEN `mark(label)` is called while recording THE recorder SHALL store the label with the current time.
5. WHEN `maxSeconds` have passed THE recorder SHALL stop by itself.
6. WHEN `save()` is called THE recorder SHALL download `<game>-<build>.poltergeist.json` without sending anything over the network.
7. IF the canvas cannot be read because a cross-origin image tainted it, THEN THE recorder SHALL stop and report why.
8. THE recorder SHALL depend only on browser APIs and be documented in `tools/poltergeist-recorder/README.md` with an example, the format and its limits.

## Requirement 3: open one capture

**User story:** As a level designer, I want to open a capture and rewind it with the sheet ghost, so that I can see what the game drew at each moment.

1. THE capture screen SHALL be reached at `?mode=judge&replay=capture` and let the designer choose or drop a `.poltergeist.json` file.
2. WHEN a capture is open THE screen SHALL show the frame at the selected time, a timeline whose playhead is the sheet ghost, each mark as a labelled marker, and each recorded input as a small tick.
3. WHEN the designer selects a mark THE screen SHALL jump to its moment.
4. WHEN the designer presses Play THE screen SHALL advance at the recorded pace, regardless of the system motion preference; WHEN they press Pause THE screen SHALL hold the selected time.
5. WHEN the timeline has focus and the designer presses the left or right arrow key THE screen SHALL step one recorded frame back or forward. Home and End SHALL go to the start and the end.
6. THE screen SHALL state the game, build, length and counts in words, and the current frame as "frame n of N".
7. THE screen SHALL use the classes and colour variables of the existing replay screens.
8. THE screen SHALL say that a capture shows what the game drew and not what a player noticed.

## Requirement 4: pair two builds

**User story:** As a level designer, I want to open a second build's capture beside the first, so that I can compare the two builds at the same moment.

1. WHEN a second capture is opened THE screen SHALL show Build A and Build B side by side, Build A labelled as the reference.
2. WHEN both captures have the selected mark THE screen SHALL show each at that mark, matching the nth occurrence of a label to the nth occurrence.
3. WHEN the selected time is after a mark both captures share THE screen SHALL show Build B the same time after its matching mark; OTHERWISE it SHALL show Build B at the same elapsed time.
4. WHEN the designer selects a mark or scrubs THE screen SHALL move both frames.
5. THE screen SHALL say in one plain sentence how the moment was matched and when each build reached it, for example "Both at 'takeoff': build A after 4.2 s, build B after 3.9 s."
6. IF the two captures' frame sizes differ in shape (aspect ratio differs by more than 1%), THEN THE screen SHALL refuse to pair them and say why.

## Requirement 5: find it from the tool

1. THE Recording menus that offer "Open your own game screenshots…" SHALL also offer "Open a capture from your own game…", which opens the capture screen.
2. THE app SHALL route `replay=capture` beside the other `replay` values and load the capture screen lazily.

## Requirement 6: a game to try it on

1. THE file `public/recorder-demo/index.html` SHALL be a self-contained canvas game under 200 lines with no assets that uses the recorder as its README describes and calls `mark` at its key moment.
2. `?build=a` and `?build=b` SHALL differ in one visible way.
3. THE capture screen SHALL link to it: "No capture yet? Record one in the demo game."

## Requirement 7 (optional): a sample pair

1. WHERE sample captures are bundled THE capture screen SHALL offer "Open the sample pair", which loads `public/captures/demo-a.poltergeist.json` and `demo-b.poltergeist.json`, each under 400 KB, labelled as scripted.
2. THE script `tools/poltergeist-recorder/record-sample.mjs` SHALL produce them by driving the demo game in headless Chrome.

## Requirement 8: tell people

1. THE README section "Use a capture from another game" SHALL describe the recorder in three or four sentences with the example.

## Version 2, added after the jam and written outside Kiro

- Record WebGL games with their default drawing buffer settings. Sample after the game draws, support an explicit frame callback, and explain sustained transparent output and tainted canvases.
- Keep JPEG JSON recordings readable and writable. Select video automatically on capable browsers and expose the selected mode. Record silent video at up to 30 fps for 15 minutes by default.
- Keep inputs and marks on the recording clock during encoder startup. Provide a downloadable or uploadable ZIP containing metadata and video.
- Open, scrub, play and pair either format at named marks. Identify the frame actually shown and indicate an inexact seek when an encoded frame is missing.
- Provide a raw WebGL Ledge Hop demo, a video sample pair generator and a headless Chromium check for short and ten-minute recordings.
- Let games report a camera and up to 64 named rectangles. Preserve captures without reports in both formats. Compare what was fully drawn, partly drawn, fully covered or outside the view at the matched times, with distances and time to the next fully drawn report.
- Outline the reported rectangles on each picture and show off-screen directions. For captures with camera samples, show the recorded view on a world map with optional trails. Attribute cover to the game and make no claim about player attention.
