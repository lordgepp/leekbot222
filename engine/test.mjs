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
const input=(at,price,v=100)=>({quote:{ts:at,mt:at,bid:price,ask:price+.01,last:price,mark:price},
 sets:[96,4,2,1].map(n=>Array.from({length:60},(_,i)=>[start-(60-i)*n*900000,90+i/10,90.1+i/10,89.9+i/10,90.05+i/10,200,0,0,'1'])),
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
const sample=input(t+1000,103,130)
sample.settlements=[{rate:.001,at:t+500}]
out=step(state,history,sample,t+1000)
assert(state.accounts.P.position.first)
assert(state.accounts.P.position.funding<0)
await save(out,other)
out=step(state,history,input(t+2000,107,140),t+2000)
await save(out,other)
assert.equal(history.P.length,1)
assert(history.P[0].net>0&&history.P[0].fills.length===2)
const near=await other('similar',{before:t+3000,vector:history.P[0].vector})
assert.equal(near[0].id,uid)
assert.equal((await other('similar',{before:t,vector:history.P[0].vector})).length,0)
assert.equal((await other('candles',{bar:'15m',end:t})).length,1)
await other('release',{rev})
const again=await restore(rpc)
assert.equal(again.history.P[0].id,uid)
step(state,history,input(t+3000,100,200),t+3000)
assert(!state.accounts.P.position)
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
