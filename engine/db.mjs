import {emptyHistory,fresh,ids,configure,presets} from './core.mjs'
export function storage(env=process.env){
 const instance=crypto.randomUUID()
 async function rpc(op,args={}){
  const response=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/leek_worker',{method:'POST',
   headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
   body:JSON.stringify({credential:env.WORKER_SECRET,instance,op,args}),signal:AbortSignal.timeout(10000)})
  if(!response.ok){
   const detail=await response.json().catch(()=>({}))
   throw Error('Database '+op+' '+response.status+' '+(detail.code||'')+(['worker leased','stale writer'].includes(detail.message)?' '+detail.message:''))
  }
  return response.json()
 }
 return rpc
}
export async function restore(rpc){
 const {state,rev}=await rpc('claim')
 const history=emptyHistory()
 let after=0
 for(;;){
  const list=await rpc('history',{after,kind:'close'})
  for(const row of list)if(ids.includes(row.k))history[row.k].push(row.value)
  if(list.length<250)break
  after=list.at(-1).seq
  await rpc('claim')
 }
 const restored=state||fresh()
 const defaults=fresh()
 for(const k of ids)restored.accounts[k]??=defaults.accounts[k]
 if(!presets.some(x=>x.name===restored.accounts.P.limits?.name&&x.marginPct===restored.accounts.P.limits.marginPct&&x.fixedMargin===restored.accounts.P.limits.fixedMargin))configure(restored,'Core',Date.now())
 for(const k of ids){
  const a=restored.accounts[k]
  a.lossCount=history[k].filter(x=>x.net<0&&Math.floor(x.exit/86400000)===a.day).length
 }
 restored.flow=[]
 return {state:restored,rev,history}
}
