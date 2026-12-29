"""Offline splitting for three immutable LF artifacts. No connection or execution."""
from pathlib import Path
import hashlib
import re


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


ROOT = Path(__file__).resolve().parent
FILES = {
    "003": ("003_rbac_and_registration.sql", "191f56060e9af850d30e8c180c5ef0c0f31a7e2fcdafb92bd9182583dcfc9c62"),
    "004": ("004_three_role_rbac.sql", "7d475f4cc44b37a946fe304f48b4418d5a40110402f3470fc6a04dd18eb3e668"),
    "005": ("../database/migrations/005_fraud_response.sql", "370fc323378b3a17ecbc5e35706548b56eba2c1e5b73208e4402183802fb97ae"),
}

def statements(phase):
    name,digest = FILES[phase]
    data = (ROOT/name).read_bytes()
    require(hashlib.sha256(data).hexdigest()==digest, "Unreviewed migration bytes")
    # Restricted to the exact pinned files. Internal semicolons never split a routine.
    sep, block = ";", []
    for line in data.decode().splitlines():
        line = line.strip()
        if not line or line.startswith("--"):
            continue
        if line.startswith("DELIMITER "):
            sep = line.split()[1]
            require(not block and sep in (";","$$"), "Invalid delimiter")
            continue
        if sep==";" and line.startswith("PREPARE "):
            require(not block and line=="PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;",
                    "Unexpected prepared statement")
            yield from line[:-1].split("; ")
            continue
        block.append(line)
        if line.endswith(sep):
            statement = "\n".join(block)[:-len(sep)]
            require(not re.match(r"(?i)^(USE|GRANT|REVOKE|SOURCE|CONNECT)\b",statement), "Invalid command")
            yield statement
            block = []
    require(not block and sep==";","Incomplete SQL")
