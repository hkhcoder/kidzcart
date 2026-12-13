"""Search Wikimedia Commons for freely licensed product photos.

For every product id in queries.json this asks the Commons API for photos that
match the query, drops anything that is not freely licensed (CC0, public domain,
CC BY, CC BY-SA), is too small, is marked as trademarked or as showing a person,
or mentions a brand. The survivors go to candidates.json, best first.

A person then reviews the picks (see make_sheets.py) and records the chosen
file for each product in photos.json; build_images.py turns those into the
catalogue images. Only the Python standard library is needed.

    python find_photos.py              # all products missing from candidates.json
    python find_photos.py bk-001 ty-007  # just these (re-search)
"""

import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "CatalogPhotoFinder/1.0 (educational demo shop; python-urllib)"

FREE_LICENSE = re.compile(r"^(cc0|public domain|pd\b|pd-|cc[- ]by(-sa)?[- ]\d)", re.I)
# Brands, characters and logos must not appear in the course catalogue, and the
# shop should not show photos of identifiable people (especially children).
BLOCKED = re.compile(
    r"lego|duplo|barbie|disney|marvel|pixar|mattel|hasbro|fisher[- ]?price|playmobil|"
    r"hot wheels|matchbox|nerf|ikea|nike|adidas|puma|reebok|crocs|converse|vans\b|"
    r"rubik|frisbee|wham-o|meccano|k'nex|brio\b|thomas the|peppa|paw patrol|pok[eé]mon|"
    r"hello kitty|star wars|harry potter|sesame|muppet|nintendo|playstation|xbox|"
    r"logo|trademark|advert|poster|screenshot|packaging|box art",
    re.I,
)
# Checked against the file title only: descriptions and categories often say
# "toy for children", which is fine; a title like "Girl in a raincoat" is not.
PEOPLE = re.compile(
    r"portrait|selfie|\bgirls?\b|\bboys?\b|\bchild|\bkids?\b|toddler|baby girl|baby boy|"
    r"woman|women|\bman\b|\bmen\b|people|person|wearing|wedding|bride|actor|actress|"
    r"celebrity|politician|minister|player|family",
    re.I,
)


def api(params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                return json.load(res)
        except Exception as exc:  # network hiccup or rate limit: back off
            if attempt == 5:
                raise
            wait = 30 * (attempt + 1)
            retry_after = getattr(exc, "headers", None) and exc.headers.get("Retry-After")
            if retry_after and retry_after.isdigit():
                wait = max(wait, int(retry_after))
            print(f"  {exc}; waiting {wait}s", file=sys.stderr)
            time.sleep(wait)


def text(meta, key):
    raw = (meta.get(key) or {}).get("value", "")
    return html.unescape(re.sub(r"<[^>]+>", "", str(raw))).strip()


# Extra words rejected for clothing (see search(strict=True)).
STRICT = re.compile(
    r"model|fashion|runway|catwalk|portrait|actor|singer|dancer|festival|parade|"
    r"drawing|sketch|illustration|painting|engraving|lithograph|cartoon|poster|mockup|logo",
    re.I,
)


def search(query, limit=40, strict=False):
    data = api(
        {
            "action": "query",
            "generator": "search",
            "gsrsearch": f"{query} filetype:bitmap",
            "gsrnamespace": 6,
            "gsrlimit": limit,
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": 960,
            "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|"
            "Categories|Restrictions|ObjectName",
        }
    )
    pages = sorted(data.get("query", {}).get("pages", []), key=lambda p: p.get("index", 0))
    out = []
    for page in pages:
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata") or {}
        license_name = text(meta, "LicenseShortName")
        haystack = " ".join(
            [page["title"], text(meta, "ImageDescription"), text(meta, "Categories"), text(meta, "ObjectName")]
        )
        reasons = []
        if info.get("mime") not in ("image/jpeg", "image/png"):
            reasons.append("format")
        if min(info.get("width", 0), info.get("height", 0)) < 480:
            reasons.append("small")
        if not FREE_LICENSE.search(license_name):
            reasons.append(f"licence {license_name!r}")
        if text(meta, "Restrictions"):
            reasons.append(f"restricted {text(meta, 'Restrictions')}")
        m = BLOCKED.search(haystack)
        if m:
            reasons.append(f"blocked word {m.group(0)!r}")
        m = PEOPLE.search(page["title"])
        if m:
            reasons.append(f"person {m.group(0)!r}")
        if strict:
            # Clothing photos on Commons are mostly of people wearing them, and
            # drawings are no use as product photos: check the whole description.
            m = PEOPLE.search(haystack) or STRICT.search(haystack)
            if m:
                reasons.append(f"strict {m.group(0)!r}")
        if reasons:
            continue
        out.append(
            {
                "file": page["title"],
                "thumb": info.get("thumburl") or info.get("url"),
                "width": info.get("width"),
                "height": info.get("height"),
                "license": license_name,
                "licenseUrl": text(meta, "LicenseUrl"),
                "author": text(meta, "Artist")[:120] or "Unknown author",
                "source": info.get("descriptionurl"),
            }
        )
    return out


def main(argv):
    queries = json.loads((HERE / "queries.json").read_text(encoding="utf-8"))
    cand_path = HERE / "candidates.json"
    candidates = json.loads(cand_path.read_text(encoding="utf-8")) if cand_path.exists() else {}
    ids = argv or [i for i in queries if i not in candidates]
    for n, pid in enumerate(ids, 1):
        found = search(queries[pid], strict=pid.startswith("cl-"))
        candidates[pid] = found[:8]
        print(f"[{n}/{len(ids)}] {pid} {queries[pid]!r}: {len(found)} usable")
        cand_path.write_text(json.dumps(candidates, indent=1, ensure_ascii=False), encoding="utf-8")
        time.sleep(3)  # stay well under the Commons API rate limit


if __name__ == "__main__":
    main(sys.argv[1:])
