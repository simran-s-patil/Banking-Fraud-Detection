"""Interactive CLI to provision analyst/investigator accounts securely.

Usage:
    python -m backend.create_user
"""

import getpass
import re
import sys

from backend.auth_service import ALLOWED_ROLES, hash_password
from backend.db_connection import get_connection
from backend.password_policy import validate_password_policy

USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,50}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def create_user_account(
    username: str, email: str, password: str, role: str = "Analyst"
) -> int:
    """Validate inputs, hash password with Argon2id, and insert into users."""
    cleaned_user = username.strip()
    cleaned_email = email.strip().lower()

    if not USERNAME_RE.match(cleaned_user):
        raise ValueError(
            "Username must be 3-50 characters (letters, numbers, dots, underscores, hyphens)."
        )
    if not EMAIL_RE.match(cleaned_email) or len(cleaned_email) > 100:
        raise ValueError("Invalid email address.")
    validate_password_policy(password, username=cleaned_user, email=cleaned_email)
    if role not in ALLOWED_ROLES:
        raise ValueError(f"Role must be one of: {', '.join(ALLOWED_ROLES)}.")

    password_hash = hash_password(password)

    connection = None
    cursor = None
    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO users (username, email, password_hash, role, is_active)
            VALUES (%s, %s, %s, %s, TRUE)
            """,
            (cleaned_user, cleaned_email, password_hash, role),
        )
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
        role_input = input("Role [Analyst / Investigator] (default Analyst): ").strip()
        role = role_input if role_input else "Analyst"

        password = getpass.getpass("Password (min 8 chars): ")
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
