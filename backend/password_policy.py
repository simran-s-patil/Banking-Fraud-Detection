"""Password strength and dictionary validation policy.

Enforces:
- Length between 12 and 128 characters.
- Case-insensitive rejection of username or email local-part substrings.
- Rejection of common passwords from `backend/data/common_passwords.txt`
  (filtered from SecLists xato-net-10-million-passwords-100000.txt, MIT License).
- Minimum zxcvbn score of 3 (with user_inputs=[username, email, local_part]).
"""

from functools import lru_cache
from pathlib import Path
from typing import Optional

from zxcvbn import zxcvbn

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128
MIN_ZXCVBN_SCORE = 3
COMMON_PASSWORDS_PATH = (
    Path(__file__).resolve().parent / "data" / "common_passwords.txt"
)


class PasswordPolicyError(ValueError):
    """Raised when a password violates the security policy."""


@lru_cache(maxsize=1)
def load_common_passwords() -> frozenset[str]:
    """Load the filtered >=12-char common-password dictionary."""
    if not COMMON_PASSWORDS_PATH.exists():
        return frozenset()
    lines = COMMON_PASSWORDS_PATH.read_text(encoding="utf-8").splitlines()
    return frozenset(line.strip().lower() for line in lines if line.strip())


def validate_password_policy(
    password: str,
    username: Optional[str] = None,
    email: Optional[str] = None,
) -> dict:
    """Validate a candidate password against length, identity, dictionary, and zxcvbn rules.

    Raises PasswordPolicyError with a clear, non-sensitive message on failure.
    """
    if not isinstance(password, str) or not password:
        raise PasswordPolicyError("Password cannot be empty.")

    if len(password) < MIN_PASSWORD_LENGTH:
        raise PasswordPolicyError(
            f"Password must be at least {MIN_PASSWORD_LENGTH} characters long."
        )

    if len(password) > MAX_PASSWORD_LENGTH:
        raise PasswordPolicyError(
            f"Password must not exceed {MAX_PASSWORD_LENGTH} characters."
        )

    lower_pw = password.lower()
    user_inputs: list[str] = []

    if username and username.strip():
        clean_user = username.strip().lower()
        user_inputs.append(clean_user)
        if len(clean_user) >= 3 and clean_user in lower_pw:
            raise PasswordPolicyError(
                "Password must not contain your username."
            )

    if email and email.strip():
        clean_email = email.strip().lower()
        user_inputs.append(clean_email)
        local_part = clean_email.split("@", 1)[0]
        if local_part:
            user_inputs.append(local_part)
            if len(local_part) >= 3 and local_part in lower_pw:
                raise PasswordPolicyError(
                    "Password must not contain your email name."
                )

    common_pw = load_common_passwords()
    if lower_pw in common_pw:
        raise PasswordPolicyError(
            "Password is too common and appears in known breach dictionaries."
        )

    # zxcvbn truncates/performs best on <=72 chars; slice safely for scoring while keeping 128-char cap
    result = zxcvbn(password[:72], user_inputs=user_inputs)
    score = int(result.get("score", 0))
    if score < MIN_ZXCVBN_SCORE:
        raise PasswordPolicyError(
            f"Password is too weak (strength score {score}/4; minimum required is {MIN_ZXCVBN_SCORE}/4). "
            "Use a longer passphrase or less predictable words."
        )

    return {"valid": True, "score": score}
