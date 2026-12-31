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
export async function scanPages(rpc,bars,stop=()=>false,delay=250){
 const times={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1H":3600000,"2H":7200000,"4H":14400000,"12Hutc":43200000,"1Dutc":86400000,"1Wutc":604800000,"1Mutc":0,"3m":180000}
 const summary={}
 for(const bar of bars){
  const ms=times[bar],row={n:0,missing:0}
  for(let page=0;page<128;page++){
   if(stop())throw Error('Shutdown')
   const part=await rpc('segment',{bar,ms,cursor:row.latest})
   if(!part||part.n<0||part.n>40000||!Number.isInteger(part.n))throw Error('Invalid scan')
   if(!part.n)break
   if(row.latest>=part.latest)throw Error('Non-advancing scan')
   row.n+=part.n;row.latest=part.latest;row.oldest??=part.oldest;row.gap??=part.gap
   if(delay)await new Promise(r=>setTimeout(r,delay))
   if(part.n<40000)break
  }
  if(row.n){
   const months=t=>new Date(t).getUTCFullYear()*12+new Date(t).getUTCMonth()
   row.missing=(ms?Math.round((row.latest-row.oldest)/ms):months(row.latest)-months(row.oldest))+1-row.n
   summary[bar]=row
  }
 }
 return summary
}
export async function restore(rpc){
 const {state,rev}=await rpc('claim')
 const history=emptyHistory()
 let after=0
 for(;;){
  const list=await rpc('history',{after,kind:'close'})
  for(const row of list)if(ids.includes(row.k)){
   if(row.cached_vector)row.value.vector=JSON.parse(row.cached_vector)
   history[row.k].push(row.value)
  }
  if(list.length<250)break
  after=list.at(-1).seq
  await rpc('claim')
 }
 const restored=state||fresh()
 const defaults=fresh()
 for(const k of ids)restored.accounts[k]??=defaults.accounts[k]
 const selected=presets.find(x=>x.name===restored.accounts.P.limits?.name)||presets[0]
 for(const k of ids)restored.accounts[k].limits={...selected}
 for(const k of ids){
  const a=restored.accounts[k]
  // Keep the last executed quote across strategy upgrades.
  a.lossCount=history[k].filter(x=>x.net<0&&Math.floor(x.exit/86400000)===a.day).length
 }
 restored.flow=[]
 return {state:restored,rev,history}
}
