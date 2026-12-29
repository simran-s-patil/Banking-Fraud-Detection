import { useState } from 'react'
import { actors, fixture } from './fixture'
import Workspace from './Workspace'

export default function Preview(){
  const [store]=useState(fixture)
  const [index,setIndex]=useState(0)
  return <main className="max-w-screen-2xl mx-auto p-4 md:p-8 space-y-4">
    <aside className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex flex-wrap gap-4 items-center text-sm">
      <div className="flex-1 min-w-56"><b>OFFLINE PREVIEW · SYNTHETIC DATA ONLY</b>
        <p>Reload the page to reset. No MySQL or API access. Use these confirmed cases and sender accounts.</p>
        {store.cases.map(c=><span className="inline-block mt-2 mr-4" key={c.investigation_id}>#{c.investigation_id} · {c.account_number} · ₹{c.cap}</span>)}
      </div>
      <label>Preview identity<select className="input mt-1" value={index} onChange={e=>{
        const i=Number(e.target.value);store.switchTo(actors[i]);setIndex(i)
      }}>{actors.map((a,i)=><option key={i} value={i}>{a.username} · {a.role}</option>)}</select></label>
    </aside>
    <Workspace key={index} preview actor={actors[index]} api={store.api}/>
  </main>
}
