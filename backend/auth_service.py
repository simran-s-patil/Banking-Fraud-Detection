"""Authentication, session management, CSRF, and rate-limiting services."""

from collections import deque
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets
import threading
import time

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response

from backend.db_connection import get_connection

SESSION_COOKIE_NAME = "bfd_session"
CSRF_HEADER_NAME = "X-CSRF-Token"
STAFF_ROLES = ("FRAUD_ANALYST", "BANK_MANAGER")
ALLOWED_ROLES = (*STAFF_ROLES, "CUSTOMER")


def account_enabled(row: dict) -> bool:
    """Require migration 004 identity and current approval on every session lookup."""
    return (bool(row["is_active"]) and row["status"] == "APPROVED"
            and row["role"] in ALLOWED_ROLES
            and (row["locked_until"] is None or row["locked_until"] <= _utc_now_naive()))

_password_hasher = PasswordHasher()  # Defaults to Argon2id in argon2-cffi


class AuthenticationError(Exception):
    """Raised when login credentials are invalid or user is inactive."""


class RateLimitError(Exception):
    """Raised when login attempts exceed the allowed rate limit."""

    def __init__(self, retry_after_seconds: int):
        self.retry_after_seconds = retry_after_seconds
        super().__init__(
            f"Too many login attempts. Try again in {retry_after_seconds} seconds."
        )


class LoginRateLimiter:
    """In-memory sliding-window rate limiter for single-process local demos.

    Limitations:
    - State is stored in-memory per Python process, so limits reset on server
      restart and are not shared across multiple worker processes.
    """

    def __init__(
        self,
        max_attempts_per_user_ip: int = 5,
        max_attempts_per_ip: int = 15,
        window_seconds: int = 60,
    ):
        self.max_attempts_per_user_ip = max_attempts_per_user_ip
        self.max_attempts_per_ip = max_attempts_per_ip
        self.window_seconds = window_seconds
        self._attempts: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        bucket = self._attempts.setdefault(key, deque())
        cutoff = now - self.window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        return bucket

    def check(self, client_ip: str, identifier: str) -> None:
        now = time.monotonic()
        ip_key = f"ip:{client_ip}"
        user_ip_key = f"ip_id:{client_ip}:{identifier.strip().lower()}"

        with self._lock:
            ip_bucket = self._prune(ip_key, now)
            user_bucket = self._prune(user_ip_key, now)

            if len(user_bucket) >= self.max_attempts_per_user_ip:
                retry_after = max(1, int(self.window_seconds - (now - user_bucket[0])))
                raise RateLimitError(retry_after)

            if len(ip_bucket) >= self.max_attempts_per_ip:
                retry_after = max(1, int(self.window_seconds - (now - ip_bucket[0])))
                raise RateLimitError(retry_after)

    def record_failure(self, client_ip: str, identifier: str) -> None:
        now = time.monotonic()
        ip_key = f"ip:{client_ip}"
        user_ip_key = f"ip_id:{client_ip}:{identifier.strip().lower()}"

        with self._lock:
            self._prune(ip_key, now).append(now)
            self._prune(user_ip_key, now).append(now)

    def record_success(self, client_ip: str, identifier: str) -> None:
        user_ip_key = f"ip_id:{client_ip}:{identifier.strip().lower()}"
        with self._lock:
            self._attempts.pop(user_ip_key, None)

    def reset(self) -> None:
        with self._lock:
            self._attempts.clear()


login_rate_limiter = LoginRateLimiter()


def get_auth_secret() -> str:
    """Return the cryptographic signing secret from AUTH_SECRET_KEY."""
    secret = os.getenv("AUTH_SECRET_KEY", "")
    if len(secret) < 32:
        raise RuntimeError(
            "AUTH_SECRET_KEY environment variable must be set to at least 32 characters."
        )
    return secret


def get_session_ttl_minutes() -> int:
    """Return configured session lifetime in minutes (default 60)."""
    raw = os.getenv("AUTH_SESSION_TTL_MINUTES", "60")
    try:
        minutes = int(raw)
    except ValueError as exc:
        raise RuntimeError("AUTH_SESSION_TTL_MINUTES must be an integer.") from exc
    if minutes <= 0:
        raise RuntimeError("AUTH_SESSION_TTL_MINUTES must be positive.")
    return minutes


def hash_password(plain_password: str) -> str:
    """Hash a password using Argon2id."""
    if not plain_password:
        raise ValueError("Password cannot be empty.")
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a plain-text password against a stored Argon2id hash."""
    if not plain_password or not stored_hash:
        return False
    try:
        return _password_hasher.verify(stored_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def sign_session_id(session_id: str) -> str:
    """Create an HMAC-SHA256 signed cookie value for a session ID."""
    secret = get_auth_secret().encode("utf-8")
    signature = hmac.new(
        secret, session_id.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    return f"{session_id}.{signature}"


def verify_session_cookie(cookie_value: str | None) -> str | None:
    """Verify the HMAC signature on a session cookie and return session_id."""
    if not cookie_value or "." not in cookie_value:
        return None
    session_id, provided_sig = cookie_value.split(".", 1)
    if len(session_id) != 64:
        return None
    expected_sig = hmac.new(
        get_auth_secret().encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        return None
    return session_id


def _utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def authenticate_user(identifier: str, password: str) -> dict:
    """Verify user credentials against the users table.

    Raises AuthenticationError with a generic message for any failure
    (missing user, wrong password, or inactive account) to prevent enumeration.
    """
    cleaned_id = identifier.strip()
    if not cleaned_id or not password:
        raise AuthenticationError("Invalid username/email or password.")

    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT user_id, username, email, password_hash, role, is_active, status, locked_until
            FROM users
            WHERE username = %s OR email = %s
            LIMIT 1
            """,
            (cleaned_id, cleaned_id),
        )
        user = cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()

    if not user:
        raise AuthenticationError("Invalid username/email or password.")

    if not verify_password(password, user["password_hash"]):
        raise AuthenticationError("Invalid username/email or password.")

    if not account_enabled(user):
        raise AuthenticationError("Invalid username/email or password.")

    return {
        "user_id": user["user_id"],
        "username": user["username"],
        "role": user["role"],
    }


def create_session(user_id: int) -> dict:
    """Create a new server-side session with expiry and CSRF token."""
    session_id = secrets.token_hex(32)
    csrf_token = secrets.token_hex(32)
    now = _utc_now_naive()
    ttl_minutes = get_session_ttl_minutes()
    expires_at = now + timedelta(minutes=ttl_minutes)

    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO auth_sessions (session_id, user_id, csrf_token, expires_at, created_at)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (session_id, user_id, csrf_token, expires_at, now),
        )
        connection.commit()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()

    return {
        "session_id": session_id,
        "csrf_token": csrf_token,
        "expires_at": expires_at.replace(tzinfo=timezone.utc).isoformat(),
    }


def get_session_with_user(session_id: str) -> dict | None:
    """Fetch an active, non-expired, non-revoked session and its active user."""
    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """
            SELECT
                s.session_id,
                s.csrf_token,
                s.expires_at,
                s.revoked_at,
                u.user_id,
                u.username,
                u.role,
                u.is_active, u.status, u.locked_until
            FROM auth_sessions s
            INNER JOIN users u ON s.user_id = u.user_id
            WHERE s.session_id = %s
            LIMIT 1
            """,
            (session_id,),
        )
        row = cursor.fetchone()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()

    if not row:
        return None
    if row["revoked_at"] is not None:
        return None
    if not account_enabled(row):
        return None

    expires_at = row["expires_at"]
    if isinstance(expires_at, datetime) and expires_at.tzinfo is not None:
        expires_at = expires_at.astimezone(timezone.utc).replace(tzinfo=None)
    if expires_at <= _utc_now_naive():
        return None

    return {
        "session_id": row["session_id"],
        "csrf_token": row["csrf_token"],
        "expires_at": expires_at.replace(tzinfo=timezone.utc).isoformat(),
        "user": {
            "user_id": row["user_id"],
            "username": row["username"],
            "role": row["role"],
        },
    }


def revoke_session(session_id: str) -> None:
    """Revoke a session server-side so it cannot be reused."""
    now = _utc_now_naive()
    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            UPDATE auth_sessions
            SET revoked_at = %s
            WHERE session_id = %s AND revoked_at IS NULL
            """,
            (now, session_id),
        )
        connection.commit()
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()


def set_session_cookie(response: Response, session_id: str) -> None:
    """Set the HttpOnly session cookie with SameSite=Lax and configurable Secure."""
    ttl_seconds = get_session_ttl_minutes() * 60
    secure_cookie = os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=sign_session_id(session_id),
        max_age=ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        path="/api",
    )


def clear_session_cookie(response: Response) -> None:
    """Clear the HttpOnly session cookie."""
    secure_cookie = os.getenv("AUTH_COOKIE_SECURE", "false").lower() == "true"
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        httponly=True,
        samesite="lax",
        secure=secure_cookie,
        path="/api",
    )


def get_current_session(request: Request) -> dict:
    """FastAPI dependency: verify signed cookie and active server-side session."""
    cookie_val = request.cookies.get(SESSION_COOKIE_NAME)
    session_id = verify_session_cookie(cookie_val)
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated.")

    session = get_session_with_user(session_id)
    if not session:
        raise HTTPException(
            status_code=401, detail="Session expired, revoked, or invalid."
        )
    return session


def get_current_user(session: dict = Depends(get_current_session)) -> dict:
    """FastAPI dependency: return the authenticated user dictionary."""
    if session["user"]["role"] not in STAFF_ROLES:
        raise HTTPException(403, "Staff access required.")
    return session["user"]


def require_csrf(
    request: Request, session: dict = Depends(get_current_session)
) -> dict:
    """FastAPI dependency: validate X-CSRF-Token on state-changing requests."""
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        provided_csrf = request.headers.get(CSRF_HEADER_NAME, "")
        if not provided_csrf or not hmac.compare_digest(
            provided_csrf, session["csrf_token"]
        ):
            raise HTTPException(status_code=403, detail="Invalid or missing CSRF token.")
    return session


def require_analyst_write(session: dict = Depends(require_csrf)) -> dict:
    """Legacy investigation, alert and scoring mutations are analyst operations."""
    if session["user"]["role"] != "FRAUD_ANALYST":
        raise HTTPException(403, "Fraud analyst required.")
    return session
