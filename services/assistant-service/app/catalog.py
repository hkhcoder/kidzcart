"""Step 1 of a gift recommendation: get candidates from the product API and shortlist them.

The database does the hard filtering (age, budget, category, in stock) through
GET /products; this module then scores the candidates against the parent's
interests with simple keyword rules. Only the short list goes to the LLM, so
the prompt stays small and the LLM can only choose real, suitable products.
"""

from __future__ import annotations

import re
from typing import Any

import httpx

Product = dict[str, Any]

# Everyday words parents type → catalogue tags.
SYNONYMS: dict[str, str] = {
    "dinosaur": "dinosaurs", "dino": "dinosaurs", "dinos": "dinosaurs",
    "planet": "space", "planets": "space", "star": "space", "stars": "space",
    "rocket": "space", "rockets": "space", "astronaut": "space", "moon": "space",
    "drawing": "art", "draw": "art", "painting": "art", "paint": "art", "colouring": "art",
    "coloring": "art", "craft": "crafts",
    "lego": "building", "blocks": "building", "build": "building", "construction": "building",
    "football": "sports", "cricket": "sports", "running": "sports", "sport": "sports",
    "reading": "reading", "read": "reading", "books": "reading", "stories": "reading", "story": "reading",
    "robot": "robots", "coding": "coding", "programming": "coding", "code": "coding",
    "computer": "coding", "computers": "coding",
    "animal": "animals", "pets": "animals", "pet": "animals", "bugs": "nature", "insects": "nature",
    "experiments": "science", "experiment": "science", "chemistry": "science", "physics": "science",
    "maths": "numbers", "math": "numbers", "counting": "numbers",
    "singing": "music", "songs": "music", "instrument": "music", "drums": "music",
    "sleep": "bedtime", "night": "bedtime", "cars": "vehicles", "car": "vehicles",
    "trucks": "vehicles", "trains": "vehicles", "train": "vehicles",
    "ocean": "sea", "beach": "sea", "swimming": "sea", "fish": "sea",
    "cook": "cooking", "baking": "cooking", "kitchen": "cooking",
    "cold": "winter", "snow": "winter", "rain": "rainy", "monsoon": "rainy",
    "festival": "festive", "diwali": "festive", "eid": "festive", "wedding": "festive",
    "birthday": "party", "maps": "geography", "map": "geography", "countries": "geography",
    "mystery": "mystery", "detective": "mystery", "funny": "humour", "jokes": "humour",
    "baby": "baby", "newborn": "baby", "toddler": "baby",
    "outside": "outdoor", "garden": "outdoor", "puzzle": "puzzles",
}

STOP_WORDS = {
    "the", "and", "a", "an", "of", "for", "to", "in", "on", "with", "likes", "like", "loves",
    "love", "she", "he", "they", "my", "our", "is", "who", "very", "really", "into", "enjoys",
    "kid", "kids", "child", "son", "daughter", "girl", "boy", "year", "years", "old", "gift",
    "present", "something", "some", "lot", "lots", "also", "things", "stuff", "about",
}


def interest_terms(text: str) -> tuple[set[str], set[str]]:
    """Split free text into (catalogue tags, other keywords)."""
    words = re.findall(r"[a-z]+", text.lower())
    tags: set[str] = set()
    keywords: set[str] = set()
    for w in words:
        if w in STOP_WORDS or len(w) < 3:
            continue
        if w in SYNONYMS:
            tags.add(SYNONYMS[w])
        else:
            tags.add(w)  # many interests are already tag names (science, music, …)
            keywords.add(w.rstrip("s") if len(w) > 4 else w)
    return tags, keywords


def score(product: Product, tags: set[str], keywords: set[str]) -> float:
    """Higher is a better match. Tags count most, then words in the name/description."""
    product_tags = set(product.get("tags") or [])
    text = f"{product.get('name', '')} {product.get('description', '')}".lower()
    points = 3.0 * len(product_tags & tags)
    points += sum(1.0 for k in keywords if re.search(rf"\b{re.escape(k)}", text))
    # Rating only breaks ties between equally good matches.
    points += float(product.get("rating") or 0) / 10
    return points


def shortlist(products: list[Product], interests: str, size: int) -> list[Product]:
    tags, keywords = interest_terms(interests)
    ranked = sorted(products, key=lambda p: (-score(p, tags, keywords), p.get("price", 0)))
    return ranked[:size]


PAGE_SIZE = 100  # the most the product API returns per page
MAX_PAGES = 3  # 300 products: enough for the whole catalogue in one category


async def fetch_candidates(
    client: httpx.AsyncClient, base_url: str, *, age: int, budget: int, category: str
) -> list[Product]:
    """Products for this age, within budget and in stock, best rated first.

    Reads up to MAX_PAGES pages, so a broad request ("any" category, big budget)
    still sees the whole matching catalogue before the keyword shortlist.
    """
    params: dict[str, str | int] = {
        "age": age,
        "maxPrice": budget,
        "inStock": "true",
        "sort": "rating",
        "limit": PAGE_SIZE,
    }
    if category != "any":
        params["category"] = category
    items: list[Product] = []
    for page in range(1, MAX_PAGES + 1):
        res = await client.get(f"{base_url}/products", params={**params, "page": page})
        res.raise_for_status()
        data = res.json()
        if not isinstance(data, list):
            raise ValueError("product API did not return a list")
        items.extend(data)
        if len(data) < PAGE_SIZE:
            break
    return items
