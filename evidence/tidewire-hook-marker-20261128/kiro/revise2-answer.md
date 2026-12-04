I removed the amber line and diamond that read as "targeted". A roof that is near but not in reach now shows a pale hollow diamond, a small arrow, and the words "Not yet". `npm run build` succeeded, and nothing is committed. I have not seen any of it drawn in the game.

**Why the old marker misled.** In rill 006 a solid amber line ran from the ring to a diamond on the roof. That looks like a tether, and the diamond used the same yellow as the game's own target pin. The notes confirm it: Pike "while the roof is marked", Rill "a yellow line now connects the ring to a diamond", Sedge "a yellow line still connects my hook to the orange roof".

**What changed**
- **`src/style.css`:** the roof's grab-point marker is now a pale, dashed, hollow diamond at 60% opacity. The line is now a small pale arrow instead of a stretched line.
- **`src/main.js`:**
  - The arrow sits on the edge of the ring and points toward the roof. It still hides when the roof is within about 22 px of the ring.
  - The label now says "Not yet" whenever a roof is within 10 m in plan and the tap would still miss.
  - When the hook's height is also off, the label becomes "Not yet · ▲▲ Raise hook" or "Not yet · ▼ Lower hook". The one-to-three-arrow height sizing is unchanged.
  - The label strings are preallocated, so there is no new per-frame allocation.
- **`game/`:** rebuilt, not hand-edited.
- **Not touched:** the ring, the green in-reach state, `#touch-hook-feedback`, the Hook button, reach distances, physics, the level, timing and `state()`.

**What the player sees while a roof is near but not in reach**
- The amber ring stays, dashed when the hook is far from the roof in plan and solid when it's within 2.5 m.
- A pale dashed diamond marks the roof's grab point and looks empty and unreached.
- A pale arrow beside the ring points toward that diamond. Nothing joins the two.
- The label reads "Not yet", or "Not yet · ▲▲ Raise hook" (or "▼ Lower hook") when height is off.
- Nothing green appears. Once the hook is in reach, the diamond, arrow and "Not yet" disappear and the ring turns green with "In reach".

**What I could not verify**
- None of this has been drawn in the game. Whether the hollow diamond reads as "not yet" to a first-time player is untested.
- The arrow's orientation and distance from the ring are unchecked, as is the pale colour against bright roofs and foam.
- I did not check that the longer label fits beside the ring and the touch controls on a small screen.
- The first-tap behaviour is not confirmed, and nothing in this change fixes it directly. Sedge's frame 010 showed no diamond at all because the wave covered the roof. In that case "Not yet" is the only "not yet" cue.
