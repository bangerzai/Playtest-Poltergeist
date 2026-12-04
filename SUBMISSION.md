# Playtest Poltergeist · Kiroween submission draft

Draft copy for the Devpost entry and the YouTube upload. The film is [What could the player see? · 2:53](evidence/judge-film-20261128/Playtest-Poltergeist-What-Could-the-Player-See.mp4), with [English subtitles](evidence/judge-film-20261128/Playtest-Poltergeist-What-Could-the-Player-See.en.srt) and a [narration and shot guide](evidence/judge-film-20261128/Presenter-script.md).

## Devpost fields

- **Project name** — Playtest Poltergeist
- **Tagline** — Follow a playtest's ghost back to the moment the player chose, see their screen, and try your fix right there.
- **Category** — Costume Contest
- **Built with** — Kiro IDE, Kiro Crew, Kiro CLI, Kiro Web, Model Context Protocol, TypeScript, Node.js, HTML Canvas, Web Audio, Vite, Vitest, fast-check
- **Try it** — [Open the Belfry at takeoff](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge)
- **GitHub** — [Playtest Poltergeist](https://github.com/bangerzai/Playtest-Poltergeist)
- **Video** — https://youtu.be/uo5u7Q1xgNI

**Testing instructions** — No account or install. Open the demo link in a desktop or phone browser.

1. Press **Compare cameras** to see the same takeoff with the original and the lowered camera.
2. Choose **Test a sign edit on six walks**, then try **Move the sign** and **Repeat the sign**.
3. In the recording menu choose **TideWire · missed hook** and step through **Approach**, **Tap Hook** and **Rise**.
4. Go back to the Belfry, choose **Record a playtest**, make the jump, then **Haunt my run** to rewind your own attempt.
5. In the recording menu choose **Open a capture from your own game…**, then **Open the sample pair**, to see two builds of a demo game at the same moment. The table under the pictures says what each build drew.
6. On the same screen choose **Open the sample set** to see one moment across six recordings, with counts.

## About the project

Everything between the two rules goes into Devpost's **About the project** box. Each `IMAGE` line marks where the picture with that number from the gallery list is uploaded.

---

**On a level map, everything is visible. On the player's screen, it isn't.**

Playtest Poltergeist replays a recorded playtest as a sheet ghost. Drag the ghost back to the moment the player made a choice, see what was on their screen, and try a level edit on that same moment. Same ghost, same moment, one change.

IMAGE 1

**Try it in a browser, no account needed:** [Open the Belfry at takeoff](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge) · [Test a sign edit on six walks](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=study) · [Compare two screenshots from another game](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=tidewire) · [Source and Kiro files](https://github.com/bangerzai/Playtest-Poltergeist)

## The problem

A playtest recording tells a level designer where a player failed. It doesn't say why. The designer then opens the level in an editor, where the whole room is visible at once, and a fix looks obvious. The player never had that view. They had one screen at one moment, and they chose with what was on it.

Playtest Poltergeist is for anyone who has watched a playtest and thought "but it's right there." It answers one question: what could the player see when they chose?

## How it works

1. **Record.** Play a level in the browser or open a saved run. The recorder keeps what the game drew, 30 times a second.
2. **Rewind.** A sheet ghost walks the recorded route. Drag it back to any moment. Markers on the timeline flag decisions such as a takeoff.
3. **Look through its eyes.** Beside your map you get the player's screen at that instant.
4. **Try one change.** Lower a camera or move a sign, then compare both versions of that same instant side by side. Save the pair as an image for the bug report.

## Three hauntings

I tried the idea on three games. Each one answered a different doubt about it.

### 1. The Belfry: could the player see the landing?

The Belfry is a platformer level built for this jam. In its bundled recording, a scripted run, a jump falls short of a ledge that looks close on the map. The obvious fix is to move the ledge.

Rewinding to takeoff shows why that would fix the wrong thing. At the moment of the jump, the landing was 60 pixels below the bottom of the player's screen, and it didn't come into view until 1.47 seconds later.

I left the ledge alone and lowered the camera by 100 pixels. The edge of the landing is now on screen at that same takeoff.

IMAGE 2

[Open this takeoff](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=belfry)

### 2. The Midnight Archive: does the fix work for everyone?

The Archive is a top-down flashlight level, also built for this jam. A moth sign on the wall shows which of two doors is the way out, and you can only read it while your beam is on it. Stone pillars block the beam.

I don't have playtesters on call, so six AI players each walked the room blind, seeing only their own screen. On one walk, which the tool labels Robin, a pillar's shadow covered the sign for about a second and a half in the middle of the crossing.

The obvious fix is to move the sign clear of the pillar. I tried that edit on the recorded walks before touching the level. On a second walk, Cedar's, the moved sign erased that player's only clear look at the clue. Three seconds of readable sign became none.

So I kept the original sign and added a second. Cedar keeps the three seconds, Robin gets 1.10 seconds of fully lit sign inside the blackout, and all six walks get a clear look.

IMAGE 3

IMAGE 4

[Try both sign placements](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=study)

### 3. TideWire: does it work on someone else's game?

TideWire is a separate 3D game I made before the jam, and it doesn't use Poltergeist's recorder. You fly a rescue helicopter on a touchscreen and tap **Hook** to lift a building by its roof.

An earlier playtest report described an AI player tapping Hook when the cable looked like it was touching a roof. Nothing attached, and the button gave no reason. I changed TideWire so that a missed tap says where to go: "Missed · Move over the roof." To check the change I replayed that player's exact inputs in both builds, froze the tap and loaded the two screenshots into Poltergeist. The camera, roof, hook and helicopter match, and only the button differs. The exported comparison is now attached to TideWire's original report.

IMAGE 5

The message wasn't enough. Six fresh AI players tried the rescue, three on each build, and Kiro counted their runs. Every player eventually hooked a building, and nobody on either build did it within eight moves of their first miss. [The six-run count](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-review-20261127/RESULT.md)

I asked Kiro why, with an open question and the six recordings. It answered that players believed overlap on screen meant reach, that they couldn't judge depth or see the hook's tip behind roofs and foam, and that my own message had been read as an instruction for the helicopter. It recommended a ring where the hook will land, drawn over roofs and foam and green when a tap would attach. Then it wrote that ring, on its own branch of TideWire. [Kiro's answer](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tidewire-hook-marker-20261128/kiro/diagnose-answer.md)

Before anyone played Kiro's build, I replayed one recorded player's exact inputs on it and compared the same moment. In the recording, the house hides the hook and the player taps anyway. In the replay, a ring sits on the roof and says how far to raise the hook.

IMAGE 6

Twelve more first-time AI players then tried the rescue over two rounds, six without the ring and six with it. I had written down beforehand what would count as working: hook a building within eight moves of the first miss, or never miss at all. The ring failed that test in both rounds. Three of six passed without it and one of six with it, and the first catch came no sooner. What the ring did change is the blind tapping. Without it, every player missed at least twice before their first catch. With it, nobody missed more than once. [Both rounds, the protocol and every run](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tidewire-hook-marker-20261128/RESULT.md)

[Inspect the missed tap](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=tidewire) · [Compare two screenshots from your own game](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=frames) · [Open a capture from your own game](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=capture)

## Why a ghost

A recorded playtest already is a ghost: a player who has gone, still walking the same route. Racing games have shown ghosts of past laps for decades. In this tool every spooky element has a job.

- **The sheet ghost is the playhead.** It stands where the player stood at the selected moment.
- **Its trail is the route.** It is solid where the player has been and dotted where they go next.
- **The lantern is the magnifier.** It enlarges the same patch of both versions at the same zoom.
- **Three sounds say what the replay is doing.** Play, rewind and flagged moments sound like a sheet catching air, tape running backwards and a bell. Kiro wrote the script that synthesizes all three.
- **Its errors keep its voice.** When something fails, the ghost says what went wrong and what to do next, in text and aloud: "Empty file. Bring me a saved JSON run." The Sound button silences it.
- **It shows a first-time visitor the way.** On a first visit the ghost walks you through four steps, ringing each control and saying its line. **Guide me** brings it back.
- **Its mist is the question.** Turn on **Veil the unseen** and a mist covers everything on the Belfry's map that the player's screen did not show at that moment.
- **Haunt my run** is the button that turns your own playthrough into a ghost.

## How it was built: vibe coded, then checked with Kiro

I build by directing AI agents in conversation, and I didn't write this code by hand. That gave the build the same problem the tool is about. From where I sat everything looked right, and I couldn't see what was actually there.

So the work split in two. Anything I could judge by looking or listening was vibe coded. The one thing I couldn't judge by looking went through Kiro's spec, tests and save hook: **a level edit may change what is visible, but it must never change the recorded run.** If that breaks, every comparison is wrong and still looks right.

**Spec-driven development.** Kiro IDE wrote a requirements-first spec from the project brief. The kickoff prompt asked it to name one ambiguous requirement that would change what a designer could conclude, and Kiro asked whether a half-hidden key counts as "visible". Settling that before any code existed set the rule for the whole tool: it reports what the game drew (fully drawn, partly drawn, fully covered or outside the view) and never claims what a player noticed. From the spec's design and task list, Kiro built the first version: a door-and-key room, the recorder, the saved-recording format and the rewind viewer. [Read the spec](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/.kiro/specs/playtest-poltergeist/requirements.md)

**How that compared with vibe coding.** The first room worked, and I couldn't see the point of it myself. I dropped it as the demo and asked for something a viewer would get in one look. The Belfry came out of that conversation, and the flashlight room and the sheet ghost were my asks. Both levels and the ghost interface were vibe coded over the following day in a general-purpose coding agent outside Kiro, with a few lines of requirements each and no design or task list.

Spec-first gave me an engine I could trust and a demo with no point. Vibe coding gave me a demo with a point and no reason to trust what it showed. What worked was vibes to find the thing, then a spec clause and tests to pin down the part that must not drift. The new levels went back to Kiro, which added a level-edit fidelity clause to the spec and wrote 16 checks against two recorded Archive walks and the Belfry jump. Re-running a level reproduces every recorded frame, and the original view at a moment is identical in any seek order while the edited view differs. [Read the fidelity checks](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/tests/replay/level-edit-fidelity.test.ts)

**Property-based testing.** Kiro marks property tests as optional tasks by default. The brief made one required for the original engine: for any sequence of seeks, the view at a given tick equals what the live game drew at that tick. Kiro wrote it with fast-check, and each run generates at least 100 seek sequences. It has not found a counterexample, so I can't say it caught a bug. Its effect was on the design: to make the property hold, the viewer derives every frame from the saved recording alone and keeps no state between seeks. The 16 checks on the newer levels use fixed seek orders, and extending the property to them is the next step. On the last morning properties did catch bugs, three of them, in code Kiro had not written. That is described below. [Read the property test](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/tests/replay/seek-order.property.test.ts)

**Agent hooks.** One hook, **Replay check on save**, runs six test files whenever the replay core, either level or the shared viewer is saved, and Kiro IDE shows each run next to the edit that triggered it. The hook caught two things nobody was looking for. A second hook, for the recorder's code, was added on the last morning.

- The first real hook run failed while the same command passed in a terminal. On Windows, Kiro starts a hook with a lowercase drive letter, so the test runner loaded itself under two spellings of one path and registered no tests. A launcher script fixed it.
- After Kiro added the 16 fidelity checks, the first save came back 41 of 43 because two renderer checks had timed out. Kiro adjusted them, and the next save passed 43 of 43 in about 12 seconds. [First save](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/lantern-demo/decision-pass/kiro-hook-first-save.txt) · [Passing save](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/lantern-demo/decision-pass/kiro-hook-verified.txt)

**Steering.** The project has one short steering file, always included and written before Kiro's first session. Its most useful lines steer claims, not code style: "Describe what was on screen. Attribute statements about attention or intent to the player who made them," and "Report observed counts with denominators." It shows in Kiro's output. The spec uses four drawing states where it could have said "visible", and Kiro's playtest review keeps "the pilot's recorded intention" apart from "my reading". [Read the steering file](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/.kiro/steering/replay-evidence.md)

**MCP, a custom agent and a Power.** Late in the jam Kiro got one more job: answer a designer's question from another game's recordings. Three pieces make that possible.

- **MCP.** A small server gives Kiro three read-only tools over a game's touch journal and screenshots: review a run, read the frame for a step, and compare runs. Without it Kiro could only take my word for what a recording contained. With it, every answer cites a step and a frame. [The server](https://github.com/bangerzai/Playtest-Poltergeist/tree/main/tools/playtest-poltergeist)
- **Custom agent.** In Kiro IDE, `playtest-reviewer` was asked to find the first missed hook in one recording and say what the pilot did next. It called the tools, read both screenshots and answered that the game said "Missed · Lower the hook" and the next input was a hold on Lower. It also said where to look next: the 15 moves between following the hint and finally attaching. [Its answer](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-review-20261127/ide-review.json)
- **Power.** The server and a review skill are packaged as a Power and installed in TideWire's own repository, where Kiro answered the same question from TideWire's files. It said it had answered from the journal and hadn't read the two images itself, which is what I want a reviewer to tell me. I made this Power and didn't use anyone else's.

**Kiro Crew, CLI and Web, and how they compared with the IDE.** The IDE is where the spec, the save hook and Kiro's code edits live. The other three each did something it couldn't.

- **Kiro Crew** was a second pair of eyes on the running build. It was given the project folder and the preview and asked for read-only observations, so it met each screen without knowing what it was meant to show. Four of its findings changed the product. A comparison now opens with both original frames showing, Export and Import say what they will do, the timeline no longer covers the lower half of both views, and the timeline markers are larger. It needed the local preview's address allowed in its browser settings and a renewed sign-in before it could see anything. I treat its notes as technical review and not as playtesting.
- **Kiro CLI** was the only one that worked unattended from a prompt file, through review, code and build, resuming the same session for each step. It scored the six AI playtests and matched the original study's count. Asked why recovery was slow, it read the six journals, said it couldn't open the screenshots, named the cause and wrote the ring. After the first round of new players it found its own mistake, a line from ring to roof that all three players had taken for a connection. In a second revision it removed the line and added the words "Not yet". It needed its own install and sign-in. [The count](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-review-20261127/batch-review.json) · [The prompts and answers](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tidewire-hook-marker-20261128/kiro) · [The ring's code](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tidewire-hook-marker-20261128/kiro/hook-drop-marker.diff)
- **Kiro Web** starts from the repository alone, so it tests whether the instructions stand up without me. A fresh cloud session reviewed a recording held back from everything above and opened a draft pull request in TideWire with its note. Its first pass described a building that isn't in the two screenshots it cited. Checking the named files caught that, and Kiro reopened each one and corrected the same pull request. I now check its output against the files it names. [What was checked](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-review-20261127/web-review.json)

**Three features on the last day.** After submitting, I asked Kiro CLI for three additions and had it work spec first each time: requirements, a design and a task list, then the code and its tests. It wrote the guided first run in six minutes and the veil in six. In eighteen it wrote a drop-in recorder: one 130-line script that lets any canvas game record what it drew, a screen that rewinds that capture with the ghost, and a way to pair two builds at the same named moment, with 105 tests. Another agent then fixed where the guide's card sat and a heading the veil had knocked out of line, and I asked for the veil to start off. [The three specs](https://github.com/bangerzai/Playtest-Poltergeist/tree/main/.kiro/specs) · [Kiro's briefs and answers](https://github.com/bangerzai/Playtest-Poltergeist/tree/main/evidence/kiro-features-20261203)

**The last night, outside Kiro.** Kiro's recorder read the canvas on a timer, and on a WebGL game that returns an empty picture. With hours left, the other coding agents took it further. It now records WebGL games as video for up to fifteen minutes, and each frame carries its own number so the screen can show the exact one. A game can also report its camera and the things that matter, and the capture screen then says what was drawn. In the demo pair the landing is "outside the view, 30 px below the screen" in one build and "fully drawn" in the other. Kiro didn't write this part. [What was measured](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/recorder-v2-20261204/RESULT.md) · [What a game can report](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tracked-things-20261204/RESULT.md)

**The last morning, back in Kiro.** Then I gave the rest to Kiro, and this time used Kiro CLI's own spec mode, where before I had only asked for a spec in the prompt.

- **Kiro checked the recorder it didn't write.** It read the night's code as a reviewer and wrote 27 properties with fast-check: the frame number survives the picture, the zip is a zip, seeking finds the frame it was asked for, a verdict is a fact about rectangles. They found three faults that 618 passing tests had not. A seek could give up and report the lead-in marker as a frame number. The zip reader never verified its checksums. A thing a twentieth of a percent outside the view was called "fully drawn". Kiro fixed each and kept its smallest failing case as a test. Three times it told me the property was wrong and the code right. One wrong property was mine: my brief asked that any flipped byte be refused, which made the reader refuse zips re-saved by other tools, and a written review sent that back. A second save hook, **Capture check on save**, now runs these on the recorder's code. It fired when Kiro CLI saved a capture file: 329 tests in under six seconds. A save in the IDE has not been tried. [The hook firing](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-features-20261204/recorder-checks/capture-check-on-kiro-save.md) · [What Kiro found](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-features-20261204/recorder-checks/answer-3.md) · [The properties](https://github.com/bangerzai/Playtest-Poltergeist/tree/main/tests/capture)
- **Kiro's review tools read captures.** Four more MCP tools in the Power, built on the app's own verdict code so the wording can't drift. Asked whether the landing could be seen at takeoff in each build, the reviewer agent called them seven times and answered in under a minute: 30 px below the screen in one build, on screen in the other, and what the evidence doesn't show. [The question and its answer](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-capture-review-20261204/answer.md)
- **Many recordings at one moment.** Open several recordings of a level and get counts with denominators: the landing outside the view in 3 of 3 recordings of one build, fully drawn in 3 of 3 of the other, with each recording's picture. [Open the capture screen](https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge&replay=capture) and choose **Open the sample set**.
- **Replay a recording into another build.** One command plays a recording's inputs into another build in a headless browser, records it, and says how closely the replay followed the original. [What it measured on the demo](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/kiro-features-20261204/replay-into-build/demo-replays.md)

Spec mode was not the same as asking for a spec. Its requirements ran three times as long and its designs four times, and it planned a property test for almost every requirement without being asked. It also cost more: about 145 credits for the review tools against 40 for the first recorder, and three sessions at once hit the rate limit. Two of the four pieces went back to Kiro with a written review. One came from trying its first run in a browser, which showed a sliver of the frame-number rows under two pictures. The other came from reading its changes. [The briefs, reviews and answers](https://github.com/bangerzai/Playtest-Poltergeist/tree/main/evidence/kiro-features-20261204)

## What I don't know yet

- **The playtesters were AI.** They show what the game drew along a plausible route and what an agent did next. They can't show what a person would notice. All six Archive players escaped the original room, so the measured change is how long the clue stays readable and not whether players get out.
- **TideWire's hook is still slow to catch.** In every run with the ring, the wave took a building the player was lining up. The cause may be the level and not the hook, and I haven't tested that. Three players per build per round is a first look, and the eight-move measure swings between groups: none of three passed on 26 November, and three of six passed on the same build two days later under a different brief. [Read the study](https://github.com/bangerzai/Playtest-Poltergeist/blob/main/evidence/tidewire-hook-marker-20261128/RESULT.md)
- **No phone and no second team.** Touch was emulated on a desktop, and nobody outside this project has used the tool on their own game.
- **The drop-in recorder has met one outside game and no outside team.** It recorded TideWire, a three.js game, from a script that injected it into the running page, and a ten-minute run of its own demo. All of that was headless Chrome: no Firefox, no Safari, no phone and no person playing. TideWire didn't report what covers what, so the tool can say its hook was inside the view and can't say whether a roof hid it. Screenshots imported without the recorder are still aligned by hand.
- **The Power reads two formats.** TideWire's touch journal, and captures from any game recorded with the drop-in recorder. For a video capture it can say which frame was on screen and can't yet show the picture.
- **Kiro's properties test models.** The seek is checked against a model of a video and the frame number against synthetic noise. Real video is covered only by the browser checks, in headless Chrome.
- **The replay command has only replayed the demo.** Six replays kept every mark within 13 ms and the player within 10 px, and one of the six drifted enough to be labelled drift. A game that doesn't behave the same way given the same inputs will not follow.

## What came from before the jam, and from outside Kiro

Everything in the Poltergeist repository was made during the jam. TideWire is an existing game with its own repository. It supplied the missed-hook report and the screenshots. Its missed-tap message and Kiro's ring were made there, the ring on a branch of its own.

Not all of it was Kiro. The Belfry, the Archive and the ghost interface were vibe coded in a second AI coding agent, and the final recolour and layout pass came from outside Kiro too. So did the last additions to the drop-in recorder: video recording for WebGL games, and the report of what a game drew. Kiro then checked and corrected that code. That agent, and later a third, also turned my direction into the prompts Kiro received, operated Kiro's apps, wrote the MCP server and Power that Kiro then used, ran the AI playtesters as separate sessions and assembled the film. Kiro wrote the spec, the first engine and room, the fidelity checks, the save hook, the sounds, TideWire's ring and, on the last day, the guided first run, the veil and the first drop-in recorder, and did the reviews described above. On the last morning it wrote the capture tools for its Power, the view across recordings, the replay command and the property checks on the recorder, with the fixes they led to. My part was direction and judgment: I rejected the first demo, asked for the pillar room and the sheet ghost, and sent back an interface I found noisy and a film I couldn't follow.

The cover illustration and the ghost portrait were generated for this entry. The film's narration and the ghost's spoken lines in the app are synthetic voices, designed and generated with ElevenLabs.

---

## How the project meets the technology requirement

This goes into Devpost's **Explain how your project meets the main technology requirement** box.

> Kiro built and guards the part of Playtest Poltergeist that has to be exact: a level edit may change what is visible, but never the recorded run.
>
> Kiro IDE wrote a requirements-first spec and, asked for one ambiguity, raised whether a half-hidden key is "visible". That fixed the tool's rule: report what the game drew, never what a player noticed. Kiro built the first engine and room from that spec, with one property test made required (any seek order shows the same frame, 100 generated sequences per run).
>
> When the Belfry, the Archive and the ghost interface were added, Kiro wrote a level-edit fidelity clause into the spec and 16 checks on the recordings. A save hook runs them. Its first save returned 41 of 43, Kiro fixed two timeouts, and the next passed 43. One steering file keeps claims about players tied to what was on screen.
>
> Kiro Crew reviewed the running build and four of its findings changed the interface.
>
> For another game, TideWire, an MCP server gives Kiro three read-only tools over touch recordings. A custom reviewer in the IDE found a missed hook and what the pilot pressed next. Packaged as a Power in TideWire's repository, Kiro CLI answered the same question there and scored six AI playtests: 0 of 3 on each build recovered within eight moves. Asked why, Kiro CLI read the six recordings, found that players lined up the helicopter and couldn't see the hook, and wrote a ring that shows where the hook will land, on its own TideWire branch. Twelve more AI players tried it. Missed taps before the first catch fell from 2 to 5 each to at most 1. The catch came no sooner, so I claim only the first. Kiro Web reviewed a held-back recording and opened a draft pull request. Its first pass misread two screenshots, which a check against the named files caught and Kiro corrected.
>
> After submitting, Kiro CLI wrote three more features spec first: a guided first run, a mist over what the player's screen did not show, and a drop-in recorder that lets any canvas game record itself and pairs two builds at the same moment (105 tests).
>
> What Kiro didn't do: most of what you see. The Belfry, the Archive and the ghost interface were vibe coded by two other coding agents, which also wrote the prompts from my direction and ran the AI playtesters. On the last night they also extended Kiro's recorder to record WebGL games as video and to say what a game reports drawing.
>
> On the last morning, in Kiro CLI's spec mode, Kiro wrote 27 property tests over that recorder code, which found and fixed three faults and went onto a second save hook; four MCP tools so its Power reads captures from any recorded game; and a view of one moment across many recordings, plus a command that replays a recording into another build.

## Gallery and thumbnail

| Slot | File | Caption |
| --- | --- | --- |
| 1 | [rewind-and-compare-20261204.gif](evidence/judge-film-20261128/rewind-and-compare-20261204.gif) | The ghost rewinds to takeoff. Lower the camera, and the landing appears. |
| 2 | [one-jump-two-cameras-20261204.jpg](evidence/judge-film-20261128/one-jump-two-cameras-20261204.jpg) | Same ghost, same takeoff. On the original camera the landing is below the screen. With the camera 100 px lower, its edge is visible. |
| 3 | [robin-repeated-screen-20261204.jpg](evidence/lantern-demo/decision-pass/robin-repeated-screen-20261204.jpg) | A pillar's shadow hides the moth sign. A second sign stays lit on the same step of the same walk. |
| 4 | [cedar-moved-20261204.jpg](evidence/lantern-demo/decision-pass/cedar-moved-20261204.jpg) | The obvious fix, tried on a second walk. Moving the sign takes away this player's only clear look. |
| 5 | [tidewire-tap-screen-20261204.jpg](evidence/lantern-demo/decision-pass/tidewire-tap-screen-20261204.jpg) | Another game, two screenshots of one tap. Before, a silent miss. After, "Move over the roof." |
| 6 | [kiro-ring-replay-20261204.jpg](evidence/judge-film-20261128/kiro-ring-replay-20261204.jpg) | One recorded run, replayed on Kiro's build. The house hid the hook. Kiro's ring shows where it is and how far to raise it. |
| Gallery | [kiro-spec.png](evidence/judge-film-20261128/kiro-spec.png) | Kiro IDE: the spec's level-edit fidelity rule, in Kiro's own spec view. |
| Gallery | [kiro-hook.png](evidence/judge-film-20261128/kiro-hook.png) | Kiro IDE: the Replay check on save hook, enabled, triggered by File Saved. |
| Gallery | [hook-receipts.jpg](evidence/judge-film-20261128/hook-receipts.jpg) | Kiro's save hook: 41 of 43 on the first save, 43 of 43 on the next. |
| Gallery | [kiro-reviewer-and-mcp.png](evidence/judge-film-20261128/kiro-reviewer-and-mcp.png) | Kiro IDE: the custom playtest-reviewer agent names the pilot's next input, Lower. Right: the playtest-review MCP server, connected. |
| Thumbnail | [decision-cover-20261204.jpg](evidence/lantern-demo/decision-pass/decision-cover-20261204.jpg) | A recorded playtest is a ghost. Follow it back. |

The six story pictures and the thumbnail were retaken on 4 December 2026 in the site's current colours. Slots 1, 2 and 6 and the thumbnail are frames of the film, so they show the 3 December layout; slots 3 to 5 are screenshots of the current build. The earlier pictures are still in the same folders.

## YouTube draft

**Title** — Playtest Poltergeist: what could the player see? | Kiroween 2026

**Description**

On a level map everything is visible. On the player's screen it isn't. Playtest Poltergeist replays a recorded playtest as a sheet ghost, stops at the moment the player chose, shows their screen, and lets you try one change on that same moment. This film follows a missed jump, a hidden sign and a hook nobody could see through three games. The levels were vibe coded. Kiro's spec, checks, save hook and reviews are what make the replay trustworthy. All playtesters shown are AI players.

Try it: https://bangerzai.github.io/Playtest-Poltergeist/?mode=judge
Source and Kiro files: https://github.com/bangerzai/Playtest-Poltergeist

Chapters:

- 0:00 A jump that looks easy on the map
- 0:18 Could the player see it?
- 0:43 Does the fix work for everyone?
- 1:11 Can I trust the ghost? How Kiro was used
- 1:45 Someone else's game, and Kiro's own fix
- 2:41 Three fixes, one question

## Notes

1. The film is public on YouTube. The same cut and its captions are in this repository.
2. The demo is this repository's build, served by GitHub Pages. Keep both available through the judging period.
3. TideWire's repository is private, so the TideWire links in [the Kiro review record](evidence/kiro-review-20261127/RESULT.md) do not open for visitors.
4. Kiro's reach marker is on the TideWire branch `kiro/hook-drop-marker`. Its two commits are in this repository as [a diff](evidence/tidewire-hook-marker-20261128/kiro/hook-drop-marker.diff), beside the [study](evidence/tidewire-hook-marker-20261128/RESULT.md).
5. The film's narration and the ghost's spoken lines in the app are synthetic voices, designed and generated with ElevenLabs.
