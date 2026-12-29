# Offline viva guide

Everything in this preview is synthetic and stored in the browser tab. You need only Node and the installed frontend dependencies. Leave ordinary Sentinel, MySQL and Tailscale out of this demo.

## Start from the repository root in CMD or PowerShell
```powershell
cd frontend
node node_modules/vite/bin/vite.js --config vite.response.ts --mode response-preview
```
Open [the isolated preview](http://127.0.0.1:5184/response-preview/). If already running, open that URL directly. Ctrl+C stops a foreground preview. Reload the page to reset fixtures. Refresh data only re-reads the current in-memory state. Never enable the live feature flags for this exercise.

## Five-minute demonstration
1. Identify the synthetic banner. Case 71 starts with a ₹1,200 hold. Case 72 has a pending debit restriction. Case 73 starts empty. As Ari, choose **New request**. Use Transaction hold, investigation 73, sender 900003, amount 450 and a reason. Submit for review. Request 3 should be pending. The original transaction amount is ₹900.
2. Select **Ari (role change test)** and open Details on request 3. The same user ID has the BANK_MANAGER role in this fixture. The separation warning replaces approval controls. The offline Node test also attempts self-approval directly and checks that it is rejected.
3. Switch to **Dev**, open Details, enter a decision reason and choose **Approve & execute**. Holds now shows two active positions totaling ₹1,650. Request 3 is EXECUTED. An approved decision, activation and execution appear in history.
4. Switch to Ari and propose another hold on 73 and 900003. The preview refuses a duplicate. Dismiss the form. A replay of the same decision version is also rejected in the tests.
5. In **Holds**, request recovery of the ₹450 position. Supply a reason. Switch to Dev, review the new request and approve. **Settlements** shows recovered ₹450 and zero outstanding on that position. Further holds for case 73 are capped at ₹450.
6. To show a nonmonetary release, Dev approves request 2. Ari requests release under Restrictions. Dev approves the closing request. A rejected or cancelled request produces no resource. Try either after resetting the page.
7. **Audit timeline** displays actor, effective UTC time, request, previous/new state and reason. Search investigation 73 for the complete lifecycle, then clear filters. For case 71 reconstruct **2025-01-01 12:00:00 UTC** for PENDING and **2025-01-02 12:00:00 UTC** for ACTIVE. The as-of selector uses UTC wall time even if the laptop uses Indian local time.
8. Return to the repository root. Show the mocked rollback and fixture enforcement tests.

```powershell
cd ..
.\.venv\Scripts\python.exe -m pytest tests/test_containment.py -k "rollback_after_effect or actor_separation" -q
node --test frontend/response-preview/fixture.test.mjs
```

The Python test injects failure after the procedure call at the activation journal statement. It checks rollback, cleanup and absence of commit on mocks. The fixture tests use no HTTP. For actual InnoDB rollback, lock waiting, trigger denial and duplicate races, use the separate [future integration plan](FRAUD_RESPONSE_MIGRATION_READINESS.md) only after owner authorization.
