"""Offline service and HTTP boundary tests. Never open a database socket."""
from datetime import datetime
from decimal import Decimal
from unittest.mock import MagicMock

import mysql.connector
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from mysql.connector import Error

from backend import containment_service as svc
from backend.auth_service import get_current_session
from backend.main import app

BASE = "/api/v1/containment"
MAKER = {"role": "FRAUD_ANALYST", "user_id": 11}
CHECKER = {"role": "BANK_MANAGER", "user_id": 22}
PROPOSAL = dict(investigation_id=71, account_number=900001, action="HOLD", amount="12.50",
                reason="Synthetic case", idem="df19a18e-d883-4ad0-9b42-e72c1ce7c922")
ROW = dict(PROPOSAL, transaction_id=801, original_amount=100, created_at=datetime(2026, 1, 1), request_id=1, target_id=None, amount=Decimal("12.50"),
           maker_id=11, status="PENDING", version=1)
CASE = dict(sender=900001, outcome="CONFIRMED_FRAUD", resolution="RESOLVED", cap=100, txn=801)
TIME = {"ts": datetime(2026, 1, 2)}
HEADERS = {"X-CSRF-Token": "offline-test"}


@pytest.fixture
def db(monkeypatch):
    conn = MagicMock()
    cur = conn.cursor.return_value
    cur.lastrowid = cur.rowcount = 1
    cur.nextset.return_value = None
    monkeypatch.setattr(svc, "get_connection", lambda: conn)
    monkeypatch.setenv("SENTINEL_RESPONSE", "1")
    return conn, cur


@pytest.fixture
def client(db):
    saved = app.dependency_overrides.copy()
    app.dependency_overrides[get_current_session] = lambda: {"user": MAKER, "csrf_token": "offline-test"}
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(saved)


def test_guard_installed_before_collection():
    assert mysql.connector.connect.__name__ == "_blocked"
    assert mysql.connector.pooling.connect is mysql.connector.connect
    assert mysql.connector.MySQLConnection.connect is mysql.connector.connect


def test_disabled_before_auth(monkeypatch, db):
    monkeypatch.delenv("SENTINEL_RESPONSE")
    assert TestClient(app).get(BASE + "/summary").status_code == 404
    db[0].start_transaction.assert_not_called()


def test_unauthenticated(db):
    assert TestClient(app).get(BASE + "/holds").status_code == 401


def test_csrf(client, db):
    assert client.post(BASE + "/requests", json=PROPOSAL).status_code == 403
    db[0].start_transaction.assert_not_called()


@pytest.mark.parametrize("bad", [
    {"amount": "-1"}, {"amount": "0"}, {"amount": "1.111"}, {"amount": None},
    {"action": "RESTRICT"}, {"account_number": 0}, {"reason": "  "},
    {"maker_id": 22}, {"action": "RECOVER"}, {"target_id": 2}, {"idem": "invalid"},
    {"action": "RELEASE", "target_id": 1}, {"action": "FREEZE"},
])
def test_invalid_proposal(bad, client, db):
    res = client.post(BASE + "/requests", json={**PROPOSAL, **bad}, headers=HEADERS)
    assert res.status_code == 422
    db[0].start_transaction.assert_not_called()


def test_submit_http(client, db):
    conn, cur = db
    cur.fetchone.side_effect = [None, CASE, None, {"used": 0}, TIME]
    response = client.post(BASE + "/requests", json=PROPOSAL, headers=HEADERS)
    assert response.json() == {"request_id": 1}
    assert cur.execute.call_args.args[1][1:3] == (11, "SUBMITTED")
    conn.commit.assert_called_once()
    conn.close.assert_called_once()
    cur.close.assert_called_once()


def test_idempotent_and_changed_key(db):
    conn, cur = db
    cur.fetchone.return_value = ROW
    assert svc.submit(MAKER, ROW) == 1
    with pytest.raises(HTTPException, match="Submission key"):
        svc.submit(MAKER, dict(ROW, amount=5))
    assert all("INSERT" not in call.args[0] for call in cur.execute.call_args_list)
    conn.rollback.assert_called_once()


@pytest.mark.parametrize("actor,operation", [(CHECKER,"submit"), (MAKER,"approve"), (MAKER,"reject"),
                                              (CHECKER,"cancel"), (dict(MAKER,role="visitor"),"submit")])
def test_wrong_role(actor, operation, db):
    with pytest.raises(HTTPException) as err:
        if operation == "submit":
            svc.submit(actor, ROW)
        else:
            svc.decide(actor, 1, operation, 1, "test")
    assert err.value.status_code == 403
    db[0].start_transaction.assert_not_called()


@pytest.mark.parametrize("operation", ["approve","reject","cancel"])
def test_actor_separation(operation, db):
    db[1].fetchone.return_value = ROW
    actor = dict(MAKER,user_id=44) if operation == "cancel" else dict(CHECKER,user_id=11)
    with pytest.raises(HTTPException) as err:
        svc.decide(actor,1,operation,1,"test")
    assert err.value.status_code == 403
    db[0].rollback.assert_called_once()


@pytest.mark.parametrize("change", [{"status":"EXECUTED"},{"status":"CANCELLED"},
                                     {"status":"REJECTED"},{"version":2}])
def test_duplicate_or_stale(change, db):
    db[1].fetchone.return_value = dict(ROW, **change)
    with pytest.raises(HTTPException) as err:
        svc.decide(CHECKER,1,"approve",1,"test")
    assert err.value.status_code == 409
    assert db[1].execute.call_count == 1


@pytest.mark.parametrize("case", [None, dict(CASE,sender=42),dict(CASE,resolution="OPEN"),
                                   dict(CASE,outcome="FALSE_POSITIVE"),dict(CASE,cap=10)])
def test_case_eligibility(case, db):
    db[1].fetchone.side_effect = [None, case, None, {"used": 0}]
    with pytest.raises(HTTPException):
        svc.submit(MAKER, ROW)
    db[0].rollback.assert_called_once()


@pytest.mark.parametrize("action,amount,target,expected", [
    ("HOLD",12,None,"HOLD_ACTIVE"),("RESTRICT",None,None,"RESTRICT_ACTIVE"),
    ("RELEASE",None,4,"HOLD_RELEASED"),("RECOVER",12,4,"HOLD_RECOVERED"),
])
def test_atomic_approval(action, amount, target, expected, db):
    conn,cur=db
    row=dict(ROW,action=action,amount=amount,target_id=target)
    resource=[{"action":"HOLD","amount":12,"activated_at":datetime(2025, 1, 1)}] if target else [None]
    if action=="HOLD":
        resource.append({"used":5})
    cur.fetchone.side_effect=[row,CASE,*resource,TIME]
    assert svc.decide(CHECKER,1,"approve",1,"checked")==1
    calls=cur.execute.call_args_list
    assert "FOR UPDATE" in calls[0].args[0]
    assert sum("CALL sp_apply_response" in c.args[0] for c in calls)==1
    assert [c.args[1][2] for c in calls if "INSERT INTO Fraud_Audit" in c.args[0]]==[
        "APPROVED",expected,"EXECUTED"]
    assert calls[-1].args[1]==("EXECUTED",1,1)
    conn.start_transaction.assert_called_once_with(isolation_level="READ COMMITTED")
    conn.commit.assert_called_once()
    conn.rollback.assert_not_called()


@pytest.mark.parametrize("operation,actor", [("reject",CHECKER),("cancel",MAKER)])
def test_no_execution(operation,actor,db):
    conn,cur=db
    cur.fetchone.side_effect=[ROW,TIME]
    svc.decide(actor,1,operation,1,"reason")
    sql=" ".join(call.args[0] for call in cur.execute.call_args_list)
    assert "CALL" not in sql
    assert ("INSERT INTO Action_Approval" in sql)==(operation=="reject")
    conn.commit.assert_called_once()


@pytest.mark.parametrize("action,target", [("HOLD",{"open_id":1}),("RESTRICT",{"open_id":1}),
    ("RELEASE",None),("RECOVER",{"action":"HOLD","amount":5}),("RECOVER",{"action":"RESTRICT","amount":None})])
def test_duplicate_or_wrong_resource(action,target,db):
    db[1].fetchone.side_effect=[dict(ROW,action=action,target_id=4),CASE,target]
    with pytest.raises(HTTPException) as err:
        svc.decide(CHECKER,1,"approve",1,"test")
    assert err.value.status_code==409
    db[0].commit.assert_not_called()


def test_prior_recovery_consumes_capacity(db):
    db[1].fetchone.side_effect=[ROW,CASE,None,{"used":90}]
    with pytest.raises(HTTPException,match="capacity"):
        svc.decide(CHECKER,1,"approve",1,"test")


def test_release_reclassified_restriction(db):
    db[1].fetchone.side_effect=[dict(ROW,action="RELEASE",target_id=3,amount=None),
        dict(CASE,outcome="FALSE_POSITIVE"),{"action":"RESTRICT","amount":None,"activated_at":datetime(2025, 1, 1)},TIME]
    svc.decide(CHECKER,1,"approve",1,"corrected")
    assert any("RESTRICT_RELEASED" in str(c) for c in db[1].execute.call_args_list)


@pytest.mark.parametrize("errno,status",[(1213,409),(1205,409),(1062,409),(1644,409),(1146,503)])
def test_rollback_after_effect(errno,status,db):
    conn,cur=db
    cur.fetchone.side_effect=[ROW,CASE,None,{"used":0},TIME]
    def inject(sql,args):
        if "INSERT INTO Fraud_Audit" in sql and args[2]=="HOLD_ACTIVE":
            raise Error("private diagnostic",errno=errno)
    cur.execute.side_effect=inject
    with pytest.raises(HTTPException) as err:
        svc.decide(CHECKER,1,"approve",1,"test")
    assert err.value.status_code==status and "private" not in str(err.value)
    conn.rollback.assert_called_once()
    conn.commit.assert_not_called()
    cur.close.assert_called_once()
    conn.close.assert_called_once()


def test_final_version_guard(db):
    conn,cur=db
    cur.fetchone.side_effect=[ROW,TIME]
    cur.rowcount=0
    with pytest.raises(HTTPException,match="Concurrent"):
        svc.decide(MAKER,1,"cancel",1,"test")
    conn.rollback.assert_called_once()


def test_unavailable(client,monkeypatch):
    monkeypatch.setattr(svc,"get_connection",MagicMock(side_effect=Error("private")))
    res=client.get(BASE+"/summary")
    assert res.status_code==503 and "private" not in res.text


def test_filters_and_pagination(client,db):
    cur=db[1]
    cur.fetchone.return_value={"n":0}
    cur.fetchall.return_value=[]
    params=dict(actor_id=11,until="2026-01-01T05:30:00+05:30",event="x' OR 1=1",offset=20,limit=10)
    res=client.get(BASE+"/cases/71/timeline",params=params)
    assert res.json()=={"items":[],"total":0}
    sql,args=cur.execute.call_args.args
    assert "OR 1=1" not in sql and params["event"] in args
    assert args[-2:]==(10,20) and 71 in args and datetime(2026,1,1) in args
    assert client.get(BASE+"/requests?limit=101").status_code==422
    assert client.get(BASE+"/audit?since=2026-01-01").status_code==422


def test_as_of(client,db):
    cur=db[1]
    cur.fetchall.return_value=[dict(ROW,new_state="PENDING"),dict(ROW,new_state="ACTIVE"),
        dict(ROW,new_state="EXECUTED"),dict(ROW,request_id=2,target_id=1,new_state="RECOVERED")]
    res=client.get(BASE+"/cases/71/state?as_of=2026-01-01T00:00:00Z")
    assert res.json()["positions"][0]["status"]=="RECOVERED"
    sql,args=cur.execute.call_args.args
    assert "occurred_at<=%s" in sql and "ORDER BY l.occurred_at,l.audit_id" in sql
    assert args==(71,datetime(2026,1,1))
    assert svc.reconstruct(cur.fetchall.return_value[:2])["positions"][0]["status"]=="ACTIVE"


def test_session_database_error(client):
    def unavailable():
        raise Error("private session failure", errno=2003)

    app.dependency_overrides[get_current_session] = unavailable
    res = client.get(BASE + "/summary")
    assert res.status_code == 503
    assert "private" not in res.text


def test_summary_decimal_contract(client, db):
    db[1].fetchone.side_effect = [
        {"pending": 1, "approved": 4, "rejected": 2},
        {"restrictions": 1, "holds": 2},
        {"outstanding": Decimal("15.20"), "recovered": Decimal("10.00")},
    ]
    res = client.get(BASE + "/summary")
    assert res.status_code == 200
    assert res.json()["outstanding"] == "15.20"


@pytest.mark.parametrize("collection", ["requests", "restrictions", "holds", "recoveries", "audit"])
def test_read_collections(client, db, collection):
    conn, cur = db
    cur.fetchone.return_value = {"n": 1}
    cur.fetchall.return_value = [{"investigation_id": 71}]
    response = client.get(BASE + "/" + collection, params={"account_number": 900001})
    assert response.json() == {"total": 1, "items": [{"investigation_id": 71}]}
    assert cur.execute.call_args.args[1] == (900001, 25, 0)
    conn.start_transaction.assert_called_once_with(isolation_level="REPEATABLE READ")


def test_detail_not_found(client, db):
    db[1].fetchone.return_value = {"n": 0}
    db[1].fetchall.return_value = []
    assert client.get(BASE + "/requests/9").status_code == 404


def test_decision_http_checks_session_role_and_csrf(client, db):
    url = BASE + "/requests/1/reject"
    data = {"version": 1, "reason": "Review"}
    assert client.post(url, json=data, headers=HEADERS).status_code == 403
    app.dependency_overrides[get_current_session] = lambda: {"user": CHECKER, "csrf_token": "offline-test"}
    assert client.post(url, json=data).status_code == 403
    assert client.post(url, json={**data, "checker_id": 10}, headers=HEADERS).status_code == 422
    db[1].fetchone.side_effect = [ROW, TIME]
    assert client.post(url, json=data, headers=HEADERS).json() == {"request_id": 1}
    calls = db[1].execute.call_args_list
    assert any(c.args[1][:3] == (1, 22, "REJECTED") for c in calls)


@pytest.mark.parametrize("point", [
    "sender_lock", "approval", "approved_event", "procedure", "effect_event",
    "execution_event", "final_version", "commit", "reject_event", "cancel_event",
    "proposal", "submitted_event",
])
def test_atomic_failure_matrix(point, db):
    conn, cur = db
    operation = {"cancel_event": "cancel", "reject_event": "reject"}.get(point, "approve")
    submit = point in ("proposal", "submitted_event")
    cur.fetchone.side_effect = ([None if submit else ROW, CASE, None, {"used": 0}, TIME]
                                 if operation == "approve" else [ROW, TIME])
    steps = []

    def record(step):
        steps.append(step)
        if step == point:
            raise Error("fixture injected failure", errno=1146)

    def execute(sql, args):
        if "INSERT INTO Fraud_Audit_Log" in sql:
            record({"SUBMITTED": "submitted_event", "APPROVED": "approved_event",
                    "HOLD_ACTIVE": "effect_event", "EXECUTED": "execution_event",
                    "CANCELLED": "cancel_event", "REJECTED": "reject_event"}[args[2]])
        for fragment, name in (("CALL sp_lock_response_sender", "sender_lock"),
                               ("INSERT INTO Containment_Request", "proposal"),
                               ("INSERT INTO Action_Approval", "approval"),
                               ("CALL sp_apply_response", "procedure"),
                               ("UPDATE Containment_Request", "final_version")):
            if fragment in sql:
                record(name)

    cur.execute.side_effect = execute
    conn.commit.side_effect = lambda: record("commit")
    with pytest.raises(HTTPException) as exc:
        if submit:
            svc.submit(MAKER, dict(ROW, target_id=None))
        else:
            svc.decide(MAKER if operation == "cancel" else CHECKER, 1, operation, 1, "test")
    assert exc.value.status_code == 503
    assert steps[-1] == point
    if point == "commit":
        assert steps == ["sender_lock", "approval", "approved_event", "procedure",
                         "effect_event", "execution_event", "final_version", "commit"]
    else:
        conn.commit.assert_not_called()
    conn.rollback.assert_called_once()
    cur.close.assert_called_once()
    conn.close.assert_called_once()


@pytest.mark.parametrize("case", [dict(CASE, txn=802), dict(CASE, cap=99)])
def test_case_relinked_or_amount_changed(case, db):
    conn, cur = db
    cur.fetchone.side_effect = [ROW, case]
    with pytest.raises(HTTPException, match="transaction changed"):
        svc.decide(CHECKER, 1, "approve", 1, "test")
    assert all("INSERT" not in c.args[0] for c in cur.execute.call_args_list)
    conn.rollback.assert_called_once()


def test_target_query_and_resource_lock_order(db):
    conn, cur = db
    cur.fetchone.side_effect = [dict(ROW, action="RECOVER", target_id=9), CASE, None]
    with pytest.raises(HTTPException, match="matching active"):
        svc.decide(CHECKER, 1, "approve", 1, "test")
    calls = cur.execute.call_args_list
    assert "FOR UPDATE" in calls[0].args[0]
    assert "FOR SHARE" in calls[1].args[0]
    assert calls[2].args == ("CALL sp_lock_response_sender(%s)", (900001,))
    sql, args = calls[3].args
    assert args == (9, 71, 900001, 801)
    assert all(term in sql for term in ("o.transaction_id=", "o.investigation_id=",
                                         "o.account_number=", "p.closed_by IS NULL"))
    conn.rollback.assert_called_once()


def test_decision_before_creation_is_rejected(db):
    db[1].fetchone.side_effect = [ROW, {"ts": datetime(2025, 1, 1)}]
    with pytest.raises(HTTPException, match="clock"):
        svc.decide(MAKER, 1, "cancel", 1, "test")
    db[0].rollback.assert_called_once()


def test_settlement_filters_use_closing_request(client, db):
    _, cur = db
    cur.fetchone.return_value = {"n": 0}
    cur.fetchall.return_value = []
    res = client.get(BASE + "/recoveries?action=RECOVER&request_id=5")
    assert res.status_code == 200
    sql, args = cur.execute.call_args.args
    assert "r.settlement_action=%s" in sql and "r.closed_by=%s" in sql
    assert "RECOVER" in args and 5 in args


def test_equal_timestamps_and_utc_cutoff(client, db):
    _, cur = db
    stamp = datetime(2026, 1, 2)
    events = [
        dict(ROW, audit_id=i, occurred_at=stamp, new_state=state)
        for i, state in enumerate(("PENDING", "APPROVED", "ACTIVE", "EXECUTED"), 1)
    ]
    events.append(dict(ROW, occurred_at=datetime(2026, 1, 3), audit_id=5,
                       target_id=1, request_id=2, new_state="RELEASED"))

    def filtered():
        sql, args = cur.execute.call_args.args
        assert "l.occurred_at<=%s" in sql and "ORDER BY l.occurred_at,l.audit_id" in sql
        return [event for event in events if event["occurred_at"] <= args[1]]

    cur.fetchall.side_effect = filtered
    url = BASE + "/cases/71/state"
    before = client.get(url, params={"as_of": "2026-01-01T23:59:59.999999Z"})
    assert before.json() == {"positions": [], "requests": {}}
    exact = client.get(url, params={"as_of": "2026-01-02T05:30:00+05:30"})
    assert exact.json()["requests"] == {"1": "EXECUTED"}
    assert exact.json()["positions"][0]["status"] == "ACTIVE"
    later = client.get(url, params={"as_of": "2026-01-03T00:00:00Z"})
    assert later.json()["positions"][0]["status"] == "RELEASED"


def test_incomplete_history_is_not_silently_replayed(db):
    with pytest.raises(HTTPException, match="Incomplete"):
        svc.reconstruct([dict(ROW, request_id=5, target_id=4, new_state="RECOVERED")])


@pytest.mark.parametrize("path", ["/summary", "/requests", "/requests/1", "/holds", "/restrictions",
                                  "/recoveries", "/audit", "/cases/1/timeline", "/cases/1/state"])
def test_every_read_requires_session(path, db):
    assert TestClient(app).get(BASE + path).status_code == 401
    db[0].start_transaction.assert_not_called()


@pytest.mark.parametrize("op", ["approve", "reject", "cancel"])
def test_every_decision_requires_csrf(op, client, db):
    res = client.post(BASE + "/requests/1/" + op, json={"reason": "test", "version": 1})
    assert res.status_code == 403
    db[0].start_transaction.assert_not_called()


@pytest.mark.parametrize("path", ["summary", "requests", "requests/1", "cases/71/timeline",
                                   "cases/71/state?as_of=2026-01-01T00:00:00Z", "audit"])
@pytest.mark.parametrize("role", ["CUSTOMER", "Analyst", "Investigator", "SUPER_ADMIN"])
def test_no_staff_read_scope(client, db, path, role):
    app.dependency_overrides[get_current_session] = lambda: {"user": dict(MAKER, role=role)}
    assert client.get(f"{BASE}/{path}").status_code == 403
    db[0].cursor.assert_not_called()


@pytest.mark.parametrize("op", ["approve", "reject"])
def test_promoted_maker_cannot_check_own_request(client, db, op):
    app.dependency_overrides[get_current_session] = lambda: {
        "user": dict(CHECKER, user_id=ROW["maker_id"]), "csrf_token": HEADERS["X-CSRF-Token"]}
    db[1].fetchone.return_value = ROW
    result = client.post(f"{BASE}/requests/1/{op}", headers=HEADERS,
                         json={"version": 1, "reason": "review"})
    assert result.status_code == 403
    db[0].rollback.assert_called_once()


def test_invalid_csrf_and_spoofed_actor(client, db):
    assert client.post(BASE+"/requests", headers={"X-CSRF-Token": "invalid"}, json=PROPOSAL).status_code == 403
    assert client.post(BASE+"/requests", headers=HEADERS, json=dict(PROPOSAL, maker_id=22)).status_code == 422
    db[0].cursor.assert_not_called()


def test_005_static_guards():
    from pathlib import Path
    sql = (Path(__file__).parents[1] / "database/migrations/005_fraud_response.sql").read_text(encoding="utf8")
    guard = sql.split("CREATE TRIGGER response_transition_guard")[1].split("END$$")[0]
    for column in ROW.keys() - {"status", "version"}:
        if column in ("reason", "idem"):
            assert f"CAST(OLD.{column} AS BINARY) <=> CAST(NEW.{column} AS BINARY)" in guard
        else:
            assert f"OLD.{column} <=> NEW.{column})" in guard
    assert "u.role='BANK_MANAGER'" in sql and "role='FRAUD_ANALYST'" in sql
    assert "r.maker_id<>NEW.checker_id" in sql
    assert sql.count("status='APPROVED'") == 3
    assert "banking_fraud_detection" not in sql
    assert "COMMIT;" not in sql.upper() and "ROLLBACK;" not in sql.upper()


@pytest.mark.parametrize("role", ["CUSTOMER", "Analyst", "Investigator", "SUPER_ADMIN"])
def test_revoke_write_access(client, db, role):
    app.dependency_overrides[get_current_session] = lambda: {
        "user": dict(MAKER, role=role), "csrf_token": HEADERS["X-CSRF-Token"]}
    assert client.post(BASE+"/requests", headers=HEADERS, json=PROPOSAL).status_code == 403
    for op in ["approve", "reject", "cancel"]:
        assert client.post(f"{BASE}/requests/1/{op}", headers=HEADERS,
                           json={"version": 1, "reason": "test"}).status_code == 403
    db[0].cursor.assert_not_called()


def test_manager_cannot_mutate_legacy_alerts(client, db):
    app.dependency_overrides[get_current_session] = lambda: {
        "user": CHECKER, "csrf_token": HEADERS["X-CSRF-Token"]}
    assert client.post("/api/v1/alerts/generate", headers=HEADERS).status_code == 403
    db[0].cursor.assert_not_called()
