from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import LlmError, MemoryCache, ProductApi, ScriptedLlm, llm_reply, settings

REQUEST = {"age": 6, "budget": 1000, "interests": "space and dinosaurs", "category": "any"}


def client(llm: ScriptedLlm, api: ProductApi | None = None, cache: MemoryCache | None = None) -> TestClient:
    api = api or ProductApi()
    app = create_app(settings(), http=api.client(), provider=llm, cache=cache or MemoryCache())
    return TestClient(app)


def test_llm_picks_are_returned_with_full_product_details():
    llm = ScriptedLlm(llm_reply(("ty-014", "Space puzzle."), ("bk-022", "Dinosaur in space."), summary="Space fan!"))
    with client(llm) as c:
        res = c.post("/assistant/gift-ideas", json=REQUEST)

    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "llm"
    assert body["summary"] == "Space fan!"
    assert [p["product"]["id"] for p in body["picks"]] == ["ty-014", "bk-022"]
    assert body["picks"][0]["product"]["price"] == 599
    assert body["picks"][0]["reason"] == "Space puzzle."
    assert res.headers["x-cache"] == "MISS"


def test_only_products_within_age_and_budget_reach_the_llm():
    llm = ScriptedLlm(llm_reply(("ty-014", "ok")))
    with client(llm) as c:
        c.post("/assistant/gift-ideas", json=REQUEST)

    prompt = llm.calls[0][1]["content"]
    assert "ty-014" in prompt and "bk-022" in prompt
    assert "ty-018" not in prompt  # ₹3,999 is over the ₹1,000 budget


def test_a_repeated_question_is_answered_from_the_cache():
    llm = ScriptedLlm(llm_reply(("ty-014", "ok")))
    cache = MemoryCache()
    with client(llm, cache=cache) as c:
        first = c.post("/assistant/gift-ideas", json=REQUEST)
        second = c.post("/assistant/gift-ideas", json={**REQUEST, "interests": "  Space   and DINOSAURS "})

    assert first.headers["x-cache"] == "MISS"
    assert second.headers["x-cache"] == "HIT"
    assert len(llm.calls) == 1
    assert second.json()["picks"] == first.json()["picks"]


def test_llm_failure_falls_back_to_rule_based_picks():
    llm = ScriptedLlm(LlmError("Ollama did not answer within 90s"))
    cache = MemoryCache()
    with client(llm, cache=cache) as c:
        res = c.post("/assistant/gift-ideas", json=REQUEST)

    body = res.json()
    assert res.status_code == 200
    assert body["source"] == "fallback"
    assert len(body["picks"]) == 3
    assert body["picks"][0]["product"]["id"] == "bk-022"  # matches both space and dinosaurs
    assert "space" in body["picks"][0]["reason"]
    assert cache.data == {}  # fallback answers are not cached


def test_a_reply_with_only_invented_products_falls_back():
    llm = ScriptedLlm(llm_reply(("xx-123", "Does not exist")))
    with client(llm) as c:
        body = c.post("/assistant/gift-ideas", json=REQUEST).json()
    assert body["source"] == "fallback"
    assert all(p["product"]["id"] != "xx-123" for p in body["picks"])


def test_no_matching_products_returns_an_empty_answer_without_calling_the_llm():
    llm = ScriptedLlm(llm_reply(("ty-014", "ok")))
    with client(llm, api=ProductApi(products=[])) as c:
        body = c.post("/assistant/gift-ideas", json=REQUEST).json()
    assert body["picks"] == [] and body["source"] == "none"
    assert llm.calls == []


def test_product_api_down_returns_503():
    with client(ScriptedLlm(), api=ProductApi(fail=True)) as c:
        res = c.post("/assistant/gift-ideas", json=REQUEST)
    assert res.status_code == 503
    assert "catalogue" in res.json()["message"]


def test_invalid_requests_are_rejected_with_422():
    with client(ScriptedLlm()) as c:
        for bad in [
            {**REQUEST, "age": 20},
            {**REQUEST, "budget": 5},
            {**REQUEST, "category": "gadgets"},
            {**REQUEST, "interests": "x" * 201},
            {"budget": 500},
        ]:
            assert c.post("/assistant/gift-ideas", json=bad).status_code == 422, bad


def test_health_is_always_ok_and_deps_reports_each_dependency():
    with client(ScriptedLlm(healthy=True)) as c:
        assert c.get("/health").json()["ok"] is True
        deps = c.get("/assistant/health")
        assert deps.status_code == 200
        assert deps.json()["products"]["ok"] and deps.json()["llm"]["ok"]


def test_deps_returns_503_when_the_llm_or_product_api_is_down():
    with client(ScriptedLlm(healthy=False)) as c:
        assert c.get("/health/deps").status_code == 503
        assert c.get("/health").status_code == 200  # liveness stays green
    with client(ScriptedLlm(), api=ProductApi(fail=True)) as c:
        assert c.get("/health/deps").json()["products"]["ok"] is False
