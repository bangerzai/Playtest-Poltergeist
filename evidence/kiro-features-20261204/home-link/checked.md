# The way back to the start: what was checked afterwards

Kiro CLI wrote this change from `prompt.md` in one run (default mode, 16 minutes, 27.94 credits). Its own account is `answer-1.md`. This note is the separate check made on its result before it was merged, on 4 December 2026.

## Why it was needed

The project's owner got lost in the live demo and wrote: "I could not find a way to navigate back to the home/start after comparing cameras and ending up on these urls", naming `?mode=judge&replay=belfry` and `?mode=judge&case=foyer`. On the live site at that time the foyer screen offered three buttons and nothing else, and no screen had a link to the start. `?mode=judge&replay=belfry` was the start, and nothing said so.

## What was run

- `npx tsc --noEmit`: exit 0.
- `npm test`: 75 files, 834 tests, all passed (799 before, plus Kiro's 35).
- `npm run build`: built.
- Kiro's browser check, `tests/browser/home-link.mjs`, against the built preview: 92 of 92.
- A second browser check written without reading Kiro's, which finds the links by the words a person reads and not by ids: 196 of 196, in headless Chrome at 1280 and 375 px wide. It opened ten addresses at each width as a first visit and, on each, checked that a link reading **Home** is on screen with nothing over it, that nothing in the header overlaps, that the page does not scroll sideways, and that following Home lands on `?mode=judge` with the scripted replay showing. It then followed the owner's own path (Compare cameras, then the Belfry entrance, then the play screen), the three screens behind the foyer's buttons, the foyer card's **Back to the start**, and the two demo game pages.
- The pictures from that check were looked at by eye at both widths, with the guide's first card open and closed.

## What it found

- Home is marked as the current page on the scripted Belfry replay and on no other screen.
- At 375 px the header takes two rows: the name and Home, then "Guide me" and the record button. Before, it took one row without "Guide me" and two with it.
- `?mode=playtest` and `?mode=reviewer` have no link away from the room, as intended.

## Not checked

- Any browser but Chrome, a real phone, a screen reader.
- A person other than the owner trying to get lost.
