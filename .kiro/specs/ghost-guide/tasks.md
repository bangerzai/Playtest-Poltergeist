# Implementation Plan: Ghost guide

- [x] 1. Write the four lines in `src/ui/ghostGuideLines.ts`, checked against the labels on screen
  - _Requirements: 3.1, 6.1, 6.7, 8.1_
- [x] 2. Add `isGhostVoiceMuted` export to `src/ui/ghostVoice.ts`
  - _Requirements: 6.4, 9.1_
- [x] 3. Build pure helpers in `src/ui/ghostGuide.ts`: seen flag, auto-open rules, card placement, scroll amount
  - _Requirements: 2.4, 2.5, 4.2, 4.3, 5.1, 5.2, 5.3_
- [x] 4. Build the card, ring, steps, advance triggers, Guide me button, Escape and persistence
  - _Requirements: 1.1, 2.1, 2.2, 2.3, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.4, 7.1, 7.2, 7.3, 7.4_
- [x] 5. Add the voice controller (play, stop, mute, first-gesture retry)
  - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6_
- [x] 6. Write `src/ui/ghostGuide.css` (card, ring, phone dock, reduced motion, 44 px buttons)
  - _Requirements: 2.5, 7.5, 7.6, 9.1_
- [x] 7. Start the guide from `src/belfry/app.ts` for the judge replay only
  - _Requirements: 1.1, 1.2_
- [x] 8. Add Vitest tests in `tests/replay/ghost-guide.test.ts`
  - _Requirements: all_
- [x] 9. Run `npx tsc --noEmit`, `npx vitest --run`, `npm run build`; fix failures
