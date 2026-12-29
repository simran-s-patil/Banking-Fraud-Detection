# Password Security Report

**Date:** 2026-12-24  
**Module:** `backend/password_policy.py`  
**Wired Into:** `backend/create_user.py` (Stage B will wire into registration and password-reset routes)

## 1. Policy Rules Implemented
1. **Length:** `12` to `128` characters (`MIN_PASSWORD_LENGTH = 12`, `MAX_PASSWORD_LENGTH = 128`).
2. **Identity Exclusion:** Case-insensitive rejection if the password contains `username` or the `email` local part (length `>= 3`).
3. **Common-Password Dictionary:** Exact case-insensitive match against `backend/data/common_passwords.txt`.
4. **Strength Estimation (`zxcvbn`):** `zxcvbn==4.5.0` (pinned in `ml/requirements.txt`), requiring `score >= 3` with `user_inputs=[username, email, local_part]`.
5. **Safe Errors & Logging:** Validation errors state the violated rule without echoing the candidate password.

## 2. Investigation: Why `SuperSecret!99` Passes the Policy
Evaluated with `zxcvbn('SuperSecret!99', user_inputs=['investigator1', 'inv1@bank.test', 'inv1'])`:
- **Length:** 14 characters (`>= 12`).
- **Identity check:** Neither `investigator1` nor `inv1` appears in `supersecret!99`.
- **Dictionary check:** `supersecret!99` is not in the 483-entry `>=12`-char SecLists dictionary.
- **`zxcvbn` result:** `score = 3` (`guesses_log10 = 9.08`, matched sequences: `['dictionary', 'dictionary', 'bruteforce']` for `Super` + `Secret` + `!99`). Because `score = 3 >= MIN_ZXCVBN_SCORE (3)`, it passes.

## 3. Common-Password Dictionary Provenance
- **Source:** SecLists (`danielmiessler/SecLists`)
- **Exact URL:** `https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-100000.txt`
- **Licence:** MIT License (`Copyright (c) 2018 Daniel Miessler`, verified from `https://raw.githubusercontent.com/danielmiessler/SecLists/master/LICENSE`)
- **Downloaded File:** 100,000 lines; SHA-256: `1472aafa2561df5e3293aee252aee3ca660c12b399a283cf808bb01b39be388b`
- **Filtering Procedure:** Stripped whitespace, lowercased, retained entries with `len >= 12`, deduplicated and sorted (`483` entries, `6,716` bytes).
- **Stored Path:** `backend/data/common_passwords.txt` (SHA-256: `7058c9e00f2c20934c0a3b66c128eb4562a6657696ee338ef97940a82819b62f`).

## 4. Test Coverage (`tests/test_stage_a_migration_and_password.py`)
- `test_password_shorter_than_12_rejected`: PASS
- `test_password_exactly_12_strong_accepted`: PASS
- `test_common_password_rejected`: PASS
- `test_password_containing_username_rejected`: PASS
- `test_password_containing_email_local_part_rejected`: PASS
- `test_weak_zxcvbn_score_rejected`: PASS
- `test_missing_username_and_email_handled`: PASS
- `test_create_user_enforces_password_policy`: PASS
- Registration & password-change API route validation: **NOT APPLICABLE in Stage A** (routes do not exist until Stage B).
