"""Turn a frame folder from scripts/capture.cjs into an animated WebP.

Frames arrive only when the page changes, so each frame is held until the next
one's timestamp. Usage: python scripts/animate.py <name.frames> <out.webp> [width]
"""
import json
import sys
from pathlib import Path

from PIL import Image


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    folder, target = Path(sys.argv[1]), Path(sys.argv[2])
    width = int(sys.argv[3]) if len(sys.argv) > 3 else 960
    meta = json.loads((folder / "frames.json").read_text(encoding="utf-8"))
    # Keep at most one frame per 50 ms (20 fps); a dropped frame's time goes to the one before it.
    frames = []
    for f in meta["frames"]:
        if not frames or f["t"] - frames[-1]["t"] >= 0.05:
            frames.append(f)
    if not frames:
        raise SystemExit("no frames")
    images, durations = [], []
    for i, f in enumerate(frames):
        nxt = frames[i + 1]["t"] if i + 1 < len(frames) else f["t"] + 1.2
        ms = max(20, round((nxt - f["t"]) * 1000))
        im = Image.open(folder / f["file"]).convert("RGB")
        if im.width != width:
            im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        images.append(im)
        durations.append(ms)
    images[0].save(target, save_all=True, append_images=images[1:], duration=durations,
                   loop=0, quality=80, method=6)
    total = sum(durations) / 1000
    print(f"{target}: {len(images)} frames, {total:.1f} s, {target.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
