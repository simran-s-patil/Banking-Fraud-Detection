"""Compute precomputed global mean |SHAP| importance on 500 seeded validation rows.

Reads cached `ml/data/raw_features.csv` (no DB writes or retraining),
computes prior-only features with `build_inference_features()` using the frozen
training `merchant_risk_rate` mapping, samples 500 validation-period rows with
seed=42, verifies TreeExplainer additivity on every row, and writes JSON to
`ml/experiments/global_shap_random_forest_full_disposable_33070.json`.

Usage:
    venv/bin/python ml/compute_global_shap.py
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import sys

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend import explainability_service, scoring_service  # noqa: E402
from ml.features import build_inference_features  # noqa: E402
from ml.splits import assign_split  # noqa: E402

SEED = 42
SAMPLE_SIZE = 500
RAW_FEATURES_PATH = ROOT / "ml" / "data" / "raw_features.csv"
EXPERIMENTS_DIR = ROOT / "ml" / "experiments"


def main() -> None:
    model_key = scoring_service.DEFAULT_MODEL_KEY
    bundle = scoring_service._load_model_bundle(model_key)

    raw = pd.read_csv(
        RAW_FEATURES_PATH,
        parse_dates=["TransactionTimestamp", "SenderAccountCreatedAt"],
    )
    for col in explainability_service.FORBIDDEN_RAW_COLUMNS:
        if col in raw.columns:
            raw = raw.drop(columns=[col])

    features_df = build_inference_features(raw, bundle["merchant_map"])
    splits = assign_split(features_df["TransactionTimestamp"])
    val_df = features_df[splits == "val"].copy()
    if len(val_df) < SAMPLE_SIZE:
        raise RuntimeError(f"Validation split has only {len(val_df)} rows (< {SAMPLE_SIZE}).")

    sample_df = val_df.sample(n=SAMPLE_SIZE, random_state=SEED).sort_values(
        ["TransactionTimestamp", "TransactionID"]
    ).reset_index(drop=True)

    shap_out = explainability_service.compute_shap_for_features_df(model_key, sample_df)
    feature_cols = bundle["feature_columns"]
    abs_matrix = np.zeros((len(shap_out["rows"]), len(feature_cols)), dtype=float)
    max_additivity_error = 0.0

    for i, row_res in enumerate(shap_out["rows"]):
        max_additivity_error = max(
            max_additivity_error,
            abs(row_res["shap_sum"] - row_res["recalculated_score"]),
        )
        by_feat = {c["feature"]: c["abs_shap"] for c in row_res["contributions"]}
        for j, feat in enumerate(feature_cols):
            abs_matrix[i, j] = by_feat[feat]

    mean_abs = np.mean(abs_matrix, axis=0)
    features_ranked = sorted(
        [
            {"feature": feat, "mean_abs_shap": float(val)}
            for feat, val in zip(feature_cols, mean_abs)
        ],
        key=lambda item: item["mean_abs_shap"],
        reverse=True,
    )

    payload = {
        "model_key": model_key,
        "model_version": bundle["model_version"],
        "split": "val",
        "seed": SEED,
        "sample_size": int(len(sample_df)),
        "date_range": {
            "start": sample_df["TransactionTimestamp"].min().isoformat(),
            "end": sample_df["TransactionTimestamp"].max().isoformat(),
        },
        "max_additivity_error": float(max_additivity_error),
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "features": features_ranked,
    }

    EXPERIMENTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = EXPERIMENTS_DIR / f"global_shap_{model_key}.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(
        f"Wrote {out_path} (sample_size={len(sample_df)}, "
        f"max_additivity_error={max_additivity_error:.2e})"
    )


if __name__ == "__main__":
    main()
