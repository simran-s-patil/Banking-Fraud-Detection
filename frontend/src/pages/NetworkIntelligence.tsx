/**
 * Transaction Network Intelligence Module
 * Powered by NetworkX graph analytics, temporal leak-free indicators,
 * and hybrid ML + behavioural + graph risk explanations.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Network, Search, ShieldAlert, GitBranch, Layers } from 'lucide-react'
import { Card, CardHeader, CardBody } from '../components/ui/Card'
import KPICard from '../components/ui/KPICard'
import Badge from '../components/ui/Badge'
import ApiError from '../components/ui/ApiError'
import EmptyState from '../components/ui/EmptyState'
import { Spinner } from '../components/ui/Spinner'
import NetworkGraphCanvas from '../components/graph/NetworkGraphCanvas'
import {
  fetchAccountGraphProfile,
  fetchAccountNeighbors,
  fetchGraphClusters,
  fetchGraphOverview,
  fetchHybridTransactionAssessment,
  fetchSuspiciousPatterns,
  type AccountGraphProfile,
  type AccountNeighborsResponse,
  type GraphCluster,
  type GraphOverview,
  type HybridTransactionAssessment,
  type SuspiciousPatternItem,
} from '../api/graph'

export default function NetworkIntelligence() {
  const [overview, setOverview] = useState<GraphOverview | null>(null)
  const [patterns, setPatterns] = useState<SuspiciousPatternItem[]>([])
  const [patternsTotal, setPatternsTotal] = useState<number>(0)
  const [clusters, setClusters] = useState<GraphCluster[]>([])
  const [clustersTotal, setClustersTotal] = useState<number>(0)
  const [selectedAccount, setSelectedAccount] = useState<string>('100000000200')
  const [accountInput, setAccountInput] = useState<string>('100000000200')
  const [txnInput, setTxnInput] = useState<string>('19704')

  const [windowDays, setWindowDays] = useState<string>('')
  const [depth, setDepth] = useState<number>(1)
  const [includeMerchants, setIncludeMerchants] = useState<boolean>(false)
  const [patternFilter, setPatternFilter] = useState<string>('')
  const [activeTab, setActiveTab] = useState<'graph' | 'patterns' | 'clusters'>('graph')

  const [accountProfile, setAccountProfile] = useState<AccountGraphProfile | null>(null)
  const [neighbors, setNeighbors] = useState<AccountNeighborsResponse | null>(null)
  const [hybridTxn, setHybridTxn] = useState<HybridTransactionAssessment | null>(null)

  const [loadingGlobal, setLoadingGlobal] = useState(true)
  const [loadingFocus, setLoadingFocus] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const windowParam = windowDays ? Number(windowDays) : undefined

  async function loadGlobal() {
    setLoadingGlobal(true)
    setError(null)
    try {
      const [ov, pats, cls] = await Promise.all([
        fetchGraphOverview({ window_days: windowParam, include_merchants: includeMerchants }),
        fetchSuspiciousPatterns({
          window_days: windowParam,
          include_merchants: includeMerchants,
          pattern_type: patternFilter || undefined,
          limit: 25,
        }),
        fetchGraphClusters({
          window_days: windowParam,
          include_merchants: includeMerchants,
          limit: 15,
        }),
      ])
      setOverview(ov)
      setPatterns(pats.patterns)
      setPatternsTotal(pats.total)
      setClusters(cls.clusters)
      setClustersTotal(cls.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load graph overview.')
    } finally {
      setLoadingGlobal(false)
    }
  }

  async function loadAccountFocus(acctNum: string) {
    const parsed = Number(acctNum)
    if (!Number.isInteger(parsed) || parsed <= 0) return
    setLoadingFocus(true)
    setError(null)
    try {
      const [prof, nbr] = await Promise.all([
        fetchAccountGraphProfile(parsed, { window_days: windowParam }),
        fetchAccountNeighbors(parsed, {
          depth,
          window_days: windowParam,
          include_merchants: includeMerchants,
          limit: 40,
        }),
      ])
      setAccountProfile(prof)
      setNeighbors(nbr)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load account graph.')
    } finally {
      setLoadingFocus(false)
    }
  }

  async function loadTransactionHybrid(tidStr: string) {
    const parsed = Number(tidStr)
    if (!Number.isInteger(parsed) || parsed <= 0) return
    try {
      const res = await fetchHybridTransactionAssessment(parsed)
      setHybridTxn(res)
    } catch {
      setHybridTxn(null)
    }
  }

  useEffect(() => {
    void loadGlobal()
  }, [windowDays, includeMerchants, patternFilter])

  useEffect(() => {
    void loadAccountFocus(selectedAccount)
  }, [selectedAccount, windowDays, depth, includeMerchants])

  useEffect(() => {
    void loadTransactionHybrid(txnInput)
  }, [])

  function handleInspectAccount(e: React.FormEvent) {
    e.preventDefault()
    const clean = accountInput.trim()
    if (!clean) return
    setSelectedAccount(clean)
    setActiveTab('graph')
  }

  function handleInspectTransaction(e: React.FormEvent) {
    e.preventDefault()
    void loadTransactionHybrid(txnInput.trim())
  }

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-sentinel-primaryTint border border-sky-200">
            <Network className="w-4 h-4 text-sentinel-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-sentinel-textPrimary">
              Transaction Network Intelligence
            </h2>
            <p className="text-xs text-sentinel-textSecondary">
              Directed weighted account graphs, cycle &amp; mule-relay detection, and hybrid ML + behavioural + graph explanations
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Time window"
            value={windowDays}
            onChange={e => setWindowDays(e.target.value)}
            className="select h-8 text-xs w-40"
          >
            <option value="">All Time (2025)</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
            <option value="180">Last 180 Days</option>
          </select>
          <select
            aria-label="Hop depth"
            value={depth}
            onChange={e => setDepth(Number(e.target.value))}
            className="select h-8 text-xs w-28"
          >
            <option value={1}>1-Hop Ego</option>
            <option value={2}>2-Hop Ego</option>
          </select>
          <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded bg-white border border-sentinel-borderStrong text-xs text-sentinel-textPrimary cursor-pointer">
            <input
              type="checkbox"
              checked={includeMerchants}
              onChange={e => setIncludeMerchants(e.target.checked)}
              className="rounded border-sentinel-borderStrong"
            />
            Show Merchants
          </label>
        </div>
      </div>

      {error && <ApiError type="error" message={error} />}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KPICard
          title="Graph Nodes"
          value={overview ? overview.node_count.toLocaleString('en-IN') : '—'}
          subtitle={
            overview
              ? `${overview.account_nodes.toLocaleString('en-IN')} accounts · ${overview.external_upi_nodes.toLocaleString('en-IN')} UPI · ${overview.merchant_nodes.toLocaleString('en-IN')} merchants`
              : 'Loading…'
          }
          icon={<Network className="w-4 h-4" />}
          color="sky"
          loading={loadingGlobal}
        />
        <KPICard
          title="Directed Edges"
          value={overview ? overview.edge_count.toLocaleString('en-IN') : '—'}
          subtitle={
            overview
              ? `${overview.transaction_count.toLocaleString('en-IN')} txns (${includeMerchants ? 'incl. merchants' : 'P2P + UPI'})`
              : 'Loading…'
          }
          icon={<GitBranch className="w-4 h-4" />}
          color="sky"
          loading={loadingGlobal}
        />
        <KPICard
          title="Communities"
          value={overview ? overview.community_count.toLocaleString('en-IN') : '—'}
          subtitle={overview ? `${overview.weakly_connected_components} weak components` : 'Loading…'}
          icon={<Layers className="w-4 h-4" />}
          color="emerald"
          loading={loadingGlobal}
        />
        <KPICard
          title="Directed Cycles"
          value={overview ? overview.cycle_count.toLocaleString('en-IN') : '—'}
          subtitle={overview ? `${overview.strongly_connected_components} non-trivial SCC` : 'Loading…'}
          icon={<ShieldAlert className="w-4 h-4" />}
          color={overview && overview.cycle_count > 0 ? 'amber' : 'emerald'}
          loading={loadingGlobal}
        />
        <KPICard
          title="Flagged Hub Accounts"
          value={overview ? overview.suspicious_account_count.toLocaleString('en-IN') : '—'}
          subtitle="Calibrated structural alerts"
          icon={<ShieldAlert className="w-4 h-4" />}
          color={overview && overview.suspicious_account_count > 0 ? 'red' : 'emerald'}
          loading={loadingGlobal}
        />
      </div>

      {/* Search Bar */}
      <Card>
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form onSubmit={handleInspectAccount} className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="graph_acct" className="block text-xs font-semibold text-sentinel-textPrimary mb-1">
                  Inspect Account Ego-Network
                </label>
                <input
                  id="graph_acct"
                  type="number"
                  min="1"
                  value={accountInput}
                  onChange={e => setAccountInput(e.target.value)}
                  placeholder="e.g. 100000000200"
                  className="input font-mono"
                />
              </div>
              <button type="submit" className="btn-primary">
                <Search className="w-3.5 h-3.5" />
                Inspect Account
              </button>
            </form>

            <form onSubmit={handleInspectTransaction} className="flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="hybrid_txn" className="block text-xs font-semibold text-sentinel-textPrimary mb-1">
                  Hybrid Transaction Risk &amp; Explanation
                </label>
                <input
                  id="hybrid_txn"
                  type="number"
                  min="1"
                  value={txnInput}
                  onChange={e => setTxnInput(e.target.value)}
                  placeholder="e.g. 19704"
                  className="input font-mono"
                />
              </div>
              <button type="submit" className="btn-secondary">
                <Search className="w-3.5 h-3.5" />
                Assess Txn
              </button>
            </form>
          </div>
        </CardBody>
      </Card>

      {/* Main Two-Pane Analytical Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 7 Cols: Interactive Graph / Suspicious Patterns / Clusters */}
        <div className="xl:col-span-7 space-y-5">
          <Card>
            <CardHeader
              title="Network Explorer"
              subtitle={`Focused on Account ${selectedAccount}`}
              action={
                <div className="flex items-center gap-1">
                  {(['graph', 'patterns', 'clusters'] as const).map(tab => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                        activeTab === tab
                          ? 'bg-sentinel-primary text-white border-sentinel-primary'
                          : 'bg-white text-sentinel-textSecondary border-sentinel-borderStrong hover:bg-sentinel-well'
                      }`}
                    >
                      {tab === 'graph'
                        ? 'Relationship Graph'
                        : tab === 'patterns'
                          ? `Suspicious (${patternsTotal})`
                          : `Clusters (${clustersTotal})`}
                    </button>
                  ))}
                </div>
              }
            />
            <CardBody>
              {activeTab === 'graph' ? (
                loadingFocus ? (
                  <div className="flex items-center justify-center h-[360px]">
                    <Spinner />
                  </div>
                ) : (
                  <NetworkGraphCanvas
                    nodes={neighbors?.nodes ?? []}
                    edges={neighbors?.edges ?? []}
                    onSelectAccount={acct => {
                      setAccountInput(String(acct))
                      setSelectedAccount(String(acct))
                    }}
                  />
                )
              ) : activeTab === 'patterns' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label="Filter pattern type"
                      value={patternFilter}
                      onChange={e => setPatternFilter(e.target.value)}
                      className="select h-8 text-xs w-64"
                    >
                      <option value="">All Pattern Types</option>
                      <option value="HIGH_FAN_OUT">High Fan-Out</option>
                      <option value="HIGH_FAN_IN">High Fan-In</option>
                      <option value="POTENTIAL_MULE_RELAY">Potential Mule Relay</option>
                      <option value="CIRCULAR_TRANSFER">Circular Transfer</option>
                      <option value="REPEATED_RAPID_TRANSFERS">Repeated Rapid Transfers</option>
                      <option value="FLAGGED_NEIGHBOR_EXPOSURE">Flagged Neighbor Exposure</option>
                    </select>
                  </div>
                  {patterns.length === 0 ? (
                    <EmptyState title="No suspicious patterns" message="No accounts exceeded calibrated thresholds." />
                  ) : (
                    <div className="table-container border border-sentinel-borderDefault rounded-lg">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Account</th>
                            <th>Primary Pattern</th>
                            <th className="text-right">In / Out</th>
                            <th className="text-right">Graph Risk</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {patterns.map(p => (
                            <tr key={p.account_number}>
                              <td className="font-mono font-medium text-sentinel-textPrimary">
                                {p.account_number}
                              </td>
                              <td className="text-xs">
                                <Badge value={p.primary_pattern} />
                              </td>
                              <td className="text-right font-mono text-xs text-sentinel-textSecondary">
                                {p.in_degree} / {p.out_degree}
                              </td>
                              <td className="text-right font-mono font-semibold text-sentinel-textPrimary">
                                {p.graph_risk_score.toFixed(2)}
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAccountInput(String(p.account_number))
                                    setSelectedAccount(String(p.account_number))
                                    setActiveTab('graph')
                                  }}
                                  className="text-xs text-sentinel-primary hover:underline font-medium"
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <div className="table-container border border-sentinel-borderDefault rounded-lg">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Cluster</th>
                        <th className="text-right">Accounts</th>
                        <th className="text-right">Txns</th>
                        <th className="text-right">Volume</th>
                        <th className="text-right">Flagged</th>
                        <th>Sample Account</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clusters.map(c => (
                        <tr key={c.community_id}>
                          <td className="font-mono text-xs font-semibold">C-{c.community_id}</td>
                          <td className="text-right font-mono text-xs">{c.account_count}</td>
                          <td className="text-right font-mono text-xs">{c.total_transactions}</td>
                          <td className="text-right font-mono text-xs">
                            ₹{c.total_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </td>
                          <td className="text-right font-mono text-xs">
                            {c.flagged_node_count > 0 ? (
                              <span className="text-risk-critical font-semibold">{c.flagged_node_count}</span>
                            ) : '0'}
                          </td>
                          <td>
                            {c.sample_accounts[0] ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const a = String(c.sample_accounts[0])
                                  setAccountInput(a)
                                  setSelectedAccount(a)
                                  setActiveTab('graph')
                                }}
                                className="font-mono text-xs text-sentinel-primary hover:underline"
                              >
                                {c.sample_accounts[0]}
                              </button>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Transaction Flow Edges Table */}
          {neighbors && neighbors.edges.length > 0 && (
            <Card>
              <CardHeader
                title="Directed Transaction Flows"
                subtitle={`${neighbors.edges.length} aggregated edge${neighbors.edges.length === 1 ? '' : 's'} in current subgraph`}
              />
              <CardBody className="p-0">
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Source → Target</th>
                        <th>Channel</th>
                        <th className="text-right">Count</th>
                        <th className="text-right">Total Amount</th>
                        <th>Sample Txn</th>
                      </tr>
                    </thead>
                    <tbody>
                      {neighbors.edges.slice(0, 15).map(e => (
                        <tr key={`${e.source}-${e.target}`}>
                          <td className="font-mono text-xs text-sentinel-textPrimary">
                            {e.source} → {e.target}
                          </td>
                          <td className="text-xs text-sentinel-textSecondary">{e.edge_type}</td>
                          <td className="text-right font-mono text-xs">{e.tx_count}</td>
                          <td className="text-right font-mono text-xs font-medium">
                            ₹{e.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="font-mono text-xs">
                            {e.transaction_ids[0] ? (
                              <Link
                                to={`/transactions/${e.transaction_ids[0]}`}
                                className="text-sentinel-primary hover:underline"
                              >
                                #{e.transaction_ids[0]}
                              </Link>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          )}
        </div>

        {/* Right 5 Cols: Account Graph Dossier + Hybrid Transaction Explanation Panel */}
        <div className="xl:col-span-5 space-y-5">
          <Card>
            <CardHeader
              title="Account Graph Indicators"
              subtitle={accountProfile ? `Account ${accountProfile.account_number}` : 'Select an account'}
              action={
                accountProfile ? (
                  <Link
                    to={`/transactions?account_number=${accountProfile.account_number}`}
                    className="btn-secondary h-7 text-xs"
                  >
                    Account Ledger
                  </Link>
                ) : null
              }
            />
            <CardBody className="space-y-4">
              {accountProfile ? (
                <>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">In / Out Degree</dt>
                      <dd className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {accountProfile.in_degree} / {accountProfile.out_degree}
                      </dd>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">PageRank</dt>
                      <dd className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {accountProfile.pagerank.toFixed(6)}
                      </dd>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">Graph Risk</dt>
                      <dd className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {accountProfile.graph_risk_score.toFixed(2)} {accountProfile.in_cycle ? '· CYCLE' : ''}
                      </dd>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">Weighted In</dt>
                      <dd className="font-mono text-sentinel-textPrimary mt-0.5">
                        ₹{accountProfile.weighted_in.toLocaleString('en-IN')}
                      </dd>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">Weighted Out</dt>
                      <dd className="font-mono text-sentinel-textPrimary mt-0.5">
                        ₹{accountProfile.weighted_out.toLocaleString('en-IN')}
                      </dd>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <dt className="text-sentinel-textSecondary">Community</dt>
                      <dd className="font-mono text-sentinel-textPrimary mt-0.5">
                        {accountProfile.community_id !== null ? `C-${accountProfile.community_id}` : '—'}
                      </dd>
                    </div>
                  </dl>

                  <div>
                    <p className="text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                      Graph Risk Explanations
                    </p>
                    <ul className="space-y-1.5 text-xs text-sentinel-textSecondary">
                      {accountProfile.reasons.map((r, i) => (
                        <li key={i} className="p-2 rounded bg-sentinel-well border border-sentinel-borderDefault">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : (
                <EmptyState title="Account not found" message="Enter a valid account number above." />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Hybrid Risk & Explainability Panel"
              subtitle={hybridTxn ? `Transaction #${hybridTxn.transaction_id} · ${hybridTxn.final_hybrid_assessment.scoring_mode}` : 'Assess any transaction ID'}
              action={
                hybridTxn ? (
                  <Link
                    to={`/transactions/${hybridTxn.transaction_id}`}
                    className="btn-secondary h-7 text-xs"
                  >
                    Open Dossier
                  </Link>
                ) : null
              }
            />
            <CardBody className="space-y-4">
              {hybridTxn ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">ML Prob</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {hybridTxn.ml_assessment.fraud_probability !== null
                          ? hybridTxn.ml_assessment.fraud_probability.toFixed(4)
                          : 'Unscored'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Behavioural</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {hybridTxn.behavioural_indicators.behavioural_risk_score.toFixed(2)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Graph Score</p>
                      <p className="font-mono font-semibold text-sentinel-textPrimary mt-0.5">
                        {(hybridTxn.graph_indicators?.graph_risk_score ?? 0).toFixed(2)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded bg-sentinel-well border border-sentinel-borderDefault">
                      <p className="text-sentinel-textSecondary">Hybrid Risk</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-sentinel-textPrimary">
                          {hybridTxn.final_hybrid_assessment.hybrid_risk_score.toFixed(4)}
                        </span>
                        <Badge value={hybridTxn.final_hybrid_assessment.hybrid_risk_level} />
                      </div>
                    </div>
                  </div>

                  <div className="px-2.5 py-2 rounded bg-sentinel-well border border-sentinel-borderDefault text-[11px] font-mono text-sentinel-textSecondary">
                    {hybridTxn.ml_assessment.fraud_probability !== null ? (
                      <>
                        Formula: {hybridTxn.final_hybrid_assessment.weights?.ml_weight ?? 0.7} ×{' '}
                        {hybridTxn.ml_assessment.fraud_probability.toFixed(4)} (ML) +{' '}
                        {hybridTxn.final_hybrid_assessment.weights?.behavioural_weight ?? 0.15} ×{' '}
                        {hybridTxn.behavioural_indicators.behavioural_risk_score.toFixed(2)} (Behav) +{' '}
                        {hybridTxn.final_hybrid_assessment.weights?.graph_weight ?? 0.15} ×{' '}
                        {(hybridTxn.graph_indicators?.graph_risk_score ?? 0).toFixed(2)} (Graph) ={' '}
                        <strong className="text-sentinel-textPrimary">
                          {hybridTxn.final_hybrid_assessment.hybrid_risk_score.toFixed(4)}
                        </strong>
                      </>
                    ) : (
                      <>
                        Unscored fallback: 0.50 ×{' '}
                        {hybridTxn.behavioural_indicators.behavioural_risk_score.toFixed(2)} (Behav) + 0.50 ×{' '}
                        {(hybridTxn.graph_indicators?.graph_risk_score ?? 0).toFixed(2)} (Graph) ={' '}
                        <strong className="text-sentinel-textPrimary">
                          {hybridTxn.final_hybrid_assessment.hybrid_risk_score.toFixed(4)}
                        </strong>
                      </>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-sentinel-textPrimary mb-1.5">
                      Combined Evidence &amp; Explanations
                    </p>
                    <ul className="space-y-1.5 text-xs text-sentinel-textSecondary">
                      {hybridTxn.final_hybrid_assessment.explanations.map((exp, idx) => (
                        <li key={idx} className="p-2 rounded bg-sentinel-well border border-sentinel-borderDefault">
                          {exp}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-sentinel-borderDefault text-xs">
                    <Link to="/alerts" className="text-sentinel-primary hover:underline font-medium">
                      Go to Fraud Alerts →
                    </Link>
                    <span className="text-sentinel-textMuted">·</span>
                    <Link to="/investigations" className="text-sentinel-primary hover:underline font-medium">
                      Go to Investigations →
                    </Link>
                  </div>
                </>
              ) : (
                <EmptyState title="No transaction selected" message="Enter a transaction ID above to inspect its hybrid risk breakdown." />
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  )
}
