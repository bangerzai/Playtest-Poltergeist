# Recorder version 2: what was measured

4 December 2026, on the branch `recorder-real-games`, after the jam entry was submitted. This work is not part of the entry. It was written outside Kiro by AI coding agents under the owner's direction: one designed it and ran the checks below, and a second wrote most of the code from that design. Every number comes from Chrome 158 on one Windows laptop, run headless. Nothing here was tried in Firefox, in Safari or on a phone, and no person has used it yet.

## The problem, measured

The first recorder read the game's canvas on a timer. A WebGL canvas made without `preserveDrawingBuffer` can only be read in the frame it was drawn, before the browser presents it.

| Where the read happens | Game's callback runs first | Recorder's callback runs first |
| --- | --- | --- |
| In the recorder's own animation callback | 0 of 1,129 reads empty | 1,126 of 1,126 reads empty |
| In a resize observation, after every animation callback | 0 of 1,129 reads empty | 0 of 1,127 reads empty |

On TideWire's main build (three.js, default buffer): a read from a timer returned 0 of 64 samples with any picture, and reads at the other two moments returned 64 of 64. [The spike](spike/spike.html) · [The probe](probe-game.mjs)

## The design that came out of it

- Read the canvas in a resize observation that the recorder triggers every frame.
- Draw it into the recorder's own canvas, with the frame's number painted as 20 black or white blocks in 8 extra rows at the bottom, and record that canvas as video.
- Save one zip: `capture.json` and the video, stored without compression.
- To show a frame, seek by time, read the number in the picture, and correct until it matches.

## Seeking to an exact frame

| Run | Result |
| --- | --- |
| Spike, aiming by time alone, encoder slow to start (1.43 s) | 38 of 44 seeks exact. All six misses were early frames sent before the encoder had started, which it never kept. |
| Spike, with lead-in frames marked and each seek corrected by the number in the picture | 63 of 64 and 64 of 64 exact. The one miss was the final frame, which the encoder dropped. |
| First build of the real implementation, 8 s recording | 25 of 32 exact. It read the picture before the new frame was on screen, and moved its whole estimate by a frame after each near miss. |
| After waiting for the frame to be presented and narrowing in by halving, 8 s recording | 32 of 32 exact, in each of two runs. Median 15 ms a seek. |
| 600 s recording of the WebGL demo | 17,959 frames, 8,082,604 bytes. 32 of 32 exact. Median 16 ms a seek, 62 ms at most. |

The 600 s file is small because the demo is flat colour. A real scene costs about the target bitrate: see TideWire below.

Check: `node tests/browser/capture-video.mjs --seconds 600` against a built preview.

## A game that is not drawing

The first TideWire recording of the ring build came out black. That build opens on a menu and does not draw until a rescue is chosen, and a WebGL canvas that was not drawn this frame reads as empty. The recorder now keeps the last picture through such frames, which is what the player still sees.

Check: a WebGL page draws red for 2.6 s, stops drawing for 2 s, then draws blue. The recording has 60 frames from the pause. Of 8 sampled, 8 show red and 0 show black. [The check](paused-game-check.mjs)

A game that is already paused when recording starts still reads as empty until it draws. The recorder sets a warning and carries on.

## TideWire, without changing TideWire

The recorder module was injected into the running page by a script. Neither TideWire checkout was edited, and both were clean afterwards. The flight is 14 seconds of scripted keys, with a mark on each press of Hook. It is not a playtest.

| Build | Canvas | Recorded | Frames | File | Marks |
| --- | --- | --- | --- | --- | --- |
| main | 1280 × 720 | 960 × 540 | 370 in 14.1 s | 1,673,437 bytes | 2 |
| ring (Kiro's branch), Practice mode | 1280 × 720 | 960 × 540 | 362 in 14.1 s | 1,739,502 bytes | 2 |

That is about 1 megabit a second, the default target, so a ten-minute session of a scene like this would be about 75 MB. That figure is arithmetic, not a measurement.

Opened as a pair in the capture screen, both builds landed on the exact frame at both marks (frames 115 and 105 at the first press, 242 and 232 at the second).

![Both TideWire builds at the first press of Hook](tidewire-pair-pressed-hook.jpg)

[The trial script](outside-game-trial.mjs) · [The screenshot script](desk-shot.mjs) · [The WebGL sample pair at takeoff](webgl-sample-pair-takeoff.jpg)

## Other checks

- Python's `zipfile` reads the saved files and their checksums pass. ffmpeg decodes the stored video (VP9, 480 × 278 for the sample pair: 270 rows of picture and 8 of frame number).
- 530 unit tests pass, 29 of them new for the zip, the frame number, the seek logic and the video path of the recorder.

## What this does not show

- Any browser but Chrome, any phone, or touch input.
- A person recording their own play.
- A long session of a real 3D game. The 600 s run used the flat-colour demo.
- How much memory a long recording holds before it is saved.
- The first second or so. The encoder took between 0.05 and 1.7 seconds to start, and the picture begins when it does. Inputs and marks from that gap are kept.
- Sound, HTML drawn over the canvas, or CSS effects. Only the canvas is recorded.
