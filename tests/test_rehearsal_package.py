"""Static artifact checks. No runner, provisioning entry point or MySQL is invoked."""
import ast
from hashlib import sha256
from pathlib import Path
import re

import pytest

from rehearsal.sql_review import FILES, statements

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("stage,prepared,blocks", [("003",13,3),("004",4,1),("005",0,7)])
def test_reviewed_boundaries(stage, prepared, blocks):
    sql = list(statements(stage))
    assert len([q for q in sql if q.startswith("PREPARE ")]) == prepared
    assert len([q for q in sql if q.startswith("EXECUTE ")]) == prepared
    assert len([q for q in sql if q.startswith("DEALLOCATE ")]) == prepared
    routines = [q for q in sql if re.match("CREATE (TRIGGER|PROCEDURE)",q)]
    assert len(routines) == blocks
    assert all(q.endswith("END") and "BEGIN" in q for q in routines)
    assert all(q.startswith(("CREATE ", "ALTER ", "DROP PROCEDURE ", "CALL ", "SET ",
                             "UPDATE users", "INSERT IGNORE ", "PREPARE ", "EXECUTE ",
                             "DEALLOCATE ")) for q in sql)
    for q in sql:
        assert not re.search(r"(?im)^\s*(USE|GRANT|REVOKE|SOURCE|DELIMITER|CONNECT)\b",q)
        assert "banking_fraud_detection" not in q.lower()
    if stage == "005":
        assert len(sql) == 13
    else:
        name, _ = FILES[stage]
        source = (ROOT/"database/migrations"/name).read_text(encoding="utf8")
        copy = (ROOT/"rehearsal"/name).read_text(encoding="utf8")
        assert source.replace("USE banking_fraud_detection;", "") == re.sub(
            r"(?m)^-- Trial copy only\..*$", "", copy)


@pytest.mark.parametrize("manifest", ["rehearsal/SHA256SUMS","database/migrations/005_SHA256SUMS"])
def test_manifest(manifest):
    path = ROOT/manifest
    for line in path.read_text().splitlines():
        digest,name = line.split()
        assert sha256((path.parent/name).read_bytes()).hexdigest() == digest


def test_entrypoints_are_static_and_clone_only():
    for name in ["backend/response_fixtures.py","rehearsal/migrate.py","rehearsal/exercise.py","rehearsal/guard.py"]:
        content = (ROOT/name).read_text(encoding="utf8")
        ast.parse(content)
        assert "banking_fraud_detection" not in content
        assert not re.search(r"\b3306\b",content)
        assert "get_connection()" not in content
    guard = (ROOT/"rehearsal/guard.py").read_text(encoding="utf8")
    assert 'PORT = 33070' in guard and 'host="127.0.0.1"' in guard
    assert "FR_CLONE_UUID" in guard and "FR_CLONE_DIR" in guard
