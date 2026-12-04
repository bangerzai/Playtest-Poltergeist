# A way back to the start, from every screen

## What a person hit

The person who owns this project used the live demo and wrote:

> I could not find a way to navigate back to the home/start after comparing cameras and ending up on these urls
>
> `?mode=judge&replay=belfry`
>
> `?mode=judge&case=foyer`

The entry is judged today. A judge who gets lost the same way must be able to get back in one obvious click.

## What is true now (checked on the live site and in the code)

- The start is `?mode=judge`. `caseFor` in `src/belfry/route.ts` sends it to the Belfry case, and `startBelfry` in `src/belfry/app.ts` opens the scripted replay at takeoff.
- `?mode=judge&replay=belfry` opens that same screen. Nothing on the screen says it is the start.
- The name at the top, `<h1>` in `index.html`, is plain text. `mountReplayMasthead` in `src/ui/replayDesk.ts` moves it into the header on the replay screens. No screen has a link to the start.
- `?mode=judge&case=foyer` is the first room's old entrance (`src/ui/judge.ts`, wired up in `src/main.ts`). It is reached from the Belfry entrance's link "Earlier case: the foyer key (archive)". It offers three buttons and no way out except the browser's back button. The screens behind those buttons (the room, the viewer, the open-recording panel) lead back to that entrance and no further.
- The two pages of the demo game, `public/recorder-demo/index.html` and `public/recorder-demo/webgl.html`, link to the capture screen only.

## What to build

1. **One link to the start on every screen of the app.** Put it in one small module (suggested: `src/ui/home.ts`) and call it once from `start()` in `src/main.ts`, before any screen is built, so no screen can be without it.
   - The start is `?mode=judge`, written as a relative link like the others in the app, so it works under any base path.
   - The name "Playtest Poltergeist" becomes a link to the start. It must still be the page's `<h1>`, look as it does now, and keep the ghost mark.
   - Beside the name there is also a visible text link that reads **Home**. A wordmark alone is not obvious enough: this is the control the person looked for and did not find.
   - Leave both out in playtest mode (`isPlaytestMode`) and in reviewer mode without judge mode: those pages are for a person testing the room, who has nowhere else to go.
2. **In the replay header** (`.replay-masthead`, used by the Belfry, Archive, screenshot and capture screens) Home sits directly after the name, on the left. "Guide me" and the record button stay on the right as they are now.
3. **Say when the person is already at the start.** While the screen showing is the scripted Belfry replay, Home carries `aria-current="page"` and looks different from a link that goes somewhere (still readable, still focusable). The Belfry case swaps screens inside one page (entrance, playing, a person's own run): on those, and on every other screen, Home is an ordinary link. Following it from the start screen itself reloads the start, which puts the replay back at takeoff with the comparison closed.
4. **On the foyer entrance card** (`buildJudgeEntrance`) add one plain line that says this is the earlier foyer case and links **Back to the start**. This is in addition to Home at the top: it is where the person's eye was when they got stuck.
5. **On the two demo game pages** add one link back to Playtest Poltergeist (`../?mode=judge`). Change nothing else on them, and do not touch `poltergeist-recorder.js`: a test requires the two copies of it to stay byte-identical.

## What must not change

- What any existing URL opens, and every existing control, label and id.
- The steering rules in `.kiro/steering/`.
- The layout of the replay screens apart from the new link. In particular the ghost guide's cards and rings must still point at the same controls.

## Layout that must hold

At 1280 px wide and at 375 px wide, on each of these, the name, Home and every control already in the header are fully visible, none overlaps another, the page does not scroll sideways, and Home is at least 44 px tall to tap at 375 px:

- `?mode=judge`
- `?mode=judge&replay=belfry` (then again after pressing **Compare cameras**)
- `?mode=judge&case=belfry`
- `?mode=judge&replay=study`
- `?mode=judge&replay=tidewire`
- `?mode=judge&replay=capture`
- `?mode=judge&case=foyer`

The header already wraps at phone width when "Guide me" is present (`src/ui/ghostGuide.css`); make sure it also holds on the screens that have no "Guide me".

## Checks to write

- Unit tests (Vitest, jsdom, beside the others in `tests/replay/`): the link and its address on each kind of screen; absent in playtest mode and in reviewer mode without judge mode; `aria-current` present only on the scripted Belfry replay and cleared when the Belfry case swaps to another screen; the foyer card's line; the demo pages' link.
- One browser check, `tests/browser/home-link.mjs`, written like `tests/browser/capture-set.mjs` (puppeteer-core, against `POLTERGEIST_URL`). For each address in the list above, at both widths: Home is inside the viewport, the element at its centre point is Home itself (nothing covers it), the page has no sideways scroll, and clicking it lands on `?mode=judge` with the scripted Belfry replay showing. Also: from `?mode=judge&case=foyer`, the card's **Back to the start** does the same. Print one line per check and a final count, and exit non-zero on any failure.

## Verification, in this order

1. `npx tsc --noEmit`
2. `npm test` (the whole suite; 799 tests passed before this change, and none may be lost)
3. `npm run build`
4. Serve the build with `npx vite preview --port 4191 --strictPort` and run the browser check against `http://127.0.0.1:4191/`. Other work on this machine uses other ports: stop only the server you started, by its own process id, and do not stop any process by name.
5. If any browser check already in `tests/browser/` measures the header or the ghost guide's position, run it too against the same server and say which you ran and what it printed.

## Final answer

Say what you changed file by file, what each check printed (numbers, not adjectives), anything in this brief you judged wrong and why, and anything you could not verify. Do not commit: leave the changes in the working tree.
