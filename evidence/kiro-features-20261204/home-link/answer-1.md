Kiro CLI, default mode, model claude-opus-5.5, run 1 (first), 16 minutes, 27.94 credits, status success.

Now the demo pages and the foyer card styling.
Now the module.
Now the foyer entrance line.
Demo pages:
Every screen now has a way back to the start. The name "Playtest Poltergeist" links to `?mode=judge`, and a visible **Home** link sits beside it. All verification steps passed, and the browser check passed 92 of 92. Nothing is committed.

## Changes by file

- **`src/ui/home.ts`** (new): `mountHome(search)` wraps the existing `<h1>` (ghost mark included) in a link to `?mode=judge` and puts a Home link beside it. Both are left out in playtest mode and in reviewer mode without judge mode. `setHomeCurrent(on)` sets or clears `aria-current="page"` on Home.
- **`src/styles/home.css`** (new):
  - The name keeps its old look. It only gains a focus ring.
  - Home is at least 44 px tall. When it marks the current page it has a dimmed colour, a dashed border and no underline.
  - In the replay header, the name and Home sit on the left, and "Guide me" and the record button stay on the right.
- **`src/main.ts`**: `start()` calls `mountHome` first, before any screen is built.
- **`src/ui/replayDesk.ts`**: `mountReplayMasthead` moves the name and Home into the header together, so Home always sits directly after the name.
- **`src/belfry/app.ts`**: when the Belfry case changes screen, it marks Home as current only on the scripted replay. The entrance, the play screen and a person's own run clear the mark.
- **`src/ui/judge.ts`** and **`src/styles/app.css`**: the foyer card now has the line "This is the earlier foyer case. Back to the start". The link goes to `?mode=judge` and is 44 px tall. It sits under the three choices.
- **`public/recorder-demo/index.html`** and **`webgl.html`**: each has one new line, `← Back to Playtest Poltergeist` (`../?mode=judge`). The recorder script is untouched.
- **`tests/replay/home-link.test.ts`** (new): 35 unit tests covering everything the brief listed.
- **`tests/browser/home-link.mjs`** (new): the browser check. It makes "Guide me" appear by telling the page it is not under automation and marking the guide as already seen. It also checks a first visit with the guide card open.
- **`tests/browser/judge-entry-evidence.mjs`**: Tab from the top of the foyer now reaches the name and Home before "Play the room". I updated that one check to expect this, because the old order no longer holds.

## What each check printed

1. `npx tsc --noEmit`: exit 0.
2. `npm test`: 75 files, 834 passed (799 before plus 35 new), none failed.
3. `npm run build`: built with no errors.
4. `tests/browser/home-link.mjs` against `http://127.0.0.1:4191/`: **92 of 92 checks passed**, exit 0. Both "Home" and "Back to the start" land on `?mode=judge` with the scripted replay at takeoff, the comparison closed, and Home marked as current.
5. No existing browser check measures the header or the ghost guide directly. I ran the two that measure layout near it, against the new build and against a build of the code before this change:
   - `belfry-evidence.mjs`: 27 of 27 on both builds.
   - `judge-entry-evidence.mjs`: 31 of 33 on the new build (with the updated Tab check) and 30 of 32 on the old build. The same 2 checks fail on both: "default route opens the Midnight Archive" and "plain judge route opens the Midnight Archive". They were already out of date, because the start now opens the Belfry case.

## Where I departed from the brief

- **Phone header layout:** at 375 px the name, Home and "Record a playtest" cannot share one row. The name and Home now take the first row, and "Guide me" and the record button share a second row on the right, in the same order as on desktop. Before, "Guide me" sat on a row below the record button. The header grows from 61 px to 102 px tall at phone width. At 1280 px the name is in exactly the same place as before. The guide works out its card and ring positions when it opens, and the check with the guide open passed.
- **Foyer at 375 px:** Home wraps under the name, which pushes the card down by about 52 px.
- **Which screens count as the start:** I marked Home as current on any scripted Belfry replay, including one opened from the `?mode=judge&case=belfry` entrance and one opened with `&tick=`. I took "the screen showing is the scripted Belfry replay" literally.
- **How I served the build:** I ran `node node_modules/vite/bin/vite.js preview --port 4191 --strictPort` instead of `npx vite preview`. It is the same server, but this way I had its own process id to stop. I stopped only that server and the old-build server I started on port 4192, each by process id.

## What I could not verify

- Screen readers and browsers other than Chrome 158.
- "Guide me" only appears in automated runs when the check pretends not to be under automation.
- The jsdom unit tests replace the canvas with a stand-in, so they say nothing about drawing.

A save hook also rewrote `.kiro/hooks/replay-check.last.txt`. I left it as the hook wrote it. I deleted the temporary screenshots and the evidence folders that the older checks created.
