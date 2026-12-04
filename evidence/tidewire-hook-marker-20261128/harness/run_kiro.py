"""Run one headless Kiro CLI chat in the TideWire second-fix worktree and keep its event stream.

Usage: run_kiro.py <name> <trust> [--resume]
  name   reads <name>-prompt.txt beside this script, writes <name>-events.jsonl and <name>-stderr.txt
  trust  "read" (file reads only) or "write" (all tools, for the session that edits the game)
"""
import os
import pathlib
import subprocess
import sys

area = pathlib.Path(__file__).resolve().parent
workspace = pathlib.Path(r"C:/Dev/Kiro/Production/TideWire-Kiro-Hook")
cli = os.environ.get("KIRO_CLI") or str(pathlib.Path(os.environ["LOCALAPPDATA"]) / "Kiro-Cli" / "kiro-cli.exe")
name, trust = sys.argv[1], sys.argv[2]
prompt = (area / f"{name}-prompt.txt").read_text(encoding="utf-8").strip()
args = [cli, "chat", "--v3", "--trust-workspace", "--no-interactive", "--output-format", "stream-json"]
if "--resume" in sys.argv:
    args.append("--resume")
if trust == "read":
    args.append("--trust-tools=fs_read,grep,glob")
elif trust == "write":
    args.append("--trust-all-tools")
else:
    raise SystemExit("trust must be read or write")
args.append(prompt)
with (area / f"{name}-events.jsonl").open("wb") as out, (area / f"{name}-stderr.txt").open("wb") as err:
    result = subprocess.run(args, cwd=workspace, env={**os.environ, "PLAYTEST_WORKSPACE": str(workspace)}, stdout=out, stderr=err)
print(name, "Kiro exit", result.returncode, "stream bytes", (area / f"{name}-events.jsonl").stat().st_size)
sys.exit(result.returncode)
