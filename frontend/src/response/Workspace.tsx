import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, ShieldCheck, RefreshCw, Clock3 } from 'lucide-react'
import type { Action, Actor, Decision, Entry, EventRow, Money, Page, Params, Position, Proposal, Snapshot, Totals, Transport } from './model'

const sections = { requests:'Requests', restrictions:'Restrictions', holds:'Holds', recoveries:'Settlements', audit:'Audit timeline' }
type Tab = keyof typeof sections
const cash = (v?: Money) => v == null ? '—' : Number(v).toLocaleString('en-IN',{style:'currency',currency:'INR'})
const date = (s?:string) => s ? s.replace('T',' ').replace(/Z$/, '') + ' UTC' : '—'
const errorText = (e:Error) => {
  const status = (e as Error & {status?:number}).status
  if (status === 403) return 'Permission denied. Check your role and session.'
  if (status === 404) return 'Response disabled or record missing.'
  if (status === 422) return 'Check the identifiers, amount, reason and dates.'
  return e.message
}
const pageSize = 10
const panel = 'rounded-xl border border-slate-200 bg-white shadow-sm p-4 md:p-5'
const label = 'text-xs font-semibold text-slate-600 space-y-1'
const input = 'input mt-1'
const pill = 'inline-flex rounded-md bg-sky-50 text-sky-800 px-2 py-1 text-xs font-semibold'

export default function Workspace({api, actor, preview=false}: {api:Transport; actor:Actor; preview?:boolean}) {
  const client = useQueryClient()
  const [search] = useSearchParams()
  const [tab,setTab] = useState<Tab>(search.has('account') && !search.has('case') ? 'audit' : 'requests')
  const [caseId,setCase] = useState(search.get('case') ?? '')
  const [account,setAccount] = useState(search.get('account') ?? '')
  const [filters,setFilters] = useState<Params>(()=>({
    ...(caseId?{investigation_id:caseId}:{}), ...(account?{account_number:account}:{}),
  }))
  const [offset,setOffset] = useState(0)
  const [selected,setSelected] = useState<number>()
  const [proposal,setProposal] = useState<{action:Action; target?:Position}>()
  const [key,setKey] = useState('')
  const [notice,setNotice] = useState('')
  const submitting = useRef(false)
  const [snapshot,setSnapshot] = useState<{id:string; at:string}>()
  const prefix = [preview?'fixture':'response',actor.user_id,actor.role]
  const refresh = () => client.invalidateQueries({queryKey:[prefix[0]]})
  const totals = useQuery({queryKey:[...prefix,'summary'],queryFn:()=>api.get<Totals>('summary')})
  const recent = useQuery({queryKey:[...prefix,'recent'],queryFn:()=>api.get<Page<EventRow>>('audit',{limit:3})})
  const query = {...filters,limit:pageSize,offset}
  const list = useQuery({queryKey:[...prefix,tab,query],queryFn:()=>api.get<Page<Entry|Position|EventRow>>(tab,query)})
  const detail = useQuery({queryKey:[...prefix,'detail',selected],enabled:!!selected,
    queryFn:()=>api.get<Entry>('requests/'+selected)})
  const past = useQuery({queryKey:[...prefix,'past',snapshot],enabled:!!snapshot,
    queryFn:()=>api.get<Snapshot>('cases/'+snapshot?.id+'/state',{as_of:snapshot!.at})})
  const write = useMutation({
    mutationFn:({path,data}:{path:string;data:Proposal|Decision})=>api.post(path,data),
    onSuccess:({request_id})=>{
      setNotice('Saved request #'+request_id+'.')
      setProposal(undefined); setSelected(request_id); setTab('requests'); setFilters({}); setOffset(0)
      void refresh()
    },
    onError:()=>{ setNotice(''); void refresh() },
    onSettled:()=>{ submitting.current=false },
  })
  function send(path:string, data:Proposal|Decision) {
    if(submitting.current) return
    submitting.current=true
    write.mutate({path,data})
  }
  function change(next:Tab,f:Params={}) {
    if(submitting.current) return
    setTab(next);setFilters(f);setOffset(0);setSelected(undefined);setSnapshot(undefined)
    setProposal(undefined);setNotice('');write.reset()
  }
  function start(action:Action, target?:Position) {
    if(submitting.current) return
    setKey(crypto.randomUUID());setProposal({action,target});setSelected(undefined);write.reset();setNotice('')
  }
  const s = totals.data
  const r = detail.data
  const maker = actor.role==='FRAUD_ANALYST'
  const busy = write.isPending
  const error = write.error ?? totals.error ?? list.error ?? recent.error ?? detail.error ?? past.error
  const denied = [totals, recent, list, detail, past].find(
    query => (query.error as Error & {status?:number} | null)?.status === 403)
  if (denied?.error) return <p role="alert">{errorText(denied.error)}</p>
  const linked = (id:number, type:'investigations'|'transactions') => preview ? '#'+id :
    <Link className="text-sky-700 underline" to={'/'+type+'/'+id}>#{id}</Link>
  const metrics = s && [
    ['Pending',s.pending],['Approved',s.approved],['Rejected',s.rejected],
    ['Active restrictions',s.restrictions],['Active holds',s.holds],
    ['Outstanding',cash(s.outstanding)],['Recovered',cash(s.recovered)],
  ]
  return <div className="space-y-4 text-sm">
    <header className="bg-[#102A43] text-white rounded-xl p-5 flex flex-wrap items-center gap-4">
      <ShieldCheck size={34} className="text-sky-300"/>
      <div className="flex-1 min-w-48"><p className="text-xs tracking-widest text-sky-200">SIMULATED FRAUD RESPONSE</p>
        <h1 className="text-2xl font-semibold">Containment & recovery</h1>
        <p className="text-slate-300 mt-1">Usernames are current labels · No balance changes · {actor.username} · {actor.role}</p>
      </div>
      <button className="btn-secondary" onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh data</button>
      {maker && <button className="btn-primary" disabled={busy} onClick={()=>start('HOLD')}>New request</button>}
    </header>
    {totals.isLoading && <p>Loading response summary…</p>}
    {metrics && <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">
      {metrics.map(([k,v])=><div key={k} className="bg-white border rounded-lg p-3">
        <p className="text-slate-500 text-xs">{k}</p><strong className="text-lg tabular-nums break-words">{v}</strong></div>)}
    </div>}
    <section className={panel}><h2 className="font-semibold flex items-center gap-2"><Activity size={16}/>Recent activity</h2>
      <div className="grid gap-3 md:grid-cols-3 mt-3">{recent.data?.items.map(e=><button key={e.audit_id} className="text-left border-l-2 border-sky-400 pl-3"
        onClick={()=>change('audit',{request_id:e.request_id})}><b>#{e.request_id} · {e.event.replace(/_/g,' ')}</b>
        <p className="text-xs text-slate-500">{e.actor} · {date(e.occurred_at)}</p></button>)}
        {recent.data?.total===0 && 'No response activity since deployment.'}</div>
    </section>
    {error && <div role="alert" className="rounded-lg p-3 bg-red-50 text-red-800">{errorText(error)}</div>}
    {notice && <p role="status" className="text-emerald-800">{notice}</p>}
    {proposal && <form key={key} className={panel+' space-y-3'} onSubmit={e=>{
      e.preventDefault()
      const f=new FormData(e.currentTarget), t=proposal.target
      const action=proposal.action
      send('requests',{action,investigation_id:t?.investigation_id??Number(caseId),
        account_number:t?.account_number??Number(account),reason:String(f.get('reason')).trim(),idem:key,
        target_id:t?.open_id,amount:action==='RECOVER'?t?.amount:action==='HOLD'?String(f.get('amount')):undefined})
    }}>
      <h2 className="font-semibold">{proposal.target ? proposal.action+' · '+proposal.target.action+' #'+proposal.target.open_id : 'Propose containment'}</h2>
      {proposal.target ? <p>Case #{proposal.target.investigation_id} · Account {proposal.target.account_number} · Full settlement {cash(proposal.target.amount)}</p> :
      <><p className="text-slate-500">Use a resolved, confirmed fraud case and its sender account. The transaction is derived from the case.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={label}>Action<select className={input} value={proposal.action} onChange={e=>setProposal({action:e.target.value as Action})}>
          <option value="HOLD">Transaction hold</option><option value="RESTRICT">Debit restriction</option></select></label>
        <label className={label}>Investigation ID<input required pattern="[1-9][0-9]*" className={input} value={caseId} onChange={e=>setCase(e.target.value)}/></label>
        <label className={label}>Sender account<input required pattern="[1-9][0-9]*" className={input} value={account} onChange={e=>setAccount(e.target.value)}/></label>
        {proposal.action==='HOLD' && <label className={label}>Simulated amount (₹)<input name="amount" className={input} type="number" min="0.01" step="0.01" required/></label>}
      </div></>}
      <input aria-label="Proposal reason" name="reason" required maxLength={500} pattern=".*\S.*" placeholder="Why is this action needed?" className="input"/>
      <button disabled={busy} className="btn-primary">Submit for review</button> <button type="button" className="btn-secondary" onClick={()=>setProposal(undefined)}>Dismiss</button>
    </form>}
    {detail.isFetching && <p>Loading request…</p>}
    {r && <section className={panel+' space-y-3'} key={r.request_id}>
      <div className="flex gap-2 items-center flex-wrap"><h2 className="font-semibold">Request #{r.request_id} · {r.action} {cash(r.amount)}</h2>
        <span className={pill}>{r.status}</span><button className="ml-auto text-sky-700" onClick={()=>change('audit',{request_id:r.request_id})}>View history</button>
        <button className="btn-secondary" onClick={()=>setSelected(undefined)}>Close</button></div>
      <p>Case {linked(r.investigation_id,'investigations')} · Transaction {linked(r.transaction_id,'transactions')} · Account {r.account_number} {r.target_id && '· Target #'+r.target_id}</p>
      <p className="break-words">{r.maker} · {date(r.created_at)} — {r.reason}</p>
      {r.decision && <p className="break-words">{r.decision} · {r.checker} · {date(r.decided_at)} — {r.decision_reason}</p>}
      {r.status==='PENDING' && ((maker && r.maker_id===actor.user_id)||(actor.role==='BANK_MANAGER' && r.maker_id!==actor.user_id) ?
      <form className="flex flex-wrap gap-2" onSubmit={e=>{
        e.preventDefault()
        const op=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value
        if(op) send('requests/'+r.request_id+'/'+op,{version:r.version,reason:String(new FormData(e.currentTarget).get('reason')).trim()})
      }}>
        <input aria-label="Decision reason" className="input flex-1 min-w-40" name="reason" placeholder="Decision reason" required maxLength={500} pattern=".*\S.*"/>
        {maker ? <button value="cancel" disabled={busy} className="btn-secondary">Cancel request</button> :
        <><button value="approve" disabled={busy} className="btn-primary">Approve & execute</button><button value="reject" disabled={busy} className="btn-danger">Reject</button></>}
      </form> : <p>Awaiting a different authorized bank manager. Self-approval is prohibited.</p>)}
    </section>}
    <section className={panel}>
      <nav className="flex gap-1 flex-wrap border-b pb-3">{Object.entries(sections).map(([id,title])=>
        <button key={id} className={id===tab?'btn-primary':'btn-secondary'} onClick={()=>change(id as Tab)}>{title}</button>)}</nav>
      <form key={tab+JSON.stringify(filters)} className="flex flex-wrap items-end gap-2 py-4" onSubmit={e=>{
        e.preventDefault()
        const next:Params={}
        new FormData(e.currentTarget).forEach((v,k)=>{if(v)next[k]=['since','until'].includes(k)?v+'Z':String(v)})
        setFilters(next);setOffset(0)
      }}>
        {['investigation_id','account_number','request_id',...(tab==='audit'?['actor_id']:[])].map(k=>
          <label className={label+' w-36'} key={k}>{k.replace('_',' ')}<input name={k} className={input} pattern="[1-9][0-9]*" defaultValue={filters[k]}/></label>)}
        <label className={label}>Action<select name="action" className={input} defaultValue={filters.action}><option value="">All actions</option>
          {(tab==='recoveries'?['RELEASE','RECOVER']:tab==='holds'?['HOLD']:tab==='restrictions'?['RESTRICT']:
            ['HOLD','RESTRICT','RELEASE','RECOVER']).map(a=><option key={a}>{a}</option>)}</select></label>
        {tab==='audit'? <>
          <label className={label}>Event<select name="event" className={input} defaultValue={filters.event}>
            <option value="">All events</option>
            {['SUBMITTED','APPROVED','EXECUTED','CANCELLED','REJECTED','HOLD_ACTIVE','RESTRICT_ACTIVE',
              'HOLD_RELEASED','RESTRICT_RELEASED','HOLD_RECOVERED'].map(name=><option key={name}>{name}</option>)}
          </select></label>
          {['since','until'].map(k=><label className={label} key={k}>{k} UTC<input type="datetime-local" name={k} className={input} defaultValue={String(filters[k]??'').replace('Z','')}/></label>)}</> :
          <label className={label}>Status<select name="status" className={input} defaultValue={filters.status}><option value="">All states</option>
            {(tab==='requests'?['PENDING','EXECUTED','REJECTED','CANCELLED']:tab==='restrictions'?['ACTIVE','RELEASED']:
              tab==='recoveries'?['RECOVERED','RELEASED']:['ACTIVE','RECOVERED','RELEASED']).map(a=><option key={a}>{a}</option>)}</select></label>}
        <button className="btn-primary">Search</button><button type="button" className="btn-secondary" onClick={()=>change(tab)}>Clear</button>
      </form>
      {tab==='audit' && <div className="bg-slate-50 p-3 rounded-lg mb-3">
        <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget)
          setSnapshot({id:String(f.get('case')),at:String(f.get('asof'))+'Z'})
        }}>
          <label className={label}>Case ID<input className={input} name="case" required pattern="[1-9][0-9]*" defaultValue={filters.investigation_id??caseId}/></label>
          <label className={label}>State as of UTC<input className={input} type="datetime-local" name="asof" required step="1"/></label>
          <button className="btn-secondary"><Clock3 size={15}/>Reconstruct case</button>
        </form>
        {past.isFetching && 'Reconstructing…'}
        {past.data && <div className="mt-3 space-y-1"><b>Case #{snapshot?.id} · {snapshot?.at}</b>
          {Object.keys(past.data.requests).length===0 && <p>No recorded events by this time.</p>}
          {Object.entries(past.data.requests).map(([id,status])=><p key={id}>Request #{id} · {status}</p>)}
          {past.data.positions.map(p=><p key={p.open_id}>{p.action} #{p.open_id} · {p.account_number} · {cash(p.amount)} · {p.status}</p>)}</div>}
        <p className="text-xs text-slate-500 mt-2">Newest first · Coverage begins at deployment. Snapshot includes all actions in the selected case.</p>
      </div>}
      {list.isFetching && 'Loading records…'}
      {list.data?.total===0 && <p className="p-6 text-center text-slate-500">No matching records.</p>}
      {list.data?.items.map(row=>{
        if ('audit_id' in row) return <article key={row.audit_id} className="border-l-2 border-sky-300 p-3 mb-2 bg-slate-50 break-words">
          <b>#{row.audit_id} · {row.event}</b> · {row.previous_state??'—'} → {row.new_state} · {date(row.occurred_at)}
          <p>Case #{row.investigation_id} · Request #{row.request_id} · {row.action} {row.amount && cash(row.amount)} {row.target_id && 'on #'+row.target_id} · Account {row.account_number} · {row.actor} (#{row.actor_id})</p>
          <p>{row.reason}</p></article>
        const position = 'open_id' in row
        const id=position?row.open_id:row.request_id
        return <article key={id} className="border-t py-3 flex flex-wrap gap-3 items-center">
          <div className="flex-1 min-w-52 space-y-1">
            <b>#{id} · {row.action==='RESTRICT'?'Debit restriction':row.action} {cash(row.amount)}</b> <span className={pill}>{row.status}</span>
            <p>Case {linked(row.investigation_id,'investigations')} · Account {row.account_number} · Transaction {linked(row.transaction_id,'transactions')}</p>
            {!position ? <p className="text-slate-500">{row.maker} · {date(row.created_at)}</p> :
            <><p>{date(row.activated_at)} {row.closed_at && ' → '+date(row.closed_at)}</p>
              {row.action==='HOLD' && <p>Original {cash(row.original_amount)} · Outstanding {cash(row.outstanding)} · Recovered {cash(row.recovered)}</p>}
              {row.closed_by && <p className="break-words">Settlement #{row.closed_by} · Checker #{row.performed_by} · {row.settlement_reason}</p>}</>}
          </div>
          <button className="btn-secondary" onClick={()=>{setSelected(position?row.closed_by??id:id);setProposal(undefined);setNotice('')}}>Details</button>
          {position && maker && row.status==='ACTIVE' && <><button className="btn-secondary" onClick={()=>start('RELEASE',row)}>Request release</button>
            {row.action==='HOLD' && <button className="btn-primary" onClick={()=>start('RECOVER',row)}>Request recovery</button>}</>}
        </article>
      })}
      {list.data && <footer className="flex flex-wrap gap-2 items-center justify-end border-t pt-3">
        {list.data.total} records · Page {offset/pageSize+1}
        <button className="btn-secondary" disabled={!offset} onClick={()=>setOffset(offset-pageSize)}>Previous</button>
        <button className="btn-secondary" disabled={offset+pageSize>=list.data.total} onClick={()=>setOffset(offset+pageSize)}>Next</button>
      </footer>}
    </section>
  </div>
}
