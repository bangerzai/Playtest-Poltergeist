# The guide's third step: what was checked afterwards

Kiro CLI wrote this change from `prompt.md` (default mode, 11 minutes, 20.12 credits; `answer-1.md`), then fixed what `review-1.md` found (6 minutes, 8.88 credits; `answer-2.md`). This note is the separate check made on its result before it was merged, on 4 December 2026.

## Why it was needed

The project's owner followed the guide on a wide screen and asked: "where is 'lower camera' which I am instructed to press?" Step 3 read "Press Compare cameras, then Lower camera." On a wide screen "Lower camera" is the caption of a picture. It is a button only at 720 px and under, and is already selected there. That line came from the brief the guide was first written from, which was written from the phone layout. Kiro had followed it.

## What was run

- `npx tsc --noEmit`: exit 0. `npm test`: 75 files, 846 tests, all passed (834 before). `npm run build`: built.
- Kiro's browser check, `tests/browser/guide-step-3.mjs`: 28 of 28.
- A second browser check written without reading Kiro's: 54 of 54, in headless Chrome at 1280, 1920 and 375 px wide. On a first visit it walks the four steps and checks that every control a line says to press is a button on screen; that step 3 reads "Press Compare cameras. Same ghost, same moment, one change." with the ring on that button; that pressing it moves to step 4 with the card clear of the two pictures; that going back with the comparison open shows "The comparison is open…", rings the two pictures, covers neither and asks for the short clip; and that closing the comparison stays on step 3. It then takes the owner's path: open the comparison during step 1, press Next twice.
- The pictures from that check were looked at by eye at 1280, 1920 and 375 px.

## What the first check found, and its fix

At phone width step 4 pointed at Recording while it was off the top of the screen (ring at −39 to 13). The live site did the same before this change. After the review the ring is at 8 to 60 and the two pictures are at 340 to 489, above the card at 645.

## The voice clips

`public/voice/guide-3.mp3` and `guide-3-open.mp3` were cut from the existing recording of step 3 with ffmpeg, at its own pauses, so the voice is the same one: the first keeps "Press Compare cameras" and "Same ghost, same moment, one change", the second only the last three phrases. Windows' local speech recogniser, given the line's phrases to choose from, named each remaining piece ("Press Compare cameras" at 0.5 confidence, the others at 0.7 to 0.9) and matched none of them to "then" or "Lower camera", which it had found in the original at 0.9 and 0.8. Nobody has listened to either clip.

## Not checked

- Any browser but Chrome, a real phone, a screen reader.
- The clips by ear.
