"""Stage A password policy and disposable-DB (port 33070) migration tests."""

import os
import mysql.connector
import pytest

import backend.create_user as create_user
from backend.password_policy import (
    PasswordPolicyError,
    load_common_passwords,
    validate_password_policy,
)


def _connect_disposable_33070():
    host = os.environ.get("DISPOSABLE_DB_HOST", "127.0.0.1")
    port = int(os.environ.get("DISPOSABLE_DB_PORT", "33070"))
    db = os.environ.get("DISPOSABLE_DB_NAME", "banking_fraud_detection")
    if host not in ("127.0.0.1", "localhost") or port != 33070 or db != "banking_fraud_detection":
        pytest.fail("Refusing to run DB integration test against non-disposable target.")
    return mysql.connector.connect(host=host, port=port, user="root", password="", database=db)


def test_password_shorter_than_12_rejected():
    with pytest.raises(PasswordPolicyError, match="at least 12"):
        validate_password_policy("Abcdef!1234", "alice", "alice@bank.test")


def test_password_exactly_12_strong_accepted():
    res = validate_password_policy("Kx9!mP2#vQ7$", "alice", "alice@bank.test")
    assert res["valid"] is True
    assert res["score"] >= 3


def test_common_password_rejected():
    common = load_common_passwords()
    assert len(common) >= 400
    sample_common = next(iter(sorted(common)))
    with pytest.raises(PasswordPolicyError, match="common"):
        validate_password_policy(sample_common, "alice", "alice@bank.test")


def test_password_containing_username_rejected():
    with pytest.raises(PasswordPolicyError, match="username"):
        validate_password_policy("MyAlice!987654", "Alice", "other@bank.test")


def test_password_containing_email_local_part_rejected():
    with pytest.raises(PasswordPolicyError, match="email"):
        validate_password_policy("Strong_jdoe_99!", "user1", "jdoe@bank.test")


def test_weak_zxcvbn_score_rejected():
    with pytest.raises(PasswordPolicyError, match="too weak"):
        validate_password_policy("letmein12345", "alice", "alice@bank.test")


def test_missing_username_and_email_handled():
    res = validate_password_policy("Correct-Horse-Battery-99!")
    assert res["valid"] is True
    assert res["score"] >= 3


def test_create_user_enforces_password_policy():
    with pytest.raises(PasswordPolicyError):
        create_user.create_user_account("alice99", "alice99@bank.test", "short123", role="Analyst")


def test_disposable_33070_migration_objects_and_audit_triggers():
    try:
        conn = _connect_disposable_33070()
    except mysql.connector.Error as exc:
        pytest.skip(f"Disposable MySQL on 33070 not reachable: {exc}")

    try:
        cur = conn.cursor()
        cur.execute("SHOW TABLES")
        tables = {row[0] for row in cur.fetchall()}
        assert "audit_logs" in tables
        assert "password_reset_tokens" in tables
        assert "users" in tables

        cur.execute("SHOW COLUMNS FROM users")
        cols = {row[0] for row in cur.fetchall()}
        for expected in (
            "full_name",
            "department",
            "employee_id",
            "requested_role",
            "status",
            "reviewed_by",
            "reviewed_at",
            "rejection_reason",
            "failed_login_count",
            "locked_until",
            "password_changed_at",
        ):
            assert expected in cols

        # Test append-only triggers inside a rolled-back transaction
        if conn.in_transaction:
            conn.rollback()
        conn.start_transaction()
        cur.execute(
            """
            INSERT INTO audit_logs (action, outcome, prev_hash, row_hash)
            VALUES ('TEST_EVENT', 'SUCCESS', %s, %s)
            """,
            ("0" * 64, "a" * 64),
        )
        inserted_id = cur.lastrowid

        with pytest.raises(mysql.connector.Error, match="append-only"):
            cur.execute("UPDATE audit_logs SET outcome = 'TAMPERED' WHERE id = %s", (inserted_id,))

        with pytest.raises(mysql.connector.Error, match="append-only"):
            cur.execute("DELETE FROM audit_logs WHERE id = %s", (inserted_id,))

        conn.rollback()
        cur.close()
    finally:
        conn.close()
