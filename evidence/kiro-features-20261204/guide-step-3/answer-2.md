Kiro CLI, default mode, model claude-opus-5.5, run 2 (resumed), 6 minutes, 8.88 credits, status success.

Now the unit tests for the scroll decision.
Also update the header comment and the spec, then run the full verification.
I fixed the review's issue: at phone width, step 4's ring round Recording is now on screen. One part of your request couldn't be done because `.kiro/specs/guide-step-3/tasks.md` does not exist, so there were no tasks to check off. The only guide task list is `.kiro/specs/ghost-guide/tasks.md`, and all 9 of its tasks were already checked. I didn't create a new task file. All the checks pass, and nothing is committed.

**Changes in this round**

- **`src/ui/ghostGuide.ts`**: when a step first shows, the page now scrolls up if any ringed control is above the top of the screen. It moves just far enough to put the highest one 12 px below the top. At phone width, the existing downward scroll then runs as before. If the controls and the comparison pictures can't all fit above the card, the pictures still decide. This works at both widths. A new function, `stepScroll`, makes the decision. Later scroll and resize events never scroll up, so the guide doesn't fight a person who is scrolling.
  - While making this change I fixed a small bug: the screen's frame callback was passing its timestamp into the layout function as an argument. Now it passes nothing.
- **`tests/replay/ghost-guide.test.ts`**: 2 new tests.
  - One tests the scroll decision with the review's measured numbers. With Recording at −35, it scrolls by −47. It also covers a target already on screen, the wide layout, and the case where the pictures decide.
  - The other checks the guide scrolls up only when step 4 first shows, and not on a later scroll event.
- **`tests/browser/guide-step-3.mjs`**: new step 4 checks.
  - At both widths, the ring round Recording is inside the screen.
  - At 375 px, that ring and the comparison pictures are both above the card.
- **Spec**: `requirements.md` has a new rule 2.6 with a note on the problem the review measured. `design.md` describes `stepScroll`.
- I left `public/voice/guide-3.mp3` and `guide-3-open.mp3` alone, as the review asked.

**Verification**

1. `npx tsc --noEmit`: no errors.
2. `npm test`: 75 of 75 test files, 846 tests passed. That is 834 before the work, 10 added in the first round and 2 in this one, so none were lost.
3. `npm run build`: built in 162 ms.
4. Browser check, served with `vite preview --port 4193 --strictPort --host 127.0.0.1`: 28 of 28 checks passed, 13 at 1280 px and 15 at 375 px. I then turned off only the new scroll-up and ran it again. It failed 1 of 28: at 375 px, the Recording ring was at −39 to 13, matching the review's measurement. I put the code back and rebuilt. I stopped the server by its process id each time, and it's no longer running.

**Brief issues still standing from the first round**

- Run on its own, the brief's server command listened only on `localhost`, so `127.0.0.1:4193` refused connections. Adding `--host 127.0.0.1` fixed it.
- The Lower camera button is on the page at every width; only CSS hides it on wide screens. So the "no line names a missing button" test also reads `replayDesk.css` to see what is hidden at desktop width.

**Not verified**

- I checked only 1280×800 and 375×812. The reviewer's own check also covered 1920 px; mine didn't.
- No test plays the new voice clips themselves.
