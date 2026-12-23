"""Signing in to a linked bank again must never touch what is already stored."""

from __future__ import annotations

import pytest

from app.integrations.plaid.gateway import PlaidLinkError
from app.integrations.plaid.mock_client import MockPlaidClient
from app.integrations.plaid.real_client import RealPlaidClient

PREFIX = "/api/v1"


async def _sign_up(client, email: str) -> dict[str, str]:
    body = {"email": email, "password": "supersecret1"}
    resp = await client.post(f"{PREFIX}/auth/register", json=body)
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def _transactions(client, headers) -> list:
    resp = await client.get(f"{PREFIX}/transactions", headers=headers)
    data = resp.json()
    return data["items"] if isinstance(data, dict) else data


async def test_reconnect_returns_a_page_and_keeps_everything(client):
    headers = await _sign_up(client, "again@example.com")
    linked = await client.post(
        f"{PREFIX}/plaid/link/exchange", json={"public_token": "public-mock"}, headers=headers
    )
    assert linked.status_code == 200
    before = await _transactions(client, headers)
    assert before
    resp = await client.post(
        f"{PREFIX}/plaid/link/reconnect",
        json={"redirect_uri": "headroom://connect", "is_mobile_app": True},
        headers=headers,
    )
    assert resp.status_code == 200
    assert resp.json()["url"].startswith("https://")
    assert "access-" not in resp.text
    assert await _transactions(client, headers) == before


async def test_reconnect_needs_a_linked_bank_and_a_signed_in_user(client):
    headers = await _sign_up(client, "nobank@example.com")
    assert (await client.post(f"{PREFIX}/plaid/link/reconnect", json={})).status_code == 401
    resp = await client.post(f"{PREFIX}/plaid/link/reconnect", json={}, headers=headers)
    assert resp.status_code == 404


@pytest.mark.parametrize("uri", ["javascript:alert(1)", "data:text/html,x", "https://a b"])
async def test_reconnect_refuses_odd_return_addresses(client, uri):
    headers = await _sign_up(client, "odd@example.com")
    resp = await client.post(
        f"{PREFIX}/plaid/link/reconnect", json={"redirect_uri": uri}, headers=headers
    )
    assert resp.status_code == 422


async def test_plaid_refusal_is_reported_not_a_crash(client, monkeypatch):
    headers = await _sign_up(client, "refused@example.com")
    await client.post(
        f"{PREFIX}/plaid/link/exchange", json={"public_token": "public-mock"}, headers=headers
    )

    async def refuse(*_args):
        raise PlaidLinkError("Plaid could not open the bank's sign-in page.")

    monkeypatch.setattr(MockPlaidClient, "create_reconnect_link", refuse)
    resp = await client.post(f"{PREFIX}/plaid/link/reconnect", json={}, headers=headers)
    assert resp.status_code == 422
    assert "sign-in page" in resp.json()["detail"]


async def test_real_client_asks_for_update_mode(monkeypatch):
    """An access token and no products is what makes Plaid repair, not replace."""
    sent = {}

    def fake(request):
        sent.update(request.to_dict())
        return {"hosted_link_url": "https://secure.plaid.com/hl/x", "expiration": "soon"}

    gateway = RealPlaidClient("id", "secret", "production")
    monkeypatch.setattr(gateway._client, "link_token_create", fake)
    url, _ = await gateway.create_reconnect_link("u1", "access-1", "headroom://connect", True)
    assert url == "https://secure.plaid.com/hl/x"
    assert sent["access_token"] == "access-1"
    assert "products" not in sent
    assert sent["hosted_link"] == {
        "is_mobile_app": True,
        "completion_redirect_uri": "headroom://connect",
    }
