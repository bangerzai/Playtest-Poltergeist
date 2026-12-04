Kiro CLI, model auto, run 1 (first), 6 minutes, 6.22 credits, status success.

The ghost guide is built and all three checks pass: `npx tsc --noEmit` is clean, `npx vitest --run` passes 373 of 373 tests, and `npm run build` succeeds. I never opened the guide in a real browser. Layout, ring placement, the phone dock and actual audio are untested beyond jsdom.

**What it does**
- A small non-modal card shows the ghost portrait, one step of text, and Back, Next and Skip.
- It starts only on the Belfry judge replay, after the screen is built. That means `?mode=judge` and `?mode=judge&replay=belfry`, and not playtest mode.
- Each step rings its target and moves the card to a spot that doesn't cover it. The `data-guide` attributes weren't needed, because the controls already have stable ids.
- At 720 px or narrower the card docks to the bottom edge and scrolls the page if a target would sit under it.
- Steps advance on the visitor's own action (Play or scrub, then Takeoff, then Compare cameras), or on Next. Step 4's Next reads Done.
- Skip, Done and Escape set `poltergeist.guide.seen`. A "Guide me" button in the masthead reopens it at step 1.
- `?guide=1` always opens it and `?guide=0` never does. Under `navigator.webdriver` it stays closed unless `?guide=1` is present, and the "Guide me" button is not added either.
- Voice plays `BASE_URL + 'voice/' + id + '.mp3'` when a step appears and stops on step change or close. It is silent when muted.
  - If step 1's clip is refused, it plays on the first press or key outside the card while step 1 is showing.
  - A missing clip just leaves text only.

**Final lines.** The `text` and `spoken` fields are identical for all four.
1. I’m the ghost of this playtest. Press Play, or drag me along the timeline, and I’ll walk the route again.
2. Stop at Takeoff. Look at the player’s view at that moment. The landing isn’t in it.
3. Press Compare cameras, then Lower camera. Same ghost, same moment, one change.
4. That’s the trick. Choose another haunting under Recording, or press Record a playtest and haunt your own run.

I changed line 2 from the draft. The screen labels the panel "Player’s view", and the layout branch may move it, so I dropped "On the right". The other three drafts matched the on-screen labels. The lines use curly apostrophes, so the clip recorder should read them as such.

**Files added**
- `src/ui/ghostGuide.ts`
- `src/ui/ghostGuideLines.ts`
- `src/ui/ghostGuide.css`
- `tests/replay/ghost-guide.test.ts`
- `.kiro/specs/ghost-guide/requirements.md`
- `.kiro/specs/ghost-guide/design.md`
- `.kiro/specs/ghost-guide/tasks.md`, with every task ticked

**Files changed**
- `src/belfry/app.ts`: two import lines, plus one line that starts the guide after the direct judge replay is built.
- `src/ui/ghostVoice.ts`: one appended line, `export const isGhostVoiceMuted = muted;`, so the guide reads the same mute state. Nothing existing changed.

**Tests.** There are 41 new tests in one file, and the full suite is 42 files and 373 tests, all passing. They cover the lines and tone, storage failure, the URL switches, card placement, the voice, and the card's DOM flow in jsdom. Existing tests are unchanged.

**Not done or not verified**
- The clips `public/voice/guide-1.mp3` to `guide-4.mp3` don't exist yet. Another session is recording them, and until then the guide runs with text only.
- I didn't test on a real phone-width screen or in a real browser with `navigator.webdriver` set.
