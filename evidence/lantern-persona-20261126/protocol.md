# Midnight Archive blind persona sessions · 26 November 2026

## Question and scoring fixed before play

Does moving the wall seal help a first-time simulated player recognise it and choose its matching exit? The primary endpoint requires two things on the same first attempt: an unprompted moth/butterfly/winged-insect identification attributed to the wall seal before feedback, and trying the moth door. Score a correct door chosen by guessing or by inspecting only the door markings separately. Count stopped, locked-door, timed-out and input-limited trials in the denominator. Record guesses and ambiguity verbatim. Do not count repeated interactions at a distance as door choices.

## Design

Six independent, fresh-context AI participants, one exposure per player, three matched persona pairs. Predetermined assignments: deliberate observer Cedar (original) / Linden (remounted), goal-focused explorer Robin (original) / Finch (remounted), curious generalist Willow (original) / Juniper (remounted). No agent crosses over. They see the normal game, its goal and controls. They receive no answer, study hypothesis, layout label, source, replay, other run or feedback before their decision. The facilitator enters each assigned version via the game's regular replay-to-play buttons before showing the participant anything. Its layout tag is masked for both.
 
Windows, real-time headless Chrome, 1280×800, separate empty temporary browser contexts, keyboard/mouse. The fixed authored room has no seeded random variant. Use the working production asset index-BMJa3_I4.js, build 0.0.0+20261125T1027Z. This workspace is not a Git checkout. Relevant game code and live bundle are held fixed throughout. Dated evidence and temporary facilitator controls are separate from the playable build.

Budget: 24 observation/input commands or 240 seconds from entry, one run and one door decision. Count looks, waits, movement, aim, ignored attempts and retries. Each hold counts as one command; the journal also records the keys. Clock and exposure keep running between decisions. Agents see the starting frame and a screenshot after each command, plus a mid-action frame for a hold/wait of at least 700ms. A command can contain a contemporaneous observation. Door interaction requires a pre-feedback account of what the participant saw, their intended door, and their reason. Ending on a locked door finishes the trial. Browser telemetry stays on the facilitator's side until the trial ends.

A reviewer compares the real run's 30 Hz frames against both placements after play. This measures lighting opportunity on an identical route and aim. It does not establish what the participant perceived. The six comparative outcomes are descriptive; there are no human participants. The scripted crossing is a separate demonstration.

## Results from the six sessions

All six agents independently described a white winged mark on the north wall, matched it to the upper Moth door before pressing the interaction key, and escaped on the first attempt. The primary endpoint was **3 of 3 on the original mounting and 3 of 3 on the remount**. Nobody guessed, stopped early, reached a budget limit or chose the locked door.

The input number below is the first command whose accompanying note identified the wall symbol. The last two columns replay every saved frame from that row with its original movement, aim and clock phase. Bold figures belong to the mounting that agent actually played. Times describe the longest continuous interval with the entire seal lit.

| AI player and input journal | Played mounting | Identified at input | First door | Commands of 24 | Elapsed of 240 s | Longest, original | Longest, remounted |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| [Cedar](Cedar/inputs.jsonl), deliberate observer | Original | 4 | Moth | 10 | 39.0 s | **3.00 s** | 0.00 s |
| [Linden](Linden/inputs.jsonl), deliberate observer | Remounted | 6 | Moth | 8 | 30.6 s | 3.00 s | **3.00 s** |
| [Robin](Robin/inputs.jsonl), goal-focused explorer | Original | 6 | Moth | 8 | 29.9 s | **3.00 s** | 3.00 s |
| [Finch](Finch/inputs.jsonl), goal-focused explorer | Remounted | 10 | Moth | 13 | 54.9 s | 3.00 s | **3.00 s** |
| [Willow](Willow/inputs.jsonl), curious generalist | Original | 8 | Moth | 11 | 51.7 s | **3.00 s** | 3.00 s |
| [Juniper](Juniper/inputs.jsonl), curious generalist | Remounted | 9 | Moth | 11 | 47.6 s | 3.00 s | **3.00 s** |

### The moment to show

In Cedar's run the investigator moved close to the north wall, saw the lit moth, and headed east. Before trying a door, Cedar wrote “Upper east door has the same moth shape.” The longest fully lit interval lasted 90 ticks, from tick 12 through 101. Replaying all 1,166 frames of that walk with the mounting moved one bay east yields zero fully lit frames. Partial glimpses were possible. Five other recorded sweeps gave the seal a full three-second reveal on either mounting. Juniper, who actually played the remount, backed up to cover more panels and reported seeing the moth right of centre. [Cedar’s player-view screenshot](Cedar/03-after.jpg) · [Cedar’s side-by-side replay at tick 211](cedar-same-walk.png) · [Juniper’s account before choosing](Juniper/inputs.jsonl) · [Frame measurements and all six accounts](measurements.json)

### What the result supports

The scripted crossing favoured the remount. These six actual playthroughs yielded the same first-choice score in both groups. Cedar's replay supplies a concrete reason to keep the original mounting for the jam demonstration. It answers what the moved seal would have looked like along Cedar's recorded walk. A player encountering that room fresh could turn the lamp or take a different route.

This was one agent per approach per layout and two clearly marked exits. Agents saw sampled screenshots and could pause to consider them while the ink kept cycling. Success here leaves open how first-time human players react to the flash during continuous play. The observations in the journals precede the door feedback. Frame counts measure what was drawn and cannot independently establish recognition.

Build `0.0.0+20261125T1027Z`, SHA-256 of the served JavaScript `051F2B8DC5D2EAFBCDD3155841CFAB6580EBA384DDD2167402C0407046B65E75`. Each player's folder contains a 30 Hz recording, timestamped input notes, sampled views and an ending screenshot.

To check the central observation, start with [Cedar’s third view](Cedar/03-after.jpg), read input 4 in [the journal](Cedar/inputs.jsonl), then inspect [the same-walk comparison](cedar-same-walk.png). The outlines in that last image are the inspector’s optional location markers. To repeat the comparison on a walk of your own, [enter the room](http://127.0.0.1:4173/?case=lantern&play=1), aim at the north wall while the clock glows, choose a door, and select **Haunt my run**.
