"""Strictly chronological, leak-free temporal graph feature engineering.

Builds transaction-level graph features in a single forward pass sorted by
(TransactionTimestamp, TransactionID). For each transaction t, features are
read from the graph constructed ONLY from transactions strictly before t.
Ground-truth labels (IsFraud, Scenario, Pattern) and post-event columns are
never read or used.

Channel separation:
- P2P_UPI internal transfers: acct:<Sender> -> acct:<Receiver>
- P2P_UPI external UPI transfers: acct:<Sender> -> upi:<ReceiverUPIID>
- CNP_ECOM merchant payments: acct:<Sender> -> merch:<MerchantID> (kept in a
  separate merchant-interaction view, never conflated with account transfers).
"""
from collections import defaultdict
import numpy as np
import pandas as pd

TEMPORAL_GRAPH_FEATURES = [
    "graph_sender_out_degree",
    "graph_sender_in_degree",
    "graph_sender_weighted_out",
    "graph_sender_weighted_in",
    "graph_receiver_in_degree",
    "graph_receiver_weighted_in",
    "graph_pair_tx_count",
    "graph_is_reciprocal_edge",
    "graph_shared_neighbor_count",
    "graph_sender_fanout_ratio",
    "graph_receiver_fanin_ratio",
    "graph_sender_merchant_degree",
]


def _target_node_key(row) -> str | None:
    if row["TransactionTypeName"] == "P2P_UPI":
        if pd.notna(row["ReceiverAccountNumber"]):
            return f"acct:{int(row['ReceiverAccountNumber'])}"
        if pd.notna(row["ReceiverUPIID"]) and str(row["ReceiverUPIID"]).strip():
            return f"upi:{str(row['ReceiverUPIID']).strip()}"
        return None
    if pd.notna(row["MerchantID"]):
        return f"merch:{int(row['MerchantID'])}"
    return None


def build_temporal_graph_features(raw: pd.DataFrame) -> pd.DataFrame:
    """Compute strictly prior-only graph features for every row in `raw`."""
    if raw.empty:
        out = pd.DataFrame(columns=["TransactionID"] + TEMPORAL_GRAPH_FEATURES)
        return out

    df = raw.copy()
    df["TransactionTimestamp"] = pd.to_datetime(df["TransactionTimestamp"])
    df = df.sort_values(["TransactionTimestamp", "TransactionID"]).reset_index(drop=True)

    # Directed transfer adjacency (P2P_UPI: acct -> acct/upi)
    out_neighbors: dict[str, set[str]] = defaultdict(set)
    in_neighbors: dict[str, set[str]] = defaultdict(set)
    weighted_out: dict[str, float] = defaultdict(float)
    weighted_in: dict[str, float] = defaultdict(float)
    pair_counts: dict[tuple[str, str], int] = defaultdict(int)

    # Separate bipartite merchant adjacency (CNP_ECOM: acct -> merch)
    sender_merchants: dict[str, set[str]] = defaultdict(set)

    rows_out = {col: np.zeros(len(df), dtype=float) for col in TEMPORAL_GRAPH_FEATURES}

    for idx, row in df.iterrows():
        sender = f"acct:{int(row['SenderAccountNumber'])}"
        amount = float(row["Amount"])
        ttype = row["TransactionTypeName"]
        target = _target_node_key(row)

        # 1. Read strictly prior graph state BEFORE adding current transaction
        s_out = out_neighbors[sender]
        s_in = in_neighbors[sender]
        s_out_deg = len(s_out)
        s_in_deg = len(s_in)
        s_w_out = weighted_out[sender]
        s_w_in = weighted_in[sender]

        rows_out["graph_sender_out_degree"][idx] = s_out_deg
        rows_out["graph_sender_in_degree"][idx] = s_in_deg
        rows_out["graph_sender_weighted_out"][idx] = s_w_out
        rows_out["graph_sender_weighted_in"][idx] = s_w_in
        rows_out["graph_sender_fanout_ratio"][idx] = s_out_deg / (s_in_deg + 1.0)
        rows_out["graph_sender_merchant_degree"][idx] = len(sender_merchants[sender])

        if target is not None and ttype == "P2P_UPI":
            r_in = in_neighbors[target]
            r_out = out_neighbors[target]
            r_in_deg = len(r_in)
            r_out_deg = len(r_out)

            rows_out["graph_receiver_in_degree"][idx] = r_in_deg
            rows_out["graph_receiver_weighted_in"][idx] = weighted_in[target]
            rows_out["graph_pair_tx_count"][idx] = pair_counts[(sender, target)]
            rows_out["graph_is_reciprocal_edge"][idx] = 1.0 if (sender in r_out) else 0.0
            rows_out["graph_receiver_fanin_ratio"][idx] = r_in_deg / (r_out_deg + 1.0)

            s_all = s_out | s_in
            r_all = r_out | r_in
            rows_out["graph_shared_neighbor_count"][idx] = len(s_all & r_all)

            # 2. Update transfer graph state AFTER extracting features
            out_neighbors[sender].add(target)
            in_neighbors[target].add(sender)
            weighted_out[sender] += amount
            weighted_in[target] += amount
            pair_counts[(sender, target)] += 1
        elif target is not None and ttype == "CNP_ECOM":
            sender_merchants[sender].add(target)

    result = pd.DataFrame({"TransactionID": df["TransactionID"].to_numpy()})
    for col in TEMPORAL_GRAPH_FEATURES:
        result[col] = rows_out[col]
    return result
