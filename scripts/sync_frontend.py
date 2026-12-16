"""Copy the panorama front end from a Research Cockpit checkout into demo/assets.

The demo runs the same front-end files as the reference implementation. Only the
absolute asset routes change, so the page also works below a GitHub Pages
project path. Every copied file must pass the privacy scan afterwards.

Usage: python scripts/sync_frontend.py <path to research-dashboard>
"""
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / "demo" / "assets"

PANORAMA = ["offline-image.js", "model.js", "media.js", "scene.js", "graph.js",
            "editorial.js", "review.js", "panorama.js", "force-worker.js", "panorama.css"]
VENDOR = ["d3-dispatch.min.js", "d3-quadtree.min.js", "d3-timer.min.js", "d3-force.min.js",
          "pixi.min.js", "pixi-csp.min.js", "atlas-serif.woff2",
          "d3-dispatch.LICENSE", "d3-quadtree.LICENSE", "d3-timer.LICENSE", "d3-force.LICENSE",
          "pixi.LICENSE", "NotoSerif.LICENSE"]
SHELL = ["cockpit.css"]

# Absolute routes of the local service, rewritten relative to the demo page or stylesheet.
ROUTES = {
    "panorama.css": [('url("/assets/vendor/', 'url("../vendor/')],
    "graph.js": [("'/assets/panorama/force-worker.js'", "'assets/panorama/force-worker.js'")],
    "model.js": [("'/assets/panorama/model.js'", "'assets/panorama/model.js'")],
    "review.js": [("'/assets/vendor/pdfjs/", "'assets/vendor/pdfjs/")],
}


def copy(source, target, routes=()):
    target.parent.mkdir(parents=True, exist_ok=True)
    if not routes:
        shutil.copyfile(source, target)
        return
    text = source.read_text(encoding="utf-8")
    for old, new in routes:
        if old not in text:
            raise SystemExit(f"{source.name}: route {old!r} not found; update ROUTES")
        text = text.replace(old, new)
    target.write_text(text, encoding="utf-8", newline="\n")


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    root = Path(sys.argv[1]).resolve()
    for name in PANORAMA:
        copy(root / "assets/panorama" / name, OUT / "panorama" / name, ROUTES.get(name, ()))
    for name in VENDOR:
        copy(root / "assets/vendor" / name, OUT / "vendor" / name)
    for name in SHELL:
        copy(root / name, OUT / name)
    print(f"copied {len(PANORAMA) + len(VENDOR) + len(SHELL)} files to {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
