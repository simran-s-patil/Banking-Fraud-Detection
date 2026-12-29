"""Interactive CLI to provision staff accounts securely.

Usage:
    python -m backend.create_user
"""

import getpass
import re
import sys

from backend.auth_service import STAFF_ROLES, hash_password
from backend.db_connection import get_connection
from backend.password_policy import validate_password_policy

USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,50}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def prepare_staff_account(
    username: str, email: str, password: str, role: str = "FRAUD_ANALYST"
) -> tuple[str, str, str, str]:
    """Validate and hash a staff identity without opening a connection."""
    cleaned_user = username.strip()
    cleaned_email = email.strip().lower()

    if not USERNAME_RE.match(cleaned_user):
        raise ValueError(
            "Username must be 3-50 characters (letters, numbers, dots, underscores, hyphens)."
        )
    if not EMAIL_RE.match(cleaned_email) or len(cleaned_email) > 100:
        raise ValueError("Invalid email address.")
    validate_password_policy(password, username=cleaned_user, email=cleaned_email)
    if role not in STAFF_ROLES:
        raise ValueError(f"Role must be one of: {', '.join(STAFF_ROLES)}.")

    return cleaned_user, cleaned_email, hash_password(password), role


STAFF_INSERT = """
    INSERT INTO users (username, email, password_hash, role, is_active, status)
    VALUES (%s, %s, %s, %s, TRUE, 'APPROVED')
"""


def create_user_account(username: str, email: str, password: str, role: str = "FRAUD_ANALYST") -> int:
    fields = prepare_staff_account(username, email, password, role)

    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(STAFF_INSERT, fields)
        connection.commit()
        return cursor.lastrowid
    finally:
        if cursor is not None:
            cursor.close()
        if connection is not None and connection.is_connected():
            connection.close()


def main() -> int:
    print("=== Banking Fraud Detection — Create User Account ===")
    try:
        username = input("Username (3-50 chars): ").strip()
        email = input("Email address: ").strip()
        role_input = input("Role [FRAUD_ANALYST / BANK_MANAGER] (default FRAUD_ANALYST): ").strip()
        role = role_input if role_input else "FRAUD_ANALYST"

        password = getpass.getpass("Password (min 12 chars): ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: Passwords do not match.", file=sys.stderr)
            return 1

        user_id = create_user_account(username, email, password, role)
        print(f"Created user '{username}' with role '{role}' (user_id={user_id}).")
        return 0
    except Exception as exc:
        print(f"Error creating user: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
