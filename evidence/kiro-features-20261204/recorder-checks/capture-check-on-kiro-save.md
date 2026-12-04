# The capture hook, fired by a save Kiro made

Kiro's answers in this folder say the new hook, **Capture check on save**, had only been run from the command line. This is the first time it fired from a save.

On 4 December 2026 at 8:58 am Pacific, in a checkout of the combined branch, Kiro CLI 3.8.2 was asked this and nothing else:

> In src/capture/timeline.ts, append one blank line to the end of the file and save it. Then remove that blank line again and save, so the file ends exactly as it began. Change nothing else and run no commands yourself. Then tell me plainly whether any hook ran when you saved, which one, and what it reported.

## What happened

- Kiro read the file and made two edits with its Replace in File tool.
- The hook's own output file, `.kiro/hooks/capture-check.last.txt`, was last written at 08:42:51 before the run and at 08:58:08 after it. Its content from that run is [capture-check-on-kiro-save.txt](capture-check-on-kiro-save.txt): started 16:58:02 UTC, finished 16:58:08, 27 test files, 329 tests passed, exit status 0.
- `src/capture/timeline.ts` ended with the same content it began with.

So the hook ran on a save under `src/capture/`, made by Kiro and not by a person, and it took 5.8 seconds.

## What Kiro said

> I appended a blank line to `src/capture/timeline.ts` and then removed it. Both saves went through.
>
> No hook ran on either save. No HOOK_INSTRUCTION output came back after either edit, so I have no hook name or report to give you. I didn't open `.kiro/hooks`. A hook could exist there and have produced nothing I could see.

Kiro could not see the hook: it is a command hook, and its result goes to the output file, not back into the conversation. The file is the evidence that it ran.

## What this does not show

A save in the Kiro IDE, by a person or by Kiro there, has still not been tried. The output file is rewritten on every run, so it holds the last run only, and this cannot say whether the hook ran once or twice for the two saves.