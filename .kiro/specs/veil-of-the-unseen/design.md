# Design: the veil of the unseen

## Layers

The map figure holds a `div.veil-stage` (position: relative) that wraps the existing map canvas. Inside it, above the map canvas, sits a second canvas, `canvas.veil-layer`, with the same pixel size (640 x 360, map scale 0.5 of the world). It is `position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none` and `aria-hidden="true"`. The map canvas is never drawn into by the veil, so `drawMap` output is unchanged.

## Module `src/belfry/veil.ts` (stylesheet `veil.css` imported from it)

Pure helpers (tested):
- `veilPreference(search, storage?)` returns `{ on, set(on) }`. Order: `?veil=0|1`, else the stored `poltergeist.veil` (`"1"` is on), else off. Any storage exception means off. `set` writes the key and swallows errors.
- `clearRegions(camera, proposed)` returns the map-space rectangles (world x 0.5): the recorded view, and the proposed view minus nothing (the proposed rect is cut with a lighter strength, then the recorded view is cut fully on top).
- `captionText(on, hasProposed)` gives the caption wording.
- `driftOffset(ms, w, h)` gives the wrapped drift of the two noise layers.

Rendering:
- Two tileable value-noise textures are generated once from a seeded PRNG (deterministic), each in a small offscreen canvas, tinted with `--ink-panel` (shade) and `--ghost` (wisps) read from computed style with fallbacks.
- Each draw: clear; fill the base mist (`--ink` colour, alpha about 0.6); draw the shade texture and the wisp texture at their drift offsets with low alpha (unevenness); then punch holes with `destination-out`. A hole is a stack of 12 growing rectangles each cut at low alpha, which gives a soft edge. The proposed view is cut at about 60% strength, the recorded view at 100%. The proposed view also gets a thin dashed outline in `--ghost`.
- `update(camera, proposed)` stores the state and redraws at once. A requestAnimationFrame loop (about 24 fps) advances the drift only while the veil is on, the tab is visible, reduced motion is not requested and the stage is connected. Under reduced motion or a hidden tab the drift time stays fixed.
- If a 2D context is unavailable (jsdom), drawing is skipped; state, caption and toggle still work.

## Controls

`createVeil(preference)` returns `{ stage, toggle, caption, update, dispose }`. The toggle is a `button` with text "Veil the unseen" and `aria-pressed`, placed in the map figure's `figcaption` beside "Ghost trail". It has a focus ring from `veil.css` using `--focus-ring`. The caption is a `p` under the map with `aria-describedby` from the toggle. The overlay is hidden with `hidden` when off, which never changes layout because it is absolutely positioned. The caption has a fixed minimum height, so changing its text does not move the page.

## Changes to existing files

- `src/belfry/app.ts`: import `createVeil`/`veilPreference`; create the veil in `replay()`, wrap the map canvas with its stage in the map figure, call `veil.update(fr.camera, preview ? prop : null)` in `render`, and dispose it on cleanup.
- `src/belfry/render.ts`: only if a value is needed. The map scale is 0.5 and is re-declared in `veil.ts` as `MAP_SCALE`; no change planned.

## Evidence wording

The caption says what the player's screen did not show. It never says what was noticed.
