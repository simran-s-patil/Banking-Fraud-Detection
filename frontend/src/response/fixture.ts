import type { Action, Actor, Decision, Entry, EventRow, Params, Position, Proposal, Snapshot, Transport } from './model'

export const actors:Actor[] = [
  {user_id:11,username:'Ari',role:'FRAUD_ANALYST'},
  {user_id:22,username:'Dev',role:'BANK_MANAGER'},
  {user_id:11,username:'Ari (role change test)',role:'BANK_MANAGER'},
]
const cases = [
  {investigation_id:71,account_number:900001,transaction_id:801,cap:5000},
  {investigation_id:72,account_number:900002,transaction_id:802,cap:3200},
  {investigation_id:73,account_number:900003,transaction_id:803,cap:900},
]
function fail(message:string):never {throw new Error(message)}
export function fixture() {
  let actor=actors[0]
  const entries:Entry[]=[], positions:Position[]=[], events:EventRow[]=[]
  const keys=new Map<string,{body:string;id:number}>()
  let now='2025-01-01T10:00:00Z'
  function log(r:Entry,event:string,new_state:string,reason:string,previous_state?:string) {
    events.unshift({audit_id:events.length+1,actor_id:actor.user_id,actor:actor.username,
      request_id:r.request_id,account_number:r.account_number,investigation_id:r.investigation_id,
      action:r.action,amount:r.amount,target_id:r.target_id,occurred_at:now,event,new_state,reason,previous_state})
  }
  function validate(r:Proposal|Entry) {
    const monetary = r.action==='HOLD'||r.action==='RECOVER'
    const closing = r.action==='RELEASE'||r.action==='RECOVER'
    if(!['HOLD','RESTRICT','RELEASE','RECOVER'].includes(r.action) ||
       monetary !== (r.amount != null) || closing !== (r.target_id != null)) fail('Invalid action fields.')
    if(monetary && (!/^\d+(\.\d{1,2})?$/.test(String(r.amount)) || Number(r.amount)<=0))
      fail('Invalid amount. Enter positive rupees with up to two decimal places.')
    const c=cases.find(c=>c.investigation_id===r.investigation_id&&c.account_number===r.account_number)
    if(!c) return fail('Use one of the listed synthetic case and sender pairs.')
    const current=positions.filter(p=>p.investigation_id===c.investigation_id)
    if(r.action==='HOLD'||r.action==='RESTRICT'){
      if(current.some(p=>p.status==='ACTIVE'&&p.action===r.action)) fail('Already active. Duplicate execution blocked.')
      const spent=current.reduce((s,p)=>s+Math.round(Number(p.recovered)*100),0)
      if(r.action==='HOLD'&&(!(Number(r.amount)>0)||Math.round(Number(r.amount)*100)+spent>c.cap*100)) fail('Amount exceeds remaining capacity or is invalid.')
    }else{
      const p=current.find(p=>p.open_id===r.target_id && p.status==='ACTIVE')
      if(!p || (r.action==='RECOVER' && (p.action!=='HOLD'||Number(r.amount)!==Number(p.amount)))) fail('Invalid or already settled position.')
    }
    return c
  }
  function submit(d:Proposal){
    if(actor.role!=='FRAUD_ANALYST') fail('FRAUD_ANALYST required.')
    const existing=keys.get(d.idem)
    if(existing) return existing.body===JSON.stringify(d)?existing.id:fail('Submission key already used.')
    const c=validate(d)
    const r:Entry={...d,transaction_id:c.transaction_id,request_id:entries.length+1,maker:actor.username,
      maker_id:actor.user_id,version:1,status:'PENDING',created_at:now}
    entries.unshift(r);keys.set(d.idem,{body:JSON.stringify(d),id:r.request_id})
    log(r,'SUBMITTED','PENDING',r.reason)
    return r.request_id
  }
  function decide(id:number,op:string,d:Decision){
    const r=entries.find(x=>x.request_id===id)
    if(!r||r.version!==d.version||r.status!=='PENDING')return fail('Stale decision. Refresh.')
    if(op==='cancel'){
      if(actor.role!=='FRAUD_ANALYST'||actor.user_id!==r.maker_id)fail('Only the maker can cancel.')
      r.status='CANCELLED';r.version++;log(r,r.status,r.status,d.reason,'PENDING');return id
    }
    if(actor.role!=='BANK_MANAGER'||actor.user_id===r.maker_id)fail('Self-approval or incorrect role.')
    const c=op==='approve'?validate(r):undefined
    r.decision=c?'APPROVED':'REJECTED';r.checker=actor.username;r.checker_id=actor.user_id
    r.decided_at=now;r.decision_reason=d.reason;r.version++
    log(r,r.decision,r.decision,d.reason,'PENDING')
    if(!c){r.status='REJECTED';return id}
    if(!r.target_id){
      positions.unshift({open_id:id,investigation_id:r.investigation_id,transaction_id:c.transaction_id,
        account_number:r.account_number,action:r.action,amount:r.amount,original_amount:c.cap,
        activated_at:now,status:'ACTIVE',outstanding:r.amount??0,recovered:0})
      log(r,r.action+'_ACTIVE','ACTIVE',d.reason)
    }else{
      const p=positions.find(p=>p.open_id===r.target_id)!
      p.closed_by=id;p.closed_at=now;p.performed_by=actor.user_id;p.settlement_reason=d.reason
      p.settlement_action=r.action
      p.status=r.action==='RECOVER'?'RECOVERED':'RELEASED';p.outstanding=0;p.recovered=r.amount??0
      log(r,p.action+'_'+p.status,p.status,d.reason,'ACTIVE')
    }
    r.status='EXECUTED';log(r,'EXECUTED',r.status,d.reason,'APPROVED');return id
  }
  function seed(n:number,action:Action,amount?:number){
    const c=cases[n]
    actor=actors[0]
    return submit({investigation_id:c.investigation_id,account_number:c.account_number,
      action,amount,reason:'Synthetic confirmed fraud review',idem:'fixture-'+n})
  }
  const first=seed(0,'HOLD',1200)
  now='2025-01-02T10:00:00Z';actor=actors[1];decide(first,'approve',{version:1,reason:'Synthetic evidence checked'})
  now='2025-01-03T10:00:00Z';seed(1,'RESTRICT')
  function get(path:string,f:Params){
    const count=(status:string)=>entries.filter(r=>r.status===status).length
    if(path==='summary')return {pending:count('PENDING'),approved:count('EXECUTED'),rejected:count('REJECTED'),
      holds:positions.filter(p=>p.action==='HOLD'&&p.status==='ACTIVE').length,
      restrictions:positions.filter(p=>p.action==='RESTRICT'&&p.status==='ACTIVE').length,
      outstanding:positions.reduce((s,p)=>s+Math.round(Number(p.outstanding)*100),0)/100,
      recovered:positions.reduce((s,p)=>s+Math.round(Number(p.recovered)*100),0)/100}
    if(path.startsWith('requests/'))return entries.find(r=>r.request_id===Number(path.split('/')[1]))
    if(path.startsWith('cases/')){
      const result:Snapshot={requests:{},positions:[]}
      for(const e of [...events].reverse()){
        if(e.investigation_id!==Number(path.split('/')[1])||Date.parse(e.occurred_at)>Date.parse(String(f.as_of)))continue
        if(e.new_state==='ACTIVE')result.positions.push({open_id:e.request_id,account_number:e.account_number,amount:e.amount,action:e.action,status:'ACTIVE'})
        else if(['RECOVERED','RELEASED'].includes(e.new_state))result.positions.find(p=>p.open_id===e.target_id)!.status=e.new_state
        else result.requests[e.request_id]=e.new_state
      }
      return result
    }
    const rows:(Entry|Position|EventRow)[]=path==='requests'?entries:path==='audit'?events:positions.filter(p=>
      path==='recoveries'?!!p.closed_by:p.action===(path==='holds'?'HOLD':'RESTRICT'))
    if(path==='recoveries') rows.sort((a,b)=> (b as Position).closed_by! - (a as Position).closed_by!)
    if(f.since && f.until && Date.parse(String(f.since))>Date.parse(String(f.until))) fail('Invalid date range.')
    const matched=rows.filter(row=>Object.entries(f).every(([key,v])=>{
      if(['limit','offset'].includes(key))return true
      if('occurred_at' in row && key==='since')return Date.parse(row.occurred_at)>=Date.parse(String(v))
      if('occurred_at' in row && key==='until')return Date.parse(row.occurred_at)<=Date.parse(String(v))
      if(path==='recoveries' && 'open_id' in row) {
        if(key==='action')return row.settlement_action===v
        if(key==='request_id')return String(row.closed_by)===String(v)
      }
      return String(Reflect.get(row,key==='request_id'&&'open_id' in row?'open_id':key))===String(v)
    }))
    const start=Number(f.offset??0)
    return {total:matched.length,items:matched.slice(start,start+Number(f.limit??25))}
  }
  const api:Transport={
    async get<T>(path:string,f:Params={}){return structuredClone(get(path,f)) as T},
    async post(path,d){
      now=new Date().toISOString()
      if(!d.reason.trim())fail('Enter a reason.')
      if(path==='requests'&&'idem' in d)return {request_id:submit(d)}
      const [,id,op]=path.split('/')
      if(!['approve','reject','cancel'].includes(op)||!('version' in d))return fail('Invalid preview command.')
      return {request_id:decide(Number(id),op,d)}
    }
  }
  return {api,cases,switchTo(a:Actor){actor=a}}
}
