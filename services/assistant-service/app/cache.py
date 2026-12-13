"""Optional Redis cache for gift answers. Same question → same answer, without calling the LLM.

If REDIS_URL is empty or Redis is down, the service still works; it just asks the LLM every time.
"""

from __future__ import annotations

import hashlib
import json
import logging
from typing import Any

import redis.asyncio as aioredis

log = logging.getLogger("assistant.cache")

# Bump the version when the prompt or answer format changes, so old cached answers are not served.
PREFIX = "km:assistant:v2"


def cache_key(*, age: int, budget: int, interests: str, category: str, model: str) -> str:
    """Normalised request + model → key. Changing the model never serves old answers."""
    normal = json.dumps(
        {
            "age": age,
            "budget": budget,
            "interests": " ".join(interests.lower().split()),
            "category": category,
            "model": model,
        },
        sort_keys=True,
    )
    return f"{PREFIX}:{hashlib.sha256(normal.encode()).hexdigest()[:32]}"


class Cache:
    def __init__(self, url: str, ttl: int):
        self.ttl = ttl
        self._client: aioredis.Redis | None = (
            aioredis.from_url(url, socket_connect_timeout=2, socket_timeout=2) if url else None
        )

    @property
    def enabled(self) -> bool:
        return self._client is not None

    async def get(self, key: str) -> dict[str, Any] | None:
        if not self._client:
            return None
        try:
            raw = await self._client.get(key)
        except Exception as e:  # cache outage must not break recommendations
            log.warning("redis GET failed: %s", e)
            return None
        return json.loads(raw) if raw else None

    async def set(self, key: str, value: dict[str, Any]) -> None:
        if not self._client:
            return
        try:
            await self._client.set(key, json.dumps(value), ex=self.ttl)
        except Exception as e:
            log.warning("redis SET failed: %s", e)

    async def health(self) -> dict[str, Any]:
        if not self._client:
            return {"ok": False, "redis": "disabled"}
        try:
            await self._client.ping()
            return {"ok": True, "redis": "connected"}
        except Exception as e:
            return {"ok": False, "redis": "error", "detail": str(e)}

    async def close(self) -> None:
        if self._client:
            await self._client.aclose()
