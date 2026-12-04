# Did first-time TideWire players use the hook feedback?

Six fresh AI players tried to rescue a building on emulated touch. All three players on the revised build named **In reach · Tap Hook** before tapping and attaching cargo. The three players on the original also attached cargo using the existing green hook, roof diamond or button. On the prespecified recovery question the two builds tied. **Zero of three on each build attached within eight gestures of their first miss.** All six had an eligible first miss.

## What happened after a miss

Lark’s first attempt showed **Missed · Lower the hook**. Before the next input Lark wrote, “I will hold Lower for about a second.” Lark pressed Lower on gesture 10. On a later attempt the prompt said to raise the hook and Lark pressed Rise. The first successful attachment came 17 gestures after that initial miss. Wren also responded directly to a later height message by pressing Rise. [Lark’s first miss](lark/011.jpg) · [Lark after pressing Lower](lark/012.jpg) · [Wren’s height cue](wren/024.jpg)

Fern reacted differently. The wave hid the first target, so Fern left it. Later Fern acknowledged another miss and steered back to stay over the moving roof. Before the second pickup, Fern read **Raise the hook** and flew backward to swing the cable up. The green prompt appeared. Fern tapped and attached two gestures after that later miss. We count two players who clearly followed an altitude direction using its matching button. Fern’s indirect maneuver is reported separately. [Fern’s later miss](fern/044.jpg) · [Ready on the next gesture](fern/045.jpg) · [Second attachment](fern/046.jpg)

All three revised players also mentioned the green color change or roof diamond when they named the ready prompt. All three original players used those existing indicators before their successful taps. These runs show that players read and acted on the new text alongside the other feedback. They leave the text’s independent contribution and human performance on physical phones open. [Original ready signal](reed/021.jpg) · [Revised ready signal](lark/035.jpg)

## First miss to first attachment

The middle columns count **gestures**, including the two title taps. Waits and screenshot checks advance the journal step without consuming a gesture. The deck column is the game’s cargo count at the last observed frame.

| Fresh AI player | Build | First miss | First attachment | Gestures after miss | Released | Cargo aboard at stop |
| --- | --- | ---: | ---: | ---: | --- | ---: |
| Oak | Original | 8 | 24 | 16 | Yes, on final gesture | 0 |
| Cove | Original | 5 | 24 | 19 | Yes | 1 |
| Reed | Original | 6 | 20 | 14 | Yes | 1 |
| Wren | Revised | 9 | 24 | 15 | Yes | 1 |
| Lark | Revised | 9 | 26 | 17 | Yes, on final gesture | 0 |
| Fern | Revised | 8 | 18 | 10 | No, carrying a second pickup at the cap | 0 |

On both builds all three players eventually attached a building. All three originals and two revised players released cargo over the deck. A later frame confirmed cargo aboard for two original players and one revised player. Oak and Lark stopped on the release itself. The study did not observe their cargo settle.

## How to inspect the evidence

The six players started the same Canal Wave scenario with seed `20261118`, a 1280 × 720 touch viewport, and at most 32 gestures or 120 active seconds. Each played one build, saw only their own game screen, and wrote an intention before each input. The simulation clock paused during deliberation. There was no coaching, audible game audio or physical phone. The original build was `76a863d3` and the revised build was `d04d3a9`. Nia’s earlier matched-input replay is a separate case that identified the original silent miss. [Protocol fixed before play](PROTOCOL.md) · [Six scored runs and stop notes](results.json)

| Matched persona | Original touch journal | Revised touch journal |
| --- | --- | --- |
| Curious explorer | [Oak](oak/gestures.json) | [Wren](wren/gestures.json) |
| Careful reader | [Cove](cove/gestures.json) | [Lark](lark/gestures.json) |
| Goal-focused visual player | [Reed](reed/gestures.json) | [Fern](fern/gestures.json) |
