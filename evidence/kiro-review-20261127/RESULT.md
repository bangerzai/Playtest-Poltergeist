# From one missed hook to a design decision

Lark’s first missed hook gave us two questions. Did a pilot act on the new direction? Yes, Lark pressed Lower on the very next gesture. Did pilots then recover within eight gestures? None of the six did. The Kiro workflow below shows how a designer can check both answers against the original material. The six pilots were independent AI first-time touch playtests. Kit was a separate, earlier simulated pilot. [Original protocol and study](../tidewire-touch-study-20261126/RESULT.md)

| Kiro feature | What we did | What it gave the designer |
| --- | --- | --- |
| MCP | Connected the TideWire journal and saved screens to Kiro through three read-only tools. The returned bytes matched the saved JPEG for Lark’s missed hook. | A claim can be checked against the game screen and the input that followed it. [MCP check](mcp-check.json) |
| Custom agent | Asked `playtest-reviewer` in Kiro IDE to find the first miss, inspect the screen and cite the next control. We supplied the journal path and question. | The reviewer opened frames 011 and 012 and separated the pilot’s stated intention from its interpretation. [IDE question, calls and answer](ide-review.json) |
| Power | Installed the reader and review instructions in TideWire’s own workspace. From that checkout Kiro activated the Power, loaded the skill and opened the two local frames through its namespaced tools. | A designer reviewing the game could ask the question directly from its repository. [Power session](power-review.json) · [Installed package in TideWire](https://github.com/Bangerz/TideWire/tree/105275522f9e11ca5a76f1e373f4e898c13ccd82/tools/playtest-poltergeist) |
| CLI | Passed the six source journals, build assignments and an eight-gesture window to Kiro CLI 3.6.2 in one headless run. Compared every resulting gesture count with the original study. | The individual example held up. A faster recovery claim did not have support on the chosen measure. [CLI inputs, tool result and answer](batch-review.json) |
| Kiro Web | Gave a fresh cloud session Kit’s saved inputs and screens. It opened a one-file draft PR. Checking its initial visual description against the named images caught a mix-up. Kiro reopened the files individually and corrected the same PR. | The designer has a reviewable input, a limitation and a follow-up capture request in the game repository. [Verified Web review](web-review.json) · [TideWire draft PR](https://github.com/Bangerz/TideWire/pull/1) |

## What the original recording shows

At step 011, gesture 9, Lark tapped Hook. The game displayed “Missed · Lower the hook”. At step 012, gesture 10, Lark held Lower. The first later attachment was step 036, gesture 26, seventeen gestures after the miss. The recorded input and the two images support the claim that this pilot acted on the instruction. [Missed hook](../tidewire-touch-study-20261126/lark/011.jpg) · [Next input](../tidewire-touch-study-20261126/lark/012.jpg) · [First attachment](../tidewire-touch-study-20261126/lark/036.jpg)

| Build | Gesture count from first miss to first attachment | Attached within eight | Eventually attached |
| --- | --- | ---: | ---: |
| Original | Oak 16, Cove 19, Reed 14 | 0 of 3 | 3 of 3 |
| Revised | Wren 15, Lark 17, Fern 10 | 0 of 3 | 3 of 3 |

Waits count as zero gestures. All six runs had an eligible miss. The window starts at each pilot’s first eligible miss. These small groups support a first-use example and a reason to test recovery on physical phones. [Per-pilot study results](../tidewire-touch-study-20261126/results.json)

## What the held-back recording can tell us

Kit’s inputs and screenshots were held out of Power development and the six-run comparison. Kiro Web’s first pass described a purple building under the helicopter. Opening the two cited files exposed the incorrect pairing. At step 052 the journal records a 530 ms wait. At step 053 it records a 225 ms press at the Hook control. The barge remains visible in both screens. Step 053 ends the journal. It cannot tell us whether the pilot carried anything after releasing Hook. Repeat the sequence and capture the helicopter and cargo one second after release. [Step 052](kit/original-052.jpg) · [Step 053](kit/original-053.jpg) · [Kit’s source inputs](kit/inputs.json)

The corrected pull request is open as a draft against `codex/poltergeist-touch-hook`. Its only file is the review note. [Verified revision](https://github.com/Bangerz/TideWire/blob/1b611c654b8f154068fe249943ee5bccf6ad6ba2/evidence/gameplay/persona-playtests/canal-kit/WEB-REVIEW.md)

## Reproduce the local run

The Power installation instructions cover Node, the workspace directory and CLI launch. Each session receipt above includes its original prompt. In the TideWire checkout use `evidence/gameplay/poltergeist-touch/<pilot>/gestures.json`. In the jam checkout the same journals are under `evidence/tidewire-touch-study-20261126`. From the jam checkout, `node tools/playtest-poltergeist/test.mjs` exercises the MCP protocol after installing the package dependencies. [Power setup](../../tools/playtest-poltergeist/README.md) · [Reviewer configuration](../../.kiro/agents/playtest-reviewer.json)
