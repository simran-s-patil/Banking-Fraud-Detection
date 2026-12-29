"""Only simulated connections. Exercise the actual pinned SQL statement sequence."""
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest

from rehearsal import guard, migrate as m


@pytest.fixture
def server(monkeypatch):
    s = SimpleNamespace(owner=MagicMock(), installer=MagicMock(), trust=0, changes=[],
                        executed=[], fault=None, uuid=str(uuid4()))
    monkeypatch.setenv("FR_CLONE_UUID", s.uuid)
    monkeypatch.setenv("FR_CLONE_DIR", "/test/")
    monkeypatch.setenv("FR_OWNER_ACCOUNT", "operator@localhost")

    def read(conn, sql):
        assert "CURRENT_USER()" in sql
        user = "operator@localhost" if conn is s.owner else "fr_objects@127.0.0.1"
        data = [guard.TARGET, guard.PORT, s.uuid, "/test/", "26.10.0", 1, 1, s.trust, user]
        if s.fault and conn is s.fault[0]:
            data[s.fault[1]] = s.fault[2]
        return [tuple(data)]

    def change(sql):
        assert sql in ("SET GLOBAL log_bin_trust_function_creators = 1",
                       "SET GLOBAL log_bin_trust_function_creators = 0")
        s.trust = int(sql[-1])
        s.changes.append(s.trust)

    monkeypatch.setattr(m, "rows", read)
    s.admin = s.owner.cursor.return_value.__enter__.return_value
    s.admin.execute.side_effect = change
    s.cur = s.installer.cursor.return_value.__enter__.return_value
    s.cur.nextset.return_value = None
    s.cur.execute.side_effect = lambda q: s.executed.append((q, s.trust))
    return s


@pytest.mark.parametrize("phase,count", [("003", 2), ("004", 0), ("005", 5)])
def test_original_statements_and_scope(server, phase, count):
    s = server
    sql = list(m.statements(phase))
    m.execute_stage(s.installer, phase, sql, s.owner if count else None)
    assert s.executed == [(q, int(q.startswith("CREATE TRIGGER "))) for q in sql]
    assert sum(active for _, active in s.executed) == count
    assert s.changes == ([1, 0] if count else [])
    assert s.trust == 0


def test_004_rejects_flag_before_connection(monkeypatch):
    monkeypatch.setattr("sys.argv", ["migrate", "004", "--temporary-trigger-trust"])
    with pytest.raises(SystemExit) as error:
        m.main()
    assert error.value.code == 2


@pytest.mark.parametrize("failure", [RuntimeError, KeyboardInterrupt])
@pytest.mark.parametrize("point", ["enable_ack", "trigger"])
def test_cleanup_after_failure(server, failure, point):
    s = server
    target = s.admin if point == "enable_ack" else s.cur
    original = target.execute.side_effect

    def fail(sql):
        original(sql)
        if s.trust:
            raise failure()

    target.execute.side_effect = fail
    with pytest.raises(failure):
        m.execute_stage(s.installer, "003", list(m.statements("003")), s.owner)
    assert s.changes == [1, 0]
    assert s.trust == 0
    assert sum(active for _, active in s.executed) == int(point == "trigger")


@pytest.mark.parametrize("fault", ["failed", "lost_ack", "ignored", "lost_read"])
def test_unconfirmed_reset_blocks_remaining_ddl(server, fault):
    s = server
    original = s.admin.execute.side_effect

    def reset(sql):
        if sql.endswith("1"):
            return original(sql)
        if fault == "failed":
            raise ConnectionError()
        if fault == "ignored":
            return
        original(sql)
        if fault == "lost_ack":
            raise TimeoutError()
        s.fault = (s.installer, 7, 1)

    s.admin.execute.side_effect = reset
    with pytest.raises(m.RestorationError):
        m.execute_stage(s.installer, "005", list(m.statements("005")), s.owner)
    assert s.executed[-1][0].startswith("CREATE TRIGGER response_log_no_delete")
    assert s.admin.execute.call_count == 2


@pytest.mark.parametrize("which,field,value", [
    ("installer", 0, "other"), ("owner", 1, 1234), ("owner", 2, "other"),
    ("owner", 3, "/other/"), ("owner", 4, "other"), ("owner", 5, 0),
    ("installer", 6, 0), ("owner", 7, 1), ("owner", 8, "other@localhost"),
    ("installer", 8, "operator@localhost"),
])
def test_fail_before_any_ddl(server, which, field, value):
    s = server
    s.fault = (getattr(s, which), field, value)
    with pytest.raises(RuntimeError, match="Wrong clone"):
        m.execute_stage(s.installer, "003", list(m.statements("003")), s.owner)
    assert not s.changes and not s.executed


def test_windows_rejects_owner(monkeypatch):
    monkeypatch.setattr(guard.sys, "platform", "win32")
    with pytest.raises(RuntimeError, match="local Mac"):
        m.owner_connection("003")


def test_runtime_still_rejects_trust(server, monkeypatch):
    c = MagicMock()
    monkeypatch.setattr(guard, "check_scope", lambda phase: None)
    monkeypatch.setattr(guard.mysql.connector, "connect", lambda **kw: c)
    info = (guard.PORT, server.uuid, "/test/", "fr_test_runtime@127.0.0.1", "NONE",
            1, 1, 0, "InnoDB", "STRICT_TRANS_TABLES", 1, 1, "26.10.0")
    results = iter([[(guard.TARGET,)], [info]])
    monkeypatch.setattr(guard, "rows", lambda *args: next(results))
    with pytest.raises(RuntimeError, match="Server settings"):
        guard.connect("verify", uuid4().hex)
    c.close.assert_called_once()


def test_customer_fixture_uses_existing_insert_and_hash(monkeypatch):
    from backend import response_fixtures as f
    from backend.auth_service import verify_password
    from backend.create_user import STAFF_INSERT

    verifier, writer = MagicMock(), MagicMock()
    verifier.cursor.return_value.__enter__.return_value.fetchone.side_effect = [
        (1,), (1,), (20000,), (25,), (0,)]
    cur = writer.cursor.return_value.__enter__.return_value
    cur.fetchone.side_effect = [(0,), (1,)]
    values = [uuid4().hex + "Aa!7" for _ in range(4)]
    prompts = iter(v for v in values for _ in range(2))
    monkeypatch.setattr(f.sys.stdin, "isatty", lambda: True)
    monkeypatch.setattr(f, "getpass", lambda prompt: next(prompts))
    monkeypatch.setattr(f, "secret", lambda phase: None)
    monkeypatch.setattr(f, "connect", lambda phase, _: writer if phase == "fixtures" else verifier)
    monkeypatch.setattr(f, "cases", lambda cursor: [])
    f.main(["--database", guard.TARGET, "--confirm-disposable"])
    insert, accounts = cur.executemany.call_args.args
    assert insert == STAFF_INSERT
    assert [row[3] for row in accounts] == ["FRAUD_ANALYST", "BANK_MANAGER", "BANK_MANAGER", "CUSTOMER"]
    assert accounts[-1][0] == "response_customer"
    assert verify_password(values[-1], accounts[-1][2])
    writer.commit.assert_called_once()


def test_owner_cli_checks_scope_and_closes_both_sessions(server, monkeypatch):
    s = server
    monkeypatch.setattr("sys.argv", ["migrate", "003", "--temporary-trigger-trust"])
    monkeypatch.setattr(m, "secret", lambda phase: None)
    monkeypatch.setattr(m, "connect", lambda phase, password: s.installer)
    scope = MagicMock()
    monkeypatch.setattr(m, "check_scope", scope)
    monkeypatch.setattr("builtins.input", lambda prompt: "TRUST-003")
    monkeypatch.setattr(m, "getpass", lambda prompt: uuid4().hex)
    connector = MagicMock(return_value=s.owner)
    monkeypatch.setattr(m.mysql.connector, "connect", connector)
    stages = []
    monkeypatch.setattr(m, "baseline", lambda conn, stage: stages.append((conn, stage, s.trust)))
    m.main()
    scope.assert_called_once_with("003")
    options = connector.call_args.kwargs
    assert (options["user"], options["host"], options["port"], options["database"]) == (
        "operator", "127.0.0.1", guard.PORT, guard.TARGET)
    assert stages == [(s.installer, 3, 0), (s.installer, 4, 0)]
    assert s.changes == [1, 0]
    s.owner.close.assert_called_once()
    s.installer.close.assert_called_once()


def test_non_trigger_in_block_is_rejected_before_execution(server):
    sql = list(m.statements("005"))
    sql.insert(m.trigger_range("005", sql).start + 1, "SELECT 1")
    with pytest.raises(RuntimeError, match="Non-trigger"):
        m.execute_stage(server.installer, "005", sql, server.owner)
    assert not server.changes and not server.executed
