# Design Document: Ghost guide

## Overview

`startGhostGuide()` in `src/ui/ghostGuide.ts` builds a fixed-position card and a ring layer on `document.body`. It finds targets by the stable ids the Belfry replay already has, so `src/belfry/app.ts` needs no new attributes, only one call.

## Files

- `src/ui/ghostGuideLines.ts`: `GUIDE_LINES: { id, text, spoken }[]` (4 entries).
- `src/ui/ghostGuide.ts`: logic, DOM, voice controller. Imports `ghostGuide.css`.
- `src/ui/ghostGuide.css`: card, ring, dock. Uses `--ink-panel`, `--ink-line`, `--ivory`, `--ivory-dim`, `--brass`, `--brass-bright`, `--ghost`, `--focus-ring`, `--font-ui`, `--target` from `app.css`.
- `src/ui/ghostVoice.ts`: one added line, `export const isGhostVoiceMuted = muted;`. Nothing existing changes.
- `src/belfry/app.ts`: import plus a call after the direct judge replay is built.

## Pure helpers (exported, unit-tested)

- `guideSeen()` / `markGuideSeen()`: wrap `localStorage` in try/catch; a throw reads as not seen.
- `shouldAutoOpen({ search, webdriver, seen })`: `guide=1` true; `guide=0` false; webdriver false; otherwise `!seen`.
- `showGuideButton({ search, webdriver })`: false only for webdriver without `guide=1`.
- `placeCard(targets, card, view)`: tries below, above, then corners; returns the first position whose rectangle (plus a gap) misses every target. Falls back to the bottom-right corner.
- `scrollNeeded(targets, cardHeight, viewHeight)`: how far to scroll so the lowest target ends above a bottom-docked card.

## Component

`startGhostGuide({ search, root? })` is called by the Belfry app only when `isJudgeMode(search)` and not playtest mode, in the branch that opens the scripted replay.

State: `index` (0..3) or closed. `show(i)` sets text, counter and button labels, resolves targets, places the card, draws rings, stops the old clip and starts the new one. Targets are resolved again on each layout pass (scroll, resize, step change) because the replay screen can be rebuilt.

| Step | Targets | Advance on |
|---|---|---|
| guide-1 | `#belfry-play-pause`, the track around `#belfry-tick` | click on play button, `input` on slider |
| guide-2 | `#belfry-marker-takeoff`, `#belfry-recorded-fig` | click on Takeoff |
| guide-3 | `#belfry-preview` | click on Compare cameras |
| guide-4 | the label around `#belfry-recording` | Next becomes Done |

Advance listeners are capture-phase on `document`, so the page's own handlers run unchanged and nothing is prevented or stopped.

Focus: the card is never focused on open. Back is `aria-disabled` on step 1 rather than `disabled`, so a pressed button never vanishes from the tab order. On close, if focus was inside the card, it moves to "Guide me".

Ring: absolutely positioned `div`s with `aria-hidden`, `pointer-events: none`, using viewport rectangles refreshed on scroll/resize (requestAnimationFrame throttled). The pulse animation sits inside `@media (prefers-reduced-motion: no-preference)`.

Phone: `(max-width: 720px)` docks the card with CSS (`left:0; right:0; bottom:0`); JS skips inline placement and applies `scrollNeeded`.

## Voice

A small controller owns one `HTMLAudioElement`. `play(id)` stops the previous clip, returns if `isGhostVoiceMuted()`, creates `new Audio(BASE_URL + 'voice/' + id + '.mp3')`, and calls `play()`. A rejection on step 1 arms a one-shot `pointerdown`/`keydown` listener (ignoring presses inside the card) that retries if step 1 is still showing and not muted. A 200 ms check stops the clip if the app is muted mid-play. Missing clips only produce a rejection or `error` event, which is swallowed.

The audio factory is injectable so tests do not need `Audio`.

## Errors

Storage throws, missing audio, missing targets and absent `matchMedia`/`requestAnimationFrame` are all handled by falling back to text-only, ring-less behaviour.

## Testing

`tests/replay/ghost-guide.test.ts` covers the pure helpers, line content and tone, no clash with `ghostLineFor`, and the DOM flow in jsdom (open, advance on events, Back/Next/Done, Skip and Escape persistence, Guide me, storage failure, voice start/stop/mute/retry, region and live attributes, ring hidden).
