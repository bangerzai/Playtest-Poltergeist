# Requirements Document: Ghost guide

## Introduction

A first-time visitor to the Belfry judge entry meets a short, optional walk-through led by the sheet ghost. It has four steps, speaks each line when sound is allowed, and never blocks the page. The guide describes controls and what the tool draws. It makes no claims about what a player noticed or intended.

Scope: the Belfry replay screen built for `?mode=judge` and `?mode=judge&replay=belfry`, which opens rewound to the scripted takeoff. Not the recording flow, not the Archive/Lantern screens.

## User story

As a judge or level designer opening the Belfry replay for the first time, I want the ghost to point at one control at a time and tell me what to try, so that I know what to tap next and can leave the walk-through whenever I like.

## Glossary

- **Guide**: the card, its ring and its spoken clip.
- **Step**: one of `guide-1` to `guide-4`.
- **Seen flag**: `localStorage` key `poltergeist.guide.seen`.
- **Target**: the control a step points at.

## Acceptance criteria

1. Where
   1.1 WHEN the Belfry replay screen is built for a judge URL that opens the scripted replay, THE Guide SHALL be started once the screen exists.
   1.2 THE Guide SHALL NOT start for playtest mode, for the entrance screen, for the Lantern/Archive screens, or while a playtest is being recorded.
2. Card
   2.1 THE Guide SHALL show a non-modal card with the ghost portrait (`art/sheet-ghost-portrait.webp`), one step of text, and Back, Next and Skip buttons.
   2.2 THE Guide SHALL NOT block pointer or keyboard use of the page behind it, and SHALL NOT trap focus.
   2.3 THE Guide SHALL draw a visible ring around each target of the current step.
   2.4 WHEN placing the card, THE Guide SHALL choose a position that does not overlap any target of the current step.
   2.4a WHILE the comparison lens is showing, on step 3's open form (3.4a) and on step 4, THE Guide SHALL also keep the card off the lens's pictures (`#belfry-lens .lens-glass`), which get no ring. IF no position misses both, THEN the card SHALL miss the pictures before anything else.
   2.5 WHILE the viewport is 720 px wide or narrower, THE Guide SHALL dock the card to the bottom edge and, if a target or the lens's pictures (2.4a) would sit under it, scroll the page so they stay visible above it; if not all of them fit, the pictures come first.
   2.6 WHEN a step (or step 3's other form) is first shown and one of its targets is above the top of the screen, THE Guide SHALL scroll up just far enough to bring the highest target on screen, then apply 2.5. THE Guide SHALL NOT scroll up on later scroll or resize events.
   > Added 2026-12-04. At 375 × 812 the page scrolled down at step 2 to clear the docked card and never scrolled back, so step 4's Recording ring sat at −39 to 13, above the screen.
3. Steps
   3.1 THE Guide SHALL present four steps in the order `guide-1` to `guide-4`, with text that uses the labels on screen.
   3.2 WHEN the visitor presses Play or moves the timeline during step 1, THE Guide SHALL move to step 2.
   3.3 WHEN the visitor presses Takeoff during step 2, THE Guide SHALL move to step 3.
   3.4 Step 3 SHALL read "Press Compare cameras. Same ghost, same moment, one change." WHEN a press on `#belfry-preview` during step 3 opens the comparison, THE Guide SHALL move to step 4. A press that closes it SHALL NOT move on.
   > Changed 2026-12-04. The first wording, "Press Compare cameras, then Lower camera. …", asked for a press that does not exist on a wide screen: "Lower camera" is a button only at 720 px and under (the lens's phone switch, already selected there), and above that width it is the caption of the right-hand picture. The first step-3 rule also moved on for any press of the button, so with the comparison already open, "Back to ghost trail" closed it and the guide went on to step 4.
   3.4a WHILE the comparison is open (`#belfry-preview` has `aria-pressed="true"`) when step 3 shows, step 3 SHALL use its open form: text "The comparison is open. Same ghost, same moment, one change.", clip `guide-3-open` (spoken: "Same ghost, same moment, one change."), ring round the lens's pictures, and no press asked for. Next moves on. WHEN the visitor presses Back to ghost trail, THE Guide SHALL stay on step 3 and show its ordinary form (3.4). The open form is not a step: the guide still has four.
   3.5 WHEN the visitor presses Next, THE Guide SHALL move to the following step; on step 4 the Next button SHALL read Done and SHALL finish the guide.
   3.6 WHEN the visitor presses Back, THE Guide SHALL return to the previous step; on step 1 Back SHALL do nothing and be marked unavailable.
   3.7 IF a target is not on screen, THEN THE Guide SHALL still show the step text without a ring.
4. Remembering
   4.1 WHEN the visitor presses Skip, Done or Escape, THE Guide SHALL close and write `1` to the Seen flag.
   4.2 WHILE the Seen flag is `1`, THE Guide SHALL NOT open by itself.
   4.3 IF reading or writing `localStorage` throws, THEN THE Guide SHALL treat the guide as not seen and carry on.
   4.4 THE page SHALL show a "Guide me" button near the top. WHEN it is pressed, THE Guide SHALL open at step 1 regardless of the Seen flag.
5. Switches
   5.1 WHEN the URL has `guide=1`, THE Guide SHALL open by itself.
   5.2 WHEN the URL has `guide=0`, THE Guide SHALL NOT open by itself.
   5.3 WHEN `navigator.webdriver` is true and `guide=1` is absent, THE Guide SHALL NOT open by itself and the "Guide me" button SHALL NOT be added, so automated pages are unchanged.
6. Voice
   6.1 THE lines SHALL live in `src/ui/ghostGuideLines.ts` as `{ id, text, spoken }`: the four steps in `GUIDE_LINES` and step 3's open form beside them in `GUIDE_STEP_3_OPEN`.
   6.1a A line SHALL tell the visitor to press only controls that the Belfry replay screen has as a visible button at desktop width.
   6.2 WHEN a step appears, THE Guide SHALL play `BASE_URL + 'voice/' + id + '.mp3'`.
   6.3 WHEN the step changes or the guide closes, THE Guide SHALL stop that clip.
   6.4 WHILE the app is muted (same storage key as `ghostVoice.ts`), THE Guide SHALL stay silent.
   6.5 IF the browser refuses step 1's clip, THEN THE Guide SHALL play it on the first pointer or key press made while step 1 is still showing.
   6.6 IF a clip is missing or fails, THEN THE Guide SHALL carry on with text only.
   6.7 THE guide text SHALL NOT be matched by the existing ghost voice observer, so no line is spoken twice.
7. Accessibility
   7.1 THE card SHALL be a region with an accessible name, and its step text SHALL be in a polite live region.
   7.2 WHEN Escape is pressed while the guide is open, THE Guide SHALL close.
   7.3 THE Guide SHALL NOT move focus when it opens or changes step. WHEN a button inside the card that held focus is removed by closing, focus SHALL go to "Guide me".
   7.4 THE ring SHALL be hidden from assistive technology.
   7.5 WHILE `prefers-reduced-motion: reduce` is set, THE Guide SHALL not animate the card or ring.
   7.6 Every Guide button SHALL be at least 44 px tall.
8. Tone
   8.1 THE ghost SHALL speak in the first person, dry and warm, in plain sentence case, with no exclamation marks and no emoji.
9. Containment
   9.1 THE change SHALL touch only the new guide files, the tests, the spec, one call in `src/belfry/app.ts`, and one exported helper in `src/ui/ghostVoice.ts`, and SHALL use existing colour variables.
