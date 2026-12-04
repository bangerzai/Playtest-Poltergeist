import zipfile, json, subprocess, os, tempfile, sys, io, shutil
from PIL import Image
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
# Decodes every frame of the two sample videos, reads the frame number painted in the picture, and compares where
# the player is drawn with where the game reported it for that frame. Run from the repository root.
# Needs Pillow, and ffmpeg on the path or named in FFMPEG.
ff = os.environ.get("FFMPEG", "ffmpeg")
total = match = 0
for name in ("webgl-a", "webgl-b"):
    with zipfile.ZipFile(f"public/captures/{name}.poltergeist.zip") as z:
        c = json.loads(z.read("capture.json"))
        tmp = os.path.join(tempfile.gettempdir(), name + ".webm")
        open(tmp, "wb").write(z.read("video.webm"))
    d = tempfile.mkdtemp()
    subprocess.run([ff, "-y", "-loglevel", "error", "-i", tmp, "-vsync", "0", os.path.join(d, "f%04d.png")], check=True)
    W, H = c["size"]["width"], c["size"]["height"]
    block = W // 20
    cam_y = c["camera"][0]["y"]
    player = next(t for t in c["tracks"] if t["name"] == "player")["samples"]
    def reported(t):
        last = None
        for s in player:
            if s["t"] <= t: last = s
        return last
    found = ok = 0
    worst = 0
    for f in sorted(os.listdir(d)):
        im = Image.open(os.path.join(d, f)).convert("RGB")
        k = 0
        for i in range(20):
            r, g, b = im.getpixel((i * block + block // 2, H + 4))
            if r + g + b > 384: k |= 1 << i
        if k >= len(c["frames"]): continue
        s = reported(c["frames"][k]["t"])
        if not s: continue
        # look for the cream player block on the row through the middle of where it was reported
        y = int(s["y"] - cam_y + s["height"] / 2)
        if not (0 <= y < H): continue
        xs = [x for x in range(W) if sum(abs(a - b) for a, b in zip(im.getpixel((x, y)), (245, 235, 211))) < 70]
        if not xs: continue
        found += 1
        err = abs(min(xs) - s["x"])
        worst = max(worst, err)
        if err <= 1.5: ok += 1
    print(name, "| listed frames", len(c["frames"]), "| frames with the player found on its reported row", found, "| drawn within 1.5 px of the reported x", ok, "| worst", round(worst, 2), "| landing covered key:", [s.get("covered") for s in next(t for t in c["tracks"] if t["name"] == "landing")["samples"]])
    total += found; match += ok
    shutil.rmtree(d); os.remove(tmp)
print("total", match, "of", total)
