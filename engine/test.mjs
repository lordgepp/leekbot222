import {PGlite} from '@electric-sql/pglite'
import {vector} from '@electric-sql/pglite-pgvector'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {step,control,quoteOK} from './core.mjs'
import {restore} from './db.mjs'
import {isOwner} from './server.mjs'
import {Feed} from './market.mjs'
import {metrics,walk,rollback} from './study.mjs'
const db=new PGlite({extensions:{vector}})
await db.exec('create role anon;create role authenticated;')
await db.exec(readFileSync('engine/schema.sql','utf8'))
await db.exec("insert into leek.desk(id,digest) values (1,encode(sha256(convert_to('test','UTF8')),'hex'));set role anon")
const api=(instance,key='test')=>async(op,args={})=>(await db.query('select public.leek_worker($1,$2,$3,$4::jsonb) as result',[key,instance,op,JSON.stringify(args)])).rows[0].result
const rpc=api('unique-test-worker'),other=api('test-second-worker')
await assert.rejects(db.query('select body from leek.desk'))
await assert.rejects(api('unauthorized','bad')('claim'))
let {state,history,rev}=await restore(rpc)
await assert.rejects(other('claim'))
const start=900000*2000000,t=start+450000
const recovery=(at,d=1)=>({at,anchors:{},slow:{ready:false},fast:{ready:true,d,buy:50+10*d,sell:50-10*d,delta:20*d,move:.01*d}})
const input=(at,price,v=100)=>({micro:recovery(at),quote:{ts:at,mt:at,bid:price,ask:price+.01,last:price,mark:price},
 sets:[1440,60,30,15,5,3].map(n=>Array.from({length:60},(_,i)=>[(Math.floor(at/(n*60000))-(60-i))*n*60000,90+i/10+(n===5&&i===59?.08:0),90.1+i/10,89.9+i/10,90.05+i/10,200,0,0,'1'])),
 live:{seen:at,t:start,o:99,c:price,l:98,h:110,v},
 tape:{t:start,buy:60,sell:40,tradeTime:at},nextFunding:t+100000,settlements:[]})
let out=step(state,history,input(t-31000,100,62),t-31000)
assert(!state.accounts.P.position)
out=step(state,history,input(t,100),t)
assert(state.accounts.P.position)
assert.equal(state.accounts.P.position.signal.pace,1)
assert(state.accounts.B.position&&!state.accounts.C.position&&state.accounts.F.position)
assert.notEqual(state.accounts.P.position.id,state.accounts.B.position.id)
const uid=state.accounts.P.position.id
const save=async(e,conn=rpc)=>{rev=await conn('save',{rev,state,events:e,bars:[['15m',[t,1,2,1,2,22]]],sample:{t}})}
await save(out)
await assert.rejects(rpc('save',{rev:0,state,events:[],bars:[]}))
await rpc('release',{rev})
;({state,history,rev}=await restore(other))
assert.equal(state.accounts.P.position.id,uid)
await assert.rejects(rpc('claim'))
const sample=input(t+1000,105,130)
sample.settlements=[{rate:.001,at:t+500}]
out=step(state,history,sample,t+1000)
assert(!state.accounts.P.position.first&&state.accounts.TP0.position.first)
assert(state.accounts.P.position.funding<0)
await save(out,other)
out=step(state,history,input(t+2000,108,140),t+2000)
await save(out,other)
assert.equal(history.P.length,1)
assert(history.P[0].net>0&&history.P[0].fills.length===1)
const near=await other('similar',{before:t+3000,vector:history.P[0].vector})
assert.equal(near[0].id,uid)
assert.equal((await other('similar',{before:t,vector:history.P[0].vector})).length,0)
assert.equal((await other('candles',{bar:'15m',end:t})).length,1)
await other('release',{rev})
const again=await restore(rpc)
assert.equal(again.history.P[0].id,uid)
assert.deepEqual(again.history.P[0].vector.map(v=>v.toFixed(4)),history.P[0].vector.map(v=>v.toFixed(4)))
const {scanPages}=await import('./db.mjs')
assert.equal((await scanPages(rpc,['15m'],()=>false,0))['15m'].n,1)
step(state,history,input(t+3000,100,200),t+3000)
assert(state.accounts.P.position)
assert(control(state,'limits',{risk:10,daily:30,streak:3},t).rejected)
assert(!quoteOK(input(t,100).quote,t+19000))
assert(!await isOwner('Bearer bad',{OWNER_EMAIL:'a'},async()=>Response.json({email:'b',id:'b',email_confirmed_at:'yes'})))
assert(!await isOwner(''))
const feed=new Feed(()=>{})
const trade={tradeId:'a',ts:t,sz:'8',side:'buy'}
feed.ingest('trades',[trade,trade],t);assert.equal(feed.tape.buy,8)
const study={current:'B',round:1,cut:0}
const sets=Object.fromEntries(['A','B','C','D','E','F'].map((k,i)=>[k,Array.from({length:60},(_,j)=>({net:(j%2?1:2)+(i===1?0:3),fees:1,opened:j+1,exit:j+2,d:1}))]))
assert.equal(walk(study,sets,70).phase,'train')
assert(!walk(study,sets,80))
for(const list of Object.values(sets))list.push(...list.slice(0,30).map(x=>({...x,opened:x.opened+80,exit:x.exit+80})))
assert(walk(study,sets,130).passed)
sets[study.current].push({net:-200,fees:1,opened:131,exit:132,d:1})
assert.equal(rollback(study,sets,133).current,'B')
assert(metrics(sets.A).dd>.08)
await db.exec("reset role;insert into leek.bars values ('3m',0,'[]'),('3m',360000,'[]'),('1Mutc',1761955200000,'[]'),('1Mutc',1767225600000,'[]');set role anon")
const summary=await rpc('archive')
assert.equal(summary['3m'].missing,1);assert.equal(summary['3m'].gap,360000);assert.equal(summary['1Mutc'].missing,1)
await assert.rejects(api('unauthorized','bad')('archive'))
await db.close()
console.log('PostgreSQL + pgvector, lease conflict, recovery, journal, funding, partial exit, isolation, feed dedup, owner checks and walk-forward rollback passed')
const checkLogin=(confirmed,anonymous=false)=>isOwner('Bearer example',{OWNER_EMAIL:'owner@example.org'},async()=>Response.json({email:'owner@example.org',id:'1',email_confirmed_at:confirmed,is_anonymous:anonymous}))
assert(await checkLogin('yes'))
assert(!await checkLogin(null))
assert(!await checkLogin('yes',true))
const prevFetch=globalThis.fetch
try {
 const disconnected=new Feed(()=>{})
 const waitForJobs=async()=>{while(disconnected.busy.size)await new Promise(r=>setTimeout(r,1))}
 globalThis.fetch=async()=>{throw Error('offline')}
 disconnected.recover()
 await waitForJobs()
 assert.equal(disconnected.errors.tickers,'offline')
 const ts=Date.now()
 globalThis.fetch=async url=>{
  const u=new URL(url)
  assert.equal(u.searchParams.get('instId'),'ZEC-USDT-SWAP')
  const row={instId:'ZEC-USDT-SWAP',ts,last:'100',bidPx:'99.99',askPx:'100.01',markPx:'100',asks:[['100.01','10']],bids:[['99.99','10']]}
  return Response.json({code:'0',data:[u.pathname.endsWith('/candles')?[Math.floor(ts/900000)*900000,100,101,99,100,50,0,0,'0']:row]})
 }
 disconnected.recover()
 await waitForJobs()
 assert.deepEqual(disconnected.errors,{})
 assert.equal(disconnected.prices.mark,100)
 assert.equal(disconnected.prices.bid,99.99)
 assert.equal(disconnected.depth.ts,ts)
} finally {globalThis.fetch=prevFetch}
console.log('Confirmed owner, unconfirmed and anonymous denial, REST recovery after disconnect passed')

// Isolated forward trial, including the 462 ms whipsaw scenario.
const {filter,pressure,recall,trialIds}=await import('./experiments.mjs')
const {fresh,emptyHistory}=await import('./core.mjs')
const prior={id:'stop',d:-1,exit:t-462,why:'Stop',net:13}
const clean={flow:[1,2,3],wick:.2,extension:1}
const rule=(k,info=clean,d=1)=>filter(k,{d},info,prior,[],t)
assert.equal(rule('G').reason,'')
for(const k of ['H','L','M'])assert(rule(k).reason)
assert.equal(rule('H',clean,-1).reason,'')
assert.equal(filter('H',{d:1},clean,prior,[],prior.exit+180000).reason,'')
assert(rule('J',{...clean,wick:.4}).reason)
assert(rule('K',{...clean,extension:1.5}).reason)
assert(rule('I',{...clean,flow:[1,0,1]}).reason)
assert(!rule('I',{...clean,flow:[-1,-2,-3]},-1).reason)
const flowState={}
for(let i=0;i<=45;i++){
 const deltas=pressure(flowState,{buy:i*2,sell:i,t:start,tradeTime:t+i*1000},t+i*1000)
 if(i===45)assert.deepEqual(deltas,[15,15,15])
 else assert(!deltas.length)
}
assert(!pressure(flowState,null,t+46000).length)
const flips=Array.from({length:5},(_,i)=>[ {...prior,opened:t-80000+i*10000,exit:t-79000+i*10000},{d:1,opened:t-78000+i*10000,exit:t-77000+i*10000,net:-4} ]).flat()
assert.equal(recall(prior,1,flips,t).minutes,5)
assert.equal(recall(prior,1,flips.map(x=>({...x,net:3})),t).minutes,1)
for(const flag of [{gap:true},{fundingUnknown:true},{exit:t+1}]){
 const rows=structuredClone(flips);Object.assign(rows.at(-1),flag)
 assert.equal(recall(prior,1,rows,t).minutes,3)
}
const legacy=fresh()
for(const k of trialIds)delete legacy.accounts[k]
legacy.accounts.P.balance=2003.39
const restored=await restore(async op=>op==='claim'?{state:legacy,rev:1}:[])
assert.equal(restored.state.accounts.P.balance,2003.39)
for(const k of trialIds)assert.equal(restored.state.accounts[k].balance,2000)
const sim=fresh(),hs=emptyHistory()
for(const k of Object.keys(hs))hs[k].push(prior)
const ev=step(sim,hs,input(t,100),t)
assert.equal(sim.accounts.P.position.e,sim.accounts.G.position.e)
for(const k of 'HIJKLM')assert(!sim.accounts[k].position)
assert(ev.find(e=>e.k==='L'&&e.type==='skip').value.decision.memory.previousId==='stop')
assert.equal(sim.accounts.M.lastMemory.decision.memory.minutes,3)
console.log('Migration, control parity, all five gates, memory, gaps and look-ahead checks passed')
for(const [name,pct] of [['Core',2],['Fast',3.5],['Max',5]]){
 for(const d of [-1,1]){
  const model=fresh(),ledger=emptyHistory(),q=input(t,100)
  if(d===-1){
   q.tape.sell=120;q.micro=recovery(t,-1);q.sets[4].at(-1)[1]-=.08
   for(const rows of q.sets)for(const r of rows)for(let i=1;i<=4;i++)r[i]+=12-(r[0]-rows[0][0])/(rows[1][0]-rows[0][0])*.2
  }
  if(name!=='Core')assert(!control(model,'limits',{mode:name},t-1).rejected)
  step(model,ledger,q,t)
  const pos=model.accounts.P.position
  assert.equal(pos.mode,name)
  const multiple={Core:1,Fast:1.25,Max:1.5}[name]
  assert.equal(pos.netStop,multiple)
  assert(Math.abs(pos.reserve-(multiple-1)*pos.margin)<1e-8)
  assert(Math.abs(pos.plannedLoss-pos.margin*multiple)<1e-8)
  const budget=model.accounts.P.balance*pct/100
  assert.equal(pos.marginBudget,budget)
  assert(pos.margin<=budget&&pos.margin>budget-(name==='Core' ? .081 : .03))
  assert.equal(pos.size,model.accounts.G.position.size)
  control(model,'limits',{mode:'Max'},t+1)
  assert.equal(pos.mode,name)
  assert.equal(pos.netStop,multiple)
  assert(Math.abs(pos.reserve-(multiple-1)*pos.margin)<1e-8)
  assert(Math.abs(pos.plannedLoss-pos.margin*multiple)<1e-8)
 }
}
const stopped=fresh(),book=emptyHistory()
Object.assign(stopped.accounts.P,{lossCount:2,day:Math.floor(t/86400000),streak:0})
step(stopped,book,input(t,100),t)
step(stopped,book,input(t+1000,98),t+1000)
assert.equal(stopped.accounts.P.lossCount,3)
stopped.accounts.P.lastDecision=0
control(stopped,'limits',{mode:'Fast'},t+1100)
step(stopped,book,input(t+2000,100,140),t+2000)
assert(stopped.accounts.P.position)
const later=input(t+86400000,100)
step(stopped,book,later,t+86400000)
assert.equal(stopped.accounts.P.lossCount,0)
assert(control(stopped,'limits',{mode:'Extreme'},t).rejected)
console.log('Risk modes, daily loss counter, UTC reset and position preservation passed')
for(const i of [1,2,3,4,5]){
 const model=fresh(),ledger=emptyHistory(),q=input(t,100)
 q.sets[i].at(-1)[8]='0'
 step(model,ledger,q,t)
 assert.equal(!!model.accounts.P.position,i===5)
 assert(model.trends.some(z=>z.d===null))
}
for(const d of [-1,1]){
 const model=fresh(),ledger=emptyHistory(),q=input(t,100)
 if(d<0){
  q.tape.sell=120;q.micro=recovery(t,-1);q.sets[4].at(-1)[1]-=.08
  for(const rows of q.sets)for(const r of rows)for(let i=1;i<=4;i++)r[i]+=12-(r[0]-rows[0][0])/(rows[1][0]-rows[0][0])*.2
 }
 const mismatch=structuredClone(q)
 mismatch.micro=recovery(t,-d);mismatch.tape.sell=d>0?120:40
 step(model,ledger,mismatch,t)
 assert(!model.accounts.P.position)
 step(model,ledger,q,t)
 const p=model.accounts.P.position
 assert.equal(p.netStop,1)
 assert(Math.abs(p.plannedLoss/p.margin-1)<1e-8)
 assert.equal(p.liq,null)
 const profit=structuredClone(model),wins=emptyHistory(),trade=profit.accounts.P.position
 const tick=(dt,px)=>{
  const snap=input(t+dt,100)
  snap.quote.bid=snap.quote.ask=px
  step(profit,wins,snap,t+dt)
 }
 tick(1,trade.tp-d*.001)
 assert(!trade.first)
 tick(2,trade.tp+d*.000001)
 assert.equal(wins.P[0].why,'Full target')
 assert.equal(wins.P[0].fills.length,1)
 assert(Math.abs(wins.P[0].net/trade.margin-3)<.00001)
 const edge=input(t+1000,100)
 edge.quote.bid=edge.quote.ask=p.e*(1-d*.006)
 step(model,ledger,edge,t+1000)
 assert(model.accounts.P.position)
 edge.quote.ts=edge.quote.mt=t+2000
 edge.quote.bid=edge.quote.ask=p.stop-d*.00001
 step(model,ledger,edge,t+2000)
 assert.equal(ledger.P[0].why,'Stop')
 assert(Math.abs(ledger.P[0].net/p.margin+1)<.0001)
}
const loop=fresh(),journal=emptyHistory()
step(loop,journal,input(t,100),t)
step(loop,journal,input(t+1000,99),t+1000)
assert.equal(journal.U[0].why,'Liquidation estimate')
assert(!journal.P.length&&!journal.T.length)
assert(loop.accounts.T.position.liq<100*.986)
assert.equal(loop.accounts.T.position.mmr,.004)
const loss=input(t+1500,98.4)
step(loop,journal,loss,t+1500)
assert.equal(journal.T[0].why,'Liquidation estimate')
assert(!journal.P.length)
step(loop,journal,input(t+1600,98),t+1600)
assert.equal(journal.P[0].why,'Stop')
const dup=input(t+1600,100,180)
step(loop,journal,dup,t+1600)
assert(!loop.accounts.P.position)
step(loop,journal,input(t+2000,100,180),t+2000)
assert(loop.accounts.P.position)
step(loop,journal,input(t+91000,100,180),t+91000)
assert(loop.accounts.P.position)
console.log('Trend pullback gate, Core net stops, tier boundaries, no duplicate and same-bar re-entry passed')
for(const balance of [99,101,1997.80,4000]){
 const old=fresh()
 old.accounts.P.balance=balance
 old.accounts.P.limits={name:'Core',fixedMargin:100}
 const {state:migrated,history:journal}=await restore(async op=>op==='claim'?{state:old,rev:1}:[])
 const account=migrated.accounts.P
 assert.equal(account.limits.marginPct,2)
 step(migrated,journal,input(t,100),t)
 assert.equal(account.balance,balance)
 const cap=balance*.02
 assert.equal(account.position.marginBudget,cap)
 assert(account.position.margin<=cap&&account.position.margin>cap-.081)
}
{
 const {refillDecember}=await import('./core.mjs')
 const m=fresh(),a=m.accounts.P,h=emptyHistory()
 m.version='pace-2.6.0'
 assert.equal(refillDecember(m,h,t).length,0)
 a.balance=1829.23
 a.position={id:'8fd193e9-8f4d-4736-b8bc-35b3f7f34554',gross:0,fees:2.49,funding:-.1,netStop:1}
 const old=structuredClone(a.position)
 assert.equal(refillDecember(m,h,t)[0].type,'deposit')
 assert.equal((a.balance-2.59).toFixed(2),'2000.00')
 assert.equal((a.balance-a.startingBalance).toFixed(2),'-170.77')
 assert.deepEqual(old,a.position)
 assert.equal(refillDecember(JSON.parse(JSON.stringify(m)),h,t).length,0)
 assert.equal(m.accounts.A.balance,2000)
}
console.log('Percentage sizing, migration, one-time cash deposit and P&L preservation passed')
const {entryFilter}=await import('./experiments.mjs')
for(const name of ['Core','Fast','Max']){
 const model=fresh(),ledger=emptyHistory()
 control(model,'limits',{mode:name},t-1)
 for(let i=0;i<5;i++){
  const now=t+i*2000
  step(model,ledger,input(now,100,200),now)
  const p=model.accounts.P.position
  const ratio={Core:1,Fast:1.25,Max:1.5}[name]
  assert.equal(p.netStop,ratio)
  assert.equal(p.model,'stop-only')
  assert.equal(p.e,model.accounts.N.position.e)
  assert.equal(p.plannedLoss.toFixed(6),(p.margin*ratio).toFixed(6))
  const snap=input(now+500,100,200)
  snap.quote.bid=p.stop-.000001
  step(model,ledger,snap,now+500)
  assert(Math.abs(ledger.P[i].net/p.margin+ratio)<.0001)
 }
 assert.equal(model.accounts.P.lossCount,5)
 control(model,'pause',{},t+11000)
 step(model,ledger,input(t+12000,100,200),t+12000)
 assert(!model.accounts.P.position)
}
const packet=input(t,100),bars3=packet.sets[5],z=bars3.at(-1)
const checkArm=(k,rows=[])=>entryFilter(k,{d:1},packet,t,rows).reason
assert(checkArm('O')&&checkArm('Q'))
assert(checkArm('R',[{exit:t-1000,net:-50,e:100,d:1}]))
assert(!checkArm('R',[{exit:t-7300000,net:-50,e:100,d:1}]))
z[3]=94
assert(!checkArm('Q'))
packet.quote.ask=95.54
assert(!checkArm('O'))
const hold=fresh(),hbook=emptyHistory()
step(hold,hbook,input(t,100),t)
step(hold,hbook,input(t+1000,103,150),t+1000)
assert(hold.accounts.N.position.first&&!hold.accounts.S.position.first)
const reverse=input(t+2000,103,150)
for(const [i,r] of reverse.sets[3].entries())for(let j=1;j<=4;j++)r[j]+=12-i*.2
step(hold,hbook,reverse,t+2000)
assert.equal(hbook.S[0].why,'15m reversal')
console.log('All modes past 3 losses, stop math, entry filters, pause, trend hold passed')
const {plan}=await import('../worker/index.js')
for(const d of [1,-1]){
 const mode={name:'Core',fixedMargin:100,balance:2000}
 const quote={ask:100.01,bid:100}
 const build=(arm,stopATR)=>plan({d,arm,stopATR},quote,Infinity,mode)
 const baseline=build('N')
 for(const [arm,atr,ratio] of [['V',0,1.25],['W',0,1.5],['X',0,2],['Y',.2,1],['Y',baseline.e*.012,1.2],['Y',5,1.5]]){
  const p=build(arm,atr)
  assert(Math.abs(p.netStop-ratio)<1e-8)
  assert.equal(p.tp,baseline.tp)
  assert.equal(p.runner,baseline.runner)
  assert.equal(p.size,baseline.size)
  assert(Math.abs(p.reserve-(ratio-1)*p.margin)<1e-8)
  const exit=p.stop*(1-d*.0004)
  assert(Math.abs(((exit-p.e)*d*p.size-p.fees-exit*p.size*.0005)/p.margin+ratio)<1e-8)
 }
 assert.equal(build('Y',null),null)
}
const arms=fresh(),tradesByArm=emptyHistory(),snapshot=input(t,100)
for(const row of snapshot.sets[3]){row[2]+=.52;row[3]-=.52}
step(arms,tradesByArm,snapshot,t)
const locked=arms.accounts.Y.position.netStop
assert(locked>1&&locked<1.5)
for(const key of 'NVWXY')assert.equal(arms.accounts[key].position.e,arms.accounts.P.position.e)
step(arms,tradesByArm,input(t+200,100,200),t+200)
assert.equal(arms.accounts.Y.position.netStop,locked)
step(arms,tradesByArm,input(t+400,97.94,200),t+400)
assert(!arms.accounts.N.position&&arms.accounts.Y.position&&arms.accounts.W.position)
step(arms,tradesByArm,input(t+600,103,200),t+600)
assert(arms.accounts.Y.position.first)
assert.equal(arms.accounts.Y.position.stop,arms.accounts.Y.position.e)
const limited=fresh()
limited.accounts.X.balance=150
limited.accounts.X.limits={name:"Core",fixedMargin:100} // Legacy reserve rejection
step(limited,emptyHistory(),input(t,100),t)
assert(!limited.accounts.X.position&&limited.accounts.N.position)
console.log('Fixed & adaptive stops, reserves, caps, locked ATR, common entries and independent exits passed')
const {trendRule,trendFeature,trendIds}=await import('./experiments.mjs')
for(const sign of [1,-1]){
 const series=Array.from({length:60},(_,i)=>({c:100+sign*(i-59)*.1,h:101+sign*(i-59)*.1,l:99+sign*(i-59)*.1,v:10}))
 series[59].c=series[56].c*(1-sign*.001)
 const f=trendFeature(series)
 assert.equal(f.d,sign)
 assert.equal(f.legacy,0)
 const zz=Array.from({length:5},()=>({...f}))
 assert(!trendRule('N',zz,sign).reason&&trendRule('AH',zz,sign).reason)
 zz[0].d=0
 assert(trendRule('N',zz,sign).reason&&!trendRule('AB',zz,sign).reason)
 zz[1].d=0
 assert(trendRule('AB',zz,sign).reason&&!trendRule('AC',zz,sign).reason)
 zz[2].d=0
 assert(trendRule('AC',zz,sign).reason&&!trendRule('AD',zz,sign).reason)
 zz[0].strict=0
 assert(trendRule('AA',zz,sign).reason&&!trendRule('Z',zz,sign).reason)
 zz[0].d=null
 assert(trendIds.every(id=>trendRule(id,zz,sign).reason))
}
const pullModel=fresh(),histories=emptyHistory()
Object.assign(packet.quote,{bid:95.53,mark:95.54,last:95.54})
step(pullModel,histories,packet,t)
assert(pullModel.accounts.AD.position&&pullModel.accounts.AG.position)
assert(pullModel.accounts.AG.position.stopATR>0)
assert.equal(pullModel.accounts.AD.position.stopATR,null)
const soft=input(t,100,90)
soft.sets[3].at(-2)[5]=1000
const reduced=fresh()
step(reduced,emptyHistory(),soft,t)
assert(!reduced.accounts.P.position&&!reduced.accounts.AF.position)
soft.live.v=101
step(reduced,emptyHistory(),soft,t)
assert(!reduced.accounts.P.position)
assert(reduced.accounts.AE.position&&reduced.accounts.AF.position)
assert.equal(reduced.accounts.AF.position.threshold,10/12)
const up=input(t,100)
for(const rows of up.sets.slice(1)){
 rows.at(-1)[4]=rows.at(-4)[4]*.999
 rows.at(-1)[3]=rows.at(-1)[4]-.1
}
const primary=fresh()
step(primary,emptyHistory(),up,t)
assert(primary.accounts.P.position&&primary.accounts.N.position&&!primary.accounts.AH.position)
assert.equal(primary.accounts.P.position.netStop,1)
assert.equal(primary.accounts.P.position.marginBudget,40)
assert.equal(primary.accounts.P.position.threshold,1)
console.log('Trend trials, mirrored pullbacks, old control, adaptive volume, primary parity passed')

const download=new Feed(()=>{}),fetchOriginal=globalThis.fetch
const weekly=1762128000000
for(const k of (await import('./market.mjs')).bars)download.cursors[k]=0
Object.assign(download.cursors,{'1Wutc':weekly,'1Mutc':1761955200000,'3m':weekly})
try{
 let fail=true
 globalThis.fetch=async url=>{
  const params=new URL(url).searchParams,k=params.get('bar'),t=+params.get('after')
  if(k==='1Mutc'&&fail)throw Error('exchange failure')
  return Response.json({code:'0',data:k==='3m'?[[t-180000,2,3,1,2,10,0,0,'1']]:[]})
 }
 await download.backfill()
 assert.equal(download.cursors['1Wutc'],weekly)
 await download.backfill()
 assert(download.errors['history-1Mutc'])
 await download.backfill()
 assert.equal(download.cursors['3m'],weekly-180000)
 download.retry['history-1Wutc']=0
 await download.backfill()
 assert.equal(download.cursors['1Wutc'],0)
 assert.equal(download.cursors['1Mutc'],1761955200000)
 download.cursors['3m']=0
 download.audit=async()=>({'3m':{gap:weekly-180000,missing:1}})
 await download.scan()
 await download.backfill()
 assert(download.pending.has('3m.'+(weekly-360000)))
 globalThis.fetch=async()=>Response.json({code:'0',data:[['malformed']]})
 download.retry['history-1Mutc']=0
 await download.backfill()
 assert.equal(download.cursors['1Mutc'],1761955200000)
 assert(download.errors['history-1Mutc'])
}finally{globalThis.fetch=fetchOriginal}
console.log('Independent archive cursors, verified exhaustion, error isolation and gap recovery passed')

{
 const {zone,gate,evolve,neighbors,verdict,observe}=await import('./intel.mjs')
 const {replayChunk,mergeChunk,simulate,shadows}=await import('./replay.mjs')
 const {report}=await import('./report.mjs')
 const {names}=await import('./study.mjs')
 const D=86400000,u=[1,.2,0,1,0,.1,1,0],loss={opened:t-70000,exit:t-40000,id:'old',d:1,e:100,vector:u,margin:40,net:-10,mode:'Core',intel:{schema:1}}
 const sample=[loss,{...loss,id:'duplicate'},{...loss,id:'future',exit:t+1},{...loss,gap:true}]
 const memory=neighbors(sample,u,t,'Core')
 assert.equal(memory.raw,2);assert.equal(memory.n,1);assert.equal(memory.evidence,'Low evidence')
 assert(zone([loss],1,100,1,t).blocked)
 assert(zone([loss],1,100.4,1,t,{t:t-1,c:101}).reclaimed)
 assert(!zone([loss],1,100,1,t+D).blocked)
 assert(gate('I3',{d:1,t},[loss],100))
 assert(!gate('I0',{d:1,t},[loss],100))
 const made=fresh(),journal=emptyHistory()
 journal.P=[loss]
 const out=step(made,journal,input(t,100),t)
 assert(made.accounts.P.position.intel.t===t)
 assert.equal(made.accounts.P.position.intel.memory.evidence,'Low evidence')
 assert(out.some(e=>e.type==='observation'))
 const h=report(made,journal,names)
 assert(h.challengers.length>10&&h.timeline.length>0)
 assert(!step(made,journal,input(t+300,100),t+300).some(e=>e.type==='retrospective'))
 const log=[],emit=(type,value)=>log.push({type,value})
 const history=emptyHistory(),brain={mode:'Core',started:0,policy:'I0'}
 for(let i=0;i<92;i++){
  const r={opened:i*D+2,exit:i*D+4,mode:'Core',entryBalance:2000,net:0,intel:{schema:1,regime:i%2?'bullish':'Range'}}
  history.I0.push(r);history.I3.push({...r,net:1+i%2})
 }
 evolve(brain,history,60*D,emit)
 assert.equal(brain.lab.I3.phase,'holdout')
 assert.equal(brain.policy,'I0')
 const rejected=structuredClone(brain)
 const worse=structuredClone(history)
 worse.I3.slice(60).forEach(x=>x.net=-1)
 evolve(rejected,worse,91*D,emit)
 assert.equal(rejected.policy,'I0')
 evolve(brain,history,91*D,emit)
 assert.equal(brain.policy,'I3')
 history.P.push({opened:92*D,exit:92*D+10,entryBalance:2000,net:-180})
 evolve(brain,history,93*D,emit)
 assert.equal(brain.policy,'I0');assert.equal(brain.rollbacks,1)
 const bar=Array.from({length:500},(_,i)=>[i*900000,100,102,99,100+i/1000,120])
 const chunk=replayChunk(bar,500*900000),target={}
 assert.equal(chunk.buckets.Continuation.n,471)
 assert(mergeChunk(target,chunk));assert(!mergeChunk(target,chunk))
 const current=made.accounts.P.position,copy=structuredClone(current),queue={shadows:[shadows(current)]}
 const shock=input(t+500,98)
 simulate(queue,shock.quote,shock,1,t+500,emit)
 assert(queue.shadows[0].cases.some(r=>r.why==='Liquidation estimate'))
 simulate(queue,shock.quote,shock,1,t+20000,emit)
 assert.equal(queue.shadows.length,0);assert.deepEqual(copy,current)
 const watch={follow:[{exit:t,id:'a',d:1,high:101,low:99,last:t,fill:100,i:0,tp:105}]}
 observe(watch,made,t+60000,emit)
 assert.equal(log.at(-1).type,'followup');assert(log.at(-1).value.gap)
 const restoredV3=await restore(async op=>op==='claim'?{state:JSON.parse(JSON.stringify(made)),rev:1}:[])
 assert.equal(restoredV3.state.brain.started,made.brain.started)
 assert.equal(restoredV3.state.accounts.P.position.id,current.id)
 console.log('V3 pre-entry capture, clusters, chronology, retry gates, holdout rejection, promotion, rollback, replay isolation and restart passed')
}
{
 const {aftermath}=await import('./replay.mjs')
 const candles=[[0,0,1000,0,111],[60000,100,103,99,101],[120000,102,110,101,104],[180000,104,106,103,105]]
 const p={id:'post',exit:1,d:1,fill:100,tp:108}
 const snapshot=await aftermath(async()=>candles,p,240000,[1,3,5])
 assert.equal(snapshot.through,3)
 assert(!snapshot.results[0].target&&snapshot.results[1].target)
 assert(snapshot.results[1].best<.11)
 assert((await aftermath(async()=>candles.slice(2),p,240000,[1,3])).gap)
 console.log('Retrospective tracking excludes entry-minute extremes, gaps and future closes')
}

{
 const {FlowTape,profile}=await import('./micro.mjs')
 const {manage,choose,locate,similar,arms:research}=await import('./structure.mjs')
 const {report}=await import('./report.mjs'),{names}=await import('./study.mjs')
 const {execute}=await import('../worker/index.js')
 assert.equal(Object.keys(research).length,13)
 assert.equal(Object.keys(names).length,70)
 const f=new Feed(()=>{})
 const sec=1000,now=Math.floor(t/sec)*sec
 const b=input(now,100)
 for(const [j,k] of ['1Dutc','1H','30m','15m','5m','3m'].entries())f.ingest('candle'+k,b.sets[j].map(row=>[...row.slice(0,6),2,200,'1']),now)
 assert(!f.packet(now-sec).micro.fast.ready)
 for(let j=900;j>=1;j--){
  const ts=now-j*sec
  f.ingest('trades',[{ts,tradeId:'tick'+j,px:100-j*.001,sz:2,side:'buy'}],ts)
 }
 const m=f.packet(now).micro
 assert.equal(m.fast.label,'Initiative')
 assert.equal(m.slow.label,'Initiative')
 assert.equal(m.cvd,1800)
 assert.equal(m.area.total,1800)
 assert.equal(m.anchors.rolling24.v,100)
 assert(!f.packet(now+7000).micro.fast.ready)
 assert.equal(profile([{bins:new Map([[400,80],[401,20]])}]).low,100)
 const tape=new FlowTape()
 for(let j=120;j>=1;j--)tape.trade({ts:now-j*sec,px:100,sz:j>15?2:10,side:'sell'},now-j*sec)
 assert.equal(tape.read(f,now).fast.label,'Possible absorption')
 const market={...m,atr:1,levels:{support:99.92,high:101},area:{low:99,high:100.1,poc:99.4},bias:1,persistence:.8,slope:1}
 const lab=fresh(),records=emptyHistory()
 b.micro=market
 step(lab,records,b,now)
 const baseline=lab.accounts.P.position,mi=lab.accounts.MI.position
 assert(mi&&baseline&&lab.accounts.MC.position)
 assert.equal(mi.e,baseline.e);assert.equal(mi.stop,baseline.stop)
 const memory=similar([{...mi,net:1,exit:now},{...mi,net:2,exit:now-1}],mi.thesis,mi.mode)
 assert.equal(memory.n,1);assert.equal(memory.mean,2)
 const snap=report(lab,records,names)
 if(process.env.PREVIEW31)(await import('node:fs')).writeFileSync(process.env.PREVIEW31,JSON.stringify(snap))
 const loc=locate(market,100),clock={}
 const trigger=dt=>choose('MT',{pace:1,d:1},market,loc,{},clock,{...b.quote,ts:now+dt,mt:now+dt},now+dt)
 assert(!trigger(0).why);assert.match(trigger(15000).why,/expired/)
 const bad={...market,fast:{...m.fast,d:-1},slow:{...m.slow,d:-1}}
 const frozen=JSON.stringify(mi.thesis)
 for(let j=1;j<=22;j++){
  const at=now+1000*j,q={...b.quote,ts:at,mt:at}
  bad.at=at
  for(const k of ['P','MI']){
   const a=lab.accounts[k]
   manage(a.position,bad,locate(bad,100),q,at)
   execute(a,q,at,null)
  }
  if(j<21)assert(lab.accounts.MI.position)
 }
 assert.equal(lab.accounts.MI.trades[0].why,'Structure lost')
 assert.equal(lab.accounts.P.position.id,baseline.id)
 assert.equal(JSON.stringify(mi.thesis),frozen)
 const reverse={...market,fast:{...m.fast,high:100.3,close:100,move:-.08,label:'Failed aggression'},slow:{...m.slow,high:100.5}}
 const place=locate(reverse,100)
 assert.equal(place.signals.MR,-1);assert.equal(place.signals.MF,-1)
 const otherLab=fresh()
 step(otherLab,emptyHistory(),{...b,micro:reverse},now)
 assert.equal(otherLab.accounts.MR.position.d,-1)
 assert(!otherLab.accounts.P.position)
 assert.equal(otherLab.accounts.MJ.position.model,'tier1')
 assert.equal(otherLab.accounts.MX.position.model,'stop-only')
 console.log('3.1 print profile, VWAP, warmup, flow, reversal, paired exits, trigger expiry, leakage, isolation and primary parity passed')
}

{
 const {refill31}=await import('./core.mjs')
 const ledger=fresh(),a=ledger.accounts.P,h=emptyHistory();ledger.version='pace-3.1.0'
 a.balance=1901.9837081761614;a.startingBalance=2173.2647285588782
 h.P.push({id:'8fd193e9-8f4d-4736-b8bc-35b3f7f34554'})
 assert.equal(refill31(ledger,h,t).length,0)
 a.dec31Receipt={t:1798725762276}
 const prior=a.balance-a.startingBalance
 assert.equal(refill31(ledger,h,t)[0].type,'deposit')
 assert.equal(a.balance,2000)
 assert(Math.abs(a.balance-a.startingBalance-prior)<1e-9)
 a.balance-=20
 assert.equal(refill31(structuredClone(ledger),h,t+1000).length,0)
 assert.equal(ledger.accounts.A.balance,2000)
 console.log('Ledger-specific refill preserves net outcomes and cannot repeat after restart')
}
{
 const {exits,setExit,updateExit,exitReport}=await import('./exits.mjs')
 const {execute,initial}=await import('../worker/index.js')
 const {presets}=await import('./core.mjs')
 const {report}=await import('./report.mjs'),{names}=await import('./study.mjs')
 const lab=fresh(),h=emptyHistory()
 step(lab,h,input(t,100),t)
 for(const k of Object.keys(exits)){
  const p=lab.accounts[k].position
  assert.equal(p.e,lab.accounts.P.position.e)
  assert.equal(p.stop,lab.accounts.P.position.stop)
  assert.equal(p.experiment,k)
 }
 assert(!lab.accounts.P.position.exitRule)
 assert.equal(lab.accounts.P.position.tp,lab.accounts.TP5.position.tp)
 assert.equal(lab.accounts.P.position.runner,null)
 if(process.env.TPVIEW)(await import('node:fs')).writeFileSync(process.env.TPVIEW,JSON.stringify(report(lab,h,names)))
 for(const m of presets)for(const d of [-1,1])for(const k of Object.keys(exits).slice(1)){
  const s={...initial(),limits:m}
  const q={ts:t,mt:t,bid:100,ask:100.01,last:100,mark:100}
  execute(s,q,t,{d,live:true,arm:k,end:start+900000,pace:1,threshold:1,gates:{'Verified inputs':true}})
  const p=s.position
  p.funding=-.08
  setExit(p,k)
  const rule=p.exitRule
  const tick=(px,dt)=>{
   const quote={ts:t+dt,mt:t+dt,bid:px,ask:px,last:px,mark:px}
   updateExit(p,quote,d)
   execute(s,quote,t+dt,null)
  }
  tick(p.tp,1)
  if(k==='TP5'){
   assert.equal(s.trades[0].why,'Full target')
   assert(Math.abs(s.trades[0].net/p.plannedLoss-3)<1e-6)
   continue
  }
  assert(p.first&&p.left>0)
  assert(Math.abs(p.left-p.size*(1-rule.fraction))<.010001)
  assert((p.stop-p.e)*d>0)
  if(k==='TP4'){
   assert.equal(rule.fraction,.25)
   const stop=p.stop
   tick(p.e*(1+d*.06),2)
   assert((p.stop-stop)*d>0)
   tick(p.stop-d*.00001,3)
   assert.equal(s.trades[0].why,'Stop')
  }else{
   const expected=(p.size-p.left)*rule.first+p.left*rule.last
   tick(p.runner,2)
   assert(Math.abs(s.trades[0].net/p.margin-expected/p.size)<1e-6)
  }
 }
 const ref={opened:t,exit:t+1,net:4,plannedLoss:4,e:100,d:1,fees:0,mode:'Core'}
 h.TP0=[ref];h.TP1=[{...ref,net:6},{...ref,opened:t+1},{...ref,gap:true}]
 const row=exitReport(lab,h,metrics).rows[1]
 assert.equal(row.matched,1);assert.equal(row.lift,.5);assert.equal(row.excluded,1)
 console.log('TP research · six plans, three modes, both sides, funding, trailing stop, matched control and primary isolation passed')
}
{
 const {track,newPath,init32,grade,weekly,roll,context32,evidence}=await import('./evidence.mjs')
 const {liquidation,bookPrice,advance,begin}=await import('./forward.mjs')
 const {presets}=await import('./core.mjs')
 const {report}=await import('./report.mjs'),{names}=await import('./study.mjs')
 const h=emptyHistory(),model=fresh()
 const feed32=(time,price)=>{
  const b=input(time,price,200)
  b.depth={ts:time,bids:[[price,50000]],asks:[[price+.01,50000]]}
  b.nextFunding=t+9e7
  return b
 }
 const op=feed32(t,100)
 step(model,h,op,t)
 const p=model.accounts.P.position,v=model.brain.forward
 assert(p&&p.path32&&p.quality32&&p.quality32.at===p.opened)
 assert(p.quality32.coverage<100&&p.quality32.score<=p.quality32.coverage)
 assert.equal(v.jobs.length,1)
 assert.equal(Object.keys(v.jobs[0].models).length,45)
 assert.equal(bookPrice(null,t,1,5),null);assert.equal(bookPrice(op.depth,t,1,600),null)
 assert(liquidation(1,100,1,98,2,0,.004));assert(!liquidation(1,100,1,99,2,0,.004))
 assert(liquidation(1,100,-1,102,2,0,.004));assert(!liquidation(1,100,-1,101,2,0,.004))
 const frozen=JSON.stringify(p.quality32)
 for(const [ms,price] of [[10000,100.1],[20000,100.15],[30000,100.13],[31000,99.83],[32000,102]]){
  step(model,h,feed32(t+ms,price),t+ms)
 }
 assert.equal(v.jobs[0].entries['ET1 0.10%'].delay,31000)
 assert(!p.first&&model.accounts.TP0.position.first)
 const x=structuredClone(model.accounts.TP0.position)
 track(x,{bid:102},t+32001)
 const expected=x.gross-x.fees+x.funding+x.left*(102*.9996*.9995-x.e)
 assert(Math.abs(x.path32.net-expected)<1e-8)
 const restart=JSON.parse(JSON.stringify(model)),path=restart.accounts.P.position.path32
 assert.equal(path.peak,p.path32.peak)
 assert.equal(JSON.stringify(p.quality32),frozen)
 step(restart,h,feed32(t+33000,85),t+33000)
 assert.equal(h.P[0].path32.net,h.P[0].net)
 assert.equal(h.P[0].path32.hits[10].below,t+33000)
 assert(h.P[0].path32.capture<0)
 assert.equal(restart.brain.forward.completed,1)
 assert.equal(restart.brain.forward.timing['ET1 0.10% · 30s'].n,0)
 assert.equal(restart.brain.forward.timing['ET1 0.10% · 60s'].n,1)
 const control=restart.accounts.P
 control.startingBalance+=500;control.balance+=500
 const forward=restart.brain.forward
 const w=weekly(forward,h,control,t+34000,0)
 assert.equal(w.capitalChange,500);assert.equal(w.net,h.P[0].net)
 assert.equal(w.closing,control.balance)
 roll(forward,h,control,t+604800000,restart.brain,()=>{})
 assert.equal(forward.weeks.length,1)
 assert.equal(evidence(restart,h).tests[0].n,1)
 if(process.env.FORWARD_VIEW)(await import('node:fs')).writeFileSync(process.env.FORWARD_VIEW,JSON.stringify(report(restart,h,names)))
 console.log('V3.2 matched timing, depth, liquidation, retention, recovery, partial fills, weekly capital and pre-entry grading passed')
}
{
 const {presets}=await import('./core.mjs')
 const {execute,initial}=await import('../worker/index.js')
 for(const m of presets)for(const d of [1,-1])for(const side of [1,-1]){
  const s={...initial(),limits:m},q={ts:t,mt:t,bid:100,ask:100.01,last:100,mark:100}
  execute(s,q,t,{arm:'P',full3R:true,d,live:true,end:start+900000,pace:1,threshold:1,gates:{'Verified inputs':true}})
  const p=s.position
  assert.equal(p.full3R,true)
  assert.equal(p.runner,null)
  assert.equal(p.partialReturn,null)
  p.funding=-.081
  const tick=(x,ms)=>execute(s,{ts:t+ms,mt:t+ms,bid:x,ask:x,last:x,mark:x},t+ms,null)
  tick(p.e*(1+d*.019),1)
  assert(!p.fills.length&&!p.first)
  tick(side===1?p.tp:p.stop,2)
  assert.equal(s.trades[0].why,side===1?'Full target':'Stop')
  assert.equal(s.trades[0].fills.length,1)
  assert(Math.abs(s.trades[0].net/p.plannedLoss-(side===1?3:-1))<1e-8)
 }
 console.log('Full 3R and 1R stop, long/short, all modes after fees, funding and slippage passed')
}
{
 const setup=()=>{const q=input(t,100,180)
 for(const rows of q.sets.slice(4))for(const [j,r] of rows.entries())for(let i=1;i<=4;i++)r[i]+=12-j*.2
 q.tape.sell=1000
 return q}
 const model=fresh(),h=emptyHistory()
 step(model,h,setup(),t)
 assert.deepEqual(model.trends.map(z=>z.d),[-1,-1,1,1,1])
 assert.equal(model.accounts.P.position.d,1)
 assert.equal(model.accounts.P.position.signal.pace,1.8)
 assert(!model.accounts.N.position)
 for(const mutate of [q=>q.micro.at-=4000,q=>q.micro.fast.move=-1,q=>q.micro.fast.ready=false,q=>q.live.v=99,q=>q.sets[2]=[],q=>q.sets[1]=[],q=>q.micro.fast.delta=0,q=>q.quote.ts-=60000]){
  const snap=setup(),m=fresh();mutate(snap);step(m,emptyHistory(),snap,t);assert(!m.accounts.P.position)
 }
 const noDip=input(t,100),m=fresh()
 noDip.sets[4].at(-1)[1]-=.08
 step(m,emptyHistory(),noDip,t)
 assert(!m.accounts.P.position&&m.accounts.N.position)
 console.log('G · opposing 3m and 5m, 1.8x, independent recovery, no chase, stale and missing inputs passed')
}

{
 const {initCapture,advanceCapture,enroll,describe,observeCapture}=await import('./capture.mjs')
 const {plan}=await import('../worker/index.js')
 const {presets}=await import('./core.mjs')
 for(const d of [1,-1]){
  const a=input(t,100),config={...presets[0],balance:2000}
  a.nextFunding=t+1e8
  const p={...plan({d,full3R:true},a.quote,0,config),id:'matched',opened:t}
  const events=[],emit=(kind,data)=>events.push({kind,data})
  const original=JSON.stringify(p)
  const ctx={...describe(null,null,p),presets}
  let v=initCapture()
  enroll(v,p,a,t,ctx,emit)
  const tick=(n,move)=>{
   const at=t+n*1000,x=p.e+d*move
   const m={atr:1,levels:{'3m support':104,'3m resistance':96},fast:{ready:true,delta:-d,move:-d},slow:{ready:true,delta:-d,move:-d}}
   advanceCapture(v,{...a,quote:{ts:at,bid:x,ask:x,mark:x},micro:m},at,emit)
  }
  assert(v.jobs[0].paths.every(r=>r.e===p.e&&r.n===p.size))
  tick(1,6.5)
  const paths=v.jobs[0].paths
  assert.equal(paths[0].why,'Target')
  assert(Math.abs(paths[1].left-.25*p.size)<1e-8)
  assert(Math.abs(paths[2].left-.5*p.size)<1e-8)
  tick(16,8)
  assert.equal(paths[5].why,'Momentum faded');assert.equal(paths[6].why,'Opposing flow')
  tick(17,5);assert.equal(paths[4].why,'Trail')
  v=JSON.parse(JSON.stringify(v))
  for(let n=18;n<3620;n+=10)tick(n,-4)
  assert.equal(v.jobs.length,0)
  assert.equal(v.bins.Primary.n,1)
  assert.equal(v.bins.lift0.sum,0)
  assert.equal(JSON.stringify(p),original)
  assert.equal(events.at(-1).kind,'capture-result')
  enroll(v,p,a,t+4000000,ctx,emit)
  assert.equal(v.jobs[0].memory.n,1)
  advanceCapture(v,a,t+4020000,emit)
  assert.equal(v.excluded,1)
  const w=initCapture()
  enroll(w,p,a,t,ctx,emit)
  advanceCapture(w,{...a,quote:{bid:100,ask:100,mark:100-d*1.8}},t+500,emit)
  assert.equal(w.jobs[0].modes.Max[1].why,'Liquidation estimate')
  assert(!w.jobs[0].modes.Max[0].end)
 }
 const q=input(t,100),v=initCapture(),m=fresh()
 q.nextFunding=t+1e8
 step(m,emptyHistory(),q,t)
 assert.equal(m.brain.capture.jobs.length,1)
 assert(!m.brain.capture.errors)
 const {report}=await import('./report.mjs'),{names}=await import('./study.mjs')
 assert.equal(report(m,emptyHistory(),names).capture.pending,1)
 const stub={...q,micro:{...q.micro,levels:{'3m resistance':99}}},signal={d:1,pace:1,recovery:{move:1}}
 const account={limits:presets[0],balance:2000,reason:'Pullback missing'}
 for(const n of [0,1])observeCapture(v,stub,t+n,signal,m.trends,{signals:{},levels:[]},account,presets,()=>{})
 assert.equal(v.jobs.length,1)
 assert.equal(v.jobs[0].tag,'Breakout · Flat')
 assert(!account.position)
 console.log('V3.5 matched paths, liquidation, isolation, restart, prior-only memory, rejected entry and deduplication passed')
}
{
 const {hold}=await import('./hold.mjs')
 const {initCapture,advanceCapture,enroll,labels}=await import('./capture.mjs')
 const {plan}=await import('../worker/index.js')
 const {presets}=await import('./core.mjs')
 assert.equal(labels.length,15)
 for(const d of [1,-1]){
  const q=input(t,100),v=initCapture(),emit=()=>{}
  const p={...plan({d,full3R:true},q.quote,0,{...presets[0],balance:2000}),id:'R',opened:t}
  q.nextFunding=t+1e8
  const trends=[3,5,15,30,60].map(minutes=>({minutes,d:minutes===5?-d:d,end:Math.floor(t/(minutes*60000))*minutes*60000}))
  const feed=(at,px,broken=false)=>{
   const w={ready:true,delta:-d,move:-d,acceleration:broken?2:.5}
   const pivot=px+(broken?d:-d)
   return {...q,quote:{ts:at,last:px,mark:px,ask:px,bid:px},micro:{at,atr:1,anchors:{daily:{v:100}},fast:{...w,delta:broken?-d:d},slow:w,levels:{'15m support':pivot,'15m resistance':pivot}},frames:{'15m':{bar:{t:start-900000,l:px-1,h:px+1},swing32:d===1?'Higher':'Lower'}}}
  }
  const h=hold(feed(t,100),trends,d,t)
  assert(h.healthy&&!h.reversal&&h.tests[7][1]===false)
  assert(hold(feed(t,100,true),trends,d,t).reversal)
  assert(!hold(feed(t,100,true),trends,d,t+5000).ready)
  enroll(v,p,q,t,{env:'Trend',pair:[]},emit)
  const tick=(sec,move,bad=false)=>advanceCapture(v,feed(t+sec*1000,p.e+d*move,bad),t+sec*1000,emit,trends)
  const paths=v.jobs[0].paths
  tick(1,2.5)
  assert.equal(paths[12].floor,0)
  tick(2,7)
  for(const k of [7,8,9])assert(Math.abs(paths[k].peak-paths[k].floor-(k-5)*.5*p.margin)<1e-7)
  assert.equal(paths[13].left,p.size/2)
  assert(paths[10].floor>0&&paths[11].floor>0)
  const floor=paths[14].floor
  tick(3,6.8)
  assert(paths[14].floor>=floor&&!paths[14].end)
  for(let i=4;i<=18;i++)tick(i,6.9,true)
  assert(!paths[12].end)
  tick(19,6.9,true)
  for(const k of [12,13,14])assert.equal(paths[k].why,'Sustained reversal')
  tick(20,4.8)
  assert(paths[7].end&&!paths[8].end&&!paths[9].end)
  tick(21,3.8);assert(paths[8].end&&!paths[9].end)
  tick(22,2.8);assert(paths[9].end)
 }
 console.log('R1–R8 mirrored stops, HOLD, stale data, floor ratchets, 50% exit and sustained reversal passed')
}
