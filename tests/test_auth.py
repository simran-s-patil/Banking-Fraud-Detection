"""Automated tests for authentication, sessions, CSRF, and rate limiting."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
import secrets

import pytest

import backend.auth_service as auth_service
import backend.create_user as create_user
import backend.main as main_module


class _FakeAuthDB:
    """In-memory stand-in for MySQL users and auth_sessions tables."""

    def __init__(self):
        self.users: dict[int, dict] = {}
        self.sessions: dict[str, dict] = {}
        self.next_user_id = 1

    def add_user(
        self,
        username: str,
        email: str,
        plain_password: str,
        role: str = "FRAUD_ANALYST",
        is_active: bool = True,
    ) -> dict:
        uid = self.next_user_id
        self.next_user_id += 1
        user = {
            "user_id": uid,
            "username": username,
            "email": email.lower(),
            "password_hash": auth_service.hash_password(plain_password),
            "role": role,
            "is_active": is_active, "status": "APPROVED", "locked_until": None,
        }
        self.users[uid] = user
        return user


class _FakeCursor:
    def __init__(self, db: _FakeAuthDB):
        self.db = db
        self._result = None
        self.lastrowid = 0

    def execute(self, query: str, params=()):
        q = " ".join(query.split()).upper()

        if "FROM USERS WHERE USERNAME = %S OR EMAIL = %S" in q:
            ident1, ident2 = params
            self._result = next(
                (
                    dict(u)
                    for u in self.db.users.values()
                    if u["username"] == ident1 or u["email"] == ident2.lower()
                ),
                None,
            )
            return

        if "INSERT INTO AUTH_SESSIONS" in q:
            sid, uid, csrf, expires_at, created_at = params
            self.db.sessions[sid] = {
                "session_id": sid,
                "user_id": uid,
                "csrf_token": csrf,
                "expires_at": expires_at,
                "revoked_at": None,
                "created_at": created_at,
            }
            return

        if "FROM AUTH_SESSIONS S INNER JOIN USERS U" in q:
            (sid,) = params
            sess = self.db.sessions.get(sid)
            if not sess:
                self._result = None
                return
            user = self.db.users.get(sess["user_id"])
            if not user:
                self._result = None
                return
            self._result = {
                "session_id": sess["session_id"],
                "csrf_token": sess["csrf_token"],
                "expires_at": sess["expires_at"],
                "revoked_at": sess["revoked_at"],
                "user_id": user["user_id"],
                "username": user["username"],
                "role": user["role"],
                "is_active": user["is_active"], "status": user["status"], "locked_until": user["locked_until"],
            }
            return

        if "UPDATE AUTH_SESSIONS SET REVOKED_AT" in q:
            now, sid = params
            sess = self.db.sessions.get(sid)
            if sess and sess["revoked_at"] is None:
                sess["revoked_at"] = now
            return

        if "INSERT INTO USERS" in q:
            username, email, pw_hash, role = params
            uid = self.db.next_user_id
            self.db.next_user_id += 1
            self.db.users[uid] = {
                "user_id": uid,
                "username": username,
                "email": email,
                "password_hash": pw_hash,
                "role": role,
                "is_active": True,
            }
            self.lastrowid = uid
            return

        if "FROM `TRANSACTION`" in q:
            self._result = {
                "total_transactions": 100,
                "fraudulent_transactions": 5,
                "legitimate_transactions": 95,
                "high_risk_transactions": 7,
                "scored_transactions": 100,
            }
            return

        if "FROM CUSTOMER" in q:
            self._result = {"total_customers": 25}
            return

        if "FROM FRAUD_ALERT" in q:
            self._result = {"open_alerts": 3}
            return

        raise AssertionError(f"Unhandled query in fake cursor: {query}")

    def fetchone(self):
        return self._result

    def close(self):
        pass


class _FakeConnection:
    def __init__(self, db: _FakeAuthDB):
        self.db = db
        self._connected = True

    def cursor(self, dictionary: bool = False):
        return _FakeCursor(self.db)

    def commit(self):
        pass

    def is_connected(self):
        return self._connected

    def close(self):
        self._connected = False


@pytest.fixture
def auth_env(monkeypatch):
    monkeypatch.setenv("AUTH_SECRET_KEY", "test-secret-key-at-least-32-chars-long!!")
    monkeypatch.setenv("AUTH_SESSION_TTL_MINUTES", "60")
    auth_service.login_rate_limiter.reset()

    db = _FakeAuthDB()
    db.add_user("analyst1", "analyst1@bank.test", "StrongPass!123", role="FRAUD_ANALYST")
    db.add_user(
        "inactive1",
        "inactive1@bank.test",
        "StrongPass!123",
        role="BANK_MANAGER",
        is_active=False,
    )

    monkeypatch.setattr(auth_service, "get_connection", lambda: _FakeConnection(db))
    monkeypatch.setattr(create_user, "get_connection", lambda: _FakeConnection(db))
    monkeypatch.setattr(main_module, "get_connection", lambda: _FakeConnection(db))
    monkeypatch.setattr(
        main_module,
        "test_connection",
        lambda: {"status": "connected", "mysql_version": "8.0.36", "database": "banking_fraud_detection"},
    )

    client = TestClient(main_module.app)
    return client, db


def test_health_is_public_without_auth(auth_env):
    client, _ = auth_env
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_protected_metrics_rejects_unauthenticated(auth_env):
    client, _ = auth_env
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/overview/metrics").status_code == 401


def test_successful_login_sets_httponly_cookie_and_allows_access(auth_env):
    client, _ = auth_env
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["user"]["username"] == "analyst1"
    assert body["user"]["role"] == "FRAUD_ANALYST"
    assert "password_hash" not in body["user"]
    assert "csrf_token" in body and len(body["csrf_token"]) == 64

    set_cookie = res.headers.get("set-cookie", "").lower()
    assert "bfd_session=" in set_cookie
    assert "httponly" in set_cookie

    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    me_body = me_res.json()
    assert me_body["user_id"] == 1
    assert me_body["username"] == "analyst1"
    assert me_body["role"] == "FRAUD_ANALYST"
    assert me_body["csrf_token"] == body["csrf_token"]

    metrics_res = client.get("/api/v1/overview/metrics")
    assert metrics_res.status_code == 200
    assert metrics_res.json()["total_transactions"] == 100


def test_login_with_email(auth_env):
    client, _ = auth_env
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1@bank.test", "password": "StrongPass!123"},
    )
    assert res.status_code == 200
    assert res.json()["user"]["username"] == "analyst1"


def test_generic_error_for_wrong_password_nonexistent_and_inactive(auth_env):
    client, _ = auth_env
    r_wrong = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "WrongPassword!"},
    )
    r_missing = client.post(
        "/api/v1/auth/login",
        json={"identifier": "does_not_exist", "password": "WrongPassword!"},
    )
    r_inactive = client.post(
        "/api/v1/auth/login",
        json={"identifier": "inactive1", "password": "StrongPass!123"},
    )

    assert r_wrong.status_code == 401
    assert r_missing.status_code == 401
    assert r_inactive.status_code == 401
    assert r_wrong.json()["detail"] == r_missing.json()["detail"] == r_inactive.json()["detail"]


def test_empty_login_payload_rejected(auth_env):
    client, _ = auth_env
    res = client.post("/api/v1/auth/login", json={"identifier": "", "password": ""})
    assert res.status_code == 422


def test_expired_session_is_rejected(auth_env):
    client, db = auth_env
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    assert res.status_code == 200

    # Force server-side expiry in the past
    for sess in db.sessions.values():
        sess["expires_at"] = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(minutes=1)

    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/overview/metrics").status_code == 401


def test_revoked_session_is_rejected(auth_env):
    client, db = auth_env
    res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    assert res.status_code == 200

    for sess in db.sessions.values():
        sess["revoked_at"] = datetime.now(timezone.utc).replace(tzinfo=None)

    assert client.get("/api/v1/auth/me").status_code == 401


def test_csrf_required_on_logout_and_session_revoked_after_logout(auth_env):
    client, _ = auth_env
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    csrf_token = login_res.json()["csrf_token"]
    saved_cookie = client.cookies.get(auth_service.SESSION_COOKIE_NAME)
    assert saved_cookie

    # Missing CSRF -> 403
    assert client.post("/api/v1/auth/logout").status_code == 403
    # Wrong CSRF -> 403
    assert (
        client.post(
            "/api/v1/auth/logout", headers={"X-CSRF-Token": "wrong-token"}
        ).status_code
        == 403
    )

    # Valid CSRF -> 200 and server-side revocation
    logout_res = client.post(
        "/api/v1/auth/logout", headers={"X-CSRF-Token": csrf_token}
    )
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Even replaying the old cookie fails because session is revoked server-side
    client.cookies.set(auth_service.SESSION_COOKIE_NAME, saved_cookie)
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/overview/metrics").status_code == 401


def test_login_rate_limiting(auth_env):
    client, _ = auth_env
    for _ in range(5):
        res = client.post(
            "/api/v1/auth/login",
            json={"identifier": "analyst1", "password": "WrongPassword!"},
        )
        assert res.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers


def test_missing_auth_secret_fails_closed(monkeypatch):
    monkeypatch.delenv("AUTH_SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError):
        auth_service.get_auth_secret()


def test_create_user_account_hashes_password_with_argon2(auth_env):
    _, db = auth_env
    strong_password = secrets.token_urlsafe(32)
    uid = create_user.create_user_account(
        "investigator1", "inv1@bank.test", strong_password, role="BANK_MANAGER"
    )
    created = db.users[uid]
    assert created["username"] == "investigator1"
    assert created["password_hash"].startswith("$argon2id$")
    assert created["password_hash"] != strong_password


def test_rehydrate_csrf_on_auth_me_then_logout(auth_env):
    client, _ = auth_env
    login_res = client.post(
        "/api/v1/auth/login",
        json={"identifier": "analyst1", "password": "StrongPass!123"},
    )
    assert login_res.status_code == 200

    # Simulate browser refresh: in-memory csrf_token is lost, only HttpOnly cookie remains
    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    rehydrated_csrf = me_res.json()["csrf_token"]

    logout_res = client.post(
        "/api/v1/auth/logout", headers={"X-CSRF-Token": rehydrated_csrf}
    )
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize("change,expected", [
    ({"is_active": False}, 401), ({"status": "PENDING_APPROVAL"}, 401),
    ({"status": "REJECTED"}, 401), ({"status": "SUSPENDED"}, 401),
    ({"locked_until": datetime(2099, 1, 1)}, 401), ({"role": "CUSTOMER"}, 403),
    ({"role": "SUPER_ADMIN"}, 401),
])
def test_current_authority_after_login(auth_env, monkeypatch, change, expected):
    client, db = auth_env
    monkeypatch.setenv("SENTINEL_RESPONSE", "1")
    from backend import containment_service
    monkeypatch.setattr(containment_service, "summary", lambda: pytest.fail("unauthorized read"))
    password = secrets.token_urlsafe(32)
    db.users[1]["password_hash"] = auth_service.hash_password(password)
    login = client.post("/api/v1/auth/login", json={"identifier": "analyst1", "password": password})
    assert login.status_code == 200
    db.users[1].update(change)
    assert client.get("/api/v1/containment/summary").status_code == expected
    assert client.get("/api/v1/overview/metrics").status_code == expected


@pytest.mark.parametrize("state", ["invalid", "expired", "revoked"])
def test_response_rejects_unusable_session(auth_env, monkeypatch, state):
    client, db = auth_env
    monkeypatch.setenv("SENTINEL_RESPONSE", "1")
    from backend import containment_service
    monkeypatch.setattr(containment_service, "summary", lambda: pytest.fail("unauthorized read"))
    if state == "invalid":
        client.cookies.set(auth_service.SESSION_COOKIE_NAME, "invalid")
    else:
        password = secrets.token_urlsafe(32)
        db.users[1]["password_hash"] = auth_service.hash_password(password)
        login = client.post("/api/v1/auth/login", json={"identifier": "analyst1", "password": password})
        assert login.status_code == 200
        row = next(iter(db.sessions.values()))
        row["expires_at" if state == "expired" else "revoked_at"] = datetime(2000, 1, 1)
    assert client.get("/api/v1/containment/summary").status_code == 401
