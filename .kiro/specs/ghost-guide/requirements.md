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
   2.5 WHILE the viewport is 720 px wide or narrower, THE Guide SHALL dock the card to the bottom edge and, if a target would sit under it, scroll the page so the target stays visible above it.
3. Steps
   3.1 THE Guide SHALL present four steps in the order `guide-1` to `guide-4`, with text that uses the labels on screen.
   3.2 WHEN the visitor presses Play or moves the timeline during step 1, THE Guide SHALL move to step 2.
   3.3 WHEN the visitor presses Takeoff during step 2, THE Guide SHALL move to step 3.
   3.4 WHEN the visitor presses Compare cameras during step 3, THE Guide SHALL move to step 4.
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
   6.1 THE lines SHALL live in `src/ui/ghostGuideLines.ts` as `{ id, text, spoken }`.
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
