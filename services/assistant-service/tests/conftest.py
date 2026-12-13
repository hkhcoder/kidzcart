"""Shared fakes: a fake product API (httpx MockTransport), a scripted LLM and an in-memory cache.
No network, Ollama, Redis or product service is needed to run the tests."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest

from app.config import Settings
from app.llm import LlmError

PRODUCTS = [
    {"id": "ty-018", "name": "My First Coding Robot", "category": "toys", "price": 3999, "ageMin": 5, "ageMax": 9,
     "tags": ["robots", "coding", "stem"], "rating": 4.8, "stock": 10, "description": "Program moves with cards."},
    {"id": "bk-022", "name": "Rocket Rex Goes to Mars", "category": "books", "price": 169, "ageMin": 5, "ageMax": 8,
     "tags": ["space", "dinosaurs", "reading"], "rating": 4.6, "stock": 42, "description": "A dinosaur astronaut."},
    {"id": "ty-014", "name": "Solar System Puzzle", "category": "toys", "price": 599, "ageMin": 6, "ageMax": 9,
     "tags": ["puzzles", "space", "science"], "rating": 4.6, "stock": 33, "description": "Fact poster included."},
    {"id": "cl-008", "name": "Dinosaur Print Cotton T-Shirt", "category": "clothes", "price": 399, "ageMin": 3,
     "ageMax": 8, "tags": ["dinosaurs", "summer"], "rating": 4.5, "stock": 74, "description": "Dinosaur print."},
    {"id": "ty-026", "name": "Jumbo Crayons", "category": "toys", "price": 199, "ageMin": 2, "ageMax": 6,
     "tags": ["art", "colours"], "rating": 4.3, "stock": 95, "description": "Thick crayons."},
]


def settings(**overrides: Any) -> Settings:
    base = dict(
        product_api_url="http://product.test",
        llm_provider="ollama",
        ollama_url="http://ollama.test",
        ollama_model="test-model",
        ollama_keep_alive="5m",
        bedrock_model_id="amazon.nova-micro-v1:0",
        aws_region="us-east-1",
        llm_timeout=5.0,
        redis_url="",
        cache_ttl=60,
        shortlist_size=4,
        picks=3,
    )
    base.update(overrides)
    return Settings(**base)


class ProductApi:
    """Fake GET /products and /health of the product service; records the query of each call."""

    def __init__(self, products: list[dict[str, Any]] | None = None, fail: bool = False):
        self.products = PRODUCTS if products is None else products
        self.fail = fail
        self.queries: list[dict[str, str]] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.fail:
            raise httpx.ConnectError("connection refused", request=request)
        if request.url.path == "/health":
            return httpx.Response(200, json={"ok": True})
        if request.url.path == "/products":
            q = dict(request.url.params)
            self.queries.append(q)
            items = [
                p for p in self.products
                if p["price"] <= int(q.get("maxPrice", 10**9))
                and p["ageMin"] <= int(q.get("age", 0)) <= p["ageMax"]
                and q.get("category", p["category"]) == p["category"]
            ]
            if "limit" in q:
                limit, page = int(q["limit"]), int(q.get("page", 1))
                items = items[(page - 1) * limit : page * limit]
            return httpx.Response(200, json=items)
        return httpx.Response(404, json={"message": "not found"})

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handler))


class ScriptedLlm:
    """Returns a fixed reply (str) or raises LlmError; records the messages it was sent."""

    name = "fake"
    model = "fake-model"

    def __init__(self, reply: str | Exception = "", healthy: bool = True):
        self.reply = reply
        self.healthy = healthy
        self.calls: list[list[dict[str, str]]] = []

    async def complete(self, messages: list[dict[str, str]]) -> str:
        self.calls.append(messages)
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply

    async def health(self) -> dict[str, Any]:
        return {"ok": self.healthy, "provider": self.name}


class MemoryCache:
    enabled = True

    def __init__(self) -> None:
        self.data: dict[str, dict[str, Any]] = {}

    async def get(self, key: str) -> dict[str, Any] | None:
        return self.data.get(key)

    async def set(self, key: str, value: dict[str, Any]) -> None:
        self.data[key] = json.loads(json.dumps(value))

    async def health(self) -> dict[str, Any]:
        return {"ok": True, "redis": "memory"}

    async def close(self) -> None:
        pass


def llm_reply(*picks: tuple[str, str], summary: str = "Great picks.") -> str:
    return json.dumps({"picks": [{"id": i, "reason": r} for i, r in picks], "summary": summary})


@pytest.fixture
def product_api() -> ProductApi:
    return ProductApi()


__all__ = ["PRODUCTS", "settings", "ProductApi", "ScriptedLlm", "MemoryCache", "llm_reply", "LlmError"]
