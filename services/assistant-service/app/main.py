"""KidzCart Gift Helper — FastAPI service.

  POST /assistant/gift-ideas   {age, budget, interests, category} → 3 picks with reasons
  GET  /health                 is the process up? (no dependency checks)
  GET  /health/deps            product API, LLM and Redis checks (503 if a required one fails)
  GET  /assistant/health       same as /health/deps, reachable through Nginx (/api/assistant/health)

Flow for one request:
  1. Redis cache (same question → same answer)
  2. Product API: GET /products?age=&maxPrice=&category=&inStock=true   (the database filters)
  3. Keyword shortlist of the best candidates (catalog.py)
  4. LLM chooses and explains (llm.py); its answer is checked against the shortlist
  5. If the LLM fails or times out: rule-based picks, marked source="fallback"
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Any, Literal

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from . import catalog
from .cache import Cache, cache_key
from .config import Settings
from .llm import LlmError, Provider, build_messages, make_provider, parse_picks

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("assistant")

SERVICE = "assistant-service"


class GiftRequest(BaseModel):
    age: int = Field(ge=0, le=12, description="Child's age in years")
    budget: int = Field(ge=99, le=10000, description="Maximum price per gift in rupees")
    interests: str = Field(default="", max_length=200, description="What the child likes, in the parent's words")
    category: Literal["any", "books", "toys", "clothes"] = "any"

    @field_validator("interests")
    @classmethod
    def tidy(cls, v: str) -> str:
        return " ".join(v.split())


def fallback_reason(p: dict[str, Any], interests: str) -> str:
    tags, _ = catalog.interest_terms(interests)
    matched = [t for t in (p.get("tags") or []) if t in tags]
    parts = []
    if p.get("ageMin") is not None:
        parts.append(f"Made for ages {p['ageMin']}–{p['ageMax']}")
    if matched:
        parts.append(f"great for a child who likes {', '.join(matched)}")
    parts.append(f"₹{p['price']}, within your budget")
    return "; ".join(parts) + "."


def create_app(
    settings: Settings | None = None,
    *,
    http: httpx.AsyncClient | None = None,
    provider: Provider | None = None,
    cache: Cache | None = None,
) -> FastAPI:
    """Build the app. Tests pass fakes for http/provider/cache; production builds the real ones."""
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        client = http or httpx.AsyncClient(timeout=httpx.Timeout(10.0))
        app.state.http = client
        app.state.provider = provider or make_provider(settings, client)
        app.state.cache = cache or Cache(settings.redis_url, settings.cache_ttl)
        log.info(
            "started: provider=%s model=%s products=%s cache=%s",
            app.state.provider.name,
            app.state.provider.model,
            settings.product_api_url,
            "on" if app.state.cache.enabled else "off",
        )
        yield
        if http is None:
            await client.aclose()
        if cache is None:
            await app.state.cache.close()

    app = FastAPI(title="KidzCart Gift Helper", version="1.0.0", lifespan=lifespan)

    @app.get("/health")
    async def health(request: Request) -> dict[str, Any]:
        p = request.app.state.provider
        return {"ok": True, "service": SERVICE, "provider": p.name, "model": p.model}

    async def deps(request: Request) -> JSONResponse:
        state = request.app.state
        try:
            res = await state.http.get(f"{settings.product_api_url}/health", timeout=5)
            products = {"ok": res.status_code == 200, "url": settings.product_api_url}
        except httpx.HTTPError as e:
            products = {"ok": False, "url": settings.product_api_url, "detail": str(e)}
        llm = await state.provider.health()
        redis = await state.cache.health()
        ok = products["ok"] and llm["ok"]  # Redis is optional
        body = {"ok": ok, "service": SERVICE, "products": products, "llm": llm, "redis": redis}
        return JSONResponse(body, status_code=200 if ok else 503)

    app.add_api_route("/health/deps", deps, methods=["GET"])
    app.add_api_route("/assistant/health", deps, methods=["GET"])

    @app.post("/assistant/gift-ideas")
    async def gift_ideas(req: GiftRequest, request: Request, response: Response):
        started = time.perf_counter()
        state = request.app.state
        provider: Provider = state.provider

        key = cache_key(
            age=req.age, budget=req.budget, interests=req.interests, category=req.category, model=provider.model
        )
        cached = await state.cache.get(key)
        if cached:
            response.headers["X-Cache"] = "HIT"
            log.info("gift-ideas age=%s budget=%s category=%s source=cache", req.age, req.budget, req.category)
            return cached
        response.headers["X-Cache"] = "MISS" if state.cache.enabled else "BYPASS"

        try:
            candidates = await catalog.fetch_candidates(
                state.http, settings.product_api_url, age=req.age, budget=req.budget, category=req.category
            )
        except (httpx.HTTPError, ValueError) as e:
            log.error("product API failed: %s", e)
            return JSONResponse(
                {"message": "The product catalogue is not reachable right now. Please try again."},
                status_code=503,
            )

        base = {"provider": provider.name, "model": provider.model, "candidates": len(candidates)}
        if not candidates:
            return {
                **base,
                "picks": [],
                "summary": "Nothing in the shop matches that age and budget yet. Try a higher budget or another category.",
                "source": "none",
                "tookMs": round((time.perf_counter() - started) * 1000),
            }

        short = catalog.shortlist(candidates, req.interests, settings.shortlist_size)
        by_id = {p["id"]: p for p in short}

        source = "llm"
        try:
            messages = build_messages(
                age=req.age, budget=req.budget, interests=req.interests, candidates=short, picks=settings.picks
            )
            raw = await provider.complete(messages)
            chosen, summary = parse_picks(raw, list(by_id), settings.picks)
        except LlmError as e:
            log.warning("LLM unavailable, using rule-based picks: %s", e)
            source = "fallback"
            chosen = [{"id": p["id"], "reason": fallback_reason(p, req.interests)} for p in short[: settings.picks]]
            summary = "Top-rated matches for this age and budget (the AI helper is busy, so these are picked by rules)."

        body = {
            **base,
            "picks": [{"product": by_id[c["id"]], "reason": c["reason"]} for c in chosen],
            "summary": summary or "Here are some ideas that fit the age and budget.",
            "source": source,
            "tookMs": round((time.perf_counter() - started) * 1000),
        }
        if source == "llm":
            await state.cache.set(key, body)
        log.info(
            "gift-ideas age=%s budget=%s category=%s candidates=%s source=%s took=%sms",
            req.age,
            req.budget,
            req.category,
            len(candidates),
            source,
            body["tookMs"],
        )
        return body

    return app


app = create_app()
