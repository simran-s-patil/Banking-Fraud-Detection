"""Guard contract tests. No network, provisioning, DDL, API startup or real suite."""
import json
from pathlib import Path
from uuid import uuid4

import pytest

from rehearsal import guard, tunnel


@pytest.fixture
def scope(monkeypatch):
    monkeypatch.setenv("FR_CLONE_UUID", str(uuid4()))
    monkeypatch.setenv("FR_CLONE_DIR", "/synthetic/")
    monkeypatch.setenv("FR_DATABASE", guard.TARGET)
    monkeypatch.setenv("FR_PORT", str(guard.PORT))
    monkeypatch.setenv("FR_SCOPE", "tests")
    monkeypatch.setattr(guard.sys, "platform", "win32")
    monkeypatch.setattr(tunnel, "active", lambda: True)


@pytest.mark.parametrize("phase", ["003", "004", "005"])
def test_no_forwarded_ddl(scope, monkeypatch, phase):
    monkeypatch.setenv("FR_SCOPE", phase)
    monkeypatch.setenv("FR_VERIFIED_POST004_SHA256", "a"*64)
    with pytest.raises(RuntimeError, match="local Mac"):
        guard.check_scope(phase)


def test_recovery_required(scope, monkeypatch):
    monkeypatch.setattr(guard.sys, "platform", "darwin")
    monkeypatch.setenv("FR_SCOPE", "005")
    monkeypatch.delenv("FR_VERIFIED_POST004_SHA256", raising=False)
    with pytest.raises(RuntimeError, match="post-004"):
        guard.check_scope("005")
    monkeypatch.setenv("FR_VERIFIED_POST004_SHA256", "a"*64)
    guard.check_scope("005")


@pytest.mark.parametrize("key,value", [
    ("FR_PORT", "3306"), ("FR_DATABASE", "other"), ("FR_CLONE_DIR", ""),
    ("FR_SCOPE", "api"), ("FR_CLONE_UUID", "bad"),
])
def test_invalid_target(scope, monkeypatch, key, value):
    monkeypatch.setenv(key, value)
    with pytest.raises((RuntimeError, ValueError)):
        guard.check_scope("tests")


def test_missing_tunnel(scope, monkeypatch):
    monkeypatch.setattr(tunnel, "active", lambda: False)
    with pytest.raises(RuntimeError):
        guard.check_scope("tests")


def test_exact_peer():
    from ipaddress import ip_network
    host = str(ip_network("100.64.0.0/10")[1])
    status = {"BackendState":"Running","Peer":{"test":{"ID":"expected","TailscaleIPs":[host],"Online":True}}}
    assert tunnel.peer(status,host,"expected") == host
    for addr,node in [(host,"other"), ("127.0.0.1","expected")]:
        with pytest.raises(RuntimeError):
            tunnel.peer(status,addr,node)
    status["Peer"]["test"]["Online"] = False
    with pytest.raises(RuntimeError):
        tunnel.peer(status,host,"expected")


@pytest.mark.parametrize("user", ["fr_test_runtime","fr_probe","fr_fixture"])
def test_grants_exact(user):
    grants = json.loads((Path(guard.__file__).parent / "restricted.json").read_text())[user]
    guard.verify_restricted(user, [g+" TO 'synthetic'@'localhost'" for g in grants])
    for bad in [grants[:-1], grants+["GRANT ALL PRIVILEGES ON *.*"],
                grants+["GRANT SELECT ON other.users"],
                grants+["GRANT UPDATE ON "+guard.TARGET+".Response_Position"]]:
        with pytest.raises(RuntimeError):
            guard.verify_restricted(user, bad)


def test_no_column_widening():
    caps = guard.capabilities(["GRANT SELECT, INSERT (a, b), UPDATE (version, status) ON "+guard.TARGET+".r"])
    assert len(caps) == 5
    assert {col for _,verb,col in caps if verb=="UPDATE"} == {"version","status"}


def test_wrong_schema_contract(monkeypatch):
    monkeypatch.setattr(guard,"rows",lambda *_: [])
    with pytest.raises(RuntimeError, match="005"):
        guard.post005(None)


@pytest.mark.parametrize("name,mode,kind,valid", [
    ("Response_Resources", 0, "VIEW", True),
    ("Response_Resources", 2, "VIEW", True),
    ("response_resources", 2, "VIEW", True),
    ("response_resources", 0, "VIEW", False),
    ("response_resources", 2, "BASE TABLE", False),
    ("other_view", 2, "VIEW", False),
])
def test_response_view_metadata(monkeypatch, name, mode, kind, valid):
    objects = [(table, "BASE TABLE") for table in (
        "Containment_Request", "Action_Approval", "Response_Position", "Fraud_Audit_Log")]
    objects.append((name, kind))
    results = iter([objects, [("role", "enum('CUSTOMER','BANK_MANAGER','FRAUD_ANALYST')"),
                              ("status", ""), ("locked_until", ""), ("is_active", "")],
                    [(2,)], [(2,)], [(1,)]])

    def read(conn, sql):
        if sql == "SELECT @@lower_case_table_names":
            return [(mode,)]
        return next(results)

    monkeypatch.setattr(guard, "rows", read)
    if valid:
        guard.post005(None)
        assert next(results, None) is None
    else:
        with pytest.raises(RuntimeError, match="Missing 005 objects"):
            guard.post005(None)
