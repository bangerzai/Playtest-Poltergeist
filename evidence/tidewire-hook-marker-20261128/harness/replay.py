"""Replay one recorded player's inputs on another build and report whether the flight matched.

Usage: replay.py <player> <port> [session-id]
Reads the 26 November journal for <player>, sends the same inputs in the same order to the
driver on <port>, then compares the observer's hook position and hook result step by step.
"""
import json
import sys
import urllib.request
from pathlib import Path

study = Path("C:/Dev/Kiro/Production/touch-study-20261126/sessions")
player, port = sys.argv[1], int(sys.argv[2])
session = sys.argv[3] if len(sys.argv) > 3 else "replay-" + player
source = next(study.glob("persona-*/" + player))
base = f"http://127.0.0.1:{port}"


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def post(route, body):
    request = urllib.request.Request(base + route, data=json.dumps(body).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(request, timeout=90) as reply:
        return json.loads(reply.read().decode("utf-8"))


journal = rows(source / "journal.jsonl")
last = None
for entry in journal:
    action = entry["action"]
    last = post(f"/start/{session}", {"touch": True}) if action["type"] == "start" else post(f"/act/{session}", action)
folder = Path(last["screenshot"]).parent
then = {r["step"]: r for r in rows(source / "observer.jsonl")}
now = {r["step"]: r for r in rows(folder / "observer.jsonl")}
worst = 0.0
differ = []
for step, old in then.items():
    new = now.get(step)
    if not new:
        differ.append((step, "missing"))
        continue
    if (old.get("action"), old.get("attached")) != (new.get("action"), new.get("attached")):
        differ.append((step, old.get("action"), new.get("action")))
    if old.get("hook") and new.get("hook"):
        worst = max(worst, max(abs(a - b) for a, b in zip(old["hook"], new["hook"])))
print("replayed", len(journal), "steps into", folder)
print("steps whose hook result or cargo differ:", differ or "none")
print("largest hook position difference:", round(worst, 6))
post(f"/close/{session}", {})
