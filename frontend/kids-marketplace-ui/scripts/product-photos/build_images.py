"""Build the catalogue images from the photos chosen in photos.json (needs Pillow).

For each product: download the chosen Wikimedia Commons photo, crop it to the
card shape (480x538) and save it as src/assets/products/catalog/<id>.jpg.
Books get a cover treatment (spine, title band, age label) so they read as books.
Also writes src/assets/products/catalog/credits.json (shown on the product page)
and CREDITS.md next to this script, because CC BY / CC BY-SA photos must be
credited, with a note that they were cropped.

    python build_images.py            # every product in photos.json
    python build_images.py bk-009 ...  # just these
"""

import json
import re
import sys
import textwrap
from pathlib import Path

from commons import CACHE, cache_name, download
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = Path(__file__).parent
UI = HERE.parent.parent
SEED = UI.parent.parent / "db" / "kids_marketplace_init.js"
OUT = UI / "src" / "assets" / "products" / "catalog"
CACHE_DIR = CACHE / "thumbs"  # shared with make_sheets.py
W, H = 480, 538
FONTS = Path("/usr/share/fonts/truetype/dejavu")

# One cover colour per book subcategory.
COVER = {
    "board-books": (226, 84, 104),
    "picture-books": (233, 128, 38),
    "early-readers": (46, 150, 96),
    "chapter-books": (54, 82, 160),
    "activity-books": (140, 72, 170),
    "non-fiction": (20, 120, 140),
}
LABEL = {
    "board-books": "BOARD BOOK",
    "picture-books": "PICTURE BOOK",
    "early-readers": "EARLY READER",
    "chapter-books": "CHAPTER BOOK",
    "activity-books": "ACTIVITY BOOK",
    "non-fiction": "NON-FICTION",
}


def seed_products():
    """id -> (name, subcategory, ageMin, ageMax), read from the Mongo seed rows."""
    rx = re.compile(r"\['((?:bk|ty|cl)-\d{3})', (\"|')(.+?)\2, '([a-z-]+)', \d+, (\d+), (\d+),")
    out = {}
    for m in rx.finditer(SEED.read_text(encoding="utf-8")):
        out[m.group(1)] = (m.group(3).replace("\\'", "'"), m.group(4), int(m.group(5)), int(m.group(6)))
    return out


def fetch(url):
    return download(url, CACHE_DIR / cache_name(url))


def crop(photo, focus):
    img = ImageOps.exif_transpose(Image.open(fetch(photo["thumb"]))).convert("RGB")
    return ImageOps.fit(img, (W, H), Image.LANCZOS, centering=tuple(focus))


def book_cover(img, name, subcategory, age_min, age_max):
    colour = COVER.get(subcategory, (80, 80, 80))
    img = img.copy()
    draw = ImageDraw.Draw(img, "RGBA")

    # Title band: the biggest font, then the fewest lines (at most three), that fit the width.
    title_font, lines = None, []
    for size in (40, 36, 32, 28, 25):
        font = ImageFont.truetype(str(FONTS / "DejaVuSerif-Bold.ttf"), size)
        for width in range(40, 7, -1):
            wrapped = textwrap.wrap(name, width)
            if all(draw.textlength(l, font=font) <= W - 80 for l in wrapped):
                if len(wrapped) <= 3:
                    title_font, lines = font, wrapped
                break
        if title_font:
            break
    line_h = title_font.size + 8
    band_h = len(lines) * line_h + 56
    band_top = H - band_h
    # A soft fade from the photo into the band.
    fade = Image.new("L", (1, 60))
    for y in range(60):
        fade.putpixel((0, y), int(255 * y / 59))
    fade = fade.resize((W, 60))
    img.paste(Image.new("RGB", (W, 60), colour), (0, band_top - 60), fade)
    draw.rectangle([0, band_top, W, H], fill=colour + (255,))
    y = band_top + 18
    for line in lines:
        draw.text((48, y), line, font=title_font, fill="white")
        y += line_h

    # Subcategory and age label at the top.
    small = ImageFont.truetype(str(FONTS / "DejaVuSans-Bold.ttf"), 15)
    age = f"AGES {age_min}+" if age_max >= 12 and age_min > 0 else f"AGES {age_min}-{age_max}"
    label = f"{LABEL.get(subcategory, 'BOOK')}  ·  {age}"
    lw = draw.textlength(label, font=small)
    draw.rounded_rectangle([40, 18, 40 + lw + 24, 48], radius=15, fill=(255, 255, 255, 225))
    draw.text((52, 24), label, font=small, fill=colour)

    # Spine: a dark strip with a light crease, so the image reads as a book.
    spine = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(spine)
    for x in range(28):
        sd.line([(x, 0), (x, H)], fill=(0, 0, 0, int(120 - x * 3.5)))
    sd.line([(28, 0), (28, H)], fill=(255, 255, 255, 90), width=2)
    img = Image.alpha_composite(img.convert("RGBA"), spine.filter(ImageFilter.GaussianBlur(0.6)))
    return img.convert("RGB")


def main(ids):
    photos = json.loads((HERE / "photos.json").read_text(encoding="utf-8"))
    products = seed_products()
    ids = ids or sorted(photos)
    OUT.mkdir(parents=True, exist_ok=True)
    for pid in ids:
        photo = photos[pid]
        # Book titles cover the bottom of the photo, so books keep more of its top.
        default_focus = [0.5, 0.35] if pid.startswith("bk-") else [0.5, 0.5]
        img = crop(photo, photo.get("focus", default_focus))
        if pid.startswith("bk-"):
            img = book_cover(img, *products[pid])
        img.save(OUT / f"{pid}.jpg", "JPEG", quality=80, optimize=True, progressive=True)
        print(pid, products[pid][0])

    # Credits for every product that has a photo (not only the ones just built).
    credits = {
        pid: {k: photos[pid][k] for k in ("author", "license", "licenseUrl", "source")}
        for pid in sorted(photos)
    }
    (OUT / "credits.json").write_text(json.dumps(credits, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    lines = [
        "# Product photo credits",
        "",
        "Every product photo comes from Wikimedia Commons under a free licence.",
        "Photos were cropped and resized; book photos also have a title band added.",
        "The product names are invented, so a photo shows a similar item, not the exact product.",
        "",
        "| Product | Photo | Author | Licence |",
        "| --- | --- | --- | --- |",
    ]
    for pid in sorted(photos):
        p = photos[pid]
        name = products.get(pid, ("?",))[0].replace("|", "/")
        author = p["author"].replace("|", "/")
        lic = f"[{p['license']}]({p['licenseUrl']})" if p["licenseUrl"] else p["license"]
        lines.append(f"| {pid} {name} | [{p['file'].removeprefix('File:')}]({p['source']}) | {author} | {lic} |")
    (HERE / "CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
