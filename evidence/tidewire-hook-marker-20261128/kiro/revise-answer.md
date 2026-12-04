The fix is a small label change, and nothing in this round was run. The build succeeded, but I did not replay the label in the game and I have not tested whether it shortens recovery.

I read all six journals. I opened pike 7, 17, 24 and 25, rill 22, sedge 19, and tarn 9 and 11. A screenshot appears to show the state after that step's input. Pike 25's frame shows "In reach" while the step 25 note still says "Raise hook", and pike 7's frame shows the miss message the step 8 note reacts to.

**1. What the pilots were looking at when they first missed (all three got "Move the hook over the roof")**
- **Pike, step 7:** "The line still points from the ring to the orange roof as it passes. I will tap Hook while the roof is marked." In the frame, the ring is well short of the diamond.
- **Rill, step 6:** "A yellow line now connects the ring to a diamond on the orange roof. I will tap Hook to see if that means the building is in reach."
- **Sedge, step 10:** "A yellow line still connects my hook to the orange roof as the wave comes up behind it. I will tap Hook to try to grab it."

All three read the diamond and line as "this roof is targeted" rather than "not yet in reach".

**2. Roofs the ring reached but the pilot did not hook**
- **Pike, orange roof:**
  - Step 11: "helicopter is lined up… red hook is high." He held Lower 650 ms.
  - Step 13: "The wave broke up the orange building."
- **Pike, green roof:**
  - Step 17: "The ring is at the corner… a prompt says Lower hook." He held Lower 450 ms.
  - Step 18: "The wave reached the green roof before I could hook it."
- **Rill, orange roof:**
  - Step 12: "The ring now says Lower hook." He held Lower 800 ms.
  - Step 13: "The wave covered the orange roof."
- **Rill, flat roof:**
  - Step 22: "The ring is on the roof and the prompt says Raise hook." He held Rise 350 ms.
  - Step 23: Rise 230 ms, "cable end looks close to roof height."
  - Step 24: "The flat roof has passed behind my ring."
- **Sedge, green roof:**
  - Steps 18–19: Rise 460 ms, then 350 ms, "hook has reached the roofline on screen and the prompt still says Raise hook."
  - Step 20: "The narrow roof has slipped behind me."
- **Sedge, flat roof:**
  - Step 24: "ring is on the roof… Lower hook." He held Lower 380 ms.
  - Step 25: "already passed the ring."

Every time, the ring reached the roof at the wrong height, the pilot corrected with a short press, and the wave or the roof's passing ended it first.

**3. Tarn's three-gesture recovery**
- Tarn flew back for 1200 ms and then 1250 ms (steps 7–8) to stay over the orange roof.
- His first miss at step 9 said "Lower the hook". He held Lower 800 ms (step 10), tapped again (step 11, a second miss), and attached at step 12 when "the hook… changed from red to green."
- Tarn's hook was already over the roof, so the only gap was height. The message named it, and he obeyed it in one hold and stayed with that roof.

**4. What the marker fixed, did not fix, and where it misled**
- **Fixed:** missed taps. Every treatment pilot tapped only once before the green cue, then waited for it and attached within a step of "In reach".
- **Not fixed:** the time to line up a roof.
  - Height appeared late: the label showed only once the roof was within 4 m in plan.
  - Height was unsized: it gave a direction but no amount.
  - Pilots under-corrected ("a little farther") and lost the roof.
- **Misled:**
  - The diamond and line invited the first tap, as in answer 1.
  - Sedge 19 saw the hook "at the roofline on screen" while the label said Raise.

**What I changed**
- **File:** `src/main.js` only, plus the `game/` rebuild.
- **Earlier label:** the Raise/Lower label now shows whenever the roof's grab point is within 10 m in plan, the same condition as the diamond. Before, it needed 4 m.
- **Arrows:** it carries one to three arrows for how far the hook is from reach: ▲ up to 1.6 beyond the band, ▲▲ up to 3.2, ▲▲▲ beyond. The label strings are preallocated, so there is no new per-frame allocation.
- **Why:** in each lost roof above, height was the last gap found, and it was found with no lead time and no size.
- **Not touched:** reach distances, physics, attach rules, the Hook button, `state()` and its fields, `#touch-hook-feedback`, the level and timing.

**What the player now sees**
- **Far in plan (over 10 m):** an amber dashed ring only.
- **Approaching (within 10 m):** the diamond and line appear, plus "▲▲ Raise hook" or "▼ Lower hook" if the height is off.
- **Plan-aligned, wrong height:** a solid ring with the arrowed label.
- **In reach:** a green ring reading "In reach", with the Hook button green.
- **After a miss:** the same marker, plus "Missed · Move the hook over the roof" (or Raise or Lower) beside the button.

**What I could not verify**
- The new label has not been seen in the game.
- The number of arrows is not calibrated against how fast Rise and Lower actually move the hook.
- I have not shown that this shortens recovery. It needs another round of first-time players.
- I did not change the premature first tap. The diamond and line still read as "targeted", and I don't know whether earlier height information alone fixes that.
