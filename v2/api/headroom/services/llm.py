"""Model calls: capped, logged, and never trusted without a check."""

from __future__ import annotations

import json
import re
import uuid
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from headroom.config import LLMEndpoint, settings
from headroom.db import now
from headroom.http import get_http
from headroom.models import AIUsage

T = TypeVar("T", bound=BaseModel)
MAX_ENDPOINTS = 3


def _parse[T: BaseModel](text: str, schema: type[T]) -> T | None:
    """The last valid object wins: reasoning models may think out loud first."""
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)
    decoder, found = json.JSONDecoder(), None
    for m in re.finditer(r"\{", text):
        try:
            found = schema.model_validate(decoder.raw_decode(text[m.start() :])[0])
        except (json.JSONDecodeError, ValidationError):
            continue
    return found


async def _post(e: LLMEndpoint, system: str, prompt: str, max_tokens: int) -> dict[str, Any]:
    body: dict[str, Any] = {
        "model": e.model,
        "temperature": 0,
        "max_tokens": min(max_tokens, e.max_tokens or max_tokens),
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        **e.extra_body,
    }
    if e.json_mode:
        body["response_format"] = {"type": "json_object"}
    resp = await get_http().post(
        e.base_url.rstrip("/") + "/chat/completions",
        json=body,
        headers={"Authorization": f"Bearer {e.api_key}"},
        timeout=settings.llm_timeout_seconds,
    )
    resp.raise_for_status()
    return resp.json()


async def ask[T: BaseModel](
    session: AsyncSession,
    user_id: uuid.UUID,
    feature: str,
    system: str,
    prompt: str,
    schema: type[T],
    max_tokens: int = 1800,
) -> tuple[T | None, str | None]:
    """A validated answer and its model, or ``(None, reason)``."""
    if not settings.llm_endpoints:
        return None, "off"
    day = now().date()
    for e in settings.llm_endpoints[:MAX_ENDPOINTS]:
        used = await session.scalar(select(func.count()).where(AIUsage.day == day))
        if (used or 0) >= settings.ai_daily_calls_global:
            return None, "daily_cap"
        await session.commit()  # hold no connection while the model thinks
        result: T | None = None
        usage: dict[str, Any] = {}
        try:
            data = await _post(e, system, prompt, max_tokens)
            usage = data.get("usage") or {}
            result = _parse(data["choices"][0]["message"].get("content") or "", schema)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError):
            result = None
        session.add(
            AIUsage(
                user_id=user_id,
                day=day,
                feature=feature,
                model=e.model,
                ok=result is not None,
                tokens_in=int(usage.get("prompt_tokens") or 0),
                tokens_out=int(usage.get("completion_tokens") or 0),
            )
        )
        await session.commit()
        if result is not None:
            return result, e.model
    return None, "unavailable"
