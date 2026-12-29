"""Simulated response only. This service owns the transaction, including journal writes."""
from contextlib import contextmanager

from fastapi import HTTPException
from mysql.connector import Error

from backend.db_connection import get_connection


@contextmanager
def database(write=False):
    conn = cur = None
    try:
        conn = get_connection()
        conn.start_transaction(isolation_level="READ COMMITTED" if write else "REPEATABLE READ")
        cur = conn.cursor(dictionary=True, buffered=True)
        yield cur
        conn.commit()
    except Exception as exc:
        if conn:
            try:
                conn.rollback()
            except Error:
                pass
        if isinstance(exc, (Error, RuntimeError, OSError)):
            if getattr(exc, "errno", None) in (1062, 1205, 1213, 1644, 3819):
                raise HTTPException(409, "Response conflict. Refresh before retrying.") from None
            raise HTTPException(503, "Response database unavailable. Check migration 005.") from None
        raise
    finally:
        try:
            if cur is not None:
                cur.close()
        finally:
            if conn is not None:
                conn.close()


def one(cur, sql, *args):
    cur.execute(sql, args)
    return cur.fetchone()


def check(ok, message, code=409):
    if not ok:
        raise HTTPException(code, message)


def authorize(user, role):
    check(user["role"] == role, "Role not permitted.", 403)


def call(cur, sql, key):
    cur.execute(sql, (key,))
    while cur.nextset():
        pass


def eligible(cur, r):
    case = one(cur, """
        SELECT i.ResolutionStatus AS resolution,i.Outcome AS outcome,
               t.TransactionID AS txn,t.Amount AS cap,t.SenderAccountNumber AS sender
        FROM Investigation i JOIN Fraud_Alert a ON a.AlertID=i.AlertID
        JOIN `Transaction` t ON t.TransactionID=a.TransactionID
        WHERE i.InvestigationID=%s FOR SHARE""", r["investigation_id"])
    check(case, "Investigation not found.", 404)
    check(r["account_number"] == case["sender"], "Use the case transaction's sender.")
    if "request_id" in r:
        check((r["transaction_id"], r["original_amount"]) == (case["txn"], case["cap"]),
              "Case transaction changed. Review the proposal again.")
    call(cur, "CALL sp_lock_response_sender(%s)", case["sender"])
    action = r["action"]
    if action != "RELEASE":
        check(case["resolution"] == "RESOLVED" and case["outcome"] == "CONFIRMED_FRAUD",
              "A resolved, confirmed fraud case is required.")
    if action == "RESTRICT":
        check(not one(cur, "SELECT open_id FROM Response_Position WHERE active_account=%s FOR SHARE",
                      case["sender"]), "Account already restricted.")
    elif action == "HOLD":
        check(not one(cur, "SELECT open_id FROM Response_Position WHERE active_transaction=%s FOR SHARE",
                      case["txn"]), "Transaction already held.")
        used = one(cur, "SELECT COALESCE(SUM(recovered),0) AS used FROM Response_Resources "
                   "WHERE transaction_id=%s", case["txn"])
        check(0 < r["amount"] <= case["cap"] - used["used"], "Hold exceeds remaining capacity.")
    else:
        target = one(cur, """
            SELECT o.action,o.amount,p.activated_at FROM Response_Position p
            JOIN Containment_Request o ON o.request_id=p.open_id
            WHERE p.open_id=%s AND p.closed_by IS NULL
            AND o.investigation_id=%s AND o.account_number=%s AND o.transaction_id=%s
            AND o.status='EXECUTED' FOR SHARE""",
                     r["target_id"], r["investigation_id"], r["account_number"], case["txn"])
        check(target, "No matching active position.")
        if action == "RECOVER":
            check(target["action"] == "HOLD" and r["amount"] == target["amount"],
                  "Recover only the entire outstanding hold.")
        return case, target["action"], target["activated_at"]
    return case, action, None


def audit(cur, rid, actor, event, before, after, reason, now):
    cur.execute("""INSERT INTO Fraud_Audit_Log
        (request_id,actor_id,event,previous_state,new_state,reason,occurred_at)
        VALUES (%s,%s,%s,%s,%s,%s,%s)""", (rid, actor, event, before, after, reason, now))


def submit(user, data):
    authorize(user, "FRAUD_ANALYST")
    actor = user["user_id"]
    fields = ("investigation_id", "account_number", "action", "amount", "target_id", "reason")
    values = tuple(data[k] for k in fields)
    with database(True) as cur:
        old = one(cur, "SELECT * FROM Containment_Request WHERE maker_id=%s AND idem=%s FOR UPDATE",
                  actor, str(data["idem"]))
        if old:
            check(values == tuple(old[k] for k in fields), "Submission key already used.")
            return old["request_id"]
        case, _, activated = eligible(cur, data)
        now = one(cur, "SELECT UTC_TIMESTAMP(6) AS ts")["ts"]
        check(not activated or now >= activated, "Database clock precedes activation.")
        cur.execute("""INSERT INTO Containment_Request
            (investigation_id,account_number,action,amount,target_id,reason,maker_id,idem,created_at,
             transaction_id,original_amount)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                    (*values, actor, str(data["idem"]), now, case["txn"], case["cap"]))
        rid = cur.lastrowid
        audit(cur, rid, actor, "SUBMITTED", None, "PENDING", data["reason"], now)
        return rid


def decide(user, rid, operation, version, reason):
    authorize(user, "FRAUD_ANALYST" if operation == "cancel" else "BANK_MANAGER")
    actor = user["user_id"]
    with database(True) as cur:
        r = one(cur, "SELECT * FROM Containment_Request WHERE request_id=%s FOR UPDATE", rid)
        check(r, "Request not found.", 404)
        check(r["status"] == "PENDING" and version == r["version"], "Stale request. Refresh.")
        if operation == "cancel":
            check(actor == r["maker_id"], "Only the maker can cancel.", 403)
        else:
            check(actor != r["maker_id"], "Self-decision is forbidden.", 403)
        if operation == "approve":
            _, kind, _ = eligible(cur, r)
        now = one(cur, "SELECT UTC_TIMESTAMP(6) AS ts")["ts"]
        check(now >= r["created_at"], "Database clock precedes submission.")
        decision = {"approve": "APPROVED", "reject": "REJECTED", "cancel": "CANCELLED"}[operation]
        if operation != "cancel":
            cur.execute("""INSERT INTO Action_Approval(request_id,checker_id,decision,reason,decided_at)
                           VALUES (%s,%s,%s,%s,%s)""", (rid, actor, decision, reason, now))
        audit(cur, rid, actor, decision, "PENDING", decision, reason, now)
        final = decision
        if operation == "approve":
            call(cur, "CALL sp_apply_response(%s)", rid)
            closing = r["target_id"] is not None
            state = {"RECOVER": "RECOVERED", "RELEASE": "RELEASED"}.get(r["action"], "ACTIVE")
            audit(cur, rid, actor, kind + "_" + state, "ACTIVE" if closing else None, state, reason, now)
            final = "EXECUTED"
            audit(cur, rid, actor, final, decision, final, reason, now)
        cur.execute("""UPDATE Containment_Request SET status=%s,version=version+1
                    WHERE request_id=%s AND version=%s AND status='PENDING'""", (final, rid, version))
        check(cur.rowcount == 1, "Concurrent decision. Refresh.")
        return rid


REQUESTS = """SELECT r.request_id,r.investigation_id,r.account_number,r.action,r.amount,
 r.target_id,r.maker_id,r.reason,r.status,r.version,r.created_at,r.transaction_id,r.original_amount,
 u.username AS maker,d.decision,d.checker_id,d.reason AS decision_reason,d.decided_at,v.username AS checker
 FROM Containment_Request r JOIN users u ON u.user_id=r.maker_id
 LEFT JOIN Action_Approval d ON d.request_id=r.request_id LEFT JOIN users v ON v.user_id=d.checker_id"""
EVENTS = """SELECT l.*,u.username AS actor,r.investigation_id,r.transaction_id,r.account_number,r.action,r.target_id,r.amount
 FROM Fraud_Audit_Log l JOIN Containment_Request r ON r.request_id=l.request_id
 JOIN users u ON u.user_id=l.actor_id"""
SOURCES = {
    "requests": (REQUESTS, "r.request_id", "1=1"),
    "audit": (EVENTS, "l.occurred_at DESC,l.audit_id", "1=1"),
    "holds": ("SELECT r.* FROM Response_Resources r", "r.open_id", "r.action='HOLD'"),
    "restrictions": ("SELECT r.* FROM Response_Resources r", "r.open_id", "r.action='RESTRICT'"),
    "recoveries": ("SELECT r.* FROM Response_Resources r", "r.closed_by", "r.closed_by IS NOT NULL"),
}


def page(collection, filters, limit, offset):
    sql, order, initial = SOURCES[collection]
    clauses, args = [initial], []
    allowed = {"investigation_id": "r.investigation_id=", "account_number": "r.account_number=",
               "action": "r.action="}
    if collection == "audit":
        allowed.update(request_id="l.request_id=", actor_id="l.actor_id=", event="l.event=",
                       since="l.occurred_at>=", until="l.occurred_at<=")
    else:
        allowed.update(status="r.status=", request_id="r.request_id=" if collection == "requests" else "r.open_id=")
        if collection == "recoveries":
            allowed.update(action="r.settlement_action=", request_id="r.closed_by=")
    for key, value in filters.items():
        if value is not None:
            check(key in allowed, "Invalid filter.", 422)
            clauses.append(allowed[key] + "%s")
            args.append(value)
    sql += " WHERE " + " AND ".join(clauses)
    with database() as cur:
        total = one(cur, "SELECT COUNT(*) AS n FROM (" + sql + ") AS matches_page", *args)["n"]
        cur.execute(sql + " ORDER BY " + order + " DESC LIMIT %s OFFSET %s", (*args, limit, offset))
        return {"items": cur.fetchall(), "total": total}


def summary():
    with database() as cur:
        counts = one(cur, """SELECT COUNT(IF(status='PENDING',1,NULL)) AS pending,
            COUNT(IF(status='EXECUTED',1,NULL)) AS approved,
            COUNT(IF(status='REJECTED',1,NULL)) AS rejected FROM Containment_Request""")
        counts.update(one(cur, """SELECT COUNT(active_account) AS restrictions,
            COUNT(active_transaction) AS holds FROM Response_Position"""))
        counts.update(one(cur, """SELECT COALESCE(SUM(outstanding),0) AS outstanding,
            COALESCE(SUM(recovered),0) AS recovered FROM Response_Resources"""))
        return counts


def reconstruct(rows):
    requests, positions = {}, {}
    for e in rows:
        rid = e["request_id"]
        if e["new_state"] in ("ACTIVE", "RELEASED", "RECOVERED"):
            key = e["target_id"] or rid
            if key == rid:
                positions[key] = {"open_id": key, "account_number": e["account_number"],
                                  "amount": e["amount"], "action": e["action"]}
            if key not in positions:
                raise HTTPException(503, "Incomplete response history.")
            positions[key]["status"] = e["new_state"]
        else:
            requests[rid] = e["new_state"]
    return {"requests": requests, "positions": list(positions.values())}


def history(case, at):
    with database() as cur:
        cur.execute(EVENTS + """ WHERE r.investigation_id=%s AND l.occurred_at<=%s
                    ORDER BY l.occurred_at,l.audit_id""", (case, at))
        return reconstruct(cur.fetchall())
