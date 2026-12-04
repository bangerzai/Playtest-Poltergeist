# Playtest Poltergeist

Playtest Poltergeist helps level designers see what a player could see when they acted. A sheet ghost retraces a recording. Freeze a decision and try an edit at the same moment. In the Belfry, the player jumps when the landing is still below their screen. Lowering the camera makes the platform visible at takeoff. [Watch the 2:53 jam film](https://youtu.be/uo5u7Q1xgNI) ([file](evidence/judge-film-20261128/Playtest-Poltergeist-What-Could-the-Player-See.mp4)) · [Open the same takeoff](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge)

## Run locally

From the project directory, use Node.js 24 and npm. Install the locked dependencies and start Vite.

```sh
npm ci
npm run dev
```

Open the local address Vite prints and add `/?mode=judge`. For a production build, run `npm run build`, then `npm run preview` and use the same route at the preview address. The built app runs entirely in the browser.

## Record and replay

The app opens at the takeoff in **Belfry · missed jump**. Press **Compare cameras** to inspect the landing on both versions. Select **Play** and the sheet ghost follows the player’s recorded positions. A solid trail shows where the player has been. A dotted line shows where they go next. Play, rewind and marked moments have different sounds, and the ghost says its error messages aloud. Mute carries between levels. On a first visit the ghost walks you through the screen in four steps, and **Guide me** brings it back. **Veil the unseen** covers the part of the map the player's screen did not show.

Select **Test a sign edit on six walks** to open the Midnight Archive. Try **Move the sign**, then **Repeat the sign**. Moving the only sign erased Cedar’s three-second sightline. Repeating it preserved that view and gave Robin 1.10 seconds of clear clue during the pillar crossing. Click either finding to follow the ghost to its recorded frame and inspect the lantern lens. Expand **All six walks** to inspect the other recordings. On a phone, tap the labels to switch between the two views at the same magnification. **Save comparison image** exports the evidence as a PNG. [Open the six-walk study](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=study) · [Robin’s comparison at frame 685](evidence/lantern-demo/decision-pass/poltergeist-robin-paired-t685.png)

Choose **Record a playtest** to play the displayed level. In the Archive, walk with WASD or the arrows, aim the flashlight and choose **Finish recording → Replay my run**. The recording stays in this browser and remains available after a reload.

## Use a capture from another game

Choose **TideWire · missed hook** to compare a touch problem from an existing game. Step through **Approach**, **Tap Hook** and **Rise**. At the tap both builds report the same miss at the same camera and hook position. The revised game puts a direction beside the control. The exported image is attached to TideWire’s original Canal Wave report. Six fresh blind AI players then tried the rescue, three per build. Lark read “Lower the hook” and pressed Lower on the next gesture. All three revised players named the new ready prompt before attaching. All three originals also attached using existing green indicators. Nobody attached within eight gestures of the first miss in either build. [Inspect the six runs](evidence/tidewire-touch-study-20261126/RESULT.md) [Open the TideWire case](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=tidewire) · [Exported comparison](evidence/lantern-demo/decision-pass/poltergeist-tidewire-touch-035.png) · [Capture provenance and measurements](evidence/lantern-demo/decision-pass/tidewire-replay.json)

For another game choose **Open your own game screenshots…** in the recording menu. Pick two PNG, JPEG or WebP images with the same dimensions showing the same moment in each build. Click a point on either full frame, or move it with the arrow keys. The lens magnifies the same area on both sides. Add a finding and save its comparison image. The files stay on your device. The designer supplies the alignment for imported screenshots. [Open your screenshots](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=frames)

To record a game yourself, copy [`tools/poltergeist-recorder/poltergeist-recorder.js`](tools/poltergeist-recorder/README.md) into any canvas game, 2D or WebGL. It records the canvas as video at up to 30 frames a second, notes pointer and key events, and downloads a `.poltergeist.zip` file; nothing leaves the browser. Where the browser cannot record video it saves JPEG frames in a `.poltergeist.json` instead. Call `mark('takeoff')` at the moment you care about. Choose **Open a capture from your own game…** to rewind the file with the ghost, then open a second build beside it: the two are matched at the same named mark, or at the same elapsed time when they share none. Games can also report their camera, named rectangles and cover. The capture screen outlines them, maps their positions and says how much was drawn at the selected moment. It can also open several recordings of one level at once, show the same named mark in all of them, and count for each build how many recordings showed each reported rectangle in each drawing state at that moment, as "n of m" (for example "outside the view · 3 of 3"). `node tools/poltergeist-recorder/replay.mjs` plays a capture's recorded inputs into another build in headless Chrome, records it, and reports whether the replay followed closely, followed with drift or did not follow. [Try the demo game](public/recorder-demo/index.html) · [Open the capture screen](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=capture)

```js
import { createRecorder } from './poltergeist-recorder.js';
const recorder = createRecorder(canvas, { game: 'ledge-hop', build: 'a', keyTarget: window });
recorder.start();
recorder.mark('takeoff');          // in your game, at the key moment
await recorder.stop();
await recorder.save();             // downloads ledge-hop-a.poltergeist.zip
```

The recorder was tried on TideWire, a three.js game, by injecting it into the running page without changing the game. [What was measured](evidence/recorder-v2-20261204/RESULT.md) · [What a game can report, and what was measured](evidence/tracked-things-20261204/RESULT.md)

## Kiro replay checks

Kiro’s save hook runs six test files covering replay, seeking and edit fidelity. Its 16 new checks use two saved Archive walks and a scripted Belfry jump. An ordinary model save in Kiro passed 43/43 after two renderer checks needed a longer deadline. [Read the spec](.kiro/specs/playtest-poltergeist/requirements.md) · [Fidelity checks](tests/replay/level-edit-fidelity.test.ts) · [On-save result](evidence/lantern-demo/decision-pass/kiro-hook-verified.txt)

On 4 December Kiro also checked the recorder, which other agents had written. Its 27 properties, written with fast-check, found three faults. Each is fixed, with its smallest failing case kept as a test. A second hook, **Capture check on save**, runs the properties with the other capture tests. It fired on a save made by Kiro CLI, and a save in the IDE has not been tried. [The hook firing](evidence/kiro-features-20261204/recorder-checks/capture-check-on-kiro-save.md) · [What Kiro found](evidence/kiro-features-20261204/recorder-checks/answer-3.md) · [The properties](tests/capture) · [Kiro's review of the sample captures with its own tools](evidence/kiro-capture-review-20261204/answer.md)

## The Belfry Drop

Open `/?mode=judge&case=belfry` and choose **Play the crossing**. Move with the arrows or A/D, jump with Space, and choose **Haunt my run** to rewind your attempt. Phones have an on-screen pad.

Choose **Belfry · missed jump** in the recording menu, or open `/?mode=judge&replay=belfry`. It opens at takeoff. Press **Compare cameras** to view the original and lower camera at the same instant. The landing is 60 pixels below the original view and first appears 1.47 seconds later. The lower camera already shows its edge. Expand **Ghost trail** to see the route during the comparison. Choose **Try this camera** to play the crossing with the camera 100 pixels lower and rewind your own attempt. [Before-and-after still](evidence/lantern-demo/belfry-takeoff-cover.jpg)

## Archived foyer demo

Open `/?mode=judge&case=foyer` for the original door-and-key study and its saved recordings.

- **Play the room** to make your own recording. Use the arrow keys or WASD to move and E or Space to pick up the key. On a touchscreen, tap an arrow for one step or hold it to walk, then tap **Pick up**. With a mouse, choose **Show on-screen controls** to use the same pad. **End run** lets you stop early. Choose **Haunt my run** to replay your recording, then **Back to the judge entrance** to try the other path. Judge runs are labeled *developer*.
- **Inspect a scripted replay** to compare two recorded views at the same position. Read the captions, select a ghost, then step backward or enter a tick to inspect its view. **Back to the judge entrance** returns to the opening screen. Inspecting an example creates no recording.
- **Open a recording** to inspect an exported JSON file or reopen a run saved in this browser. You can start here even if you have never played the room.

To try a comparison with the two developer exports below, choose **Open a recording** and import Run 1. In its replay, import Run 2, choose **Compare with another run**, select Run 2, then choose **Jump to shared location**. The two views show the same spot. At tick 71 in Run 1 the brass key is visible. At tick 142 in Run 2 the open door covers it. You can repeat these steps with your own recordings. [Run 1 JSON](evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs/poltergeist-0ec8d0b3-6ffb-4c92-a9a1-9e853008cf34.json) · [Run 2 JSON](evidence/own-runs-pair-0.0.0-20261125T0408Z/inputs/poltergeist-5ad02988-80b5-435f-ad37-e5e9fad9b312.json) · [Comparison screenshot](evidence/own-runs-pair-0.0.0-20261125T0408Z/pair-1366x768.png)

To attach the comparison to a level-design issue, choose **Save comparison image** while both ghosts are at the shared spot. The PNG includes both original views, their ticks and drawing states, the room revision, and the shared coordinates. After stepping away, choose **Jump to shared location** to return to the matched pair. [Example image from the two developer runs](evidence/comparison-image-0.0.0-20261125T0544Z/example-developer.png)

Recordings of your runs stay in this browser unless you choose to export them. The two bundled examples were produced by the simulator. The frames show what the game drew. Whether a person noticed a clue is a separate playtest question.

## Foyer replay format

Each run stores the displayed state at 30 ticks per second. When you scrub, the viewer uses that tick’s camera, room revision and renderer version to reconstruct the player’s view. Run `npm run test:replay:quick` for the focused replay checks.

Kiro’s [replay steering](.kiro/steering/replay-evidence.md) sets the evidence and accessibility requirements. The [feature design](.kiro/specs/playtest-poltergeist/design.md) records how the simulation and viewer share rendering logic. The [save hook](.kiro/hooks/replay-check.json) runs the focused checks when the viewer or replay code changes.

## Building the foyer with Kiro

On 25 November 2026, Kiro Crew tried the scripted comparison and found that neither original frame was visible on entry. A designer had to switch ghosts and remember the first image. We asked Kiro IDE to draw both recordings at the same measured position using each recording’s own tick and camera. Crew then saw the difference before scrolling. The [laptop capture](evidence/examples-pair-0.0.0-20261125T0221Z/laptop-1366x768.png) shows both frames and their captions.

The next question was when the view changed within one run. Kiro IDE added **Inspect when the key became covered**, which finds the first pair of adjacent saved frames where an uncollected key goes from visible to fully covered. In the first scripted recording, the brass ring is still visible at tick 98 and disappears behind the door at tick 99. [See the two recorded frames](evidence/key-covered-0.0.0-20261125T0348Z/transition-1366x768.png).

## Jam credits and source

The new jam project includes the replay engine, original playable rooms, ghost interface, and screenshot comparison tool. TideWire is a separate pre-existing game. Its screenshots illustrate the Canal Wave case. The sheet-ghost illustration was generated for this entry. Kiro produced the three replay sounds. The film's narration and the ghost's spoken lines are synthetic voices, designed and generated with ElevenLabs. The app runs locally without a model, account or API key. [MIT license](LICENSE) · [Submission text and film chapters](SUBMISSION.md)
