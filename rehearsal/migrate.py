"""One authorized stage per invocation. No file, host or statement override."""
import argparse
from contextlib import ExitStack, closing, contextmanager
from getpass import getpass
import os
import re

import mysql.connector

from rehearsal.guard import (ACCOUNTS, PORT, TARGET, check_scope, connect, require,
                             response_view_matches, rows, secret)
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
    views = rows(c, "SELECT table_name FROM information_schema.views WHERE table_schema=DATABASE()")
    if stage == 6:
        require(len(views) == 1 and response_view_matches(c, views[0][0]), "Unexpected views")
    else:
        require(not views, "Unexpected views")


TRIGGERS = {
    "003": ["trg_audit_logs_no_update", "trg_audit_logs_no_delete"],
    "005": ["response_submission_guard", "response_decision_guard",
            "response_transition_guard", "response_log_no_update", "response_log_no_delete"],
}


def trigger_range(phase, sql):
    require(phase in TRIGGERS, "Temporary trust only applies to 003 and 005")
    header = re.compile(r"CREATE TRIGGER (?:IF NOT EXISTS )?(\w+)\b")
    found = [(i, match.group(1)) for i, q in enumerate(sql) if (match := header.match(q))]
    require([name for _, name in found] == TRIGGERS[phase], "Unexpected triggers")
    block = range(found[0][0], found[-1][0] + 1)
    require(len(block) == len(found), "Non-trigger in trust window")
    return block


def owner_connection(phase):
    require(phase in TRIGGERS, "Invalid owner scope")
    check_scope(phase)
    account = os.environ["FR_OWNER_ACCOUNT"]
    require(re.fullmatch(r"[A-Za-z0-9_.-]+@(localhost|127\.0\.0\.1)", account)
            and account.split("@")[0].lower() not in ACCOUNTS.values(),
            "Expected separate local owner")
    require(input("Approve temporary global trust for this trigger block (type TRUST-"
                  + phase + "): ") == "TRUST-" + phase, "Owner approval missing")
    password = getpass("Local owner password: ")
    require(password, "Empty credential")
    return mysql.connector.connect(host="127.0.0.1", port=PORT, database=TARGET,
                                   user=account.split("@")[0], password=password,
                                   use_pure=True, allow_local_infile=False,
                                   connection_timeout=5, autocommit=True)


def verify_pair(owner, installer, trust):
    expected = (TARGET, PORT, os.environ["FR_CLONE_UUID"], os.environ["FR_CLONE_DIR"],
                "26.10.0", 1, 1, trust)
    for conn, account in ((owner, os.environ["FR_OWNER_ACCOUNT"]),
                          (installer, "fr_objects@127.0.0.1")):
        result = rows(conn, """SELECT DATABASE(),@@port,@@server_uuid,@@datadir,VERSION(),
            @@global.log_bin,@@session.sql_log_bin,@@global.log_bin_trust_function_creators,
            CURRENT_USER()""")
        require(result == [expected + (account,)], "Wrong clone, identity or logging state")


class RestorationError(RuntimeError):
    pass


@contextmanager
def trigger_trust(owner, installer):
    verify_pair(owner, installer, 0)
    # The server may have applied SET even if its acknowledgement never arrives.
    try:
        with owner.cursor() as cur:
            cur.execute("SET GLOBAL log_bin_trust_function_creators = 1")
        verify_pair(owner, installer, 1)
        yield
    finally:
        try:
            with owner.cursor() as cur:
                cur.execute("SET GLOBAL log_bin_trust_function_creators = 0")
            verify_pair(owner, installer, 0)
        except BaseException as exc:
            raise RestorationError("Use the independent owner recovery session") from exc
        print("Trust restored and verified (log_bin=1, trust=0)", flush=True)


def execute_stage(c, phase, sql, owner=None):
    block = trigger_range(phase, sql) if owner is not None else range(0)
    if owner is not None:
        verify_pair(owner, c, 0)
    with c.cursor(buffered=True) as cur:
        def execute(statement):
            cur.execute(statement)
            while cur.nextset():
                pass

        for i, statement in enumerate(sql):
            if block and i == block.start:
                with trigger_trust(owner, c):
                    for index in block:
                        execute(sql[index])
                print("Completed triggers", phase, len(block), flush=True)
            elif i not in block:
                execute(statement)
                print("Completed", phase, i + 1, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=FILES)
    parser.add_argument("--temporary-trigger-trust", action="store_true",
                        help="Mac owner authorizes temporary global trust for 003 or 005 triggers")
    args = parser.parse_args()
    phase = args.phase
    if args.temporary_trigger_trust and phase not in TRIGGERS:
        parser.error("Temporary trigger trust is only available for 003 and 005")
    sql = list(statements(phase))
    with ExitStack() as stack:
        c = stack.enter_context(closing(connect(phase, secret(phase))))
        c.start_transaction(readonly=True)
        baseline(c, int(phase))
        c.rollback()
        c.autocommit = True
        owner = (stack.enter_context(closing(owner_connection(phase)))
                 if args.temporary_trigger_trust else None)
        execute_stage(c, phase, sql, owner)
        baseline(c, int(phase) + 1)
        print("Stage verified", phase)


if __name__=="__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as exc:
        raise SystemExit("STOP. Use independent owner session to verify log_bin=1 and restore "
                         "trust=0 immediately. Inspect clone before retry. "
                         f"{type(exc).__name__} {getattr(exc,'errno','')}") from None
