"""Headroom API."""

from __future__ import annotations

import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from headroom import v1_tables
from headroom.config import PRODUCT_NAME, settings
from headroom.db import engine
from headroom.errors import AppError
from headroom.routes import account, money, services

logging.basicConfig(level=logging.INFO, format="%(message)s")
# Its request lines include query strings, such as tickers someone looked up.
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("headroom")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    try:
        async with engine.connect() as conn:
            missing = await v1_tables.missing_columns(conn)
        if missing:
            log.error("V1 schema changed; V2 cannot read: %s", ", ".join(missing))
    except Exception as exc:  # noqa: BLE001 - a sleeping database must not stop boot
        log.warning("Startup schema check skipped: %s", type(exc).__name__)
    yield


production = settings.environment == "production"
app = FastAPI(
    title=f"{PRODUCT_NAME} API",
    version="2.0.0",
    lifespan=lifespan,
    docs_url=None if production else "/docs",
    openapi_url=None if production else "/openapi.json",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)


@app.middleware("http")
async def observe(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    rid, start = uuid.uuid4().hex[:12], time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        # The path only: query strings can hold searches about someone's money.
        log.exception("unhandled rid=%s %s %s", rid, request.method, request.url.path)
        response = JSONResponse(
            {"code": "server_error", "message": "Something went wrong on our side.", "ref": rid},
            status_code=500,
        )
    ms = round((time.perf_counter() - start) * 1000)
    log.info(
        "%s %s %s %dms rid=%s", request.method, request.url.path, response.status_code, ms, rid
    )
    response.headers["X-Request-Id"] = rid
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(AppError)
async def app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse({"code": exc.code, "message": str(exc)}, status_code=exc.status)


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, exc: RequestValidationError) -> JSONResponse:
    # Never echo the input back: it can contain a password.
    fields = [".".join(str(p) for p in e["loc"][1:]) for e in exc.errors()]
    return JSONResponse(
        {"code": "invalid", "message": "Check the highlighted fields.", "fields": fields},
        status_code=422,
    )


@app.get("/health")
async def health() -> JSONResponse:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("select 1 from v2.alembic_version"))
            missing = await v1_tables.missing_columns(conn)
    except Exception:  # noqa: BLE001
        return JSONResponse({"status": "down", "database": False}, status_code=503)
    ok = not missing
    return JSONResponse(
        {"status": "ok" if ok else "degraded", "database": True, "v1_schema": ok},
        status_code=200 if ok else 503,
    )


for module in (account, money, services):
    app.include_router(module.router, prefix="/api")
