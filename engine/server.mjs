import {horizons} from './intel.mjs'
import {aftermath,mergeChunk,replayChunk} from './replay.mjs'
import {report} from './report.mjs'
import http from 'node:http'
import {storage,restore,scanPages} from './db.mjs'
import {Feed,bars} from './market.mjs'
import {refillDecember,refill31,step,control,ids,version,presets} from './core.mjs'
import {stopIds,trendIds,trendRule} from './experiments.mjs'
import {metrics,names} from './study.mjs'
const env=process.env
const started=Date.now()
export async function isOwner(token,config=env,request=fetch){
 if(!token?.startsWith('Bearer ')||!config.OWNER_EMAIL||token.length>5000)return false
 try{
  const r=await request(config.SUPABASE_URL+'/auth/v1/user',{headers:{Authorization:token,apikey:config.SUPABASE_PUBLISHABLE_KEY},redirect:'error',signal:AbortSignal.timeout(4500)})
  if(!r.ok)return false
  const u=await r.json()
  return !!u.id&&!!u.email_confirmed_at&&u.email?.toLowerCase()===config.OWNER_EMAIL.toLowerCase()&&!u.is_anonymous
 }catch{return false}
}
export async function run(rpc=storage(),makeFeed=tick=>new Feed(tick)){
 let ready=false,exiting=false,last=0,saved=0,sampled=0,similar=[],cache={},bootError='Starting'
 let state,history,rev,feed,timer,queued=Promise.resolve(),busy=false
 const serial=fn=>{const next=queued.then(fn);queued=next.catch(()=>{});return next}
 function refresh(){
  cache=Object.fromEntries(ids.map(k=>[k,metrics(history[k],state.accounts[k].startingBalance)]))
 }
 function status(){
  const now=Date.now()
  return {version,ready:ready&&now-saved<25000,uptime:Math.floor((now-started)/1000),started,saved,
   checked:state?.checked,evaluated:state?.evaluated,latency:state?.quote?now-state.quote.ts:null,errors:feed?.errors,
   feed:ready&&!state.error&&now-state.evaluated<18000?'current':'delayed',bootError}
 }
 function view(){
  const p=state.accounts.P
  return {...p,hold:state.error?null:state.brain?.capture?.hold,presets,archive:feed.historyStatus(),checked:state.checked,signal:null,trends:state.trends,observation:state.signal,error:state.error,market:state.market,
    historySize:history.P.length,trades:history.P.slice(-300).reverse(),runtime:status(),similar,study:state.study,trial:state.trial,entryStudy:state.entryStudy,stopStudy:state.stopStudy,
    trendStudy:state.trendStudy,
    trendRows:state.trendStudy?trendIds.map(id=>{
     const account=state.accounts[id],pos=account.position
     const m=metrics(history[id].filter(r=>r.opened>=state.trendStudy.started))
     const rule=trendRule(id,state.trends,(state.signal?.researchSide??state.signal?.d))
     return {id,name:names[id],n:m.n,win:m.win,net:m.net,dd:m.dd,gaps:m.gaps,side:pos?.d,reason:account.reason,
      threshold:rule.threshold,count:(state.signal?.researchSide??state.signal?.d)?rule.count:null,needed:rule.needed}
    }):[],
    stopRows:state.stopStudy?stopIds.map(id=>{
     const account=state.accounts[id],pos=account.position
     const m=metrics(history[id].filter(r=>r.opened>=state.stopStudy.started))
     return {id,n:m.n,win:m.win,net:m.net,dd:m.dd,gaps:m.gaps,side:pos?.d,stop:pos?.stop,first:pos?.first,
      multiple:pos?.netStop,atr:pos?.stopATR,reserve:pos?.reserve,planned:pos?.plannedLoss}
    }):[],
    research:ids.map(k=>({id:k,name:names[k],lossCount:state.accounts[k].lossCount||0,lastFilter:state.accounts[k].lastFilter,lastMemory:state.accounts[k].lastMemory,position:state.accounts[k].position?.d||0,reason:state.accounts[k].reason,balance:state.accounts[k].balance,...cache[k]}))}
 }
 async function persist(events){
  const now=Date.now(),batch=Array.from(feed.pending.entries()).slice(0,1400)
  if(batch.length===feed.pending.size)state.cursors={...feed.cursors}
  const sample=state.quote&&now-sampled>=60000?{t:now,q:state.quote,market:state.market,micro:state.error?null:state.brain?.structure?.market,signal:state.signal,errors:feed.errors}:null
  const n=await rpc('save',{rev,state,events,bars:batch.map(x=>x[1]),sample})
  if(n!==rev+1)throw Error('Unconfirmed revision')
  rev=n;saved=Date.now()
  if(sample)sampled=now
  for(const [key] of batch)feed.pending.delete(key)
 }
 function fatal(e){
  ready=false;bootError='Writer stopped'
  console.error('Paper worker halted',e.message.slice(0,100))
  if(!exiting){exiting=true;feed?.stop();setTimeout(()=>process.exit(1),300)}
 }
 let diaryBusy=false,nextDiary=0
 function backtrack(now){
  if(diaryBusy||!state.brain||now<nextDiary||feed.pending.size>500)return
  const diary=state.brain.diary??={}
  const trade=history.P.slice(-100).find(r=>horizons.some(h=>h>(diary[r.id]?.through||0)&&Math.ceil(r.exit/60000)*60000+h*60000<=now)
    &&(diary[r.id]?.retry||0)<now)
  if(!trade){nextDiary=now+30000;return}
  diaryBusy=true;nextDiary=now+5000
  aftermath(rpc,trade,now,horizons).then(record=>serial(async()=>{
   if(!ready||!record)return
   const prior=diary[trade.id]?.through||0
   if(record.gap)record.retry=now+300000
   diary[trade.id]=record
   for(const id of Object.keys(diary))if(!history.P.slice(-100).some(r=>r.id===id))delete diary[id]
   if(record.through>prior)await persist([{id:crypto.randomUUID(),type:'postexit',k:'P',t:Date.now(),value:record}]).catch(fatal)
   delete feed.errors.postexit
  })).catch(()=>{feed.errors.postexit='Post-exit archive retry pending';nextDiary=now+60000}).finally(()=>{diaryBusy=false})
 }
 let replayBusy=false,nextReplay=0,reportCache,reportAt=0
 function background(now){
  if(!state.brain||state.brain.replay?.done||replayBusy||now<nextReplay||feed.pending.size>600)return
  replayBusy=true;nextReplay=now+2300
  const end=state.brain.replay?.next??now-900000
  rpc('candles',{bar:'15m',end}).then(rows=>{
   const chunk=replayChunk(rows,now)
   if(!chunk.start)throw Error('Missing historical batch')
   return serial(async()=>{
    if(!ready)return
    if(mergeChunk(state.brain,chunk)){
     delete feed.errors.replay
     if(chunk.done)await persist([{id:crypto.randomUUID(),type:'replay',k:'P',t:Date.now(),value:state.brain.replay}]).catch(fatal)
    }
   })
  }).catch(()=>{feed.errors.replay='Replay retry pending';nextReplay=Date.now()+60000}).finally(()=>{replayBusy=false})
 }
 function tick(){
  if(!ready||busy||Date.now()-last<250)return
  busy=true
  serial(async()=>{
   if(!ready)return
   const now=last=Date.now(),packet=feed.packet(now)
   const events=step(state,history,packet,now)
   if(events.some(e=>e.type==='close'))refresh()
   if(events.length||feed.pending.size>=600||now-saved>=9000)await persist(events)
   const entry=state.brain?.current
   similar=entry?.memory?.examples||[];background(now);backtrack(now)
  }).catch(fatal).finally(()=>{busy=false})
 }
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost'),path=url.pathname
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':env.DASHBOARD_ORIGIN||'https://leeks-perp-playground.vercel.app','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type'}
  const send=(code,data)=>{res.writeHead(code,headers);res.end(JSON.stringify(data))}
  try{
   if(req.method==='OPTIONS')return send(204,{})
   if(path==='/health')return send(200,status())
   if(!ready||Date.now()-saved>25000)return send(503,{error:'Waiting for database lease'})
   if(req.method==='GET'){
    if(path==='/intelligence'){
     if(!reportCache||Date.now()-reportAt>3000){reportAt=Date.now();reportCache=JSON.stringify(report(state,history,names))}
     res.writeHead(200,headers);return res.end(reportCache)
    }
    if(path==='/state')return send(200,view())
    if(path==='/primary-archive'){
     const end=Math.min(history.P.length,Math.max(0,Number.parseInt(url.searchParams.get('end'),10)||0))
     const start=Math.max(0,end-100)
     return send(200,{next:start,rows:history.P.slice(start,end).reverse()})
    }
    if(path==='/history')return send(200,await rpc('history',{after:Math.max(0,Number(url.searchParams.get('after'))||0)}))
    if(path==='/candles'&&bars.includes(url.searchParams.get('bar')))return send(200,await rpc('candles',{bar:url.searchParams.get('bar'),end:Number(url.searchParams.get('end'))||Date.now()}))
    return send(404,{})
   }
   if(req.method!=='POST'||path!=='/control')return send(404,{})
   if(!await isOwner(req.headers.authorization))return send(403,{error:'Owner login required'})
   let body=''
   for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413,{})}
   const payload=JSON.parse(body)
   if(!['pause','resume','limits','capital','manual','verify'].includes(payload?.action))return send(400,{})
   if(payload.action==='verify')return send(200,{owner:true})
   await serial(async()=>{
    if(!ready)return send(503,{})
    const {out,rejected}=control(state,payload.action,payload,Date.now())
    try{await persist(out)}catch(e){fatal(e);return send(503,{})}
    refresh();send(200,rejected?{rejected}:view())
   })
  }catch{if(!res.headersSent)send(400,{error:'Invalid request or database unavailable'})}
 })
 server.listen(+(env.PORT||8787),'0.0.0.0')
 async function boot(){
  try{
   const restored=await restore(rpc)
   ;({state,history,rev}=restored)
   feed=makeFeed(tick);feed.cursors={...state.cursors};feed.audit=()=>scanPages(rpc,bars,()=>exiting)
   const deposits=[...refillDecember(state,history,Date.now()),...refill31(state,history,Date.now())]
   refresh()
   if(state.version!==version){
    const from=state.version
    // Entry schema and mode, not release time, identify compatible evidence.
    state.version=version
    await persist([...deposits,{id:crypto.randomUUID(),type:'version',k:'P',t:Date.now(),value:{from,to:version}}])
   }else if(deposits.length)await persist(deposits)
   similar=state.brain?.current?.memory?.examples||[]
   await persist([])
   ready=true;bootError=null;feed.start();timer=setInterval(tick,500)
   console.log('LeekBot ready',version,rev)
  }catch(e){
   if(e.message.includes('worker leased')){bootError='Standby · another writer holds the lease';setTimeout(boot,5500)}
   else fatal(e)
  }
 }
 await boot()
 async function close(){
  exiting=true;ready=false;clearInterval(timer);feed?.stop();server.close()
  await queued
  if(state){await persist([]);await rpc('release',{rev})}
 }
 return {close,server}
}
