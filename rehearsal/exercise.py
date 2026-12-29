"""Destructive disposable trials only. Outside pytest discovery. Restore snapshot after one run."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from decimal import Decimal
from hashlib import sha256
import os
from pathlib import Path
import runpy
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from mysql.connector import Error

from rehearsal.guard import connect, require, rows, secret


def race(*calls):
    barrier = Barrier(len(calls), timeout=15)

    def worker(call):
        barrier.wait()
        try:
            return call()
        except HTTPException as err:
            require(err.status_code == 409, "Unexpected race error")
            return None

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(worker, calls))


def refused(call, status):
    try:
        call()
    except HTTPException as exc:
        require(exc.status_code == status, "Unexpected service result")
        return
    raise RuntimeError("Expected refusal")


def blocked(c, sql, codes, args=()):
    try:
        with c.cursor() as cur:
            cur.execute(sql, args)
    except Error as exc:
        require(exc.errno in codes, "Unexpected rejection")
        return
    raise RuntimeError("Expected database rejection")


def legacy(c):
    digest = sha256()
    for table,key in [("Account","AccountNumber"), ("Transaction","TransactionID"),
                      ("Investigation","InvestigationID"), ("Fraud_Alert","AlertID")]:
        with c.cursor() as cur:
            cur.execute(f"SELECT * FROM `{table}` ORDER BY {key}")
            for row in cur:
                digest.update(repr(row).encode())
    return digest.digest()


def lock_trials(factory, ids):
    sql = "SELECT request_id FROM Containment_Request WHERE request_id=%s FOR UPDATE"
    with closing(factory()) as first, closing(factory()) as second:
        # Explicitly lock pending rows, always releasing both sessions without data changes.
        rows(first, sql, (ids[0],))
        rows(second, sql, (ids[1],))
        with second.cursor() as cur:
            cur.execute("SET SESSION innodb_lock_wait_timeout=1")
        blocked(second, sql, {1205}, (ids[0],))
        first.rollback()
        second.rollback()

    barrier = Barrier(2, timeout=10)

    def worker(i):
        with closing(factory()) as c:
            with c.cursor() as cur:
                cur.execute("SET SESSION innodb_lock_wait_timeout=5")
            rows(c, sql, (ids[i],))
            barrier.wait()
            try:
                rows(c, sql, (ids[1-i],))
                return 0
            except Error as exc:
                return exc.errno
            finally:
                c.rollback()
    with ThreadPoolExecutor(2) as pool:
        require(sorted(pool.map(worker,[0,1]))==[0,1213], "Expected one deadlock victim")


def main():
    require(__debug__, "Optimized Python would disable the upstream test assertions")
    runtime, probe = secret("tests"), secret("probe")
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    from backend import containment_service as svc
    from backend.auth_service import account_enabled

    def factory():
        return connect("tests",runtime)

    def inspector():
        return connect("probe",probe)

    def query(sql, *args):
        with closing(factory()) as c:
            return rows(c,sql,args)

    def state(rid):
        return query("""SELECT status,version,
            (SELECT COUNT(*) FROM Action_Approval WHERE request_id=r.request_id),
            (SELECT COUNT(*) FROM Response_Position WHERE open_id=r.request_id OR closed_by=r.request_id),
            (SELECT COUNT(*) FROM Fraud_Audit_Log WHERE request_id=r.request_id)
            FROM Containment_Request r WHERE request_id=%s""",rid)[0]

    with closing(factory()) as verified:
        before = legacy(verified)
    with closing(inspector()) as c:
        tables = {"Containment_Request","Action_Approval","Response_Position","Fraud_Audit_Log"}
        for t in tables:
            require(rows(c,f"SELECT COUNT(*) FROM {t}")==[(0,)],"Restore clean fixture point")
        # TRIGGER and routine visibility checks belong to the owner, never the probe.
        for table, pk in [('Containment_Request','request_id'),('Action_Approval','request_id'),
                          ('Response_Position','open_id'),('Fraud_Audit_Log','audit_id')]:
            require(rows(c,"SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=%s AND column_key='PRI'",(table,))==[(pk,)],"PK")
        require(rows(c,"""SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
            AND table_name='Response_Position' AND index_name IN ('uq_active_account','uq_active_transaction')
            AND non_unique=0""")==[(2,)],"Active keys")
        require(rows(c,"""SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
            AND table_name='Response_Position' AND generation_expression<>''""")==[(2,)],"Generated slots")

    users = query("""SELECT user_id,role,is_active,status,locked_until FROM users
                     WHERE username IN ('response_checker_a','response_checker_b','response_maker')
                     ORDER BY username""")
    staff = [dict(zip(("user_id","role","is_active","status","locked_until"),u)) for u in users]
    require(all(map(account_enabled,staff)) and [a["role"] for a in staff]==
            ["BANK_MANAGER","BANK_MANAGER","FRAUD_ANALYST"], "Fixture roles")
    a,b,maker = staff
    cases = query("""SELECT i.InvestigationID,t.SenderAccountNumber,t.Amount,i.Outcome FROM Investigation i
          JOIN Fraud_Alert f ON f.AlertID=i.AlertID JOIN `Transaction` t ON t.TransactionID=f.TransactionID
          WHERE f.AlertReason='Synthetic response rehearsal' ORDER BY i.InvestigationID""")
    require([r[2] for r in cases]==[1000,800,300,600] and cases[0][1]==cases[1][1]==cases[2][1]!=cases[3][1]
            and cases[2][3]=="FALSE_POSITIVE", "Fixture cases")

    def proposal(i=0, action="HOLD", amount=100, target=None):
        return dict(investigation_id=cases[i][0],account_number=cases[i][1],action=action,
                    amount=Decimal(amount) if amount is not None else None,target_id=target,
                    reason="Isolated rehearsal",idem=str(uuid4()))

    def submit(*args):
        return svc.submit(maker,proposal(*args))

    def decision(rid, who=a, op="approve"):
        return svc.decide(who,rid,op,1,"Rehearsal decision")

    def one_winner(*calls):
        values=[v for v in race(*calls) if v is not None]
        require(len(values)==1,"Expected exactly one winner")
        return values[0]

    # Invoke the actual teammate test with its original connector replaced, never its default target.
    audit_test = runpy.run_path(str(Path(__file__).resolve().parents[1] /
        "tests/test_stage_a_migration_and_password.py"))["test_disposable_33070_migration_objects_and_audit_triggers"]
    with closing(inspector()) as probe_conn:
        with patch.dict(audit_test.__globals__, {"_connect_disposable_33070": lambda: probe_conn}):
            audit_test()

    with patch.object(svc,"get_connection",factory):
        refused(lambda: svc.submit(dict(maker,role="CUSTOMER"),proposal()),403)
        refused(lambda: submit(2),409)
        data = proposal()
        ids = race(lambda: svc.submit(maker,data),lambda: svc.submit(maker,data))
        rid = svc.submit(maker,data)
        require(rid in ids and all(x in (None,rid) for x in ids) and state(rid)==("PENDING",1,0,0,1),"Idempotency")
        refused(lambda: decision(rid,dict(maker,role="BANK_MANAGER")),403)
        with closing(inspector()) as c:
            for change in ["is_active=0","status='PENDING_APPROVAL'","role='BANK_MANAGER'"]:
                with c.cursor() as cur:
                    cur.execute("UPDATE users SET "+change+" WHERE user_id=%s",(maker["user_id"],))
                if change.startswith("role"):
                    blocked(c,"INSERT INTO Action_Approval VALUES (%s,%s,'APPROVED','self',UTC_TIMESTAMP(6))",
                            {1644},(rid,maker["user_id"]))
                else:
                    blocked(c,"UPDATE Containment_Request SET status='CANCELLED',version=2 WHERE request_id=%s",
                            {1644},(rid,))
                c.rollback()
            blocked(c,"UPDATE Containment_Request SET reason='edit',status='CANCELLED',version=2 WHERE request_id=%s",{1644},(rid,))
            c.rollback()

        with closing(factory()) as c:
            for sql in ["DELETE FROM Fraud_Audit_Log WHERE request_id=%s",
                        "UPDATE Fraud_Audit_Log SET reason='edit' WHERE request_id=%s",
                        "UPDATE Containment_Request SET reason='edit' WHERE request_id=%s",
                        "DELETE FROM Response_Position WHERE open_id=%s"]:
                blocked(c,sql,{1142,1143},(rid,))
            blocked(c,"""INSERT INTO Fraud_Audit_Log(request_id,actor_id,event,new_state,reason,occurred_at)
                VALUES (0,%s,'FK_TEST','TEST','FK test',UTC_TIMESTAMP(6))""",{1452},(maker["user_id"],))
            blocked(c,"""INSERT INTO Containment_Request(investigation_id,transaction_id,original_amount,
                account_number,maker_id,action,amount,reason,created_at,idem)
                SELECT investigation_id,transaction_id,original_amount,account_number,maker_id,'HOLD',-1,
                reason,created_at,UUID() FROM Containment_Request WHERE request_id=%s""",{3819},(rid,))
            c.rollback()

        original=svc.audit
        for point in ["APPROVED","HOLD_ACTIVE","EXECUTED","duplicate"]:
            reached=[]
            def fail(cur,req,actor,event,*args):
                if point==event:
                    reached.append(event)
                    raise RuntimeError("Injected rollback")
                original(cur,req,actor,event,*args)
                if point=="duplicate" and event=="HOLD_ACTIVE":
                    reached.append(event)
                    original(cur,req,actor,event,*args)
            with patch.object(svc,"audit",fail):
                refused(lambda: decision(rid),409 if point=="duplicate" else 503)
            require(reached and state(rid)==("PENDING",1,0,0,1),"Partial write after failure")

        with closing(inspector()) as c:
            blocked(c,"UPDATE Fraud_Audit_Log SET reason='edit' WHERE request_id=%s",{1644},(rid,))
            blocked(c,"DELETE FROM Fraud_Audit_Log WHERE request_id=%s",{1644},(rid,))
            c.rollback()
        other=submit(1)
        lock_trials(factory,[rid,other])
        with closing(factory()) as observer:
            observer.start_transaction(isolation_level="REPEATABLE READ",readonly=True)
            sql="SELECT status FROM Containment_Request WHERE request_id=%s"
            require(rows(observer,sql,(other,))==[("PENDING",)],"Initial snapshot")
            decision(other,a,"reject")
            require(rows(observer,sql,(other,))==[("PENDING",)] and state(other)==("REJECTED",2,1,0,2),"Snapshot isolation")
            observer.rollback()

        one_winner(lambda: decision(rid),lambda: decision(rid,b))
        require(state(rid)==("EXECUTED",2,1,1,4),"Atomic approval")
        events=query("SELECT event,actor_id,occurred_at FROM Fraud_Audit_Log WHERE request_id=%s ORDER BY occurred_at,audit_id",rid)
        checker=query("SELECT checker_id FROM Action_Approval WHERE request_id=%s",rid)[0][0]
        require([e[:2] for e in events]==[("SUBMITTED",maker["user_id"]),("APPROVED",checker),
                ("HOLD_ACTIVE",checker),("EXECUTED",checker)],"Event attribution")
        require(events[1][2]==events[2][2]==events[3][2],"Timestamp tie")
        require(svc.history(cases[0][0],events[-1][2])["requests"][rid]=="EXECUTED","Replay")
        require(query("SELECT outstanding FROM Response_Resources WHERE open_id=%s",rid)==[(100,)],"View")
        recover=submit(0,"RECOVER",100,rid)
        release=submit(0,"RELEASE",None,rid)
        winner=one_winner(lambda: decision(recover),lambda: decision(release,b))
        require(query("SELECT closed_by FROM Response_Position WHERE open_id=%s",rid)==[(winner,)],"Single settlement")
        for op in ["cancel","reject"]:
            r=submit(1)
            one_winner(lambda: decision(r),lambda: decision(r,maker if op=="cancel" else b,op))
            require(state(r) in [("EXECUTED",2,1,1,4),("REJECTED",2,1,0,2),("CANCELLED",2,0,0,2)],"Decision race")
            if state(r)[0]=="EXECUTED":
                decision(submit(1,"RELEASE",None,r))
        for first,second in [(submit(3),submit(3)),(submit(0,"RESTRICT",None),submit(1,"RESTRICT",None))]:
            one_winner(lambda: decision(first),lambda: decision(second,b))
            require(sorted([state(first)[0],state(second)[0]])==["EXECUTED","PENDING"],"Active slot race")
        hold=submit(1,"HOLD",700)
        decision(hold)
        decision(submit(1,"RECOVER",700,hold))
        refused(lambda: submit(1,"HOLD",101),409)
        decision(submit(1,"HOLD",100))
        require(query("""SELECT COUNT(*) FROM (
            SELECT r.request_id FROM Containment_Request r LEFT JOIN Fraud_Audit_Log l USING(request_id)
            GROUP BY r.request_id,r.status HAVING COUNT(l.audit_id)<>CASE r.status
                WHEN 'EXECUTED' THEN 4 WHEN 'PENDING' THEN 1 ELSE 2 END
            OR SUM(l.event='SUBMITTED' AND l.actor_id=r.maker_id)<>1) AS audit_gaps""")==[(0,)],"Unexpected journal")
        require(query("""SELECT COUNT(*) FROM Fraud_Audit_Log l LEFT JOIN Containment_Request r
            USING(request_id) WHERE r.request_id IS NULL""")==[(0,)],"Orphan event")
        with closing(factory()) as c:
            require(legacy(c)==before,"Legacy rows changed")
        print("Disposable trials passed. Inspect validation results and restore snapshot.")


if __name__=="__main__":
    try:
        main()
    except Exception as err:
        raise SystemExit(f"STOP. Restore clean clone. {type(err).__name__} {getattr(err,'errno','')}") from None
