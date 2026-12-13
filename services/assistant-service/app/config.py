"""Settings, read once from environment variables (systemd EnvironmentFile=.env on the VM).

Every value has a default that works on the Vagrant VMs, so the service starts
even without a .env file.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    return int(raw) if raw else default


def _float(name: str, default: float) -> float:
    raw = os.environ.get(name, "").strip()
    return float(raw) if raw else default


@dataclass(frozen=True)
class Settings:
    # Where the product catalogue comes from (the Node product service).
    product_api_url: str
    # ollama | bedrock | none ("none" = rule-based picks only, no LLM)
    llm_provider: str
    ollama_url: str
    ollama_model: str
    # Ollama keeps the model in RAM this long after the last request.
    ollama_keep_alive: str
    bedrock_model_id: str
    aws_region: str
    # Seconds to wait for the LLM before falling back to rule-based picks.
    llm_timeout: float
    # Empty = no cache.
    redis_url: str
    cache_ttl: int
    # How many products the LLM chooses from (keeps the prompt small and fast).
    shortlist_size: int
    picks: int

    @staticmethod
    def from_env() -> "Settings":
        return Settings(
            product_api_url=os.environ.get("PRODUCT_API_URL", "http://product:4002").rstrip("/"),
            llm_provider=os.environ.get("LLM_PROVIDER", "ollama").strip().lower(),
            ollama_url=os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/"),
            ollama_model=os.environ.get("OLLAMA_MODEL", "qwen2.5:1.5b"),
            ollama_keep_alive=os.environ.get("OLLAMA_KEEP_ALIVE", "60m"),
            bedrock_model_id=os.environ.get("BEDROCK_MODEL_ID", "amazon.nova-micro-v1:0"),
            aws_region=os.environ.get("AWS_REGION", "us-east-1"),
            llm_timeout=_float("LLM_TIMEOUT_SECONDS", 90.0),
            redis_url=os.environ.get("REDIS_URL", "").strip(),
            cache_ttl=_int("ASSISTANT_CACHE_TTL", 3600),
            shortlist_size=_int("ASSISTANT_SHORTLIST_SIZE", 8),
            picks=_int("ASSISTANT_PICKS", 3),
        )

    @property
    def model_name(self) -> str:
        if self.llm_provider == "ollama":
            return self.ollama_model
        if self.llm_provider == "bedrock":
            return self.bedrock_model_id
        return "none"
