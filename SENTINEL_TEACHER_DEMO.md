# Sentinel | Live MySQL demonstration

**Team guide · 8–10 minutes · synthetic banking data**

**Opening line** — “Sentinel helps a bank investigate suspected fraud, then records who requested a response, who approved it and what happened next. We'll follow one case through the website and verify the same records in MySQL. The database writes are real. The financial effects are simulated.”

**Route for the presenter** — Health → Overview → Investigation 53 → HOLD ₹100 → independent approval → RELEASE → audit replay → customer denial.

**If you are already logged in**, start at [Step 1](#step-1--prove-the-database-connection). For a fresh start tomorrow, use [Startup](#startup-before-the-class-arrives) first.

## Who logs in and what they can do

Use the four passwords chosen during fixture setup. Keep passwords and approval phrases off the projector. Have one teammate open the analyst profile and another open the manager profile. A third teammate can show the SQL results on the Mac.

| Website login | Role | What to demonstrate | Boundary |
|---|---|---|---|
| `response_maker` | FRAUD_ANALYST | View staff pages, propose HOLD or RESTRICT, request RECOVER or RELEASE, cancel their own pending requests, inspect history | Cannot approve or reject requests |
| `response_checker_a` | BANK_MANAGER | Review another user's pending request, enter a reason, approve and execute or reject, inspect positions and history | Cannot submit a new response, cancel the maker's request or approve their own work |
| `response_checker_b` | BANK_MANAGER | Same permissions as checker A. Use as a backup or to show the completed decision is final | No second approval is required. A decided request cannot be approved twice |
| `response_customer` | CUSTOMER | Sign in, demonstrate the staff access block and sign out | No staff dashboard, investigation or response access. This demo has no separate customer dashboard |

Use **separate browser profiles** for the analyst and manager. Ordinary tabs share a login. Two private windows in the same browser can also share cookies. With one profile, click **Logout** before switching roles. If a page is stale, click **Refresh data**.

| Technical identity | Purpose |
|---|---|
| `sentinel_demo` | SSH forwarding only |
| `fr_test_runtime` | Restricted MySQL account used by the backend. Enter its password only at the launcher's local prompt |
| `fr_fixture`, `fr_probe`, `fr_objects` | Provisioning, negative tests and stored-object ownership respectively. All three stay locked during the demo |

None of the technical identities is a website login.

## Startup before the class arrives

1. Ask the Mac owner to verify the isolated instance, confirm permission to append simulated demo records, unlock only `fr_test_runtime` for the demo window, and keep Tailscale, SSH and the Mac awake. Preserve the existing rows. Leave the original banking service untouched.
2. Use the prepared Windows checkout with the local MySQL view-name compatibility fix. If starting in a new PowerShell window, enter the approved details from the private handoff below. Keep the pinned host file and existing key. Skip setup if the API is already running and healthy.

~~~powershell
Set-Location 'C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B'
$py = '.\.venv-integration\Scripts\python.exe'
$env:FR_DATABASE = 'banking_fraud_response_test'
$env:FR_PORT = '33070'
$env:FR_CLONE_UUID = (Read-Host 'Approved clone UUID').Trim().ToLowerInvariant()
$env:FR_CLONE_DIR = Read-Host 'Exact Mac datadir including trailing slash'
$env:FR_PEER_IP = Read-Host 'Mac Tailscale IPv4'
$env:FR_PEER_ID = Read-Host 'Stable Mac peer ID'
$env:FR_SSH_USER = 'sentinel_demo'
$env:PYTHON_DOTENV_DISABLED = '1'
ssh-add -l
~~~

3. If the expected key is missing, run `ssh-add "$HOME\.ssh\sentinel_clone"` with the agent running. The guarded launcher owns the tunnel on local port 33070. **Do not start a manual SSH forward or change to port 13307.** Never run `fixtures`, `tests` or migrations for this presentation.
4. In terminal 1 run verification. Enter `APPROVE-verify-<UUID>` with the actual UUID and no brackets, then the runtime password. Expect “005 runtime contract visible.” The owner recorded 15 requests before rehearsal. The count rises after each new submission. Investigate unexpected changes with the owner.

~~~powershell
$env:FR_SCOPE = 'verify'
& $py -m rehearsal.windows verify
~~~

5. After verification passes, start the API in the same terminal. Use `APPROVE-api-<UUID>` and the runtime password. Leave the process running on port 18005.

~~~powershell
$env:FR_SCOPE = 'api'
& $py -m rehearsal.windows api
~~~

6. If the live frontend is already serving port 5185, reuse it. Otherwise start it in terminal 2.

~~~powershell
Set-Location 'C:\Users\Sharvani M\Documents\clg\Sentinel-Phase3B\frontend'
node node_modules/vite/bin/vite.js --config vite.rehearsal.ts
~~~

7. Open [the live website](http://127.0.0.1:5185/response). Port 5184 is the browser-only preview. Close that tab during the live presentation. Sign in privately, check the role in the response header, then share your screen.

## Step 1 — Prove the database connection

**30 seconds.** Open [the health endpoint](http://127.0.0.1:5185/api/v1/health) in another tab. Show `status = healthy`, `database_connected = true` and the returned MySQL version. Return to the website.

**Say** — “React sends requests to FastAPI. FastAPI uses a restricted account through an encrypted tunnel to the isolated MySQL database on our teammate's Mac. This check queries the database. Next we'll show a record changing.”

## Step 2 — Explain detection and select an investigation

**90 seconds.** As **response_maker**, click **Overview**. Point to one visible transaction metric and the open alerts. Open **Transactions** and a previously scored transaction if available. Explain its risk score and, if already displayed, one contributing factor. **Network Intel** is optional if time permits. Skip scoring, generating alerts, editing investigations and other legacy writes. The demo launcher blocks those writes.

**Say** — “A risk score helps prioritize review. An alert leads to an investigation. Our demonstration uses a synthetic case already resolved as confirmed fraud. A prediction alone cannot approve a response.”

Open [Investigation 53](http://127.0.0.1:5185/investigations/53) or click its case number under **Fraud Response → Requests**. Point out **Linked Alert**, **Linked Transaction**, **Transaction Amount** and **Sender Account**. Note the sender account and transaction ID. The investigation ID, transaction ID and account number are different identifiers.

| Investigation | Original amount | How to use it |
|---|---:|---|
| 53 | ₹1,000 | First choice for a ₹100 hold, subject to the checks below |
| 54 | ₹800 | Prior tests may have recovered ₹700 and left an active hold. Good for historical evidence |
| 55 | ₹300 | False positive. Explain why a new hold must be refused |
| 56 | ₹600 | Another confirmed case, possibly already held. Check before use |

**Before clicking Submit**, have the Mac operator run [Query A](#query-a--choose-a-case-and-record-the-before-values). Alternatively check **Holds** by investigation ID, including the active and recovered rows. Use only a resolved, confirmed case with no active hold on its transaction and at least ₹100 remaining after prior recoveries. An old pending request is not an active hold. Never decide an old request just to make room.

**Practice today** — For a read-only rehearsal, use an existing executed request, inspect its history and skip the submit/decision buttons. For an authorized live rehearsal, complete the RELEASE below. That frees the hold for another demonstration while preserving the history. If no case qualifies, demonstrate the existing evidence and replay instead.

## Step 3 — Submit a hold as the analyst

**1 minute.** On the investigation page click **Fraud response → New request**. Check the prefilled case and sender. If you entered through the sidebar, enter both yourself.

| Field | Enter |
|---|---|
| Action | Transaction hold |
| Investigation ID | 53 if eligible, otherwise the chosen case |
| Sender account | Exact **Sender Account** on that investigation |
| Simulated amount (₹) | `100` |
| Reason | Confirmed fraud. Hold ₹100 pending independent review. |

Click **Submit for review** once. Record the number in **Saved request #…** as **H**. Open **Requests → Details** for H. Show **PENDING** and **Cancel request**. The analyst has no approval button. Leave it pending for at least five seconds so there is time to reconstruct this state later.

**Say** — “This user is the maker. MySQL has a request and a SUBMITTED audit event. No hold has taken effect. The person proposing an action cannot approve it.”

Have the Mac operator run Query B with H. The decision and position should both be NULL.

## Step 4 — Approve the same request as a manager

**90 seconds.** Switch to **response_checker_a**. Open **Fraud Response → Requests → Refresh data**. Click **Clear** if old filters are present. Enter H in **request id**, click **Search → Details**, and read out the maker, case, action and amount. Check you selected your own demo request.

Enter **Decision reason** “Verified the case and amount independently.” Click **Approve & execute** once. Expect request **EXECUTED**, decision **APPROVED** and an **ACTIVE** position under **Holds**. Search Holds by H. Outstanding for this position should be ₹100. Leave it active for at least five seconds. Repeat Query B.

**Say** — “A different person approved it. The backend locks and rechecks the request, records the decision, calls the procedure and writes the audit events in one database transaction. If a step fails, the transaction rolls back. The original transaction amount and account balance stay unchanged.”

Optional proof of finality — Open H as **response_checker_b**, refresh and show there is no second approval action. Only one manager approves. Never share browser sessions between the two roles.

## Step 5 — Close the hold

**90 seconds.** Return to **response_maker → Fraud Response → Holds → Refresh data**. Find H, check **ACTIVE**, click **Request release**, give the reason “Review complete. Remove the simulated hold.” Click **Submit for review**. Record the new request ID as **C**. H and C must be different.

As **response_checker_a**, refresh **Requests**, find C, open **Details**, give a decision reason and click **Approve & execute**. Open **Settlements**. Search by C here and by H in **Holds**. Expect **RELEASED**, ₹0 outstanding and ₹0 recovered on this position. Repeat Queries A and B. Compare the same account and transaction with the before values.

**Say** — “Release is itself a new request with independent approval. The database links it to the original hold. Closing the hold preserves its history.”

| If asked about another action | Demonstrate or explain |
|---|---|
| RECOVER | Choose **Request recovery** on an active hold **instead of** release. The manager approves the entire outstanding hold. ₹100 becomes recovered and reduces future hold capacity. No real money moves |
| RESTRICT | **New request → Debit restriction** targets a sender account without an amount. Only one active restriction per account. The analyst can request release after approval |
| REJECT | A manager declines a pending proposal with a reason. No new position is created |
| CANCEL | Only the submitting analyst can cancel their own pending proposal. A completed action needs a new settlement request |

## Step 6 — Show the audit trail and reconstruct the past

**1 minute.** Click **Audit timeline → Clear**, enter the investigation ID and click **Search**. Use the case filter to see both H and C. **View history** on H alone only shows H. Read from oldest to newest because the screen lists newest first.

- H should show `SUBMITTED → APPROVED → HOLD_ACTIVE → EXECUTED`.
- C should show `SUBMITTED → APPROVED → HOLD_RELEASED → EXECUTED`.

Point out actor, reason, time and previous/new states. In **Case ID**, enter the investigation number. In **State as of UTC**, choose a whole second **between** H submission and approval, then click **Reconstruct case**. Find H as **PENDING**. Repeat between approval and release for **ACTIVE**, then after release for **RELEASED**. Use displayed UTC times directly. Earlier test records may also appear.

**Say** — “We reconstruct state by replaying events in time order. The audit ID orders events with identical timestamps. The runtime account cannot edit or delete audit rows, and triggers also reject those changes.”

## Step 7 — Prove customer access denial

**45 seconds.** Sign in as **response_customer** in a separate profile. Expect **Staff access required.** In the same authenticated profile open [the protected summary](http://127.0.0.1:5185/api/v1/containment/summary). In browser developer tools, open **Network**, refresh and show only the **403** status. Hide headers, cookies and tokens. A 401 means the session is absent or expired. Go back and click **Sign out**.

**Say** — “Authentication proves who the user is. Authorization decides what they can do. This customer signed in successfully, but the server refuses access to staff data.”

## MySQL evidence for the Mac teammate

Use an approved read-only session on the isolated project instance. Run this first and stop unless it returns the approved schema and port. Use a fresh read for each comparison, outside a long-running transaction. Never display passwords, hashes or session tables.

~~~sql
SELECT DATABASE(), @@port;
-- Expect banking_fraud_response_test and 33070.
~~~

### Query A — Choose a case and record the before values

~~~sql
SELECT i.InvestigationID, i.Outcome, i.ResolutionStatus, t.TransactionID,
       t.SenderAccountNumber, t.Amount, a.Balance,
       COALESCE(v.active_holds, 0) AS active_holds,
       t.Amount - COALESCE(v.recovered, 0) AS remaining_capacity
FROM Investigation i
JOIN Fraud_Alert f ON f.AlertID = i.AlertID
JOIN `Transaction` t ON t.TransactionID = f.TransactionID
JOIN Account a ON a.AccountNumber = t.SenderAccountNumber
LEFT JOIN (
    SELECT transaction_id, SUM(status = 'ACTIVE') AS active_holds,
           SUM(recovered) AS recovered
    FROM Response_Resources WHERE action = 'HOLD' GROUP BY transaction_id
) v ON v.transaction_id = t.TransactionID
WHERE i.InvestigationID IN (53,54,55,56)
ORDER BY i.InvestigationID;
~~~

### Query B — Show the request, decision, position and audit

Replace `<H>` with the numeric hold request ID from the website. Reuse the same H before approval, after approval and after settlement. The session variable writes no rows.

~~~sql
SET @hold_id = <H>;
SELECT r.request_id, r.action, r.status AS request_status, m.username AS maker,
       d.decision, k.username AS checker, v.status AS position_status,
       v.outstanding, v.recovered, v.closed_by AS closing_request
FROM Containment_Request r
JOIN users m ON m.user_id = r.maker_id
LEFT JOIN Action_Approval d ON d.request_id = r.request_id
LEFT JOIN users k ON k.user_id = d.checker_id
LEFT JOIN Response_Resources v ON v.open_id = r.request_id
WHERE r.request_id = @hold_id;

SELECT l.audit_id, l.request_id, u.username, l.event,
       l.previous_state, l.new_state, l.occurred_at
FROM Fraud_Audit_Log l
JOIN Containment_Request r ON r.request_id = l.request_id
JOIN users u ON u.user_id = l.actor_id
WHERE r.request_id = @hold_id OR r.target_id = @hold_id
ORDER BY l.occurred_at, l.audit_id;
~~~

With only this HOLD and RELEASE pair, expect **two additional requests, two decisions, one position and eight audit events**. Starting from the owner's 15 / 12 / 7 / 49 counts, one uninterrupted run would end at 17 / 14 / 8 / 57. Compare changes for H and C if the totals have moved.

## Closing and viva reminders

**Closing line** — “We used separate identities to submit and approve a response, verified the same records in MySQL, reconstructed an earlier state and demonstrated a customer denial. The ledger values remained unchanged.”

| Teacher question | Short answer |
|---|---|
| Why four tables? | Containment_Request stores the proposal, Action_Approval the decision, Response_Position the effect, and Fraud_Audit_Log the ordered history |
| What prevents a double approval? | A row lock, pending-state and version checks, and the unique request key in Action_Approval. The earlier concurrent test checked that only one decision won |
| Why a view? | Response_Resources joins requests, decisions and positions to calculate outstanding and recovered amounts without duplicating those totals |
| What do the procedures do? | sp_lock_response_sender serializes work for a sender. sp_apply_response creates or closes a simulated position. The application controls commit and rollback |
| How do you protect integrity? | Foreign keys connect related rows, CHECK constraints validate amounts and shapes, unique indexes prevent duplicate active positions, and triggers enforce actors, transitions and audit protection |

**Evidence** — Save sanitized screenshots of health, pending H, approved H, the settled position, MySQL before/after values, replay and customer denial. If a submit times out, refresh and find the request before trying again. Never clear audit rows to repeat the demo.

**Shutdown** — Log out of each profile. Stop the API and any foreground frontend with Ctrl+C. The API launcher closes its own SSH tunnel. If a frontend was started in the background, identify its exact 5185 process before stopping it. Confirm 18005 and 33070 have no listeners. Ask the owner to close remaining runtime sessions, re-lock `fr_test_runtime` and confirm all four database accounts are locked. Retain the evidence.
