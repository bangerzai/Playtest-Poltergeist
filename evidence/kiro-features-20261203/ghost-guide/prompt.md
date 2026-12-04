# Brief for Kiro: the ghost-guided first run

Playtest Poltergeist replays a recorded playtest as a sheet ghost so a level designer can see what the player saw. A hackathon judge said: "I want an interface with a little mischief in it, like a ghost that guides me. If I smile and still know what to tap next, you've won me over." Build that: on a first visit, the ghost walks the visitor through the tool in four short steps.

## Ground rules

- This checkout is the branch `ghost-guide` (Vite + TypeScript, Vitest with jsdom, Node 24). Four other changes are being made at the same time on other branches (a mist over the map, a recorder for other games, a recolour, a layout pass). Each must merge on its own, so keep to the files this brief names and change as few existing lines as you can.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `README.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, the existing spec in `.kiro/specs/playtest-poltergeist`, or anything under `evidence/`.
- Follow `.kiro/steering/replay-evidence.md`.
- Work spec first. Before any code, write `.kiro/specs/ghost-guide/requirements.md` (user story and EARS-style acceptance criteria), `design.md` and `tasks.md` (a checkbox list). Then do the tasks in order and tick each one off in `tasks.md` as you finish it.
- Existing tests must keep passing unchanged. Add Vitest tests for the new logic under `tests/replay/`.

## What to build

1. **Where.** The Belfry judge entry: the screen `src/belfry/app.ts` builds for `?mode=judge` (and `?mode=judge&replay=belfry`), which opens rewound to the takeoff. Not while a playtest is being recorded, and not on the other screens.
2. **The guide.** A small, non-modal card with the ghost's portrait (`public/art/sheet-ghost-portrait.webp`), one step of text at a time, and Back, Next and Skip buttons. It sits where it does not cover the control it is pointing at, and it marks that control with a visible ring. On a phone-width screen it docks to the bottom edge. The page stays fully usable while the card is open.
3. **Four steps.** Draft lines are below. Check each against the labels actually on the screen and change the wording if a control is named differently; report the final lines.
   - `guide-1`: "I'm the ghost of this playtest. Press Play, or drag me along the timeline, and I'll walk the route again." Points at Play and the timeline. Moves on when the visitor plays or scrubs, or presses Next.
   - `guide-2`: "Stop at Takeoff. On the right is the player's screen at that moment. The landing isn't on it." Points at the Takeoff marker and the player's view. Moves on when Takeoff is pressed, or Next.
   - `guide-3`: "Press Compare cameras, then Lower camera. Same ghost, same moment, one change." Points at Compare cameras. Moves on when it is pressed, or Next.
   - `guide-4`: "That's the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run." Points at the Recording menu. Next becomes Done.
4. **Remembering.** Skipping or finishing stores a flag in `localStorage` (key `poltergeist.guide.seen`) and the guide does not open by itself again. A small "Guide me" button near the top of the screen opens it again at step 1 at any time. Reading or writing storage can throw; treat that as not seen.
5. **Switches.** `?guide=1` always opens it; `?guide=0` never opens it by itself. When `navigator.webdriver` is true it does not open by itself unless `?guide=1` is present, so automated screenshots and the browser tests are unchanged.
6. **Voice.** Each step has a spoken clip at `import.meta.env.BASE_URL + 'voice/' + id + '.mp3'` (another session is recording `guide-1.mp3` to `guide-4.mp3` from your final lines; the guide must work when a clip is missing). Put the lines in `src/ui/ghostGuideLines.ts` as `{ id, text, spoken }`, where `spoken` is the text as it should be read aloud. Play a step's clip when the step appears, stop it when the step changes or the guide closes, and stay silent when the app is muted (same key as `src/ui/ghostVoice.ts` uses). Browsers refuse audio before the first tap, so if step 1's clip is refused, play it on the visitor's first pointer or key press while step 1 is still showing. You may export a small helper from `src/ui/ghostVoice.ts` for this; do not change what that module already does.
7. **Accessibility.** The card is a labelled region whose step text is announced politely; Escape closes it; focus is never trapped or stolen from the control the visitor is using; the ring is decorative. Honour `prefers-reduced-motion`. Buttons are at least 44 px tall.
8. **Tone.** The ghost is first person, dry and warm. Plain words, sentence case, no exclamation marks, no emoji.

## Files

- New: `src/ui/ghostGuide.ts`, `src/ui/ghostGuideLines.ts`, `src/ui/ghostGuide.css` (import the stylesheet from `ghostGuide.ts`), tests under `tests/replay/`, and the three spec files.
- Existing, smallest possible edits: `src/belfry/app.ts` (start the guide once the judge screen is built; add `data-guide="..."` attributes where a target has no stable hook) and, if needed, `src/ui/ghostVoice.ts` (one exported helper). Use the colour variables already defined in `src/styles/app.css` and `src/styles/replayDesk.css` rather than new colours, because a recolour is happening on another branch.

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then `npm run build`. Fix what fails.

## Final answer

Plain text, concise: what you built, the four final lines (text and spoken), files added, files changed with the reason for each change to an existing file, test counts, and anything not done or not verified.
