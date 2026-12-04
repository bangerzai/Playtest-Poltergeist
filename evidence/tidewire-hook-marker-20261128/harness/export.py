"""Export scored runs as TideWire touch journals (the format the Playtest Poltergeist Power reads) plus JPEG frames.

Usage: export.py <round-label> <journal-dest> <frame-dest> Name:arm [Name:arm ...]
Run after score.py. Journals hold the player's inputs, notes and the observed hook results. They hold no coordinates of
the scene and nothing the player could not see, apart from the hook result the game returned.
"""
import json
import sys
from pathlib import Path

from PIL import Image

here = Path(__file__).parent
label, journal_dest, frame_dest = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
wanted = dict(item.split(":") for item in sys.argv[4:])
scored = {p["name"]: p for p in json.loads((here / "scored-events.json").read_text(encoding="utf-8"))}
for name, arm in wanted.items():
    p = scored[name]
    assert p["arm"] == arm, (name, p["arm"], arm)
    rows = []
    for r in p["records"]:
        touch = dict(r["input"])
        rows.append({
            "step": r["step"], "gesture": r["gesture"], "activeMs": r["activeMs"], "control": r["hit"], "touch": touch,
            "priorMessage": r["priorCue"], "screenMessage": r["afterCue"], "lastHookResult": r["action"],
            "eligibleMiss": bool(r["miss"]), "newAttachment": bool(r["attach"]), "release": bool(r["release"]),
            "carrying": r["carrying"], "aboard": r["aboard"],
        })
    folder = journal_dest / name.lower()
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "gestures.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    (folder / "build.txt").write_text(f"{label}: {arm}\n", encoding="utf-8", newline="\n")
    source = sorted((here / "sessions").glob("persona-*/" + name.lower()))[-1]
    frames = frame_dest / name.lower()
    frames.mkdir(parents=True, exist_ok=True)
    count = 0
    for png in sorted(source.glob("[0-9][0-9][0-9].png")):
        with Image.open(png) as im:
            im.convert("RGB").save(frames / (png.stem + ".jpg"), quality=82)
        count += 1
    print(name, arm, len(rows), "rows,", count, "frames")
