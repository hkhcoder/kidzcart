"""Contact sheets for reviewing product photos by eye (needs Pillow).

    python make_sheets.py picks              # the current pick for every product, 30 per sheet
    python make_sheets.py options bk-009 ...  # up to 8 candidates per product, 5 products per sheet

Sheets are written to .cache/sheets/ (or $PHOTO_CACHE/sheets/). The current pick is the photos.json entry
if there is one, otherwise the first candidate in candidates.json.
"""

import json
import os
import sys
from pathlib import Path

from commons import CACHE, cache_name, download
from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).parent
CACHE_DIR = CACHE / "thumbs"
TILE_W, TILE_H, LABEL_H = 200, 224, 34
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13)


def fetch(url):
    # The same 960px file build_images.py uses: Commons serves it quickly, and
    # the build can then reuse the download.
    return download(url, CACHE_DIR / cache_name(url))


def tile(url, label):
    canvas = Image.new("RGB", (TILE_W, TILE_H + LABEL_H), "white")
    try:
        img = ImageOps.fit(Image.open(fetch(url)).convert("RGB"), (TILE_W, TILE_H))
        canvas.paste(img, (0, 0))
    except Exception as exc:  # show the failure on the sheet instead of stopping
        ImageDraw.Draw(canvas).text((6, 6), f"error: {exc}"[:60], fill="red", font=FONT)
    ImageDraw.Draw(canvas).text((6, TILE_H + 8), label, fill="black", font=FONT)
    return canvas


def sheet(tiles, path, cols=6):
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new("RGB", (cols * (TILE_W + 6), rows * (TILE_H + LABEL_H + 6)), "#ccc")
    for i, t in enumerate(tiles):
        out.paste(t, ((i % cols) * (TILE_W + 6), (i // cols) * (TILE_H + LABEL_H + 6)))
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path, quality=80)
    print(path)


def main(mode, ids):
    candidates = json.loads((HERE / "candidates.json").read_text(encoding="utf-8"))
    photos_path = HERE / "photos.json"
    photos = json.loads(photos_path.read_text(encoding="utf-8")) if photos_path.exists() else {}
    if mode == "picks":
        ids = ids or sorted(candidates)
        tiles = []
        for pid in ids:
            pick = photos.get(pid) or (candidates.get(pid) or [None])[0]
            if pick:
                tiles.append(tile(pick["thumb"], pid))
        for n in range(0, len(tiles), 30):
            sheet(tiles[n : n + 30], CACHE / "sheets" / f"picks-{n // 30 + 1:02d}.jpg")
    else:
        # One row of up to OPTIONS (default 8) candidates per product, 5 products per sheet.
        per_row = int(os.environ.get("OPTIONS", 8))
        for n in range(0, len(ids), 5):
            tiles = []
            for pid in ids[n : n + 5]:
                row = [tile(c["thumb"], f"{pid} #{i}") for i, c in enumerate(candidates.get(pid, [])[:per_row])]
                tiles += row + [Image.new("RGB", (TILE_W, TILE_H + LABEL_H), "#ccc")] * (per_row - len(row))
            sheet(tiles, CACHE / "sheets" / f"options-{ids[n]}.jpg", cols=per_row)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
