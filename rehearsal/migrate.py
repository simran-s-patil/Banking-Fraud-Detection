"""One authorized stage per invocation. No file, host or statement override."""
import argparse
from rehearsal.guard import connect, require, rows, secret
from rehearsal.sql_review import FILES, statements

BASE = dict(Account=800, AccountType=2, Customer=500, Merchant=60, Transaction=20000,
            TransactionType=2, Fraud_Alert=25, Investigation=1, users=1, auth_sessions=0)
EXTRA = {"audit_logs": 0, "password_reset_tokens": 0}
RBAC = {"users_legacy_role_backup_004": 1, "migration_004_owned_objects": 7, "audit_chain_head": 1}
RESPONSE = {"Containment_Request", "Action_Approval", "Response_Position", "Fraud_Audit_Log"}


def baseline(c, stage):
    expected = dict(BASE)
    if stage >= 4:
        expected.update(EXTRA)
    if stage >= 5:
        expected.update(RBAC)
    if stage == 6:
        expected.update(dict.fromkeys(RESPONSE, 0))
    tables = rows(c, """SELECT table_name,engine FROM information_schema.tables
                      WHERE table_schema=DATABASE() AND table_type='BASE TABLE'""")
    require(dict(tables) == dict.fromkeys(expected, "InnoDB"), "Unexpected schema inventory")
    for table, count in expected.items():
        require(rows(c, f"SELECT COUNT(*) FROM `{table}`") == [(count,)], "Unexpected row count")
    cols = {(t,k): (ty,n) for t,k,ty,n in rows(c, """SELECT table_name,column_name,column_type,is_nullable
        FROM information_schema.columns WHERE table_schema=DATABASE()""")}
    for table, key, kind in [
        ("users","user_id","int unsigned"), ("users","is_active","tinyint(1)"),
        ("auth_sessions","user_id","int unsigned"), ("Customer","CustomerID","int unsigned"),
        ("Account","AccountNumber","bigint unsigned"), ("Transaction","TransactionID","bigint unsigned"),
        ("Transaction","SenderAccountNumber","bigint unsigned"), ("Transaction","Amount","decimal(15,2)"),
        ("Fraud_Alert","TransactionID","bigint unsigned"), ("Investigation","AlertID","int unsigned"),
        ("Investigation","InvestigationID","int unsigned"), ("Fraud_Alert","AlertID","int unsigned")]:
        require(cols.get((table,key)) == (kind,"NO"), "Key type mismatch")
    require(cols.get(("Transaction","ModelVersion")) == ("varchar(64)","YES"), "Missing 002")
    require(sum(t=="auth_sessions" for t,k in cols)==6 and
            cols.get(("auth_sessions","session_id"))==("char(64)","NO"), "Missing 001")
    require(rows(c, """SELECT COUNT(*) FROM information_schema.key_column_usage
        WHERE table_schema=DATABASE() AND referenced_table_schema<>DATABASE()""")==[(0,)],
            "Cross-schema foreign key")
    require(rows(c,"""SELECT COUNT(*) FROM information_schema.table_constraints
        WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY'""")==
        [({3:9,4:13,5:14,6:27}[stage],)],"Foreign key count")
    require(sum(t=="users" for t,k in cols) == (7 if stage==3 else 18 if stage==4 else 20),
            "Unexpected users schema")
    enum = ("enum('Analyst','Investigator')" if stage==3 else
            "enum('Analyst','Investigator','SUPER_ADMIN','FRAUD_ANALYST','SECURITY_ANALYST','AUDITOR')"
            if stage==4 else "enum('CUSTOMER','BANK_MANAGER','FRAUD_ANALYST')")
    require(cols["users","role"] == (enum,"NO"), "Unexpected role contract")
    require(rows(c,"SELECT role,is_active FROM users") ==
            [("Analyst" if stage<5 else "FRAUD_ANALYST",0)], "User baseline changed")
    triggers = {"trg_txn_category_bi","trg_txn_category_bu"}
    if stage >= 4:
        triggers.update(["trg_audit_logs_no_update","trg_audit_logs_no_delete"])
        require(rows(c,"SELECT status,requested_role,locked_until FROM users")==[("APPROVED",None,None)],
                "Unexpected account backfill")
    if stage >= 5:
        require(rows(c,"SELECT chain_id,last_log_id,last_hash=REPEAT('0',64) FROM audit_chain_head")
                == [(1,0,1)], "Unexpected audit chain state")
        require(rows(c,"SELECT legacy_role FROM users_legacy_role_backup_004")==[("Analyst",)],
                "Missing legacy backup")
    if stage==6:
        triggers.update("response_"+name for name in
                        ["submission_guard","decision_guard","transition_guard","log_no_update","log_no_delete"])
    require({r[0] for r in rows(c,"SELECT trigger_name FROM information_schema.triggers WHERE trigger_schema=DATABASE()")}
            == triggers,"Trigger mismatch")
    routines = {"sp_validate_transaction_category"}
    if stage==6:
        routines.update(["sp_lock_response_sender","sp_apply_response"])
    require({r[0] for r in rows(c,"SELECT routine_name FROM information_schema.routines WHERE routine_schema=DATABASE()")}
            == routines,"Routine visibility or collision")
    require(rows(c,"SELECT table_name FROM information_schema.views WHERE table_schema=DATABASE()")
            == ([("Response_Resources",)] if stage==6 else []),"Unexpected views")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("phase", choices=FILES)
    phase=parser.parse_args().phase
    sql=list(statements(phase))
    c=connect(phase,secret(phase))
    try:
        c.start_transaction(readonly=True)
        baseline(c,int(phase))
        c.rollback()
        c.autocommit=True
        with c.cursor(buffered=True) as cur:
            for number,statement in enumerate(sql,1):
                cur.execute(statement)
                while cur.nextset():
                    pass
                print("Completed",phase,number,flush=True)
        baseline(c,int(phase)+1)
        print("Stage verified",phase)
    finally:
        c.close()


if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"STOP. Inspect clone before any retry. {type(exc).__name__} {getattr(exc,'errno','')}") from None
