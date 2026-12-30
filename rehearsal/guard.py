"""Clone guard for Mac and tunnelled Windows trials. Never import application database settings."""
import os
import re
import sys
import warnings
from getpass import GetPassWarning, getpass
from uuid import UUID

import json
from pathlib import Path

import mysql.connector

from rehearsal import tunnel

TARGET = "banking_fraud_response_test"
PORT = 33070
ACCOUNTS = {"003": "fr_objects", "004": "fr_objects", "005": "fr_objects",
            "fixtures": "fr_fixture", "tests": "fr_test_runtime", "probe": "fr_probe",
            "fixture_check": "fr_test_runtime", "api": "fr_test_runtime", "verify": "fr_test_runtime"}


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def secret(phase):
    require(sys.stdin.isatty(), "Interactive terminal required")
    check_scope(phase)
    uuid = os.environ["FR_CLONE_UUID"]
    require(input(f"Type APPROVE-{phase}- followed by the approved clone UUID: ") ==
            f"APPROVE-{phase}-{uuid}", "Approval missing")
    warnings.simplefilter("error", GetPassWarning)
    password = getpass(ACCOUNTS[phase] + " password: ")
    require(bool(password), "Empty credential")
    return password


def rows(c, sql, params=()):
    with c.cursor(buffered=True) as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def connect(phase, password):
    check_scope(phase)
    require(bool(password), "Empty credential")
    user = ACCOUNTS[phase]
    c = mysql.connector.connect(host="127.0.0.1", port=PORT, user=user, password=password,
                                database=TARGET, use_pure=True, allow_local_infile=False,
                                connection_timeout=5, autocommit=False)
    try:
        require(rows(c, "SELECT DATABASE()") == [(TARGET,)], "Wrong database")
        info = rows(c, """SELECT @@port,@@server_uuid,@@datadir,CURRENT_USER(),CURRENT_ROLE(),
                       @@foreign_key_checks,@@unique_checks,@@partial_revokes,@@default_storage_engine,
                       @@sql_mode,@@log_bin,@@log_bin_trust_function_creators,VERSION()""")[0]
        require(info[:5] == (PORT, os.environ["FR_CLONE_UUID"], os.environ["FR_CLONE_DIR"],
                             user+"@127.0.0.1", "NONE"), "Unapproved server or principal")
        require(info[5:9] == (1, 1, 0, "InnoDB") and "STRICT_TRANS_TABLES" in info[9]
                and info[10:] == (1, 0, "26.10.0"), "Server settings changed. Stop for review")
        grants = [line for (line,) in rows(c, "SHOW GRANTS FOR CURRENT_USER")]
        if user != "fr_objects":
            verify_restricted(user, grants)
        if user == "fr_test_runtime":
            post005(c)
        for grant in grants:
            if grant.startswith("GRANT USAGE ON *.* TO "):
                continue
            scope = grant.partition(" ON ")[2].partition(" TO ")[0].replace(chr(96), "")
            scope = scope.removeprefix("PROCEDURE ")
            require("GRANT OPTION" not in grant and
                    (scope == TARGET.replace("_", r"\_") + ".*" or
                     re.fullmatch(re.escape(TARGET) + r"\.[A-Za-z0-9_]+", scope)),
                    "Unexpected privilege scope")
        require(rows(c,"SELECT @@global.read_only,@@global.super_read_only")==[(0,0)],
                "Unexpected server state. Stop for owner review")
        c.rollback()
        return c
    except BaseException:
        c.close()
        raise


def check_scope(phase):
    require(phase in ACCOUNTS, "Unsupported operation")
    if phase in {"003", "004", "005"}:
        require(sys.platform == "darwin", "DDL requires local Mac execution")
        if phase == "005":
            require(bool(re.fullmatch("[0-9a-f]{64}", os.getenv("FR_VERIFIED_POST004_SHA256", "")))
                    and int(os.environ["FR_VERIFIED_POST004_SHA256"], 16) != 0,
                    "Verified post-004 recovery point required")
    else:
        require(sys.platform == "darwin" or (sys.platform == "win32" and tunnel.active()),
                "Use the guarded Windows launcher or local Mac")
    expected = {"probe": "tests", "fixture_check": "fixtures"}.get(phase, phase)
    require(os.getenv("FR_SCOPE") == expected, "Scope not approved")
    require(os.getenv("FR_DATABASE") == TARGET and os.getenv("FR_PORT") == str(PORT),
            "Unexpected database or port")
    uuid = UUID(os.environ["FR_CLONE_UUID"])
    require(str(uuid) == os.environ["FR_CLONE_UUID"] and uuid.int, "Invalid clone identifier")
    directory = os.environ["FR_CLONE_DIR"]
    require(directory.startswith("/") and len(directory) > 4, "Exact clone directory required")


def capabilities(grants):
    result = set()
    for raw in grants:
        statement = raw.replace(chr(96), "")
        require("GRANT OPTION" not in statement and statement.startswith("GRANT "), "Delegated rights")
        if statement.startswith("GRANT USAGE ON *.* TO "):
            continue
        rights, sep, rest = statement[6:].partition(" ON ")
        scope = rest.partition(" TO ")[0].removeprefix("PROCEDURE ")
        require(sep and re.fullmatch(re.escape(TARGET) + r"\.[A-Za-z0-9_]+", scope),
                "Non-object grant")
        for item in re.split(r",\s*(?![^()]*\))", rights):
            match = re.fullmatch(r"(SELECT|INSERT|UPDATE|DELETE|EXECUTE)(?:\s*\(([\w, ]+)\))?", item)
            require(match, "Unsupported grant")
            verb, names = match.groups()
            for column in (names or "*").split(","):
                result.add((scope.lower(), verb, column.strip().lower()))
    return result


def verify_restricted(user, grants):
    approved = json.loads(Path(__file__).with_name("restricted.json").read_text(encoding="utf8"))
    require(capabilities(grants) == capabilities(approved[user]), "Unexpected account rights")


def response_view_matches(c, name):
    # MySQL on macOS can report a lowercase view even with mixed-case table names.
    return name == "Response_Resources" or (
        name == "response_resources" and rows(c, "SELECT @@lower_case_table_names") == [(2,)]
    )


def post005(c):
    objects = rows(c, """SELECT table_name,table_type FROM information_schema.tables
        WHERE table_schema=DATABASE() AND table_name IN
        ('Containment_Request','Action_Approval','Response_Position','Fraud_Audit_Log','Response_Resources')""")
    tables = {name for name, kind in objects if kind == "BASE TABLE"}
    views = [name for name, kind in objects if kind == "VIEW"]
    require(len(objects) == 5 and tables == {"Containment_Request", "Action_Approval",
                                            "Response_Position", "Fraud_Audit_Log"}
            and len(views) == 1 and response_view_matches(c, views[0]), "Missing 005 objects")
    cols = dict(rows(c,"""SELECT column_name,column_type FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='users'"""))
    require(cols.get("role") == "enum('CUSTOMER','BANK_MANAGER','FRAUD_ANALYST')" and
            {"status","locked_until","is_active"} <= cols.keys(), "Missing staff contract")
    require(rows(c,"""SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()
        AND routine_type='PROCEDURE' AND security_type='DEFINER'
        AND routine_name IN ('sp_apply_response','sp_lock_response_sender')""")==[(2,)],
        "Missing definer procedures")
    require(rows(c,"""SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='Response_Position' AND non_unique=0
        AND index_name IN ('uq_active_account','uq_active_transaction')""")==[(2,)], "Missing active keys")
    require(rows(c,"""SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
        AND table_name='Transaction' AND column_name='ModelVersion' AND column_type='varchar(64)'""")
        == [(1,)], "Missing 002")
