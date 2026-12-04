Shell works now. Reading the code.
Mostly LF; insert with LF.
The screenshot shows a different app ("Playtest Poltergeist"), not TideWire. Something else already holds port 4173, so that run checked nothing. I'll retry on a free port.
The reach marker, the "Move the hook" wording and the rebuilt `game/` are in place on `kiro/hook-drop-marker`. I could only partly test them: I never saw the marker in a real flight state.

**Files changed**
- `src/main.js`:
  - Added the marker's per-frame placement code.
  - Added a small block of cached reach facts, refreshed on the existing 110 ms HUD tick.
  - Changed the missed-tap wording.
- `src/rescue.js`: one read-only getter, `copyHookPoint(target)`. It copies the hook's current drawn position into a vector you pass in. Nothing in the simulation changed.
- `index.html`: a new `#reach-marker` element. `#touch-hook-feedback` is untouched.
- `src/style.css`: styles for the marker, and it hides behind open dialogs like the existing target marker.
- `game/`: refreshed by `npm run build`, not hand-edited. The old hashed asset files show as deleted and the new ones as untracked.

**What the player sees**
The ring and its pieces are DOM elements above the canvas, so roofs, walls and foam can't cover them. They show only while the helicopter carries nothing. The ring sits at the hook's plan position, drawn at the height of the roof's grab point.
- **Out of reach, far in plan:** an amber dashed ring with a dot. When the roof's grab point is within 10 m in plan, an amber diamond marks it and a line runs from the ring to it. This is aimed at the long roofs where Cove and Wren missed at the end of the building.
- **Plan aligned but wrong height:** the ring turns solid (within 2.5 m, the game's own plan limit). Within 4 m of the grab point, if the hook is more than 1.6 m off in height, a label reads "▲ Raise hook" or "▼ Lower hook". This is the case Wren hit at step 24.
- **In reach:** the ring turns green with a green fill and reads "In reach". The diamond and line go away. It uses the same `magneticReady` value as the Hook button, so it turns green when the button does.
- **After a missed tap:** the marker stays as above. The message beside the button now reads "Missed · Move the hook over the roof". "Missed · Bring the hook to a roof" replaces "Fly closer to a roof", which was the other helicopter-flavoured line. The "Raise the hook" and "Lower the hook" lines were already about the hook. Timing is unchanged.

**What I chose not to do**
- No change to reach distances, physics, attach rules, Hook button behaviour, `state()` or its gameplay fields, level layout, seed or timing.
- No shadow or drop line from the hook tip to the ground.
- No distance numbers.
- No longer-lasting message.
- I did not suppress the existing green pin on the roof when in reach. It now sits under the ring.

**What I could not verify**
- **Real flight states:** I ran the built game in headless Edge with software rendering. The ring appeared as an amber dashed ring over the scene, so the overlay draws. The scene itself rendered garbled. The run never reached a state with a nearby roof, so I did not see the diamond, line, labels or the green state in action.
- **Frame cost and allocations:** I did not profile this. The per-frame code makes no object allocations and only writes a style when its whole-pixel value changes. Those writes still build short strings.
- **110 ms lag:** the diamond and the green state update on the 110 ms HUD tick, like the Hook button. The ring follows the hook every frame.
- **Touch layout:** I did not test a real touch device. Exact label placement beside the touch controls is unchecked.
- **Port 4173:** another process, not mine, was serving a different app there, so I tested on port 4391. That server is stopped, and I deleted my temporary files and test browser profile from the temp folder.
