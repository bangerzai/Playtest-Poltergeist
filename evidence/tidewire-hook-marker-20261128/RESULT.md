# Kiro's reach marker stopped the repeated missed taps. It did not get a building hooked sooner.

Twelve fresh AI players tried TideWire's Canal Wave on emulated touch on 28 November 2026, in two rounds. Six played the build with the miss message and no marker. Six played Kiro's reach marker, three on its first version and three on its revision. Every player without the marker tapped Hook and missed at least twice before their first catch. No player with the marker missed more than once, and one never missed. On the measure fixed before play, recovery within eight gestures of the first miss, the marker did not help in either round. [Protocol, fixed before each round](PROTOCOL.md) · [All twelve scored runs](results.json)

## Where the marker came from

The 26 November study found that none of six players attached a building within eight gestures of their first miss. Kiro CLI was asked why, with an open question and read access to the six journals. It answered that the players believed overlap on screen meant reach, that they could not judge depth or see the hook tip behind roofs and foam, and that "Move over the roof" was read as an instruction for the helicopter. It recommended a reach marker at the hook tip's landing point, drawn over roofs and foam, green when a tap would attach. In that session Kiro could not open the screenshots and said so. [The question](kiro/diagnose-prompt.txt) · [Kiro's answer](kiro/diagnose-answer.md)

Kiro then wrote the marker on the branch `kiro/hook-drop-marker` in TideWire. Replaying two of the recorded runs on that build reproduced every recorded hook result, and showed the ring, its height labels and its green state in real flight. [What Kiro was asked to build](kiro/implement-prompt.txt) · [Kiro's report](kiro/implement-answer.md) · [Kiro's two commits as a diff](kiro/hook-drop-marker.diff)

## Results

| Player | Round | Build | Missed taps before first catch | Gestures from first miss to catch | Gesture count at first catch |
| --- | --- | --- | ---: | ---: | ---: |
| Moss | 1 | No marker | 4 | 17 | 24 |
| Tarn | 1 | No marker | 2 | 3 | 10 |
| Vale | 1 | No marker | 5 | 10 | 16 |
| Alder | 2 | No marker | 3 | 11 | 16 |
| Birch | 2 | No marker | 2 | 8 | 14 |
| Cairn | 2 | No marker | 2 | 8 | 15 |
| Pike | 1 | Marker, first version | 1 | 15 | 20 |
| Rill | 1 | Marker, first version | 1 | 15 | 20 |
| Sedge | 1 | Marker, first version | 1 | 10 | 17 |
| Dune | 2 | Marker, revised | 1 | 12 | 18 |
| Esker | 2 | Marker, revised | 0 | no miss | 16 |
| Fell | 2 | Marker, revised | 1 | 16 | 22 |

Gesture counts include the two title taps. All twelve players hooked a building and released it. Cargo was aboard at the stop for four of the six players without the marker and three of the six with it.

**The measure fixed beforehand.** A player counts if they attach within eight gestures of their first miss, or attach without missing. Round 1: one of three without the marker, none of three with it. Round 2: two of three without, one of three with the revision. Over both rounds that is three of six without the marker and one of six with it. The rule for saying the marker worked needed two of three with the marker and more than without. Neither round met it.

**Missed taps, a measure also fixed beforehand.** Without the marker the six players missed 4, 2, 5, 3, 2 and 2 times before their first catch. With it they missed 1, 1, 1, 1, 0 and 1 times. The two groups do not overlap.

**Time to the first catch.** The first catch came at gesture 10 to 24 without the marker and 16 to 22 with it. The marker did not bring it forward.

## What the recordings show

Players with the marker stopped tapping blind. After one early tap each, they wrote about the ring and waited for green. Dune wrote at step 6, "Lower took the cue from three arrows to two." Every later tap by a marker player attached. [Dune's first catch](dune/021.jpg)

The one early tap had a cause in round 1. All three players read the amber line joining the ring to the roof as a connection. Rill wrote, "A yellow line now connects the ring to a diamond on the orange roof. I will tap Hook to see if that means the building is in reach." Kiro read those runs, removed the line, made the roof mark a pale hollow diamond and added the words "Not yet". In round 2 one player never missed. The other two tapped once when the hook looked like it was touching the roof's edge. [Rill's miss, first version](rill/006.jpg) · [Kiro's review of round 1](kiro/revise-answer.md) · [The follow-up on the line](kiro/revise2-answer.md)

The marker did not shorten the approach. In every run with the marker the wave took a building the player was lining up, and roofs on the moving bank slid past while players corrected their height. Rill wrote at step 24, "The flat roof has passed behind my ring." Kiro's revision showed the height hint from further away and sized it with one to three arrows. Dune then stayed with a second roof and caught it. Fell and Dune still needed 16 and 12 gestures.

Three of the six players without the marker recovered within eight gestures here. None of three did on the same build on 26 November under a different brief. With three players per build per round, the eight-gesture measure moves a lot between cohorts.

## How to check this

Both rounds used the 26 November driver unchanged, Canal Wave with seed `20261118`, a 1280 × 720 touch viewport, and at most 32 gestures or 120 seconds of game time. The control build is TideWire `d04d3a9`. The marker builds are `018638a` and `0a6e1b9` on `kiro/hook-drop-marker`. Each player was a separate Codex CLI session on `gpt-6.2-astra` at reasoning effort `max`, started from an empty folder with one of three briefs. No transcript shows a player running anything but the play command. Each player's journal is in `<player>/gestures.json`, with the frames at the first miss and around the first catch beside it. Kiro read the round 1 journals from `evidence/gameplay/hook-marker-round1` in its TideWire checkout. They are the same files. The scripts that ran and scored the sessions are in `harness`. [Round 1 builds](builds.json) · [Round 2 builds](builds-round2.json) · [The three briefs](briefs)

## Limits

These are simulated first-time players, three per build per round. The result shows what happened on these runs. It says nothing certain about people on physical phones. The first-version and revised markers are counted together in the six-against-six comparisons above and separately in the table.
