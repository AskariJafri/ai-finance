from __future__ import annotations

from pydantic import BaseModel, Field


class LinkTokenResponse(BaseModel):
    link_token: str
    expiration: str | None = None


class ReconnectRequest(BaseModel):
    # Where Plaid sends the user afterwards: a web page or an app link.
    redirect_uri: str | None = Field(
        default=None, max_length=300, pattern=r"^(https?|headroom)://[^\s]+$"
    )
    is_mobile_app: bool = False


class ReconnectResponse(BaseModel):
    url: str
    expiration: str | None = None


class ExchangeRequest(BaseModel):
    public_token: str
    # Optional metadata Plaid Link returns on the client; used for display only.
    institution_id: str | None = None
    institution_name: str | None = None


class ExchangeResponse(BaseModel):
    item_id: str
    institution_name: str | None = None
    accounts_synced: int
    transactions_synced: int


class SyncResponse(BaseModel):
    added: int
    modified: int
    removed: int
    accounts_synced: int
    categorized_by_ai: int
