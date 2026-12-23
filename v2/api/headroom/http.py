"""One shared outbound client, replaceable in tests."""

from __future__ import annotations

import httpx

_client: httpx.AsyncClient | None = None


def get_http() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=25.0, follow_redirects=False)
    return _client


def set_http(client: httpx.AsyncClient | None) -> None:
    global _client
    _client = client
