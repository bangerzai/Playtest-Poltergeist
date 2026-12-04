# Does a reach marker shorten recovery after a missed hook?

Protocol fixed on 28 November 2026, before the first session and before anyone had played the new build.

## Why this study

On 26 November six AI players tried TideWire's Canal Wave on emulated touch. None attached a building within eight gestures of their first missed Hook tap, on the original build or on the build that added a message beside Hook. Kiro CLI then read the six journals and recommended a reach marker at the hook tip's landing point. This study tests that change.

## Builds

- **Control.** TideWire at `d04d3a9`, script `index-W6zx9IjE.js`. This is the build with the miss message, unchanged. Rebuilding that commit with the pinned toolchain reproduces the committed script byte for byte.
- **Treatment.** The branch `kiro/hook-drop-marker`, at the commit recorded in `builds.json` before the first session.

Both use Canal Wave, the default seed, the same settings and the same touch controls. Both run in headless desktop Chrome at a 1280 × 720 touch viewport with a clean profile per player, through the 26 November input driver unchanged (`facilitator.mjs`, SHA-256 `16A2AD2325425A1D…`). Game time advances only through gestures and waits. There is no audio.

## Players

Six fresh AI players, each in one condition. Each is a separate Codex CLI session on `gpt-6.2-astra` at reasoning effort `max`, the model and effort the 26 November players ran on, started from an empty folder with a written brief.

There are three briefs, used once per build.

| Brief | Control | Treatment |
| --- | --- | --- |
| Curious, tries visible controls | Moss | Pike |
| Careful, reads what the game shows | Tarn | Rill |
| Goal-focused, watches the scene | Vale | Sedge |

The briefs are new. The 26 November briefs are encrypted in that session's logs and cannot be reused word for word, which is why the control is run again here and the earlier six runs are not used as the comparison. The briefs are in `brief-<name>.txt`.

Players see only their own screenshots, copied to a folder that holds nothing else. They write what they see and intend before every input. They are told nothing about the hook, the change, the other build, the question being asked or the other players. They are told to use only the play command.

## Task and limits

Start at the normal title. Choose Canal Wave, collect a building from the bank and put it on the moving boat. One tap, hold or drag is one gesture even if it does nothing. Waits and looks are not gestures. Stop at the goal, 32 gestures, 120 seconds of game time, a real blocker or a voluntary stop. No resets, coaching or extensions.

## Measures

**Primary, unchanged from 26 November.** The first eligible miss is a tap on the visible Hook button, while carrying nothing, that returns the game's out-of-reach result. A recovery is an attachment within that player's next eight gestures. Report it over the players who missed and over all three.

**Secondary, fixed now.**

1. The gesture count at the first attachment, counted from the start of the session with the two title taps included.
2. The number of eligible misses before the first attachment.
3. A player who attaches without ever missing is reported as attached without a miss. That player has no opportunity for the primary measure.

Release over the deck and cargo aboard at the stop are reported as observed.

## What we will and will not say

We will say the marker worked on these runs only if both hold:

- at least two of the three treatment players either recover within eight gestures of their first miss or attach without a miss, and
- more treatment players than control players do so.

Otherwise the result is reported as it is. If the change is revised after a round, the next round uses fresh players, is reported as a further round, and the earlier round stays in the record.

## Exclusions

A session that fails for a technical reason before its first gesture inside Canal Wave is rerun once with a fresh player on the same brief, and the failure is reported. A player whose transcript shows it read anything other than its own screenshots is excluded and reported. Nothing else is excluded.

## Round 2

Added on 28 November 2026 after round 1 was scored, before Kiro's revision was built and before anyone had played it.

Round 1 did not meet the rule above. Without the marker one of three players recovered within eight gestures (Tarn 3, Moss 17, Vale 10). With the marker none did (Pike 15, Rill 15, Sedge 10). Missed taps before the first attachment fell from 4, 2 and 5 to 1, 1 and 1. The gesture count at the first attachment did not improve (24, 10, 16 against 20, 20, 17). Kiro was given the six journals and every screenshot and asked to revise its marker.

Round 2 uses six fresh players on the same three briefs, the same model and effort, the same driver, level, seed and limits.

| Brief | Control | Treatment, revised marker |
| --- | --- | --- |
| Curious, tries visible controls | Alder | Dune |
| Careful, reads what the game shows | Birch | Esker |
| Goal-focused, watches the scene | Cairn | Fell |

The control build is unchanged (`d04d3a9`). The treatment is the revised commit on `kiro/hook-drop-marker`, recorded in `builds-round2.json` before the first session. The measures and the rule for saying the marker worked are unchanged and are applied to round 2 on its own. The control players of both rounds are also reported together, six in all, since they played the same build under the same brief.

Round 2 is the last round for this submission. If it does not meet the rule, the result is reported as it is, with both rounds in the record.

## Limits

This is a bounded, simulated first-use study with three players per build. It can show a behaviour on these runs. It cannot establish how people play on physical phones, or the size of an effect.
