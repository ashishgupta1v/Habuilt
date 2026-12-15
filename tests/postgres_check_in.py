"""Exercise overlapping requests against the migrated local PostgreSQL database."""

import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import os
import socket
import subprocess
from threading import Barrier
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4


def encode(value):
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def token_for(user_id, secret):
    header = {"alg": "HS256", "typ": "JWT"}
    claims = {"sub": user_id, "aud": "authenticated", "role": "authenticated", "exp": int(time.time()) + 120}
    unsigned = ".".join(encode(json.dumps(part).encode()) for part in (header, claims))
    signature = hmac.digest(secret.encode(), unsigned.encode(), hashlib.sha256)
    return f"{unsigned}.{encode(signature)}"


def request(origin, path, token="", body=None, *, method=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    call = Request(origin + path, json.dumps(body).encode() if body is not None else None, headers, method=method)
    try:
        with urlopen(call, timeout=12) as response:
            return response.status, json.load(response)
    except HTTPError as response:
        return response.code, json.load(response)


def start_server(stack):
    with socket.socket() as port:
        port.bind(("127.0.0.1", 0))
        bind = f"127.0.0.1:{port.getsockname()[1]}"
    server = subprocess.Popen(["php", "-S", bind, "-t", "public", "public/index.php"], stdout=subprocess.DEVNULL)
    stack.callback(server.wait, 10)
    stack.callback(server.terminate)
    origin = f"http://{bind}"
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        if server.poll() is not None:
            break
        try:
            assert request(origin, "/api/ready") == (200, {"status": "ready"})
            return origin
        except URLError:
            time.sleep(0.1)
    raise RuntimeError("The isolated PostgreSQL fixture did not start.")


def check_partner_and_account_privacy(origin, secret, observer_token):
    owner_id = str(uuid4())
    owner_token = token_for(owner_id, secret)
    check_ins = "/api/habits/check-ins"
    settings = "/api/user-settings"
    pairing = "/api/partner-connections"
    code = uuid4().hex[:12].upper()
    habit = {"id": "walk", "name": "Walk", "points": 5}
    instant = datetime.now(timezone.utc)
    owner_day = instant.astimezone(timezone(timedelta(hours=14))).date()
    observer_day = instant.astimezone(timezone(timedelta(hours=-11))).date()
    assert observer_day < owner_day

    assert request(origin, settings, owner_token, {"custom_habits": [habit]})[0] == 200
    assert request(origin, settings + "/time-zone", owner_token, {"time_zone": "Pacific/Kiritimati"})[0] == 200
    assert request(origin, settings + "/time-zone", observer_token, {"time_zone": "Pacific/Pago_Pago"})[0] == 200

    onboarding_token = token_for(str(uuid4()), secret)
    assert request(origin, settings + "/time-zone", onboarding_token, {"time_zone": "Asia/Calcutta"})[0] == 200
    status, initial_row = request(origin, settings, onboarding_token)
    assert status == 200 and initial_row["updated_at"] is None, (status, initial_row)
    assert request(origin, settings, onboarding_token, {
        "custom_habits": [habit],
        "weekly_reviews": {"reviewDate": "", "checks": [], "reflections": {}, "listSaved": True},
        "expected_updated_at": None,
    })[0] == 200
    assert request(origin, pairing, owner_token, {"invite_code": code})[0] == 200
    metrics = f"/api/partner-metrics?partner_user_id={owner_id}&date={observer_day}"
    assert request(origin, metrics, observer_token)[0] == 403
    assert request(origin, pairing + "/accept", observer_token, {"invite_code": code})[0] == 200

    def mark(day):
        return request(origin, check_ins, owner_token, {
            "habit_id": habit["id"], "month_key": day.strftime("%Y-%m"), "day": day.day,
        })

    assert mark(observer_day)[0] == 200
    assert request(origin, metrics, observer_token) == (200, {"date": str(owner_day), "status": "not_yet"})
    assert mark(owner_day)[0] == 200
    assert request(origin, metrics, observer_token) == (200, {"date": str(owner_day), "status": "kept"})
    assert request(origin, pairing + "/revoke", owner_token, {})[0] == 200
    assert request(origin, metrics, observer_token)[0] == 403

    status, exported = request(origin, "/api/account-export", owner_token)
    assert status == 200 and exported["user_id"] == owner_id
    rows = exported["app"]["habit_check_ins"]
    assert sorted(row["completed_on"] for row in rows) == [str(observer_day), str(owner_day)]
    status, result = request(origin, "/api/user-account", owner_token, method="DELETE")
    assert status == 200 and result["app_data_deleted"]
    status, exported = request(origin, "/api/account-export", owner_token)
    assert status == 200 and exported["app"]["habit_check_ins"] == [] and exported["app"]["user_settings"] is None
    print("PostgreSQL passed current-local-day sharing, revocation and the account data lifecycle.")


def check():
    assert os.environ.get("APP_ENV") == "testing"
    assert os.environ.get("DB_CONNECTION") == "pgsql"
    assert os.environ.get("DB_HOST") == "127.0.0.1"
    assert os.environ.get("DB_DATABASE") == "habuilt_ci"
    assert all(os.environ.get(name) in ("", "(null)", None) for name in ("DB_URL", "DATABASE_URL"))
    secret = os.environ["AUTH_JWT_SECRET"]

    with ExitStack() as stack:
        origins = [start_server(stack), start_server(stack)]
        auth = token_for(str(uuid4()), secret)
        other_user = token_for(str(uuid4()), secret)
        habit = {"id": "journal", "name": "Journal", "points": 3}
        status, body = request(origins[0], "/api/user-settings", auth, {"custom_habits": [habit]})
        assert status == 200 and body.get("success"), (status, body)
        payload = {"habit_id": "journal", "month_key": "2026-12", "day": 7, "points": 999}
        start_together = Barrier(len(origins))

        def record(origin):
            start_together.wait(5)
            return request(origin, "/api/habits/check-ins", auth, payload)

        with ThreadPoolExecutor(max_workers=len(origins)) as pool:
            results = list(pool.map(record, origins))
        assert all(status == 200 and body.get("points") == 3 for status, body in results), results
        status, rows = request(origins[0], "/api/habits/check-ins?month_key=2026-12", auth)
        assert status == 200 and len(rows) == 1 and rows[0]["points"] == 3, (status, rows)
        assert request(origins[0], "/api/habits/check-ins", other_user, payload)[0] == 422
        assert request(origins[0], "/api/habits/check-ins", auth, {**payload, "completed_on": "2026-12-08"})[0] == 400
        print("PostgreSQL passed concurrent retries, owned-habit validation and date validation.")
        check_partner_and_account_privacy(origins[0], secret, auth)
        assert request(origins[0], "/api/habits/check-ins?month_key=2026-12", auth)[1] == rows


if __name__ == "__main__":
    check()
