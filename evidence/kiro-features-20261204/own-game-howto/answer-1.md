Kiro CLI, default mode, model claude-opus-5.5, run 1 (first), 25 minutes, 24.29 credits, status success.

Now edit Belfry and Lantern.
Now the browser check.
The "How to record your own game" section and its links are in place, and nothing is committed. My new unit tests and browser check pass. The one check that fails, `judge-entry-evidence.mjs`, fails the same way without my change. `npm test` has one intermittent timeout in a file I didn't touch.

## What changed, file by file
- **`src/ui/ownGame.ts`** (new): holds the address `?mode=judge&replay=capture#capture-own-game`, the sentence, and `ownGameNote(linkId, search)`, which builds the `p.own-game-note` line. All the places that link to the section use it.
- **`src/capture/captureDesk.ts`**: adds a closed `details#capture-own-game.capture-own-game` directly after `p.capture-start`, with your summary, paragraphs, the four steps, the download link and the GitHub link. The snippet is exported as `OWN_GAME_SNIPPET` so the tests check the exact text on screen. On load and on `hashchange`, `#capture-own-game` opens the section, scrolls it into view and puts focus on its summary. `destroy()` removes the listener. The `<pre>` has `tabindex="0"` so a keyboard user can scroll it sideways.
- **`src/capture/captureDesk.css`**: quiet styles to match "Ghost trail" and "All six walks": a top rule, soft text, mint links. The `<pre>` has `overflow-x: auto`, and at 720 px and under the summary has `min-height: 44px`.
- **`src/belfry/app.ts`**: the line is appended last to `#belfry-play-screen`, after `actions` and `status`.
- **`src/lantern/app.ts`**: the line is appended last inside `#la-side`, which is the last thing on `#la-play`. A third child of the two-column grid would have created a new row, so I kept it in the side column.
- **`src/styles/app.css`**: one shared `.own-game-note` rule (0.85 rem, `--ivory-dim`, underlined link). On phones the link is 44 px tall.
- **`public/recorder-demo/index.html`, `webgl.html`**: your "see how" paragraph, added after "Then open the file…".
- **`tests/replay/capture-set-desk.test.ts`**: one existing test lists every id and part on the capture screen. I added the three new ids and the new `capture-own-game` part to that list.
- **`tests/replay/own-game-howto.test.ts`** (new, 14 tests) and **`tests/browser/own-game-howto.mjs`** (new): the checks the brief asked for.

## What each check printed
1. `npx tsc --noEmit`: no output, exit 0.
2. `npm test`: there are 874 tests, your 860 plus my 14, so none were lost.
   - Run 1: 2 failed. One was the `capture-set-desk` id list, which I then fixed. The other was the `import-picker` test "keeps everything unchanged on invalid JSON…", which timed out at 5000 ms.
   - Run 2: printed no failure lines. I didn't capture the summary line.
   - Run 3: 873 of 874 passed. The same `import-picker` test failed at 5101 ms.
   - Run alone, `import-picker` passes 8 of 8 in 13.5 s with my change and 14.1 s without it. It is a timeout that trips under full-suite load.
3. `npm run build`: built in about 200 ms. It first failed because my test imported `node:fs`; I switched to the repo's usual `vi.importActual` pattern.
4. The preview server ran on port 4198 (process 41004), and I stopped it by that process id.
5. Browser checks:

| Check | Result |
|---|---|
| `own-game-howto.mjs` | 39 of 39 passed, no page errors |
| `home-link.mjs` | 92 of 92 passed |
| `moments-row.mjs` | 129 passed, 0 failed |
| `guide-step-3.mjs` | 28 of 28 passed |
| `capture-video.mjs` | 32 of 32 frames exact, no failures, median seek 14.9 ms |
| `belfry-evidence.mjs` (with `POLTERGEIST_BROWSER` set) | 27 of 27 passed |
| `judge-entry-evidence.mjs` | 31 of 33 passed |

The two `judge-entry-evidence.mjs` failures are "default route opens the Midnight Archive" and "plain judge route opens the Midnight Archive". They fail the same way when I build without my change: the check still expects the Archive, but the default route now opens the Belfry. Its build id also reads "unknown", because it looks for `/assets/` while the site's base is `./`. I deleted the evidence folders it and `belfry-evidence.mjs` wrote.

## Where I departed from the brief
- **Snippet comment:** I changed it to `// downloads my-game-a.poltergeist.zip (or .json)`. `save()` names the file `slug(game)-slug(build)` plus `.poltergeist.zip` only when recording video; otherwise the file ends in `.poltergeist.json`.
- **First paragraph:** the recorder listens for pointer events on the canvas, but for keys on `keyTarget`, which defaults to the canvas. Your snippet sets it to `window`. So the paragraph now says "the pointer events on that canvas, the keys sent to the canvas (or to a keyTarget you choose)". Every call and option in the snippet is declared in `poltergeist-recorder.d.ts`.
- **Playtest mode:** the play-screen line is left out wherever Home is hidden (`homeShown`), so a playtester gets no way off the screen, the same as with Home.

## What I did not verify
- **Link colour:** the Archive's "See how" shows green in my screenshot, while the Belfry's is muted ivory. Some Archive stylesheet rule must override `color: inherit` on the link; I didn't track it down.
- **Browsers and devices:** I checked only in Chrome, at the two widths, and not with a screen reader.
- **GitHub link:** I didn't check that the README address answers.
- **Hook output:** the save hook rewrote `.kiro/hooks/capture-check.last.txt` during an early save. It still shows that run's `capture-set-desk` failure, which I fixed afterwards. I left the file as the hook wrote it.
