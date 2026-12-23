"""V1's own app for end-to-end tests, with order routing on against its MOCK broker.

V1 never routes orders to its mock, so the approve path would be untestable.
This opens that one gate, in this process only, after proving that the broker is
the mock and that no broker credentials exist. V1's files are not changed.
"""

import uvicorn
from app.core.config import Settings, settings
from app.main import app

if not settings.use_mock_snaptrade or settings.snaptrade_client_id or settings.snaptrade_consumer_key:
    raise SystemExit("Refusing to start: a real broker is configured.")
if "127.0.0.1" not in settings.database_url and "localhost" not in settings.database_url:
    raise SystemExit("Refusing to start: the database is not local.")
Settings.live_trading_enabled = property(lambda _: True)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8010, log_level="warning")
