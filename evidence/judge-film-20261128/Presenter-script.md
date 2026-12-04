# Playtest Poltergeist | What could the player see?

English narration and shot guide for the 173.60-second Kiroween film. [Watch the captioned film](Playtest-Poltergeist-What-Could-the-Player-See.mp4) · [English subtitle file](Playtest-Poltergeist-What-Could-the-Player-See.en.srt)

On a level map everything is visible. On the player's screen it isn't. The film follows that one idea through three games, with a card asking each new question before its game appears. "App" below means a screenshot of the running interface at native size.

## 0:00 · A jump that looks easy

The Belfry map with the ghost walking to the ledge, then jumping and falling past the landing. A note names the ghost and its trail. Title card on the cover illustration.

On my map, this jump looks easy. In this recorded run, it falls short. A recording shows where a player failed. It doesn’t show why. Playtest Poltergeist turns that recording into a ghost I can follow back, to look through the player’s eyes.

## 0:18 · Question 1: could the player see it?

App: the cursor drags the timeline and the ghost slides back along its trail to takeoff. Brackets mark the map panel, then the player's-view panel. *Move the ledge closer?* is struck out. The cursor presses **Compare cameras**, the lantern lens opens, and the two cameras fill the frame with the landing's edge bracketed.

I drag the ghost back to the moment it jumped. Left, my map. Right, the player’s screen. The landing is below the bottom edge. So I leave the ledge alone, lower the camera, and look at that same instant. There. Same ghost, same moment, one change. Now the landing’s edge is on screen.

## 0:43 · Question 2: does the fix work for everyone?

The flashlight sweeping the Archive, then the wall moth beside the matching symbol on the exit door. One recorded walk, with its ghost on the map beside what that player saw, runs to the moment the pillar's shadow covers the sign. App: **Move the sign**, with *Cedar loses 3.00 s* bracketed. App: **Repeat the sign**, with the second moth lit. Then the app's own table of all six walks.

Next, a dark library. The moth on the wall matches the exit door, and you only see it by flashlight. Watch this AI player’s walk. A pillar’s shadow swallows the moth. The obvious fix is to move the moth. But then a second ghost loses its only clear look. So I add a second moth. Here it catches the light, and the other ghost keeps its view.

## 1:11 · First, a doubt: can I trust the ghost?

Both Belfry cameras under the sentence *An edit may change what is visible. It must not change the recorded run.* Four quick cuts of the levels, labelled *Vibe coded in conversation, outside Kiro*. The Kiro IDE with the spec's level-edit fidelity rule bracketed. The names of the checks under the test file's path. The Kiro IDE with **Replay check on save** in the Agent Hooks panel beside its hook editor. The two hook receipts. Crew's note, then the timeline as it is now.

All of this rests on one promise. An edit may change what’s visible, never the recording. I vibe coded these levels. So I gave that promise to Kiro. Kiro wrote it into the spec, then wrote sixteen checks against the recordings. A Kiro hook runs them on every save. The first save, two timed out. Kiro fixed them, and all forty-three passed. Kiro Crew tried it cold and found the timeline markers too small. Now they’re bigger.

## 1:45 · Question 3: does it work on someone else's game?

TideWire in flight. A push in on the Rise, Lower and Hook buttons as a tap lands on Hook and nothing changes. App: the screenshot importer with both files loaded, then the TideWire comparison with *Missed · Move over the roof* bracketed. The six-run table, with the eight-move row lit. One recorded step, the helicopter sitting over a house, with that pilot's own note under it: *The house now hides the end of my rope. I will try Hook.* That step beside the same inputs replayed on Kiro's build, where a ring on the roof reads *Not yet · Raise hook*, then a later step with the ring green. A table of twelve more players: moves to the first catch, then missed taps before it.

Last, TideWire, a game I made before the jam. You tap Hook to lift a building by its roof. An AI tester tapped here. It missed, and the button gave no reason. Two screenshots are all the tool needs. After my fix, the button says, “Move over the roof.” Six fresh AI players tried it. Kiro counted. On either version, nobody recovered within eight moves. I asked Kiro why. It read every run. Players lined up the helicopter, not the hook, and often couldn’t see the hook. Kiro’s fix: a ring where the hook will land. It shows through roofs and waves, and turns green in reach. Twelve more players tried it. They weren’t faster. But without the ring, each missed at least twice. With it, never more than once.

## 2:41 · Three fixes, one question

Three fixes light in turn, then the question in large type. App: **Haunt my run** under a finished run, and that run replayed as a ghost. End card.

A missed jump. A hidden sign. A hook nobody could see. What could the player see? Play a level, then haunt your own run.

## Source notes

The Belfry Drop is a scripted example run and is labelled that way on screen. At its takeoff the original camera places the landing 60 pixels below the player's screen. The comparison lowers only the camera on the same recording.

The Midnight Archive uses two recordings from the blind AI study. The first walk shown is Robin's and the second is Cedar's. Both players escaped the original room. The comparisons show what the room would draw from their recorded positions. [Archive playtest protocol](../lantern-persona-20261126/protocol.md)

TideWire is a separate game made before the jam. Its flight replays an AI tester's original touch inputs. The two stills and the Lower input come from a separate first-use session. All six independent AI testers eventually attached cargo, and zero of three on each build did so within eight gestures of their first miss. [Recorded first-use study](../tidewire-touch-study-20261126/RESULT.md)

The reach marker was written by Kiro CLI on a branch of TideWire. Its pictures are one 26 November player's recorded inputs replayed on that branch. Twelve further AI players tried the game with and without it. The marker did not meet the measure fixed beforehand and did not bring the first catch forward. It did cut missed taps, which is the only result the narration claims. [Reach marker study](../tidewire-hook-marker-20261128/RESULT.md)

The interface shots were captured again on 3 December 2026 from the build at commit `5e3da2f`, after the recolour and the other four changes were merged. The **Haunt my run** shots are a run recorded in that build for this film. The brackets, labels, cursor and struck-out note are editorial marks. The two Kiro IDE shots were captured on 28 November 2026. The narration is a synthetic voice, designed and generated with ElevenLabs on 3 December 2026. A label over the opening shots and on the title card names Kiro's part. Cloth, rewind and bell sounds come from the app.

## What each Kiro line rests on

| Line | Evidence |
| --- | --- |
| "I vibe coded these levels." | The Belfry, the Archive and the ghost interface were built in conversation on 25 and 26 November, outside Kiro. The scene is labelled that way. |
| "Kiro wrote it into the spec" | Item 5, Level-edit fidelity, in the [requirements](../../.kiro/specs/playtest-poltergeist/requirements.md). [Capture of the spec in Kiro](kiro-spec.png) |
| "then wrote sixteen checks against the recordings" | The [fidelity checks](../../tests/replay/level-edit-fidelity.test.ts), on the exported Cedar and Robin walks and the Belfry fixture. [Capture of the file in Kiro](kiro-checks.png) |
| "A Kiro hook runs them on every save." | The [hook](../../.kiro/hooks/replay-check.json), a file-save hook whose command runs six test files. [Capture of the hook in Kiro](kiro-hook.png) |
| "two timed out … all forty-three passed" | [First save](../lantern-demo/decision-pass/kiro-hook-first-save.txt), 2 failed and 41 passed. [Next save](../lantern-demo/decision-pass/kiro-hook-verified.txt), 43 passed. |
| "Kiro Crew … found the timeline markers too small. Now they're bigger." | [Crew's note](crew-timeline-note.png). The marker was enlarged and reshaped after it. The line doesn't say Kiro made that change. |
| "Kiro counted … nobody recovered within eight moves" | [The run](../kiro-review-20261127/batch-review.json): 0 of 3 on each build within eight gestures, 3 of 3 on each eventually. |
| "I asked Kiro why. It read every run." | [The question](../tidewire-hook-marker-20261128/kiro/diagnose-prompt.txt) and [Kiro's answer](../tidewire-hook-marker-20261128/kiro/diagnose-answer.md): an open question to Kiro CLI with read access to the six journals. Kiro said it could not open the screenshots in that session. |
| "Players lined up the helicopter, not the hook, and often couldn't see the hook." | Kiro's answers 2 to 4 in that file. The note quoted on screen is one player's, from step 22 of a 26 November run. |
| "Kiro's fix: a ring where the hook will land." | Two commits by Kiro CLI on TideWire's `kiro/hook-drop-marker` branch. [What Kiro reported](../tidewire-hook-marker-20261128/kiro/implement-answer.md) · [Its revision](../tidewire-hook-marker-20261128/kiro/revise2-answer.md) |
| "It shows through roofs and waves, and turns green in reach." | One recorded run replayed on Kiro's build. [As recorded](../tidewire-hook-marker-20261128/replay/lark-022-as-recorded.jpg) · [With the ring](../tidewire-hook-marker-20261128/replay/lark-022-with-marker.jpg) · [In reach](../tidewire-hook-marker-20261128/replay/lark-035-with-marker.jpg) |
| "Twelve more players tried it. They weren't faster." | [The study](../tidewire-hook-marker-20261128/RESULT.md): first catch at gesture 10 to 24 without the ring and 16 to 22 with it. On the measure fixed beforehand, 3 of 6 without and 1 of 6 with. |
| "without the ring, each missed at least twice. With it, never more than once." | Same study: 4, 2, 5, 3, 2, 2 missed taps before the first catch without the ring, and 1, 1, 1, 1, 0, 1 with it. |
