"""Assemble the study's evidence folder and copy it to the two repositories that cite it."""
import json
import shutil
from pathlib import Path

here = Path(__file__).resolve().parent
pack = here / "package"
tide = Path("C:/Dev/Kiro/Production/TideWire-Kiro-Hook")
jam = Path("C:/Dev/Kiro/Playtest-Poltergeist")
old = jam / "evidence/tidewire-touch-study-20261126"
if pack.exists():
    shutil.rmtree(pack)
pack.mkdir()
for name in ("PROTOCOL.md", "RESULT.md", "results.json", "builds.json", "builds-round2.json"):
    shutil.copy2(here / name, pack / name)
(pack / "kiro").mkdir()
for stem in ("diagnose", "implement", "revise", "revise2"):
    shutil.copy2(here / f"{stem}-prompt.txt", pack / "kiro" / f"{stem}-prompt.txt")
    shutil.copy2(here / f"{stem}-answer.md", pack / "kiro" / f"{stem}-answer.md")
(pack / "briefs").mkdir()
for kind, player in (("explorer", "moss"), ("reader", "tarn"), ("visual", "vale")):
    shutil.copy2(here / f"brief-{player}.txt", pack / "briefs" / f"{kind}-as-given-to-{player}.txt")
(pack / "harness").mkdir()
for name in ("facilitator.mjs", "player.ps1", "run-player.ps1", "launch-batch.ps1", "start-drivers.ps1", "briefs.py", "score.py", "export.py", "replay.py", "run_kiro.py", "package.py"):
    shutil.copy2(here / name, pack / "harness" / name)
frames = 0
for row in json.loads((here / "results.json").read_text(encoding="utf-8")):
    player = row["player"].lower()
    folder = pack / player
    folder.mkdir()
    journal = next((tide / "evidence/gameplay").glob(f"hook-marker-round*/{player}/gestures.json"))
    shutil.copy2(journal, folder / "gestures.json")
    shutil.copy2(journal.with_name("build.txt"), folder / "build.txt")
    steps = {row["firstAttachStep"] - 1, row["firstAttachStep"]}
    if row["firstMissStep"]:
        steps |= {row["firstMissStep"] - 1, row["firstMissStep"]}
    for step in sorted(steps):
        shutil.copy2(here / "frames" / player / f"{step:03}.jpg", folder / f"{step:03}.jpg")
        frames += 1
# One recorded moment from 26 November, and the same inputs replayed on Kiro's final build.
(pack / "replay").mkdir()
from PIL import Image
recorded = next(Path("C:/Dev/Kiro/Production/touch-study-20261126/sessions").glob("persona-*/lark"))
shots = next((here / "replay2").glob("persona-*/replay-lark"))
for step in ("022", "035"):
    for source, label in ((recorded, "as-recorded"), (shots, "with-marker")):
        with Image.open(source / f"{step}.png") as im:
            im.convert("RGB").save(pack / "replay" / f"lark-{step}-{label}.jpg", quality=88)
size = sum(f.stat().st_size for f in pack.rglob("*") if f.is_file())
print("package:", sum(1 for f in pack.rglob("*") if f.is_file()), "files,", frames, "player frames,", round(size / 1e6, 1), "MB")
for dest in (jam / "evidence/tidewire-hook-marker-20261128", tide / "evidence/gameplay/hook-marker-20261128"):
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(pack, dest)
    print("copied to", dest)
