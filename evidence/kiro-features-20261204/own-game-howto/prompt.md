# Say on the site how to record your own game

You are working in a checkout of Playtest Poltergeist (Vite, TypeScript, Vitest with jsdom, puppeteer-core). The entry's deadline is today, so keep this small. **Do not commit.**

## Why

The site ships a recorder that any canvas game can use: `public/recorder-demo/poltergeist-recorder.js` (byte-for-byte the same file as `tools/poltergeist-recorder/poltergeist-recorder.js`, documented in `tools/poltergeist-recorder/README.md`). But on the site a visitor only ever meets it inside the demo games. The project's owner asked:

> Can we explain or link to the explanation of how that works in the demo site, likely as part of the record flow. It can be low priority info but discoverable for someone wondering how you would actually use this outside of the demo example.

So: one place on the site that explains it, quiet and closed by default, and a small link to it from each place a person records.

## What to build

### 1. The explanation, on the capture screen

`src/capture/captureDesk.ts` builds the screen at `?mode=judge&replay=capture`. Directly after the line "No capture yet? Record one in the demo game." (`p.capture-start`), add a closed `<details id="capture-own-game" class="capture-own-game">`.

- `<summary>`: `How to record your own game`
- Inside, in this order:
  1. A paragraph: "The recorder is one JavaScript file with no dependencies. It records a browser game's canvas (2D or WebGL), the keys and pointer events that reach it, and the moments you name. Nothing leaves the browser."
  2. A numbered list of four steps:
     1. "Copy poltergeist-recorder.js beside your game." followed by a link **Download poltergeist-recorder.js** (`id="capture-own-game-file"`, address `base + 'recorder-demo/poltergeist-recorder.js'`, with the `download` attribute).
     2. "Add these lines to the game:" followed by a `<pre><code>` holding exactly:
        ```js
        import { createRecorder } from './poltergeist-recorder.js';

        const canvas = document.querySelector('canvas');
        const recorder = createRecorder(canvas, { game: 'my-game', build: 'a', keyTarget: window });

        recorder.start();
        recorder.mark('takeoff');   // at the moment you care about
        await recorder.stop();
        await recorder.save();      // downloads my-game-a.poltergeist.zip
        ```
     3. "Play. Saving downloads a .poltergeist.zip file with video, or a .poltergeist.json file with pictures where the browser cannot record video."
     4. "Open the file on this screen. To compare two builds, record each with its own build name and the same mark, then open the second beside the first."
  3. A paragraph: "It records only the canvas: no sound, HTML overlays or CSS effects. It has been checked in Chrome only."
  4. A link **Full instructions on GitHub** (`id="capture-own-game-docs"`, `https://github.com/bangerzai/Playtest-Poltergeist/blob/main/tools/poltergeist-recorder/README.md`, `target="_blank"`, `rel="noopener"`).
- When the page's address ends in `#capture-own-game` (on load, and on `hashchange`), the section is open, scrolled into view, and its summary has focus.
- Style it in `src/capture/captureDesk.css` like the other `<details>` on the replay screens ("Ghost trail", "All six walks"): quiet. At 375 px wide the page must not scroll sideways with it open; the `<pre>` scrolls sideways inside itself. At 720 px and under the summary is at least 44 px tall.
- Every word must be true of the recorder. Check each call in the snippet against `public/recorder-demo/poltergeist-recorder.d.ts`, and the file name in the last comment against how `save()` names the file. If something in my text is wrong, correct it and say so.

### 2. A link on the two demo game pages

`public/recorder-demo/index.html` and `public/recorder-demo/webgl.html`: after the paragraph that says "Then open the file in Poltergeist's capture screen…", add

```html
<p>To put this recorder in your own game, <a id="own-game-how" href="../?mode=judge&amp;replay=capture#capture-own-game">see how</a>.</p>
```

### 3. A link on the two screens where a person plays and records

`playScreen` in `src/belfry/app.ts` (reached with **Record a playtest** or **Play the crossing**) and `playScreen` in `src/lantern/app.ts` (reached with **Record a playtest** on the Archive). Add one quiet line as the last thing on the screen, after every existing control in both document order and tab order:

> Want to record your own game? See how.

"See how" is a link to `?mode=judge&replay=capture#capture-own-game`. Give the paragraph the class `own-game-note` and the link the id `belfry-own-game` or `la-own-game`. Small muted text, one shared style rule for both screens. It must not move, resize or reorder any existing control, and must not sit over the game view at any width.

Keep the address and the sentence in one small module (for example `src/ui/ownGame.ts`) so the places cannot drift apart.

## Leave alone

The recorder itself, the README, every existing label and id, the ghost guide and its voice lines. No new dependencies. Follow `.kiro/steering/replay-evidence.md` and `.kiro/steering/replay-screens.md`.

## Checks

- **Unit tests** in `tests/replay/own-game-howto.test.ts`: the section exists, closed, directly after `p.capture-start`; its summary text; the snippet names `createRecorder`, `start`, `mark`, `stop` and `save`, and each of those is declared in `public/recorder-demo/poltergeist-recorder.d.ts`; the download link's address; the address `#capture-own-game` opens it; each play screen has the line last with the right address; both demo pages have the link.
- **A browser check** `tests/browser/own-game-howto.mjs`, in the style of `tests/browser/home-link.mjs` (puppeteer-core, `POLTERGEIST_URL`), at 1280 × 900 and 375 × 812:
  - capture screen: the section is closed at first; pressing its summary opens it; the download link's address answers 200 and its text contains `export function createRecorder`; with the section open the page does not scroll sideways and the `<pre>` is no wider than the screen or scrolls inside itself;
  - opening `?mode=judge&replay=capture#capture-own-game` shows it open and on screen;
  - each demo page has the link, and following it lands on the capture screen with the section open;
  - the Belfry play screen and the Archive play screen each show the line, below every other control, not overlapping the game view, and following it lands with the section open;
  - no page errors anywhere.
- Then run and report what each printed:
  1. `npx tsc --noEmit`
  2. `npm test` (860 pass before this change; none may be lost)
  3. `npm run build`
  4. Serve with `node node_modules/vite/bin/vite.js preview --port 4198 --strictPort --host 127.0.0.1` and stop it by its own process id when you finish.
  5. Your new browser check, and the existing ones that touch these screens: `home-link.mjs`, `judge-entry-evidence.mjs`, `moments-row.mjs`, `guide-step-3.mjs`, `capture-video.mjs`. (`belfry-evidence.mjs` needs `POLTERGEIST_BROWSER` set to Chrome's path.)

The save hook may rewrite `.kiro/hooks/replay-check.last.txt`; leave it as the hook wrote it.

## Report

What changed, file by file. What each check printed, with numbers. Where you departed from this brief and why. What you did not verify.

If something here is wrong about the code, say so and do the sensible thing. If any part needs more than a small change, stop and say so.
