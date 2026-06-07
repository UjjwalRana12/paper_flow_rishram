"""LLM factory — writer + fast judge clients."""

from __future__ import annotations

from langchain_openai import ChatOpenAI

from core.config import settings


def build_llm(temperature: float | None = None, *, model: str | None = None) -> ChatOpenAI:
    if not settings.api_key:
        raise RuntimeError(
            "No API key found. Set OPENROUTER_API_KEY (preferred) or "
            "OPENAI_API_KEY in z_Research_paper/.env"
        )

    kwargs: dict = {
        "model": model or settings.model,
        "api_key": settings.api_key,
        "temperature": settings.temperature if temperature is None else temperature,
    }
    if settings.use_openrouter:
        kwargs["base_url"] = settings.base_url

    return ChatOpenAI(**kwargs)


def build_writer_llm(temperature: float | None = None) -> ChatOpenAI:
    """Claude (or WRITER_MODEL) for section prose — tuned for unique, human-like output."""
    temp = 0.48 if temperature is None else temperature
    return build_llm(temperature=temp, model=settings.writer_model)


def build_judge_llm() -> ChatOpenAI:
    """Cheaper/faster model for review passes (falls back to main model)."""
    judge = settings.judge_model or settings.model
    return build_llm(temperature=0.0, model=judge)
