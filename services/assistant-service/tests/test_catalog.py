import asyncio

from app import catalog
from tests.conftest import PRODUCTS, ProductApi


def test_interest_words_map_to_catalogue_tags():
    tags, _ = catalog.interest_terms("She loves dinosaurs, planets and drawing!")
    assert {"dinosaurs", "space", "art"} <= tags


def test_filler_words_are_ignored():
    tags, keywords = catalog.interest_terms("my 6 year old son likes the")
    assert tags == set() and keywords == set()


def test_shortlist_puts_the_best_interest_match_first():
    short = catalog.shortlist(PRODUCTS, "space and science", size=3)
    assert short[0]["id"] == "ty-014"  # space + science tags
    assert short[1]["id"] == "bk-022"  # space tag
    assert len(short) == 3


def test_shortlist_without_interests_uses_rating():
    short = catalog.shortlist(PRODUCTS, "", size=2)
    assert [p["id"] for p in short] == ["ty-018", "bk-022"]


def test_fetch_candidates_lets_the_database_filter_age_budget_and_stock():
    api = ProductApi()

    async def run():
        async with api.client() as client:
            return await catalog.fetch_candidates(client, "http://product.test", age=6, budget=600, category="toys")

    items = asyncio.run(run())
    assert api.queries == [
        {"age": "6", "maxPrice": "600", "inStock": "true", "sort": "rating", "limit": "100", "category": "toys", "page": "1"}
    ]
    assert [p["id"] for p in items] == ["ty-014", "ty-026"]


def test_fetch_candidates_for_any_category_sends_no_category():
    api = ProductApi()

    async def run():
        async with api.client() as client:
            return await catalog.fetch_candidates(client, "http://product.test", age=6, budget=5000, category="any")

    asyncio.run(run())
    assert "category" not in api.queries[0]


def _many(n):
    return [
        {"id": f"ty-{i:03d}", "name": f"Toy {i}", "category": "toys", "price": 100, "ageMin": 0, "ageMax": 12}
        for i in range(n)
    ]


def test_fetch_candidates_reads_more_pages_when_a_page_is_full():
    api = ProductApi(_many(250))

    async def run():
        async with api.client() as client:
            return await catalog.fetch_candidates(client, "http://product.test", age=6, budget=5000, category="any")

    items = asyncio.run(run())
    assert [q["page"] for q in api.queries] == ["1", "2", "3"]
    assert len(items) == 250 and len({p["id"] for p in items}) == 250


def test_fetch_candidates_stops_after_the_page_limit():
    api = ProductApi(_many(450))

    async def run():
        async with api.client() as client:
            return await catalog.fetch_candidates(client, "http://product.test", age=6, budget=5000, category="any")

    items = asyncio.run(run())
    assert len(api.queries) == catalog.MAX_PAGES
    assert len(items) == catalog.MAX_PAGES * catalog.PAGE_SIZE
