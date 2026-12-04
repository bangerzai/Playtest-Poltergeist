# Tasks: the veil of the unseen

- [x] 1. Write `veil.ts` pure helpers: `veilPreference`, `clearRegions`, `captionText`, `driftOffset`.
- [x] 2. Write the overlay renderer: seeded tileable noise, base mist, soft-edged holes, proposed-view lighter patch and outline, drift loop that pauses for reduced motion and hidden tabs.
- [x] 3. Write `createVeil` (stage, overlay canvas, toggle with `aria-pressed`, caption, dispose) and `veil.css`.
- [x] 4. Wire it into `src/belfry/app.ts` with the smallest edit: stage around the map canvas, `update` in `render`, dispose on cleanup.
- [x] 5. Add Vitest tests under `tests/replay/` for preference, regions, caption, toggle, overlay behaviour and wiring.
- [x] 6. Run `npx tsc --noEmit`, `npx vitest --run`, `npm run build`; fix failures.
- [x] 7. Look at the result in screenshots and stop the preview server.
