# Sentinel Final Demo Runbook

> **Database Preservation Notice:**
> - **Original MySQL (`127.0.0.1:3306`, PID `530`):** NEVER touch, connect, or modify.
> - **Isolated Project MySQL (`127.0.0.1:33070`, PID `17861`, UUID `4695d562-035e-11f2-9a96-dda18bd89870`):** Preserved as post-test evidence (`Containment_Request=15`, `Action_Approval=12`, `Response_Position=7`, `Fraud_Audit_Log=49`, `audit_logs=0`). Do NOT delete audit rows, overwrite, or reinitialize it.
> - **Runtime account (`fr_test_runtime@127.0.0.1`):** Keep **LOCKED** outside the approved live demo window.

---

## 1. Pre-Demo Checks (Mac — Read-Only)

1. Confirm only `3306` and `33070` are listening (disposable `33071` and Gate 4 scratch server remain shut down):
   ```bash
   lsof -nP -iTCP:3306 -iTCP:33070 -iTCP:33071 -sTCP:LISTEN
   ```
2. Confirm clean-fixtures recovery backup is intact (only if ever needed for a separate demo instance):
   - Path: `/Users/janvishegde/sentinel-clean-fixtures.NP9d9PuN/clean-fixtures.sql`
   - Expected SHA-256: `7e6cb9814c1f6ce889259ef8ffbd1ff11bfabfe1531769c093644bb9862837c3`
3. Confirm restricted SSH drop-in is present:
   - File: `/etc/ssh/sshd_config.d/200-sentinel-demo.conf`
   - Contains: `Match User sentinel_demo`, `AuthenticationMethods publickey`, `AllowTcpForwarding local`, `PermitOpen 127.0.0.1:33070`, `AllowStreamLocalForwarding no`, `AllowAgentForwarding no`, `X11Forwarding no`, `MaxSessions 0`.

---

## 2. Startup Order (Only at Approved Demo Window)

### Step 1 — Unlock `fr_test_runtime` (Mac owner Terminal)
Keep `fr_objects`, `fr_fixture`, and `fr_probe` **LOCKED**.
```bash
/usr/local/mysql/bin/mysql --no-defaults --protocol=SOCKET \
  --socket=/Users/janvishegde/sentinel-isolated-mysql/mysql.sock \
  -u root -p -e "
ALTER USER 'fr_test_runtime'@'127.0.0.1' ACCOUNT UNLOCK;
SELECT user, host, account_locked FROM mysql.user WHERE user LIKE 'fr_%' ORDER BY user;
"
```

### Step 2 — Open Restricted SSH Tunnel (Windows client, if demoing remotely)
Use the approved Tailscale Mac peer and private Ed25519 key (`$HOME\.ssh\sentinel_clone`). Never expose MySQL directly over Tailscale.
```powershell
ssh -N -L 127.0.0.1:13307:127.0.0.1:33070 -i "$HOME\.ssh\sentinel_clone" sentinel_demo@<MAC_TAILSCALE_IP>
```
- Verified Mac Ed25519 host key fingerprint: `SHA256:+B8kyFJHAMu37BKFHu0e10giVApyl72pkcEdUK4Vv2w`
- Local Windows endpoint: `127.0.0.1:13307` -> forwards exclusively to Mac `127.0.0.1:33070`.

### Step 3 — Start Application (Windows or Local Approved Environment)
1. Point the isolated API/backend environment variables at `127.0.0.1:13307` (via SSH tunnel) or `127.0.0.1:33070` (local), database `banking_fraud_response_test`, user `fr_test_runtime`.
2. Start the backend API and frontend using the approved branch `integration/sentinel-fraud-response` (commit `3938a42d01b2b042478bc2bffc34fd10cbcfc979`).
3. Do NOT hardcode or print passwords in logs, terminals, or screen-shares.

---

## 3. Recommended Live Demo Sequence

1. **Architecture & Isolation Overview:** Show that port `3306` is untouched and the demo runs strictly on isolated `banking_fraud_response_test` (`19` base tables, `9` triggers, `3` procedures, `1` `INVOKER` view `response_resources`).
2. **Existing Evidence Inspection:** Point out the preserved append-only history already present from live integration tests (`Containment_Request=15`, `Action_Approval=12`, `Response_Position=7`, `Fraud_Audit_Log=49`).
3. **Fraud Analyst Login (`UI-001`):** Log in as `FRAUD_ANALYST` and submit a new simulated containment request (`UI-002`).
4. **Bank Manager Approval (`UI-003`):** Log in as `BANK_MANAGER`, verify self-approval is rejected (`AUTH-002`), and approve the pending request.
5. **Simulated Position & Recovery (`UI-004`, `UI-005`):** Show the simulated hold/restrict state and closing/history preservation without moving real funds.
6. **Customer Denial (`UI-006`):** Log in as `response_customer` and show that staff routes/summary return `403`.
7. **Audit & Immutability:** Show the new entries appended to `Fraud_Audit_Log` and explain why `UPDATE`/`DELETE` are blocked by triggers and grants.

*(If a zero-row starting state is explicitly requested by an evaluator, spin up a separate disposable instance from `clean-fixtures.sql` rather than clearing `33070`.)*

---

## 4. Shutdown Procedure (Immediately After Demo)

1. **Stop the frontend and backend API processes.**
2. **Close the SSH tunnel** (`Ctrl+C` in the Windows SSH terminal) and verify the local listener on `127.0.0.1:13307` is closed.
3. **Re-lock `fr_test_runtime` (Mac owner Terminal):**
   ```bash
   /usr/local/mysql/bin/mysql --no-defaults --protocol=SOCKET \
     --socket=/Users/janvishegde/sentinel-isolated-mysql/mysql.sock \
     -u root -p -e "
   ALTER USER 'fr_test_runtime'@'127.0.0.1' ACCOUNT LOCK;
   SELECT user, host, account_locked FROM mysql.user WHERE user LIKE 'fr_%' ORDER BY user;
   SHOW PROCESSLIST;
   "
   ```
4. **Leave port `33070` preserved** (all four `fr_*` accounts locked) and **port `3306` untouched**.
