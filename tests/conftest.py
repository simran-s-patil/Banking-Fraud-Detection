"""Deny live MySQL before test collection, including imported connection aliases."""
import mysql.connector
import pytest

_attempts = []


def _blocked(*args, **kwargs):
    _attempts.append(True)
    raise AssertionError("Live MySQL is forbidden in offline tests")


_guard = pytest.MonkeyPatch()
_guard.setenv("PYTHON_DOTENV_DISABLED", "1")
for name in ("BANKING_DB_HOST", "BANKING_DB_PASSWORD", "BANKING_DB_USER"):
    _guard.setenv(name, "")
_guard.setattr(mysql.connector, "connect", _blocked)
_guard.setattr(mysql.connector.pooling, "connect", _blocked)
_guard.setattr(mysql.connector.MySQLConnection, "connect", _blocked)
if hasattr(mysql.connector, "CMySQLConnection"):
    _guard.setattr(mysql.connector.CMySQLConnection, "connect", _blocked)


def pytest_sessionfinish(session, exitstatus):
    if _attempts:
        session.exitstatus = pytest.ExitCode.TESTS_FAILED
    _guard.undo()
