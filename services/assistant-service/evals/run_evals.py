#!/usr/bin/env python3
"""Gift Helper evals: ask the running service 20 fixed questions and check the answers.

    python3 evals/run_evals.py                         # against http://localhost:4008
    python3 evals/run_evals.py --url http://assistant:4008 --report evals/report.json

Hard checks (any failure → exit code 1, so CI can block a bad model or prompt):
  - HTTP 200 and at most 3 picks, no product twice
  - every pick fits the request: price <= budget, age inside the product's range,
    right category, in stock
  - every pick has a reason
Soft check (reported, fails only below --min-relevance):
  - relevance: at least one pick has one of the expected tags
Also reported: how many answers came from the LLM vs the rule-based fallback,
and the response times. Standard library only — runs anywhere Python 3 runs.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent


def ask(url: str, request: dict, timeout: float) -> tuple[int, dict, float]:
    data = json.dumps(request).encode()
    req = urllib.request.Request(
        f"{url}/assistant/gift-ideas", data=data, headers={"content-type": "application/json"}
    )
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, json.load(res), time.perf_counter() - started
    except urllib.error.HTTPError as e:
        return e.code, {}, time.perf_counter() - started


def check(case: dict, status: int, body: dict) -> tuple[list[str], bool | None]:
    """Returns (hard failures, relevance) — relevance is None when the case has no expected tags."""
    req = case["request"]
    errors: list[str] = []
    if status != 200:
        return [f"HTTP {status}"], None
    picks = body.get("picks", [])
    if len(picks) > 3:
        errors.append(f"{len(picks)} picks (max 3)")
    ids = [p["product"]["id"] for p in picks]
    if len(ids) != len(set(ids)):
        errors.append("same product picked twice")
    for p in picks:
        prod, pid = p["product"], p["product"]["id"]
        if prod["price"] > req["budget"]:
            errors.append(f"{pid} costs {prod['price']} > budget {req['budget']}")
        if prod.get("ageMin") is not None and not prod["ageMin"] <= req["age"] <= prod["ageMax"]:
            errors.append(f"{pid} is for ages {prod['ageMin']}-{prod['ageMax']}, child is {req['age']}")
        if req["category"] != "any" and prod["category"] != req["category"]:
            errors.append(f"{pid} is {prod['category']}, asked for {req['category']}")
        if prod.get("stock") == 0:
            errors.append(f"{pid} is out of stock")
        if not p.get("reason", "").strip():
            errors.append(f"{pid} has no reason")
    expected = set(case.get("expect_tags", []))
    relevant = None
    if expected and picks:
        relevant = any(expected & set(p["product"].get("tags", [])) for p in picks)
    return errors, relevant


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", default="http://localhost:4008", help="assistant-service base URL")
    ap.add_argument("--cases", default=str(HERE / "gift_prompts.jsonl"))
    ap.add_argument("--timeout", type=float, default=150)
    ap.add_argument("--min-relevance", type=float, default=0.7, help="share of cases that must be relevant")
    ap.add_argument("--report", help="write a JSON report to this file")
    args = ap.parse_args()

    cases = [json.loads(line) for line in Path(args.cases).read_text().splitlines() if line.strip()]
    results, hard_failures, relevant, scored, sources, times = [], 0, 0, 0, {}, []
    for case in cases:
        status, body, took = ask(args.url.rstrip("/"), case["request"], args.timeout)
        errors, rel = check(case, status, body)
        source = body.get("source", "-")
        sources[source] = sources.get(source, 0) + 1
        times.append(took)
        hard_failures += bool(errors)
        if rel is not None:
            scored += 1
            relevant += rel
        mark = "FAIL" if errors else ("ok  " if rel in (True, None) else "weak")
        picks = ", ".join(p["product"]["id"] for p in body.get("picks", []))
        print(f"{mark} {case['id']:<20} {source:<9} {took:5.1f}s  [{picks}]" + (f"  {'; '.join(errors)}" if errors else ""))
        results.append({"id": case["id"], "status": status, "source": source, "seconds": round(took, 1),
                        "picks": picks, "errors": errors, "relevant": rel})

    share = relevant / scored if scored else 1.0
    times.sort()
    print()
    print(f"cases: {len(cases)}  hard failures: {hard_failures}  relevance: {relevant}/{scored} ({share:.0%})")
    print(f"sources: {sources}  median time: {times[len(times) // 2]:.1f}s  slowest: {times[-1]:.1f}s")
    if args.report:
        Path(args.report).write_text(json.dumps({"results": results, "relevance": share, "sources": sources}, indent=2))
    ok = hard_failures == 0 and share >= args.min_relevance
    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
