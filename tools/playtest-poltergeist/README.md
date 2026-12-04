# Playtest Poltergeist for Kiro

This Power lets a designer ask what appeared on screen after a missed TideWire hook and check what the pilot pressed next. It reads the game's `gestures.json` and the screenshots beside it. The adapter understands the TideWire touch journal format.

Place this directory at `tools/playtest-poltergeist` in the game workspace. From the workspace root, use Node 20 or later and run:

```sh
npm ci --prefix tools/playtest-poltergeist --ignore-scripts
kiro-cli powers install ./tools/playtest-poltergeist
```

Open the game workspace in Kiro and ask “Use Playtest Poltergeist on my recording. Show the first missed hook, open the two screens, and tell me what the pilot pressed next.” Include the workspace-relative path to the journal. To compare builds, supply each journal's build assignment and a recovery window in gestures.

The Power reads the single workspace root advertised by its MCP client. For Kiro CLI on Windows, set `$env:PLAYTEST_WORKSPACE = (Get-Location).Path` in PowerShell from the game directory before starting `kiro-cli chat`. In a POSIX shell use `export PLAYTEST_WORKSPACE="$PWD"`. This tells the installed Power where the game keeps its recordings. The workspace reviewer is supplied in `.kiro/agents/playtest-reviewer.json`.

The Power exposes three read-only MCP tools: `review_touch_run`, `read_playtest_frame` and `compare_touch_runs`. Frame paths resolve against the recording's directory. The server limits reads to the current workspace. A screenshot may be absent even when the corresponding gesture was recorded.
