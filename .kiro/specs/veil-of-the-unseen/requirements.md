# Requirements: the veil of the unseen

## Introduction

On the Belfry judge screen the designer's map ("Ghost trail") shows the whole room. The player's screen showed only the recorded view. The veil covers everything on the map that the player's screen did not show at the selected tick, so the designer sees the gap directly. The veil states what the game drew on screen. It makes no claim about what the player noticed or intended.

## User story

As a level designer reviewing a Belfry playtest, I want the part of the map outside the recorded view to lie under a mist that moves as I scrub, so that I can see at a glance what the player's screen did and did not show at that moment.

## Acceptance criteria

1. WHEN the Belfry replay is shown and the veil is on, THE map SHALL be covered by a mist everywhere outside the recorded view at the selected tick.
2. THE area inside the recorded view SHALL be left untouched by the mist.
3. WHILE the mist covers the map, THE trail, the ledges and the Landing marker SHALL remain faintly readable through it.
4. THE mist SHALL have a soft edge around the recorded view, uneven density, and a slow drift.
5. WHEN the ghost plays, is scrubbed, stepped or sought to another tick, THE clear area SHALL move to the recorded camera of that tick.
6. WHEN Compare cameras is on, THE veil SHALL also clear the area the proposed camera would reveal, with a lighter mist than the rest and its own outline, so it can be told apart from the original view.
7. THE veil SHALL be drawn in its own overlay layer above the map canvas. It SHALL NOT draw into the map canvas, so recorded draw output and the saved comparison image are unchanged.
8. THE overlay SHALL NOT receive pointer events, so the lantern lens and pointer interaction with the map work as before.
9. THE map SHALL have a caption under it that says in plain words what is veiled, for example "Mist covers what the player's screen did not show at this moment." The caption SHALL NOT describe attention, noticing or intent.
10. THE screen SHALL have a button labelled "Veil the unseen" near the map's heading, with `aria-pressed` reflecting its state.
11. THE veil SHALL be off by default. (Changed on review, 3 December 2026: the owner asked for the mist to be something the designer turns on.)
12. WHEN the button is pressed, THE choice SHALL be saved in `localStorage` under `poltergeist.veil`.
13. IF reading or writing `localStorage` throws, THEN THE veil SHALL be treated as off and the screen SHALL keep working.
14. WHEN the URL has `?veil=0`, THE veil SHALL start off. WHEN it has `?veil=1`, THE veil SHALL start on. The URL parameter SHALL win over the stored choice.
15. WHILE `prefers-reduced-motion: reduce` matches, OR the tab is hidden, THE drift SHALL be paused. THE veil SHALL still be drawn at the selected tick.
16. WHEN the veil is toggled, THE page layout SHALL NOT shift.
17. THE toggle SHALL be operable from the keyboard and show a visible focus ring.
18. THE overlay SHALL be hidden from assistive technology. THE caption SHALL carry the meaning.
19. THE change SHALL leave existing tests unchanged and passing, and SHALL use the existing colour variables from `src/styles/app.css` and `src/styles/replayDesk.css` where possible.
