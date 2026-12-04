# What the game reported: what was measured

4 December 2026, on the branch `tracked-things`, stacked on `recorder-real-games`. This work is not part of the jam entry. It was written outside Kiro by AI coding agents under the owner's direction: one designed it and ran the checks below, and a second wrote most of the code from that design. Every number comes from Chrome 158 on one Windows laptop, run headless. No person has used it yet.

## What it adds

A game can now tell the recorder where its camera is and where the things that matter are. The capture screen then says, for each thing at each moment, whether it was fully drawn, partly drawn, fully covered or outside the view, how far outside and on which side, and when it next comes fully into view. It outlines the things on the picture, puts an arrow at the edge for a thing that is off screen, and draws a map with the recorded view marked on it. With two builds open, the table puts them side by side at the same moment.

## The demo pair

The demo game's camera shows 270 px of height. Build A's camera starts at y = 0 and build B's at y = 80. The landing's top edge is at y = 300, so it is 30 px below build A's screen and inside build B's. Nothing in the app knows that sum: the sentences below come out of the two capture files.

| Sample pair | Moment | Build A, landing | Build B, landing |
| --- | --- | --- | --- |
| JPEG frames | takeoff | outside the view · 30 px below the screen · not fully drawn again in this capture | fully drawn |
| JPEG frames | landed | the same | fully drawn |
| Video | takeoff | outside the view · 30 px below the screen · not fully drawn again in this capture | fully drawn |
| Video | landed | the same | fully drawn |

In build A the picture has an edge arrow for the landing, and in build B an outline. Each build has a map with its recorded view. The page does not overflow at 375 px wide.

Check: `node tests/browser/capture-tracked.mjs --out <folder>` against a built preview.

![The video sample pair at takeoff](demo-pair-takeoff.jpg)

## Does the report match the picture?

Every frame of both sample videos was decoded with ffmpeg. Each frame's number was read from the picture, and the player's drawn position was compared with the position the game reported for that frame.

| Sample | Frames with the player on screen | Drawn within 1.5 px of the reported position |
| --- | --- | --- |
| Build A | 76 of 116 | 76 of 76 |
| Build B | 116 of 116 | 116 of 116 |

The worst difference was 0.04 px. In build A the player is off screen for the last 40 frames: it lands on the landing it could not see. [The script](frames-vs-reported.py)

## A screenshot that lied

One screenshot from the browser check showed the picture well behind the outlines. The page was right and the screenshot was wrong: a full-page screenshot in headless Chrome does not repaint a paused video's current frame. With ordinary screenshots of the element, at takeoff the player is drawn at x ≈ 180 and the game reported 181, at three delays on each of two visits to that mark. The check now takes ordinary screenshots in a tall window. [The measurement](display-lag.mjs)

## TideWire, positions on the canvas

For a 3D game the report is a position on the canvas. TideWire was not changed. A script injected into the page projected the hook and the nearest roof every frame, using the camera position and direction the game already exposes and the 54 degree field of view from its source.

| Build | Hook samples | Nearest roof samples | At both presses of Hook |
| --- | --- | --- | --- |
| main | 369 | 344 | both inside the view · cover not reported |
| ring | 363 | 339 | both inside the view · cover not reported |

![Both TideWire builds at the first press of Hook](tidewire-pair-pressed-hook.jpg)

The outlines sit on the hook and on the roof in both pictures. The roof's box is a fixed size around a point, not the building's real outline.

The first version of the table called these "fully drawn". Nothing had reported whether a roof was in front of the hook, and that is the very thing TideWire's players could not see. The words were changed: a thing is called drawn only where the game also reported what covers it, and otherwise the table says only that it was inside the view. Reporting cover needs the game itself, which knows what is in front of what. [The trial script](outside-game-trial.mjs) · [The screenshot script](pair-shot.mjs)

## Other checks

618 unit tests pass, 88 of them new for the report: the recorder's calls and their bad inputs, the format, every state and direction, a camera that moves so a thing comes into view, the table, the outlines and the map.

## What this does not show

- A person using it, or any browser but Chrome.
- A real capture in which the camera moves. "Fully drawn 0.9 s later" is covered by unit tests only, because the demo's camera stands still.
- A game that reports cover. The demo passes zero, since nothing there can be in front of anything.
- Anything but rectangles. A map is drawn only for games that report a camera in world units, so not for 3D.
