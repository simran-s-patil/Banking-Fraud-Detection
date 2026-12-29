import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actors, fixture } from '../src/response/fixture.ts'

const decision = {version:1, reason:'Synthetic review'}
const proposal = {investigation_id:73,account_number:900003,amount:'400.00',
  reason:'Offline case',action:'HOLD',idem:'offline-1'}

test('isolated hold, maker separation, replay, settlement, temporal state and cap', async () => {
  const saved = globalThis.fetch
  let attempts = 0
  globalThis.fetch = () => { attempts++; throw new Error('Network forbidden') }
  try {
    const {api,switchTo}=fixture()
    const {request_id:id}=await api.post('requests',proposal)
    assert.equal((await api.post('requests',proposal)).request_id,id)
    const path='requests/'+id+'/approve'
    switchTo(actors[2])
    await assert.rejects(api.post(path,decision),/Self-approval/)
    switchTo(actors[1])
    await api.post(path,decision)
    await assert.rejects(api.post(path,decision),/Stale/)
    assert.equal((await api.get('summary')).outstanding,1600)
    switchTo(actors[0])
    await assert.rejects(api.post('requests',{...proposal,idem:'again'}),/Duplicate/)
    const settle={...proposal,idem:'close',action:'RECOVER',target_id:id}
    await assert.rejects(api.post('requests',{...settle,amount:401}),/Invalid/)
    const recovery=await api.post('requests',settle)
    switchTo(actors[1])
    await api.post('requests/'+recovery.request_id+'/approve',decision)
    assert.equal((await api.get('summary')).recovered,400)
    switchTo(actors[0])
    await assert.rejects(api.post('requests',{...proposal,amount:501,idem:'over'}),/capacity/)
    const after=await api.get('cases/73/state',{as_of:'2099-01-01T00:00:00Z'})
    assert.equal(after.positions[0].status,'RECOVERED')
    assert.equal((await api.get('audit',{investigation_id:73})).total,8)
    assert.equal((await fixture().api.get('summary')).recovered,0)
    assert.equal(attempts,0)
  } finally { globalThis.fetch=saved }
})

test('restriction, release, rejection and cancellation', async () => {
  const {api,switchTo}=fixture()
  switchTo(actors[1])
  await api.post('requests/2/approve',decision)
  assert.equal((await api.get('summary')).restrictions,1)
  switchTo(actors[0])
  const {request_id:id}=await api.post('requests',{investigation_id:72,account_number:900002,
    action:'RELEASE',target_id:2,idem:'release',reason:'Reviewed'})
  switchTo(actors[1])
  await api.post('requests/'+id+'/approve',decision)
  assert.equal((await api.get('summary')).restrictions,0)
  switchTo(actors[0])
  const a=await api.post('requests',proposal)
  await api.post('requests/'+a.request_id+'/cancel',decision)
  const b=await api.post('requests',{...proposal,idem:'second'})
  switchTo(actors[1])
  await api.post('requests/'+b.request_id+'/reject',decision)
  assert.equal((await api.get('summary')).rejected,1)
  assert.equal((await api.get('summary')).holds,1)
})

test('settlement search uses closing action and request, matching the service', async () => {
  const {api,switchTo}=fixture()
  const {request_id:id}=await api.post('requests',{investigation_id:71,account_number:900001,
    action:'RECOVER',target_id:1,amount:'1200.00',reason:'Test',idem:'recover'})
  switchTo(actors[1])
  await api.post('requests/'+id+'/approve',decision)
  const result=await api.get('recoveries',{action:'RECOVER',request_id:id})
  assert.equal(result.total,1)
  assert.equal(result.items[0].open_id,1)
  assert.equal(result.items[0].closed_by,id)
  assert.equal((await api.get('recoveries',{action:'RELEASE'})).total,0)
  assert.equal((await api.get('holds',{request_id:1})).total,1)
})

test('fixture rejects invalid money, malformed targets and inverted dates without mutation',async()=>{
  const {api}=fixture()
  const start=await api.get('summary')
  for(const data of [{amount:'0.001'},{amount:'1.999'},{amount:'-1'},{amount:0},
    {amount:'NaN'},{amount:'Infinity'},{action:'RESTRICT'},{target_id:1},{action:'RECOVER'},
    {action:'RELEASE',target_id:1,amount:undefined},{account_number:900001}]){
    await assert.rejects(api.post('requests',{...proposal,...data}))
  }
  await assert.rejects(api.get('audit',{since:'2026-10-01',until:'2026-09-30'}))
  assert.deepEqual(await api.get('summary'),start)
})

test('same-instant events replay in ID order and exclude future events',async()=>{
  const {api}=fixture()
  const at=as_of=>api.get('cases/71/state',{as_of})
  const pending=await at('2025-01-02T09:59:59.999Z')
  assert.deepEqual(pending,{requests:{1:'PENDING'},positions:[]})
  const active=await at('2025-01-02T15:30:00+05:30')
  assert.equal(active.requests[1],'EXECUTED')
  assert.equal(active.positions[0].status,'ACTIVE')
  const audit=await api.get('audit',{request_id:1,actor_id:22,limit:2,offset:1})
  assert.deepEqual(audit.items.map(e=>e.event),['HOLD_ACTIVE','APPROVED'])
  assert.equal(audit.total,3)
})

test('two pending requests cannot both open a position',async()=>{
  const {api,switchTo}=fixture()
  const a=await api.post('requests',proposal)
  const b=await api.post('requests',{...proposal,idem:'parallel'})
  switchTo(actors[1])
  await api.post('requests/'+a.request_id+'/approve',decision)
  await assert.rejects(api.post('requests/'+b.request_id+'/approve',decision),/Duplicate/)
  assert.equal((await api.get('requests/'+b.request_id)).status,'PENDING')
  assert.equal((await api.get('audit',{request_id:b.request_id})).total,1)
})

test('staff route and link visibility fail closed with missing flag or role', async () => {
  const {responseVisible} = await import('../src/response/access.ts')
  for (const role of ['CUSTOMER', 'Analyst', 'Investigator', 'SUPER_ADMIN', undefined])
    assert.equal(responseVisible('1', role), false)
  for (const role of ['BANK_MANAGER', 'FRAUD_ANALYST']) {
    assert.equal(responseVisible(undefined, role), false)
    assert.equal(responseVisible('0', role), false)
    assert.equal(responseVisible('1', role), true)
  }
})
