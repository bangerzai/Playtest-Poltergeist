# Design Document: Ghost guide

## Overview

`startGhostGuide()` in `src/ui/ghostGuide.ts` builds a fixed-position card and a ring layer on `document.body`. It finds targets by the stable ids the Belfry replay already has, so `src/belfry/app.ts` needs no new attributes, only one call.

## Files

- `src/ui/ghostGuideLines.ts`: `GUIDE_LINES: { id, text, spoken }[]` (4 entries), and `GUIDE_STEP_3_OPEN` (`guide-3-open`), step 3's line while the comparison is open. It is not a fifth step.
- `src/ui/ghostGuide.ts`: logic, DOM, voice controller. Imports `ghostGuide.css`.
- `src/ui/ghostGuide.css`: card, ring, dock. Uses `--ink-panel`, `--ink-line`, `--ivory`, `--ivory-dim`, `--brass`, `--brass-bright`, `--ghost`, `--focus-ring`, `--font-ui`, `--target` from `app.css`.
- `src/ui/ghostVoice.ts`: one added line, `export const isGhostVoiceMuted = muted;`. Nothing existing changes.
- `src/belfry/app.ts`: import plus a call after the direct judge replay is built.

## Pure helpers (exported, unit-tested)

- `guideSeen()` / `markGuideSeen()`: wrap `localStorage` in try/catch; a throw reads as not seen.
- `shouldAutoOpen({ search, webdriver, seen })`: `guide=1` true; `guide=0` false; webdriver false; otherwise `!seen`.
- `showGuideButton({ search, webdriver })`: false only for webdriver without `guide=1`.
- `placeCard(targets, card, view, avoid = [])`: tries below and above the targets, below and above the `avoid` boxes, then the corners; returns the first position whose rectangle (plus a gap) misses every target and every `avoid` box. If none does, it returns the first that misses the `avoid` boxes; failing that, the bottom-right corner. `avoid` boxes get no ring.
- `scrollNeeded(targets, cardHeight, viewHeight)`: how far to scroll so the lowest target ends above a bottom-docked card.
- `dockScroll(targets, avoid, cardHeight, viewHeight)`: `scrollNeeded` over targets and `avoid` boxes together; if that would push the highest of them above the top edge, `scrollNeeded` over the `avoid` boxes alone.
- `comparisonOpen()`: `#belfry-preview` has `aria-pressed="true"`.
- `stepScroll(targets, avoid, cardHeight, viewHeight, docked)`: used only when a step is first shown. Scrolls up (negative) so the highest target is at least 12 px below the top edge if it was above it, then for a docked card adds `dockScroll` on the shifted boxes. Later scroll and resize passes use `dockScroll` alone, so the guide never scrolls up against someone who is scrolling.

## Component

`startGhostGuide({ search, root? })` is called by the Belfry app only when `isJudgeMode(search)` and not playtest mode, in the branch that opens the scripted replay.

State: `index` (0..3) or closed, and the step's form. Each step plan has a `form()` that returns its line, targets and `avoid` list for the screen as it is now, read through the ids and `aria-pressed` the Belfry screen already sets. `show(i)` takes the form, sets text, counter and button labels, resolves targets, places the card, draws rings, stops the old clip and starts the form's clip. Targets are resolved again on each layout pass (scroll, resize, step change) because the replay screen can be rebuilt.

| Step | Targets | Card also misses | Advance on |
|---|---|---|---|
| guide-1 | `#belfry-play-pause`, the track around `#belfry-tick` | | click on play button, `input` on slider |
| guide-2 | `#belfry-marker-takeoff`, `#belfry-recorded-fig` | | click on Takeoff |
| guide-3, comparison closed | `#belfry-preview` | | a click on `#belfry-preview` that leaves it `aria-pressed="true"` |
| guide-3, comparison open (`guide-3-open`) | `#belfry-lens .lens-glass` | `#belfry-lens .lens-glass` | Next only; a click on `#belfry-preview` closes the comparison and re-shows step 3 in its closed form |
| guide-4 | the label around `#belfry-recording` | `#belfry-lens .lens-glass` (while showing) | Next becomes Done |

> Changed 2026-12-04. Step 3 first read "Press Compare cameras, then Lower camera" and moved on for any click on `#belfry-preview`. "Lower camera" is a button only at 720 px and under (the lens switch, already selected there); on a wide screen it is a picture caption, so the line asked for a press that does not exist. And with the comparison open the card said "Press Compare cameras" over a button reading "Back to ghost trail", whose press closed the comparison and moved on. The card was also placed clear of the targets only, so with the comparison open it covered the lens.

Advance listeners are capture-phase on `document`, so the page's own handlers run unchanged and nothing is prevented or stopped. The decision waits one task (`setTimeout(0)`) so it reads the screen after the page's handler: a plan's `done()` (step 3: `comparisonOpen`) must hold to move on; otherwise, if the form's line changed, the step is shown again. Any click on `#belfry-preview` on another step schedules a layout, since the lens opening or closing moves the screen.

Focus: the card is never focused on open. Back is `aria-disabled` on step 1 rather than `disabled`, so a pressed button never vanishes from the tab order. On close, if focus was inside the card, it moves to "Guide me".

Ring: absolutely positioned `div`s with `aria-hidden`, `pointer-events: none`, using viewport rectangles refreshed on scroll/resize (requestAnimationFrame throttled). The pulse animation sits inside `@media (prefers-reduced-motion: no-preference)`.

Phone: `(max-width: 720px)` docks the card with CSS (`left:0; right:0; bottom:0`); JS skips inline placement and applies `dockScroll`, so the targets and the lens's pictures sit above the card.

## Voice

A small controller owns one `HTMLAudioElement`. `play(id)` stops the previous clip, returns if `isGhostVoiceMuted()`, creates `new Audio(BASE_URL + 'voice/' + id + '.mp3')`, and calls `play()`. A rejection on step 1 arms a one-shot `pointerdown`/`keydown` listener (ignoring presses inside the card) that retries if step 1 is still showing and not muted. A 200 ms check stops the clip if the app is muted mid-play. Missing clips only produce a rejection or `error` event, which is swallowed.

The audio factory is injectable so tests do not need `Audio`.

## Errors

Storage throws, missing audio, missing targets and absent `matchMedia`/`requestAnimationFrame` are all handled by falling back to text-only, ring-less behaviour.

## Testing

`tests/replay/ghost-guide.test.ts` covers the pure helpers, line content and tone, no clash with `ghostLineFor`, and the DOM flow in jsdom (open, advance on events, Back/Next/Done, Skip and Escape persistence, Guide me, storage failure, voice start/stop/mute/retry, region and live attributes, ring hidden). It also mounts the real Belfry screen and checks that every control a line tells the visitor to press is a button shown at desktop width, with the comparison closed and open, using `replayDesk.css`'s own `display:none` rules outside its media queries; and it covers step 3's open form, a closing press that stays on step 3, an opening press that moves on, `placeCard`'s `avoid` list and `dockScroll`.

`tests/browser/guide-step-3.mjs` (puppeteer-core, `POLTERGEIST_URL`, `?mode=judge&guide=1`) walks step 3 at 1280 and 375 px wide: the line and ring, Compare cameras to step 4 with the card off the lens's pictures, Back to the open form, Back to ghost trail staying on step 3, and the comparison opened during step 1 then Next twice.
