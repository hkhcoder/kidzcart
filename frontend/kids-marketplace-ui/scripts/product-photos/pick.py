"""Record the chosen photo for products in photos.json.

    python pick.py bk-001:4 bk-002:1   # candidate #4 for bk-001, #1 for bk-002 (numbers as on the sheets)
    python pick.py bk-003 bk-004       # candidate #0
    python pick.py bk-009:2@0.5,0.2     # also set the crop focus (x,y from 0 to 1; default centre)
    python pick.py ty-044:3/ty-043      # candidate #3 of another product's search
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).parent


def main(args):
    candidates = json.loads((HERE / "candidates.json").read_text(encoding="utf-8"))
    path = HERE / "photos.json"
    photos = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    for arg in args:
        arg, _, focus = arg.partition("@")
        arg, _, source = arg.partition("/")
        pid, _, index = arg.partition(":")
        choice = dict(candidates[source or pid][int(index or 0)])
        if focus:
            choice["focus"] = [float(v) for v in focus.split(",")]
        photos[pid] = choice
        print(pid, "->", choice["file"])
    path.write_text(json.dumps(dict(sorted(photos.items())), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1:])
