# Phase 3C dependency and regression report

**Resolved for the isolated Windows rehearsal environment.** Python 3.12.10, temporary venv under %TEMP%/sentinel-3c-0b3be83. No original venv changes. Baseline 39a9c69 supplied ml/requirements.txt but no root requirements.txt. The teammate and integrated root requirements are identical. All 13 direct pins and all six ML pins matched installed metadata. pip check reported no broken requirements.

| Dependency | Existing venv | Integrated and tested |
|---|---|---|
| fastapi | 0.169.0 | 0.165.0 |
| uvicorn | 0.58.0 | 0.54.0 |
| python-dotenv | 1.2.5 | 1.2.4 |
| networkx | 3.7 | 3.6.1 |

zxcvbn 4.5.0 was also absent from the original venv. The Phase 3B temporary import workaround is unnecessary here. The new environment includes pytest 9.2.0 and httpx2 2.18.2 for the test client. The 45-entry Windows lock is a version snapshot without wheel hashes. It does not promise identical Mac wheels.

The saved artifacts and ML pins were unchanged across the integration. pandas 3.0.2, numpy 2.4.4, scikit-learn 1.8.0, joblib 1.5.3, mysql-connector-python 26.10.0 and shap 0.51.0 agree. Loaded the four whitelisted project joblib pipelines with Connector/Python blocked and sklearn InconsistentVersionWarning treated as an error. Random Forest and Logistic Regression full models each matched 30 features, both ablation models matched 29. The application loader validated sidecars and read the merchant map. No training, prediction or scoring. This establishes deserialization and dimensional compatibility only.

## Reproduce independently

PowerShell from integration root. Use a new temporary path and an approved package source. Existing installation is reusable by setting $v to the directory above. Do not install into the original environment.

```powershell
$v=Join-Path $env:TEMP ('sentinel-repro-'+[guid]::NewGuid())
py -3.12 -m venv $v
$py=Join-Path $v 'Scripts/python.exe'
& $py -m pip install -r rehearsal/requirements-windows-py312.lock
& $py -m pip check
$env:PYTHON_DOTENV_DISABLED='1'
$env:SENTINEL_RESPONSE='0'
& $py -m pytest -q --tb=short --deselect tests/test_stage_a_migration_and_password.py::test_disposable_33070_migration_objects_and_audit_triggers
```

Actual isolation installed requirements.txt and the two pinned test dependencies then recorded the resolved lock. The Mac operator should resolve the direct pins plus test dependencies in a separate approved Python 3.12 environment and verify platform support independently. No incompatible requirements found in this Windows run.

## Offline results

- 295 passed including six new offline checks on candidate fidelity, statement boundaries, manifests and entrypoint source. One live test deselected, never attempted. The 10 warnings comprise the earlier TestClient cookie deprecations and a FastAPI OpenTelemetry deprecation in the pinned environment.
- Seven frontend fixtures passed. npm type-check, production build and isolated response-preview build passed with existing dependencies and temporary outputs. Preview bundle scan found no configured application API path matches. Browser checks were not repeated in Phase 3C.
- ESLint failed its zero-warning threshold with zero errors and the same six warnings across AuthContext, CustomerSearch, NetworkIntelligence and TransactionSearch. No new frontend warnings.
- The offline guard blocks Connector/Python. Parsing SQL as text or inspecting Python syntax is not evidence of live execution. The dedicated DB suite and fixture generator remain unexecuted.
