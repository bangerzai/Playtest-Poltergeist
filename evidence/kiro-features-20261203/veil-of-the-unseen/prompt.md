# Brief for Kiro: the veil of the unseen

Playtest Poltergeist replays a recorded playtest as a sheet ghost so a level designer can see what the player saw. Its whole point is one sentence: on the designer's map everything is visible, on the player's screen it isn't. Make the map show that directly. On the Belfry's map, everything the player's screen did not show at the selected moment lies under a mist, and the mist moves as the designer scrubs.

## Ground rules

- This checkout is the branch `veil-of-the-unseen` (Vite + TypeScript, Vitest with jsdom, Node 24). Four other changes are being made at the same time on other branches (a guided first run, a recorder for other games, a recolour, a layout pass). Each must merge on its own, so keep to the files this brief names and change as few existing lines as you can.
- Do not commit, push, switch branch, stash or touch git config. Do not install or upgrade dependencies. Do not edit `HANDOFF.md`, `SUBMISSION.md`, `README.md`, `LICENSE`, `package.json`, `package-lock.json`, `.kiro/hooks`, `.kiro/steering`, the existing spec in `.kiro/specs/playtest-poltergeist`, or anything under `evidence/`.
- Follow `.kiro/steering/replay-evidence.md`: the veil shows what the game drew on the player's screen. It makes no claim about what the player noticed.
- Work spec first. Before any code, write `.kiro/specs/veil-of-the-unseen/requirements.md` (user story and EARS-style acceptance criteria), `design.md` and `tasks.md` (a checkbox list). Then do the tasks in order and tick each one off in `tasks.md` as you finish it.
- Existing tests must keep passing unchanged, including the ones that compare recorded draw output. Add Vitest tests for the new logic under `tests/replay/`.

## What to build

1. **Where.** The Belfry judge screen built by `src/belfry/app.ts`: the designer's map on the left, headed "Ghost trail", which already outlines the player's screen with a box labelled "Recorded view".
2. **The veil.** Everything on that map outside the recorded view at the selected tick is covered by a soft mist. Inside the box the map is untouched. The map under the mist stays faintly readable (the trail, the ledges and the Landing marker can still be made out), because the designer needs to see what was hidden, only dimmed. Aim for a mist that reads as fog in a belfry at night, not as a grey rectangle: soft edge around the recorded view, slight unevenness, and a slow drift.
3. **It follows the moment.** As the ghost plays or is scrubbed, the clear area moves with the recorded camera at that tick.
4. **The proposed camera.** When the designer presses Compare cameras and tries the lower camera, show the difference: the area the proposed camera would reveal is cleared too, and it is told apart from the original view (for example a lighter mist and its own outline). A short caption under the map says in plain words what is veiled, for example "Mist covers what the player's screen did not show at this moment."
5. **A switch.** A toggle button labelled "Veil the unseen" near the map's heading, with `aria-pressed`. It is on by default. The choice is remembered in `localStorage` (key `poltergeist.veil`); storage can throw, treat that as on. `?veil=0` starts with it off and `?veil=1` with it on, whatever is stored.
6. **Do not disturb what exists.** Prefer a separate overlay layer positioned over the map (its own canvas or element) to drawing into the map's own canvas, so the recorded draw output and the tests that compare it do not change. The saved comparison image, the lantern lens and pointer interaction with the map must work as before: the overlay must not take pointer events.
7. **Motion and performance.** The drift pauses under `prefers-reduced-motion` and when the tab is hidden. No layout shift when the veil is toggled.
8. **Accessibility.** The toggle is keyboard operable with a visible focus ring. The veil is decorative for assistive technology; the caption carries the meaning.

## Files

- New: `src/belfry/veil.ts`, `src/belfry/veil.css` (import the stylesheet from `veil.ts`), tests under `tests/replay/`, and the three spec files.
- Existing, smallest possible edits: `src/belfry/app.ts` (create the veil and keep it in step with the selected tick and the proposed camera) and, only if you need a value it does not expose, `src/belfry/render.ts` (export it; do not change what is drawn). Use the colour variables already defined in `src/styles/app.css` and `src/styles/replayDesk.css` where you can, because a recolour is happening on another branch.

## Verification

Run `npx tsc --noEmit`, then `npx vitest --run` (about two minutes), then `npm run build`. Fix what fails. If you can, also look at it: `npx vite preview --port 4311` in the background, then `node C:/Dev/Kiro/Production/pp-worktrees/shots.mjs http://127.0.0.1:4311 C:/Dev/Kiro/Production/pp-worktrees/review/veil-kiro "belfry=?mode=judge"` writes screenshots you can open. Stop the preview afterwards.

## Final answer

Plain text, concise: what you built and how the veil is layered, files added, files changed with the reason for each change to an existing file, test counts, and anything not done or not verified.
