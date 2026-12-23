"""Every test runs on real Postgres, against V1's real schema, connected as the
restricted ``v2_app`` role. If V2 ever tried to write to V1, a test would fail."""

import asyncio
import os
import subprocess
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import asyncpg
import httpx
import jwt
import pytest

API = Path(__file__).resolve().parents[1]
ADMIN = os.environ.get("TEST_ADMIN_URL", "postgresql://postgres:postgres@127.0.0.1:5440/postgres")
DB = f"v2test_{os.getpid()}"
BASE = ADMIN.rsplit("/", 1)[0]
ADMIN_DB = f"{BASE}/{DB}"

os.environ.update(
    ENVIRONMENT="test",
    DATABASE_URL="postgresql://v2_app:v2_app@" + BASE.split("@")[1] + f"/{DB}",
    DATABASE_NULL_POOL="true",
    V1_API_URL="http://v1.test/api/v1",
    PLAID_CLIENT_ID="test",
    PLAID_SECRET="test",
    LLM_API_KEY="test",
    LLM_MODEL="test-model",
    LLM_BASE_URL="http://llm.test/v1",
    LLM_FALLBACKS="",
    LLM_EXTRA_BODY="",
    CRON_SECRET="cron-secret-for-tests-only-123",
    CORS_ORIGINS="http://localhost:8081",
)


async def _run(url, *statements):
    conn = await asyncpg.connect(url)
    try:
        for s in statements:
            await conn.execute(s)
    finally:
        await conn.close()


def _setup(script):
    env = os.environ | {"ADMIN_DATABASE_URL": ADMIN_DB, "V2_APP_PASSWORD": "v2_app"}
    subprocess.run([sys.executable, *script], cwd=API, env=env, check=True, capture_output=True)


async def _setup_role():
    # Roles belong to the whole server, so parallel runs take turns here.
    conn = await asyncpg.connect(ADMIN)
    try:
        await conn.execute("select pg_advisory_lock(727274)")
        await asyncio.to_thread(_setup, ["scripts/setup_role.py"])
    finally:
        await conn.close()


def pytest_sessionstart(session):
    asyncio.run(_run(ADMIN, f'CREATE DATABASE "{DB}"'))
    asyncio.run(_run(ADMIN_DB, (API / "tests/v1_schema.sql").read_text(encoding="utf-8")))
    _setup(["-m", "alembic", "upgrade", "head"])
    asyncio.run(_setup_role())


def pytest_sessionfinish(session, exitstatus):
    asyncio.run(_run(ADMIN, f'DROP DATABASE IF EXISTS "{DB}" WITH (FORCE)'))


class Outside:
    """V1, Plaid and the model, scripted. Any unscripted call is an error."""

    def __init__(self):
        self.calls = []
        self.accounts = {}  # email -> (user id, password)
        self.v1_down = False
        self.refresh_ok = True
        self.refresh_status = 401
        self.expired = False
        self.v1 = {}  # (method, path) -> json | (status, json)
        self.plaid = {}
        self.llm = None

    def token(self, user_id, minutes=30):
        exp = datetime.now(UTC) + timedelta(minutes=minutes)
        return jwt.encode({"sub": str(user_id), "exp": exp}, "v1" * 20)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        import json

        body = json.loads(request.content) if request.content else None
        path = request.url.path
        self.calls.append((request.method, request.url.host, path, body))
        host = request.url.host
        if host == "v1.test":
            return self._v1(request, path.removeprefix("/api/v1"), body)
        if host in ("sandbox.plaid.com", "production.plaid.com"):
            r = self.plaid[path]
            r = r(body) if callable(r) else r
            status, data = r if isinstance(r, tuple) else (200, r)
            return httpx.Response(status, json=data)
        if host == "llm.test":
            content = self.llm(body) if callable(self.llm) else self.llm
            if content is None:
                return httpx.Response(503)
            return httpx.Response(
                200, json={"choices": [{"message": {"content": content}}], "usage": {}}
            )
        raise AssertionError(f"unexpected call to {request.url}")

    def _v1(self, request, path, body):
        if self.v1_down:
            raise httpx.ConnectError("down")
        if path == "/auth/login":
            user = self.accounts.get(body["email"])
            if not user or user[1] != body["password"]:
                return httpx.Response(401, json={"detail": "Incorrect email or password."})
            return self._pair(user[0])
        if path == "/auth/register":
            if body["email"] in self.accounts:
                return httpx.Response(409, json={"detail": "Already registered."})
            uid = uuid.uuid4()
            self.accounts[body["email"]] = (uid, body["password"])
            return self._pair(uid, 201)
        if path == "/auth/refresh":
            if not self.refresh_ok:
                return httpx.Response(self.refresh_status, json={"detail": "no"})
            self.expired = False
            return self._pair(
                jwt.decode(body["refresh_token"], options={"verify_signature": False})["sub"]
            )
        token = request.headers["authorization"].removeprefix("Bearer ")
        uid = jwt.decode(token, options={"verify_signature": False})["sub"]
        if self.expired:
            return httpx.Response(401, json={"detail": "expired"})
        if path == "/auth/me":
            email = next(e for e, (i, _) in self.accounts.items() if str(i) == uid)
            return httpx.Response(200, json={"id": uid, "email": email, "full_name": None})
        r = self.v1[(request.method, path)]
        if isinstance(r, tuple):
            return httpx.Response(r[0], json=r[1])
        return httpx.Response(200, json=r)

    def _pair(self, uid, status=200):
        return httpx.Response(
            status,
            json={"access_token": self.token(uid), "refresh_token": self.token(uid, 9999)},
        )


@pytest.fixture
def outside():
    from headroom.http import set_http

    o = Outside()
    o.v1[("GET", "/invest/portfolio")] = {"account": {"equity": 1000.0}}
    o.v1[("POST", "/plaid/sync")] = {"added": 0}
    set_http(httpx.AsyncClient(transport=httpx.MockTransport(o)))
    yield o
    set_http(None)


@pytest.fixture
async def api(outside):
    from headroom.main import app

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.test"
    ) as c:
        yield c


class Person:
    def __init__(self, api, email, user_id, tokens):
        self.api, self.email, self.id, self.tokens = api, email, user_id, tokens

    async def __call__(self, method, path, status=200, **kw):
        h = {"Authorization": f"Bearer {self.tokens['access_token']}"}
        r = await self.api.request(method, "/api" + path, headers=h, **kw)
        assert r.status_code == status, (r.status_code, r.text)
        ct = r.headers.get("content-type", "")
        return r.json() if r.content and "json" in ct else r.text


@pytest.fixture
def join(api, outside):
    async def make(password="correct horse"):
        email = f"{uuid.uuid4().hex[:10]}@example.com"
        r = await api.post("/api/auth/sign-up", json={"email": email, "password": password})
        assert r.status_code == 201, r.text
        uid = outside.accounts[email][0]
        await _run(
            ADMIN_DB,
            "delete from v2.rate_limits",
            "insert into public.users(id,email,password_hash,is_active)"
            f" values('{uid}','{email}','x',true)",
        )
        return Person(api, email, outside.accounts[email][0], r.json())

    return make


@pytest.fixture
async def me(join):
    return await join()


class Bank:
    """Writes V1 rows as V1 would, using an admin connection."""

    def __init__(self, conn):
        self.conn = conn
        self.cats = {}

    async def cat(self, slug, group="EXPENSE", bucket=None, user=None):
        if (slug, user) not in self.cats:
            row = await self.conn.fetchval(
                "select id from categories where slug=$1 and user_id is not distinct from $2",
                slug,
                user,
            )
            if not row:
                row = uuid.uuid4()
                await self.conn.execute(
                    'insert into categories(id,user_id,name,slug,"group",budget_bucket,is_system)'
                    " values($1,$2,$3,$4,$5,$6,$7)",
                    row,
                    user,
                    slug.replace("-", " ").title(),
                    slug,
                    group,
                    bucket,
                    user is None,
                )
            self.cats[(slug, user)] = row
        return self.cats[(slug, user)]

    async def open(
        self,
        person,
        *,
        type="depository",
        cents=500000,
        mask="1111",
        currency="CAD",
        updated=None,
        institution="ins_1",
        status="ACTIVE",
    ):
        uid = uuid.UUID(str(person.id))
        await self.conn.execute(
            "insert into users(id,email,password_hash,is_active) values($1,$2,'x',true)"
            " on conflict do nothing",
            uid,
            person.email,
        )
        item, acc = uuid.uuid4(), uuid.uuid4()
        await self.conn.execute(
            "insert into plaid_items(id,user_id,plaid_item_id,institution_id,institution_name,"
            "access_token_encrypted,status) values($1,$2,$3,$4,'TD','secret',$5)",
            item,
            uid,
            item.hex,
            institution,
            status,
        )
        await self.conn.execute(
            "insert into accounts(id,user_id,plaid_item_id,plaid_account_id,name,mask,type,currency,"
            "current_balance_cents,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
            acc,
            uid,
            item,
            acc.hex,
            f"{type or 'Main'} account",
            mask,
            type,
            currency,
            cents,
            updated or datetime.now(UTC),
        )
        return acc

    async def txn(
        self,
        person,
        account,
        on: date,
        cents,
        name,
        slug=None,
        *,
        group="EXPENSE",
        source=None,
        transfer=False,
        currency="CAD",
        pending=False,
        plaid_id=None,
    ):
        id_ = uuid.uuid4()
        await self.conn.execute(
            "insert into transactions(id,user_id,account_id,plaid_transaction_id,name,amount_cents,"
            "currency,date,pending,category_id,category_source,category_confidence,is_transfer)"
            " values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1,$12)",
            id_,
            uuid.UUID(str(person.id)),
            account,
            plaid_id or id_.hex,
            name,
            cents,
            currency,
            on,
            pending,
            await self.cat(slug, group) if slug else None,
            source or ("RULE" if slug else "UNCATEGORIZED"),
            transfer,
        )
        return f"v1:{id_}"


@pytest.fixture
async def bank():
    conn = await asyncpg.connect(ADMIN_DB)
    yield Bank(conn)
    await conn.close()
