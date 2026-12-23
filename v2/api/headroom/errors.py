"""Expected failures. ``code`` is stable and is what the app branches on."""

from __future__ import annotations


class AppError(Exception):
    status = 400
    code = "bad_request"

    def __init__(self, message: str, *, code: str | None = None, status: int | None = None):
        super().__init__(message)
        self.code = code or self.code
        self.status = status or self.status


class NotFound(AppError):
    status, code = 404, "not_found"


class Unauthorized(AppError):
    status, code = 401, "unauthorized"


class Conflict(AppError):
    status, code = 409, "conflict"


class Invalid(AppError):
    status, code = 422, "invalid"


class LimitReached(AppError):
    status, code = 402, "plan_limit"


class TooMany(AppError):
    status, code = 429, "rate_limited"


class V1Unavailable(AppError):
    status, code = 503, "v1_unavailable"


class V1Crashed(V1Unavailable):
    """V1 is up but failed on this request, as it does when a bank refuses."""


class V1SignInNeeded(AppError):
    """V1 no longer accepts the stored credential. Money screens still work."""

    status, code = 409, "v1_sign_in_needed"
