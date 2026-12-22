"""Graph-based fraud intelligence & explainable network analysis using NetworkX.

Constructs directed, weighted transaction graphs directly from MySQL without
introducing a secondary graph database or using ground-truth fraud labels as inputs.

Node types:
- ACCOUNT: internal bank account (`acct:<AccountNumber>`)
- EXTERNAL_UPI: external UPI recipient (`upi:<ReceiverUPIID>`)
- MERCHANT: e-commerce merchant (`merch:<MerchantID>`), kept separate from
  account-to-account transfers.
"""

from collections import defaultdict
from datetime import datetime, timedelta
from typing import Optional

import networkx as nx

from backend.db_connection import get_connection

# Calibrated thresholds derived from training-split quantiles (99th percentile
# of normal banking activity) to avoid flagging ordinary accounts.
FAN_OUT_DEGREE_THRESHOLD = 18
FAN_IN_DEGREE_THRESHOLD = 10
RAPID_REPEAT_WINDOW_SECONDS = 3600  # 60 minutes
REPEATED_PAIR_MIN_COUNT = 12
MULE_MIN_IN_DEGREE = 5
MULE_MIN_OUT_DEGREE = 5
MULE_MIN_TOTAL_DEGREE = 18
MULE_FLOW_BALANCE_MIN = 0.60


def _parse_as_of(as_of: Optional[str]) -> Optional[datetime]:
    if not as_of:
        return None
    try:
        return datetime.fromisoformat(as_of)
    except ValueError as exc:
        raise ValueError("as_of must be a valid ISO datetime or date (YYYY-MM-DD).") from exc


def _fetch_graph_rows(
    as_of: Optional[datetime] = None,
    window_days: Optional[int] = None,
    strictly_before_id: Optional[int] = None,
) -> list[dict]:
    """Fetch parameterized transaction rows for graph construction."""
    if window_days is not None and (
        not isinstance(window_days, int) or isinstance(window_days, bool) or window_days <= 0
    ):
        raise ValueError("window_days must be a positive integer.")

    conditions = []
    params = []

    if as_of is not None:
        if strictly_before_id is not None:
            conditions.append(
                "(t.TransactionTimestamp < %s OR (t.TransactionTimestamp = %s AND t.TransactionID < %s))"
            )
            params.extend([as_of, as_of, strictly_before_id])
        else:
            conditions.append("t.TransactionTimestamp <= %s")
            params.append(as_of)

        if window_days is not None:
            start_dt = as_of - timedelta(days=window_days)
            conditions.append("t.TransactionTimestamp >= %s")
            params.append(start_dt)
    elif window_days is not None:
        conditions.append(
            "t.TransactionTimestamp >= DATE_SUB((SELECT MAX(TransactionTimestamp) FROM `Transaction`), INTERVAL %s DAY)"
        )
        params.append(window_days)

    query = """
        SELECT
            t.TransactionID,
            t.TransactionTimestamp,
            t.Amount,
            t.SenderAccountNumber,
            t.ReceiverAccountNumber,
            t.ReceiverUPIID,
            tt.TypeName AS TransactionTypeName,
            t.MerchantID,
            m.MerchantName,
            m.Category AS MerchantCategory,
            t.FraudScore,
            t.FraudPrediction,
            t.RiskStatus,
            sa.CustomerID AS SenderCustomerID,
            sa.AccountStatus AS SenderAccountStatus
        FROM `Transaction` t
        JOIN TransactionType tt
            ON t.TransactionTypeID = tt.TransactionTypeID
        JOIN Account sa
            ON t.SenderAccountNumber = sa.AccountNumber
        LEFT JOIN Merchant m
            ON t.MerchantID = m.MerchantID
    """
    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY t.TransactionTimestamp ASC, t.TransactionID ASC"

    conn = get_connection()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(query, tuple(params))
        rows = cur.fetchall()
        cur.close()
        return rows
    finally:
        conn.close()


def build_transaction_graph(
    rows: list[dict],
    include_external_upi: bool = True,
    include_merchants: bool = False,
) -> nx.DiGraph:
    """Construct a directed, weighted NetworkX DiGraph from transaction rows."""
    graph = nx.DiGraph()

    for row in rows:
        tid = int(row["TransactionID"])
        ts = row["TransactionTimestamp"]
        ts_iso = ts.isoformat() if hasattr(ts, "isoformat") else str(ts)
        amount = float(row["Amount"])
        ttype = row["TransactionTypeName"]
        sender_num = int(row["SenderAccountNumber"])
        sender_id = f"acct:{sender_num}"

        if sender_id not in graph:
            graph.add_node(
                sender_id,
                node_type="ACCOUNT",
                account_number=sender_num,
                customer_id=row.get("SenderCustomerID"),
                account_status=row.get("SenderAccountStatus"),
                label=str(sender_num),
                flagged_tx_count=0,
            )
        if row.get("FraudPrediction") == "FRAUDULENT" or row.get("RiskStatus") == "HIGH":
            graph.nodes[sender_id]["flagged_tx_count"] += 1

        target_id = None
        edge_type = None

        if ttype == "P2P_UPI":
            if row.get("ReceiverAccountNumber") is not None:
                recv_num = int(row["ReceiverAccountNumber"])
                target_id = f"acct:{recv_num}"
                edge_type = "P2P_TRANSFER"
                if target_id not in graph:
                    graph.add_node(
                        target_id,
                        node_type="ACCOUNT",
                        account_number=recv_num,
                        label=str(recv_num),
                        flagged_tx_count=0,
                    )
            elif include_external_upi and row.get("ReceiverUPIID"):
                upi = str(row["ReceiverUPIID"]).strip()
                if upi:
                    target_id = f"upi:{upi}"
                    edge_type = "EXTERNAL_UPI"
                    if target_id not in graph:
                        graph.add_node(
                            target_id,
                            node_type="EXTERNAL_UPI",
                            upi_id=upi,
                            label=upi,
                            flagged_tx_count=0,
                        )
        elif include_merchants and ttype == "CNP_ECOM" and row.get("MerchantID") is not None:
            mid = int(row["MerchantID"])
            target_id = f"merch:{mid}"
            edge_type = "MERCHANT_PAYMENT"
            if target_id not in graph:
                graph.add_node(
                    target_id,
                    node_type="MERCHANT",
                    merchant_id=mid,
                    merchant_name=row.get("MerchantName"),
                    merchant_category=row.get("MerchantCategory"),
                    label=row.get("MerchantName") or f"Merchant #{mid}",
                    flagged_tx_count=0,
                )

        if target_id is None:
            continue

        if graph.has_edge(sender_id, target_id):
            edge = graph[sender_id][target_id]
            edge["tx_count"] += 1
            edge["total_amount"] = round(edge["total_amount"] + amount, 2)
            edge["max_amount"] = max(edge["max_amount"], amount)
            if len(edge["transaction_ids"]) < 50:
                edge["transaction_ids"].append(tid)
            edge["timestamps"].append(ts)
            edge["last_ts"] = ts_iso
            if row.get("FraudPrediction") == "FRAUDULENT" or row.get("RiskStatus") == "HIGH":
                edge["flagged_count"] += 1
        else:
            graph.add_edge(
                sender_id,
                target_id,
                edge_type=edge_type,
                tx_count=1,
                total_amount=round(amount, 2),
                max_amount=amount,
                transaction_ids=[tid],
                timestamps=[ts],
                first_ts=ts_iso,
                last_ts=ts_iso,
                flagged_count=1 if (row.get("FraudPrediction") == "FRAUDULENT" or row.get("RiskStatus") == "HIGH") else 0,
            )

    return graph


def _detect_cycles_fast(account_only_graph: nx.DiGraph, max_length: int = 4, limit: int = 50) -> list[list[str]]:
    """Find directed cycles efficiently by restricting to non-trivial SCCs."""
    cycles: list[list[str]] = []
    for scc in nx.strongly_connected_components(account_only_graph):
        if len(scc) < 2:
            continue
        sub = account_only_graph.subgraph(scc)
        for cyc in nx.simple_cycles(sub, length_bound=max_length):
            cycles.append(list(cyc))
            if len(cycles) >= limit:
                return cycles
    return cycles


def _compute_communities(graph: nx.DiGraph) -> tuple[list[set[str]], dict[str, int]]:
    """Detect communities on undirected projection using greedy modularity."""
    if graph.number_of_nodes() == 0 or graph.number_of_edges() == 0:
        return [], {}
    undirected = graph.to_undirected()
    comms = list(nx.community.greedy_modularity_communities(undirected, weight="total_amount"))
    node_to_comm = {}
    for idx, comm in enumerate(comms):
        for n in comm:
            node_to_comm[n] = idx
    return comms, node_to_comm


def _analyze_account_patterns(
    graph: nx.DiGraph,
    pagerank_map: dict[str, float],
    node_to_comm: dict[str, int],
    cycle_nodes: set[str],
) -> list[dict]:
    """Identify explainable suspicious account patterns without labeling normal hubs as fraud."""
    patterns = []

    for node_id, data in graph.nodes(data=True):
        if data.get("node_type") != "ACCOUNT":
            continue

        acct_num = data["account_number"]
        in_deg = graph.in_degree(node_id)
        out_deg = graph.out_degree(node_id)
        w_in = sum(d["total_amount"] for _, _, d in graph.in_edges(node_id, data=True))
        w_out = sum(d["total_amount"] for _, _, d in graph.out_edges(node_id, data=True))

        reasons = []
        pattern_types = []
        risk_points = 0.0

        # 1. High Fan-Out
        if out_deg >= FAN_OUT_DEGREE_THRESHOLD:
            pattern_types.append("HIGH_FAN_OUT")
            reasons.append(f"High outgoing fan-out to {out_deg} distinct counterparties (₹{w_out:,.2f} total)")
            risk_points += min(0.45, 0.20 + (out_deg - FAN_OUT_DEGREE_THRESHOLD) * 0.02)

        # 2. High Fan-In
        if in_deg >= FAN_IN_DEGREE_THRESHOLD:
            pattern_types.append("HIGH_FAN_IN")
            reasons.append(f"High incoming fan-in from {in_deg} distinct senders (₹{w_in:,.2f} total)")
            risk_points += min(0.40, 0.20 + (in_deg - FAN_IN_DEGREE_THRESHOLD) * 0.025)

        # 3. Money-Mule / Pass-Through Relay
        if in_deg >= MULE_MIN_IN_DEGREE and out_deg >= MULE_MIN_OUT_DEGREE and w_in > 0 and w_out > 0:
            flow_ratio = min(w_in, w_out) / max(w_in, w_out)
            if flow_ratio >= MULE_FLOW_BALANCE_MIN and (in_deg + out_deg) >= MULE_MIN_TOTAL_DEGREE:
                pattern_types.append("POTENTIAL_MULE_RELAY")
                reasons.append(
                    f"Pass-through relay pattern: {in_deg} incoming (₹{w_in:,.2f}) and "
                    f"{out_deg} outgoing (₹{w_out:,.2f}), flow balance {flow_ratio:.0%}"
                )
                risk_points += 0.25

        # 4. Circular Fund Transfer
        if node_id in cycle_nodes:
            pattern_types.append("CIRCULAR_TRANSFER")
            reasons.append("Participates in a directed cycle of internal account transfers")
            risk_points += 0.25

        # 5. Repeated Rapid Transfers
        rapid_pairs = 0
        max_pair_count = 0
        for _, target, edata in graph.out_edges(node_id, data=True):
            max_pair_count = max(max_pair_count, edata["tx_count"])
            ts_list = edata.get("timestamps", [])
            if len(ts_list) >= 2:
                for i in range(1, len(ts_list)):
                    delta = (ts_list[i] - ts_list[i - 1]).total_seconds()
                    if 0 <= delta <= RAPID_REPEAT_WINDOW_SECONDS:
                        rapid_pairs += 1
                        break
        if rapid_pairs >= 2 or max_pair_count >= REPEATED_PAIR_MIN_COUNT:
            pattern_types.append("REPEATED_RAPID_TRANSFERS")
            reasons.append(
                f"Repeated transfers to same counterparties (max pair count={max_pair_count}, rapid burst edges={rapid_pairs})"
            )
            risk_points += 0.15

        # 6. Connectivity to Flagged Accounts
        flagged_neighbors = 0
        for nb in set(graph.predecessors(node_id)) | set(graph.successors(node_id)):
            if graph.nodes[nb].get("flagged_tx_count", 0) > 0:
                flagged_neighbors += 1
        if flagged_neighbors > 0:
            pattern_types.append("FLAGGED_NEIGHBOR_EXPOSURE")
            reasons.append(f"Connected to {flagged_neighbors} counterparty node(s) with ML-flagged transactions")
            risk_points += min(0.25, 0.12 * flagged_neighbors)

        if not pattern_types:
            continue

        graph_risk_score = round(min(1.0, risk_points), 4)
        patterns.append({
            "account_number": acct_num,
            "node_id": node_id,
            "pattern_types": pattern_types,
            "primary_pattern": pattern_types[0],
            "graph_risk_score": graph_risk_score,
            "in_degree": in_deg,
            "out_degree": out_deg,
            "weighted_in": round(w_in, 2),
            "weighted_out": round(w_out, 2),
            "pagerank": round(pagerank_map.get(node_id, 0.0), 6),
            "community_id": node_to_comm.get(node_id),
            "flagged_tx_count": data.get("flagged_tx_count", 0),
            "reasons": reasons,
        })

    patterns.sort(key=lambda x: (-x["graph_risk_score"], -(x["in_degree"] + x["out_degree"]), x["account_number"]))
    return patterns


def get_graph_overview(
    as_of: Optional[str] = None,
    window_days: Optional[int] = None,
    include_external_upi: bool = True,
    include_merchants: bool = False,
) -> dict:
    """Return global graph topology metrics, components, cycles, and top suspicious counts."""
    as_of_dt = _parse_as_of(as_of)
    rows = _fetch_graph_rows(as_of=as_of_dt, window_days=window_days)
    graph = build_transaction_graph(
        rows,
        include_external_upi=include_external_upi,
        include_merchants=include_merchants,
    )

    if graph.number_of_nodes() == 0:
        return {
            "node_count": 0,
            "edge_count": 0,
            "transaction_count": 0,
            "account_nodes": 0,
            "external_upi_nodes": 0,
            "merchant_nodes": 0,
            "weakly_connected_components": 0,
            "strongly_connected_components": 0,
            "community_count": 0,
            "cycle_count": 0,
            "cycles_sample": [],
            "suspicious_account_count": 0,
            "top_pagerank_accounts": [],
        }

    acct_only = graph.subgraph(
        [n for n, d in graph.nodes(data=True) if d.get("node_type") == "ACCOUNT"]
    )
    cycles = _detect_cycles_fast(acct_only, max_length=4, limit=25)
    cycle_nodes = {n for cyc in cycles for n in cyc}
    comms, node_to_comm = _compute_communities(graph)
    pr = nx.pagerank(graph, weight="total_amount") if graph.number_of_edges() > 0 else {}
    patterns = _analyze_account_patterns(graph, pr, node_to_comm, cycle_nodes)

    account_nodes = sum(1 for _, d in graph.nodes(data=True) if d.get("node_type") == "ACCOUNT")
    upi_nodes = sum(1 for _, d in graph.nodes(data=True) if d.get("node_type") == "EXTERNAL_UPI")
    merch_nodes = sum(1 for _, d in graph.nodes(data=True) if d.get("node_type") == "MERCHANT")
    wcc = nx.number_weakly_connected_components(graph)
    scc = sum(1 for c in nx.strongly_connected_components(acct_only) if len(c) > 1)

    top_pr = sorted(
        [
            {
                "account_number": graph.nodes[n]["account_number"],
                "pagerank": round(score, 6),
                "in_degree": graph.in_degree(n),
                "out_degree": graph.out_degree(n),
            }
            for n, score in pr.items()
            if graph.nodes[n].get("node_type") == "ACCOUNT"
        ],
        key=lambda x: -x["pagerank"],
    )[:10]

    return {
        "node_count": graph.number_of_nodes(),
        "edge_count": graph.number_of_edges(),
        "transaction_count": len(rows),
        "account_nodes": account_nodes,
        "external_upi_nodes": upi_nodes,
        "merchant_nodes": merch_nodes,
        "weakly_connected_components": wcc,
        "strongly_connected_components": scc,
        "community_count": len(comms),
        "cycle_count": len(cycles),
        "cycles_sample": [[int(n.split(":")[1]) for n in cyc] for cyc in cycles[:10]],
        "suspicious_account_count": len(patterns),
        "top_pagerank_accounts": top_pr,
    }


def get_account_graph_profile(
    account_number: int,
    as_of: Optional[str] = None,
    window_days: Optional[int] = None,
) -> Optional[dict]:
    """Return graph centrality, degrees, cluster, and risk explanation for one account."""
    if not isinstance(account_number, int) or isinstance(account_number, bool) or account_number <= 0:
        raise ValueError("account_number must be a positive integer.")

    as_of_dt = _parse_as_of(as_of)
    rows = _fetch_graph_rows(as_of=as_of_dt, window_days=window_days)
    graph = build_transaction_graph(rows, include_external_upi=True, include_merchants=False)

    node_id = f"acct:{account_number}"
    if node_id not in graph:
        # Check whether account exists at all in DB
        conn = get_connection()
        try:
            cur = conn.cursor(dictionary=True)
            cur.execute("SELECT AccountNumber FROM Account WHERE AccountNumber = %s", (account_number,))
            exists = cur.fetchone()
            cur.close()
        finally:
            conn.close()
        if exists is None:
            return None
        return {
            "account_number": account_number,
            "node_id": node_id,
            "in_degree": 0,
            "out_degree": 0,
            "weighted_in": 0.0,
            "weighted_out": 0.0,
            "degree_centrality": 0.0,
            "pagerank": 0.0,
            "community_id": None,
            "in_cycle": False,
            "graph_risk_score": 0.0,
            "pattern_types": [],
            "reasons": ["No P2P transfer activity found in the selected window."],
            "repeated_counterparties": [],
        }

    acct_only = graph.subgraph(
        [n for n, d in graph.nodes(data=True) if d.get("node_type") == "ACCOUNT"]
    )
    cycles = _detect_cycles_fast(acct_only, max_length=4, limit=25)
    cycle_nodes = {n for cyc in cycles for n in cyc}
    _, node_to_comm = _compute_communities(graph)
    pr = nx.pagerank(graph, weight="total_amount") if graph.number_of_edges() > 0 else {}
    deg_cent = nx.degree_centrality(graph)

    patterns = _analyze_account_patterns(graph, pr, node_to_comm, cycle_nodes)
    match = next((p for p in patterns if p["account_number"] == account_number), None)

    in_deg = graph.in_degree(node_id)
    out_deg = graph.out_degree(node_id)
    w_in = round(sum(d["total_amount"] for _, _, d in graph.in_edges(node_id, data=True)), 2)
    w_out = round(sum(d["total_amount"] for _, _, d in graph.out_edges(node_id, data=True)), 2)

    repeated = []
    for _, target, edata in graph.out_edges(node_id, data=True):
        if edata["tx_count"] >= 2:
            repeated.append({
                "direction": "OUTGOING",
                "counterparty_id": target,
                "counterparty_label": graph.nodes[target]["label"],
                "counterparty_type": graph.nodes[target]["node_type"],
                "tx_count": edata["tx_count"],
                "total_amount": edata["total_amount"],
            })
    for source, _, edata in graph.in_edges(node_id, data=True):
        if edata["tx_count"] >= 2:
            repeated.append({
                "direction": "INCOMING",
                "counterparty_id": source,
                "counterparty_label": graph.nodes[source]["label"],
                "counterparty_type": graph.nodes[source]["node_type"],
                "tx_count": edata["tx_count"],
                "total_amount": edata["total_amount"],
            })
    repeated.sort(key=lambda x: -x["tx_count"])

    return {
        "account_number": account_number,
        "node_id": node_id,
        "in_degree": in_deg,
        "out_degree": out_deg,
        "weighted_in": w_in,
        "weighted_out": w_out,
        "degree_centrality": round(deg_cent.get(node_id, 0.0), 6),
        "pagerank": round(pr.get(node_id, 0.0), 6),
        "community_id": node_to_comm.get(node_id),
        "in_cycle": node_id in cycle_nodes,
        "graph_risk_score": match["graph_risk_score"] if match else 0.0,
        "pattern_types": match["pattern_types"] if match else [],
        "reasons": match["reasons"] if match else ["Account degree and flow fall within normal baseline thresholds."],
        "repeated_counterparties": repeated[:15],
    }


def get_account_neighbors(
    account_number: int,
    depth: int = 1,
    as_of: Optional[str] = None,
    window_days: Optional[int] = None,
    include_merchants: bool = True,
    limit: int = 50,
) -> dict:
    """Return ego-network nodes and directed weighted edges around an account."""
    if not isinstance(account_number, int) or isinstance(account_number, bool) or account_number <= 0:
        raise ValueError("account_number must be a positive integer.")
    if not isinstance(depth, int) or isinstance(depth, bool) or depth not in (1, 2):
        raise ValueError("depth must be 1 or 2.")
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 200:
        raise ValueError("limit must be between 1 and 200.")

    as_of_dt = _parse_as_of(as_of)
    rows = _fetch_graph_rows(as_of=as_of_dt, window_days=window_days)
    graph = build_transaction_graph(
        rows,
        include_external_upi=True,
        include_merchants=include_merchants,
    )

    center = f"acct:{account_number}"
    if center not in graph:
        return {"center_node": center, "nodes": [], "edges": [], "truncated": False}

    # BFS up to depth (undirected reachability) prioritizing highest-weight edges
    visited = {center}
    frontier = {center}
    for _ in range(depth):
        next_frontier = set()
        for n in frontier:
            neighbors = list(graph.successors(n)) + list(graph.predecessors(n))
            for nb in neighbors:
                if nb not in visited:
                    next_frontier.add(nb)
        visited.update(next_frontier)
        frontier = next_frontier

    # Cap total nodes to keep visualization clean
    if len(visited) > limit:
        # Rank non-center nodes by total edge weight incident to visited set
        others = [n for n in visited if n != center]
        others.sort(
            key=lambda n: -(
                sum(d["total_amount"] for _, _, d in graph.in_edges(n, data=True))
                + sum(d["total_amount"] for _, _, d in graph.out_edges(n, data=True))
            )
        )
        visited = {center} | set(others[: limit - 1])
        truncated = True
    else:
        truncated = False

    sub = graph.subgraph(visited)
    nodes = [
        {
            "id": nid,
            "node_type": data.get("node_type"),
            "label": data.get("label", nid),
            "account_number": data.get("account_number"),
            "flagged_tx_count": data.get("flagged_tx_count", 0),
            "in_degree": sub.in_degree(nid),
            "out_degree": sub.out_degree(nid),
            "is_center": nid == center,
        }
        for nid, data in sub.nodes(data=True)
    ]
    edges = [
        {
            "source": u,
            "target": v,
            "edge_type": edata["edge_type"],
            "tx_count": edata["tx_count"],
            "total_amount": edata["total_amount"],
            "flagged_count": edata["flagged_count"],
            "transaction_ids": edata["transaction_ids"][:10],
            "last_ts": edata["last_ts"],
        }
        for u, v, edata in sub.edges(data=True)
    ]
    return {"center_node": center, "nodes": nodes, "edges": edges, "truncated": truncated}


def get_graph_clusters(
    as_of: Optional[str] = None,
    window_days: Optional[int] = None,
    include_merchants: bool = False,
    limit: int = 20,
    offset: int = 0,
) -> dict:
    """Return detected transaction communities ranked by size and flagged exposure."""
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 100:
        raise ValueError("limit must be between 1 and 100.")
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise ValueError("offset must be non-negative.")

    as_of_dt = _parse_as_of(as_of)
    rows = _fetch_graph_rows(as_of=as_of_dt, window_days=window_days)
    graph = build_transaction_graph(rows, include_external_upi=True, include_merchants=include_merchants)
    comms, _ = _compute_communities(graph)

    clusters = []
    for cid, members in enumerate(comms):
        sub = graph.subgraph(members)
        acct_members = [
            graph.nodes[n]["account_number"]
            for n in members
            if graph.nodes[n].get("node_type") == "ACCOUNT"
        ]
        flagged_nodes = sum(1 for n in members if graph.nodes[n].get("flagged_tx_count", 0) > 0)
        total_vol = round(sum(d["total_amount"] for _, _, d in sub.edges(data=True)), 2)
        total_tx = sum(d["tx_count"] for _, _, d in sub.edges(data=True))
        clusters.append({
            "community_id": cid,
            "node_count": len(members),
            "account_count": len(acct_members),
            "edge_count": sub.number_of_edges(),
            "total_transactions": total_tx,
            "total_amount": total_vol,
            "flagged_node_count": flagged_nodes,
            "sample_accounts": sorted(acct_members)[:8],
        })

    clusters.sort(key=lambda c: (-c["flagged_node_count"], -c["total_amount"], -c["node_count"]))
    paged = clusters[offset : offset + limit]
    return {"clusters": paged, "count": len(paged), "total": len(clusters), "limit": limit, "offset": offset}


def get_suspicious_patterns(
    as_of: Optional[str] = None,
    window_days: Optional[int] = None,
    include_merchants: bool = False,
    pattern_type: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """Return explainable suspicious account patterns with pagination."""
    if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= 200:
        raise ValueError("limit must be between 1 and 200.")
    if not isinstance(offset, int) or isinstance(offset, bool) or offset < 0:
        raise ValueError("offset must be non-negative.")

    as_of_dt = _parse_as_of(as_of)
    rows = _fetch_graph_rows(as_of=as_of_dt, window_days=window_days)
    graph = build_transaction_graph(rows, include_external_upi=True, include_merchants=include_merchants)

    if graph.number_of_nodes() == 0:
        return {"patterns": [], "count": 0, "total": 0, "limit": limit, "offset": offset}

    acct_only = graph.subgraph(
        [n for n, d in graph.nodes(data=True) if d.get("node_type") == "ACCOUNT"]
    )
    cycles = _detect_cycles_fast(acct_only, max_length=4, limit=25)
    cycle_nodes = {n for cyc in cycles for n in cyc}
    _, node_to_comm = _compute_communities(graph)
    pr = nx.pagerank(graph, weight="total_amount") if graph.number_of_edges() > 0 else {}
    patterns = _analyze_account_patterns(graph, pr, node_to_comm, cycle_nodes)

    if pattern_type:
        patterns = [p for p in patterns if pattern_type in p["pattern_types"]]

    paged = patterns[offset : offset + limit]
    return {"patterns": paged, "count": len(paged), "total": len(patterns), "limit": limit, "offset": offset}


def _evaluate_transaction_graph_rules(
    s_out_deg: int,
    r_in_deg: int,
    is_reciprocal: bool,
    pair_count: int,
    is_new_target_active_sender: bool,
) -> dict:
    """Evaluate strictly prior transaction graph rules and expose rule-level breakdown."""
    rule_specs = [
        (
            "G_HIGH_FAN_OUT",
            f"Sender already has high prior fan-out ({s_out_deg} distinct receivers)",
            0.30,
            s_out_deg >= FAN_OUT_DEGREE_THRESHOLD,
        ),
        (
            "G_HIGH_FAN_IN",
            f"Receiver has high prior fan-in ({r_in_deg} distinct senders)",
            0.30,
            r_in_deg >= FAN_IN_DEGREE_THRESHOLD,
        ),
        (
            "G_RECIPROCAL_EDGE",
            "Reciprocal transfer edge exists (receiver previously sent funds to sender)",
            0.20,
            is_reciprocal,
        ),
        (
            "G_REPEATED_PAIR",
            f"Repeated transfer pair ({pair_count} prior transfers on this link)",
            0.15,
            pair_count >= 4,
        ),
        (
            "G_NEW_COUNTERPARTY_ACTIVE",
            "New counterparty for an active sender account",
            0.10,
            is_new_target_active_sender,
        ),
    ]

    reasons = []
    raw_score = 0.0
    fired_rules = []
    for rule_id, reason_text, weight, fired in rule_specs:
        if fired:
            reasons.append(reason_text)
            raw_score += weight
            fired_rules.append({
                "rule_id": rule_id,
                "label": reason_text,
                "weight": weight,
            })

    clamped = raw_score > 1.0
    scale = (1.0 / raw_score) if clamped else 1.0
    for rule in fired_rules:
        rule["effective_weight"] = round(rule["weight"] * scale, 6)

    if not reasons:
        reasons.append("Prior graph neighborhood shows normal transfer topology.")

    return {
        "graph_risk_score": round(min(1.0, raw_score), 4),
        "raw_score": round(raw_score, 6),
        "clamped": clamped,
        "rules": fired_rules,
        "reasons": reasons,
    }


def _compute_transaction_graph_context_full(
    transaction_id: int, window_days: Optional[int] = None
) -> Optional[dict]:
    """Compute strictly prior-only graph risk indicators, rule breakdown, and explanations."""
    if not isinstance(transaction_id, int) or isinstance(transaction_id, bool) or transaction_id <= 0:
        raise ValueError("transaction_id must be a positive integer.")

    conn = get_connection()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            """
            SELECT
                t.TransactionID,
                t.TransactionTimestamp,
                t.Amount,
                t.SenderAccountNumber,
                t.ReceiverAccountNumber,
                t.ReceiverUPIID,
                tt.TypeName AS TransactionTypeName,
                t.MerchantID,
                m.MerchantName
            FROM `Transaction` t
            JOIN TransactionType tt
                ON t.TransactionTypeID = tt.TransactionTypeID
            LEFT JOIN Merchant m
                ON t.MerchantID = m.MerchantID
            WHERE t.TransactionID = %s
            """,
            (transaction_id,),
        )
        txn = cur.fetchone()
        cur.close()
    finally:
        conn.close()

    if txn is None:
        return None

    ts = txn["TransactionTimestamp"]
    prior_rows = _fetch_graph_rows(
        as_of=ts,
        window_days=window_days,
        strictly_before_id=transaction_id,
    )
    graph = build_transaction_graph(prior_rows, include_external_upi=True, include_merchants=False)

    sender_num = int(txn["SenderAccountNumber"])
    sender_id = f"acct:{sender_num}"
    s_out_deg = graph.out_degree(sender_id) if sender_id in graph else 0
    s_in_deg = graph.in_degree(sender_id) if sender_id in graph else 0
    s_w_out = round(sum(d["total_amount"] for _, _, d in graph.out_edges(sender_id, data=True)), 2) if sender_id in graph else 0.0
    s_w_in = round(sum(d["total_amount"] for _, _, d in graph.in_edges(sender_id, data=True)), 2) if sender_id in graph else 0.0

    target_id = None
    if txn["TransactionTypeName"] == "P2P_UPI":
        if txn.get("ReceiverAccountNumber") is not None:
            target_id = f"acct:{int(txn['ReceiverAccountNumber'])}"
        elif txn.get("ReceiverUPIID"):
            target_id = f"upi:{str(txn['ReceiverUPIID']).strip()}"

    r_in_deg = graph.in_degree(target_id) if (target_id and target_id in graph) else 0
    pair_count = graph[sender_id][target_id]["tx_count"] if (target_id and graph.has_edge(sender_id, target_id)) else 0
    is_reciprocal = bool(target_id and graph.has_edge(target_id, sender_id))
    is_new_target_active_sender = bool(target_id and target_id not in graph and s_out_deg >= 5)

    rule_eval = _evaluate_transaction_graph_rules(
        s_out_deg=s_out_deg,
        r_in_deg=r_in_deg,
        is_reciprocal=is_reciprocal,
        pair_count=pair_count,
        is_new_target_active_sender=is_new_target_active_sender,
    )

    return {
        "transaction_id": transaction_id,
        "as_of_timestamp": ts.isoformat() if hasattr(ts, "isoformat") else str(ts),
        "transaction_type": txn["TransactionTypeName"],
        "sender_account_number": sender_num,
        "target_node": target_id,
        "prior_graph_nodes": graph.number_of_nodes(),
        "prior_graph_edges": graph.number_of_edges(),
        "sender_out_degree": s_out_deg,
        "sender_in_degree": s_in_deg,
        "sender_weighted_out": s_w_out,
        "sender_weighted_in": s_w_in,
        "receiver_in_degree": r_in_deg,
        "prior_pair_tx_count": pair_count,
        "is_reciprocal_edge": is_reciprocal,
        "graph_risk_score": rule_eval["graph_risk_score"],
        "reasons": rule_eval["reasons"],
        "_breakdown": {
            "raw_score": rule_eval["raw_score"],
            "clamped": rule_eval["clamped"],
            "graph_risk_score": rule_eval["graph_risk_score"],
            "rules": rule_eval["rules"],
        },
    }


def get_transaction_graph_breakdown(
    transaction_id: int, window_days: Optional[int] = None
) -> Optional[dict]:
    """Return graph risk score with fired rules and proportional clamping metadata."""
    full = _compute_transaction_graph_context_full(transaction_id, window_days=window_days)
    if full is None:
        return None
    return full["_breakdown"]


def get_transaction_graph_context(transaction_id: int, window_days: Optional[int] = None) -> Optional[dict]:
    """Compute strictly prior-only graph risk indicators & explanations for one transaction.

    Leak-free by design: builds the graph strictly from transactions BEFORE
    (TransactionTimestamp, TransactionID) of the target transaction.
    """
    full = _compute_transaction_graph_context_full(transaction_id, window_days=window_days)
    if full is None:
        return None
    full.pop("_breakdown", None)
    return full
