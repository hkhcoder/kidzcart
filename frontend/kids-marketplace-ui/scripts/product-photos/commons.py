"""Polite downloads from Wikimedia Commons: a descriptive User-Agent, a pause
between requests, and back-off when the server answers 429 Too Many Requests."""

import os
import sys
import time
import urllib.request
from pathlib import Path

USER_AGENT = "CatalogPhotoFinder/1.0 (educational demo shop; python-urllib)"
PAUSE_SECONDS = 1.0
# Downloads and contact sheets. Override with PHOTO_CACHE, e.g. to keep them on a
# VM's own disk when this folder is a VirtualBox shared folder.
CACHE = Path(os.environ.get("PHOTO_CACHE") or Path(__file__).parent / ".cache")


def download(url: str, target: Path) -> Path:
    """Save url to target once; later calls reuse the file."""
    if target.exists():
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(6):
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                data = res.read()
            break
        except Exception as exc:
            code = getattr(exc, "code", None)
            if attempt == 5 or (code is not None and code != 429 and code < 500):
                raise  # a 404 or 422 will not get better by waiting
            wait = 30 * (attempt + 1)
            retry_after = getattr(exc, "headers", None) and exc.headers.get("Retry-After")
            if retry_after and retry_after.isdigit():
                wait = max(wait, int(retry_after))
            print(f"  {exc}; waiting {wait}s", file=sys.stderr)
            time.sleep(wait)
    tmp = target.with_suffix(target.suffix + ".part")
    tmp.write_bytes(data)
    tmp.replace(target)
    time.sleep(PAUSE_SECONDS)
    return target


def cache_name(url: str) -> str:
    return url.rsplit("/", 1)[-1][-120:]
