import assert from 'node:assert/strict'
import {initial,plan,tick,candles,feature,scan,quote,update,manual,archive} from './worker/index.js'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
const dt=900000,t0=dt*2000000
function enter(d,flags={}){
 const s={...initial(),started:t0-500,signal:{end:t0,gates:{'Verified inputs':true},d,aligned:4,stop:100-d*.4,setup:'sample'},...flags}
 tick(s,{last:100,bid:100,ask:100,mark:100,ts:t0},t0)
 return s
}
for(const d of [1,-1]){
 let a=enter(d)
 assert(a.position)
 const q=v=>({ts:t0+1000,last:v,bid:v,ask:v,mark:v})
 tick(a,q(100-d*.45),t0+1000)
 assert(a.trades[0].why==='Stop'&&a.balance<2000)
 tick(a,q(100),t0+1500)
 assert(!a.position)
 a=enter(d)
 tick(a,q(100+d*3),t0+1000)
 assert(a.position.first&&a.position.left<a.position.size&&a.position.stop===a.position.e)
 tick(a,q(100+d*9),t0+2000)
 assert(a.trades[0].why==='Runner'&&a.balance>2000)
 a=enter(d)
 tick(a,{...q(100-d*2),ts:t0+40000},t0+40000)
 assert(a.trades[0].gap&&a.trades[0].why==='Liquidation estimate')
}
assert(!enter(1,{paused:true}).position)
assert(!enter(1,{started:t0+1}).position)
assert(!enter(1,{day:Math.floor(t0/86400000),lost:30}).position)
assert.equal(plan({stop:95,d:1},{ask:100},10),null)
assert.throws(()=>candles([],dt,t0,60))
const bars=Array.from({length:60},(_,i)=>[(i+1)*dt,100,101,99,100,30,0,0,'1'])
assert.equal(feature(candles(bars,dt,61*dt,60)).d,0)
bars[20][8]='0';assert.throws(()=>candles(bars,dt,61*dt,60))
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync('drizzle/0001_watch.sql','utf8'))
const DB={prepare(sql){const st=db.prepare(sql);return {first:()=>st.get(),all:()=>({results:st.all()}),bind:(...args)=>({run:()=>({meta:st.run(...args)}),all:()=>({results:st.all(...args)})})}}}
db.exec(fs.readFileSync('drizzle/0002_archive.sql','utf8'))
const start=1762398900000
const post=(i,n=1)=>archive(DB,new Request('https://localhost/archive?bar=15m',{method:'POST',headers:{'X-ZEC':'paper'},body:JSON.stringify(Array.from({length:n},(_,j)=>[start+(i+j)*dt,100,102,98,101,55]))}))
assert.equal((await (await post(1)).json()).appended,0)
assert.equal((await (await post(0,3)).json()).appended,3)
assert.equal((await (await post(0)).json()).appended,0)
assert.equal((await (await post(3,3)).json()).appended,3)
const selected=await (await archive(DB,new Request('https://localhost/archive?bar=15m&n=3&end='+(start+4*dt)))).json()
assert.deepEqual(selected.map(x=>x[0]),[2,3,4].map(i=>start+i*dt))
assert.equal((await (await archive(DB,new Request('https://localhost/archive'))).json())[0].n,6)
console.log('Archive ordering, duplicate, gap and date-window tests passed')
assert((await update(DB,'pause')).paused)
assert((await update(DB,'read')).paused)
assert(!(await update(DB,'resume')).paused)
new Function(fs.readFileSync('page.html','utf8').split('<script>')[1].split('</script>')[0])
console.log('Execution, pause, database, gap and syntax checks passed')
if(process.argv.includes('--network')){
 const s=await update(DB,'tick')
 console.log(s.signal?.gates,s.quote,s.error,s.scanError)
 assert(s.signal?.verified&&s.quote)
}
for(const d of [-1,1]){
 const q=(v,ts=t0)=>({last:v,bid:v,ask:v,mark:v,ts,mt:ts})
 const id='12345678-1234-1234-1234-123456789abc'
 const order={id,d,margin:50,lev:50,stop:100-d*.5,tp:100+d*2}
 for(const [move,why] of [[2.1,'Target'],[-.6,'Stop'],[.2,'Manual close'],[-1.5,'Liquidation estimate']]){
  const s=initial()
  assert(manual(s,q(100,t0-20000),t0,order))
  assert(manual(s,q(100),t0,{...order,lev:51}))
  assert.equal(manual(s,q(100),t0,order),undefined)
  assert(manual(s,q(100),t0,order))
  manual(s,q(100+d*move,t0+1000),t0+1000,why==='Manual close'?{id,close:true}:null)
  assert.equal(s.manual.trades[0].why,why)
  assert.equal(s.manual.balance,2000+s.manual.trades[0].net)
  assert.equal(s.balance,2000)
  assert(!s.manual.position)
  assert(manual(s,q(100),t0,order))
 }
}
import {page} from './page.mjs'
new Function(page().split('<script>')[1].split('</script>')[0])
import {analyze,patterns} from './worker/index.js'
for(const d of [-1,1]){
 const a=Array.from({length:60},(_,i)=>({t:t0+i*dt,o:100+i*d,h:100+i*d+0.3,l:100+i*d-0.3,c:100+i*d+d*.2,v:i===59?200:100}))
 const x=a.at(-1)
 const sig=analyze([a,a,a,a],[x],[[x.t,100-50*d,100+50*d]],x.t+dt)
 assert.equal(sig.d,d)
 assert(Object.values(sig.gates).every(Boolean))
 assert.equal(patterns(a,sig.f[3],d).setup,sig.setup)
 assert.equal(patterns(a,sig.f[3],-d).breakout,false)
}

// Render both sides with the reported tape and an expired quote.
import vm from 'node:vm'
{
 const elements={},now=Date.now(),end=now-now%dt
 const tape={buy:2438687,sell:1874074,tradeTime:now,full:false}
 const ctx=vm.createContext({$:k=>elements[k]??={setAttribute(){}},setInterval(){},book:{[end]:tape},state:initial(),failed:false,historyData:null,liveBars:{},quote:()=>({ts:now-50000,bid:100,ask:101}),bucket:()=>end,time:String,dt:String,direction:d=>d===1?'Long':'Short',fmt:(v,n=2)=>v==null?'—':v.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n})})
 vm.runInContext('const B=900000;'+fs.readFileSync('setup.js','utf8')+';display()',ctx)
 const flow=()=>elements.setupFlow.innerHTML
 assert.match(flow(),/Taker delta · partial.*?class="ok">\+564,613<\/b><i class="ok" aria-label="Passed">✓/)
 assert.match(flow(),/Exchange candle.*?Pending/)
 assert.doesNotMatch(flow(),/Rising OI/)
 assert.match(elements.setupHeadline.textContent,/Reconnecting feed/)
 elements.seeShort.onclick()
 assert.match(flow(),/Taker delta · partial.*?class="bad">\+564,613/)
 tape.sell=tape.buy
 elements.seeShort.onclick()
 assert.match(flow(),/Taker delta · partial.*?class="bad">0</)
 tape.sell+=20
 elements.seeShort.onclick()
 assert.match(flow(),/Taker delta · partial.*?class="ok">-20</)
 tape.buy=tape.sell=0
 elements.seeShort.onclick()
 assert.match(flow(),/Taker delta · partial.*?class="wait">No sample/)
 console.log('Stale ticker, partial tape, direction, ties and missing samples passed')
}
{
 const elements={},end=1800000000000
 const ctx=vm.createContext({$:k=>elements[k]??={setAttribute(){}},setInterval(){},book:{},state:initial(),failed:false,historyData:null,liveBars:{},quote:()=>null,bucket:()=>end,time:String,dt:String,direction:d=>d===1?'Long':'Short',fmt:String})
 const script=page().split('<script>')[1]
 vm.runInContext(script.slice(script.indexOf('// Private paper simulator'),script.indexOf('setInterval(display,1000)'))+';closed=true',ctx)
 for(const d of [-1,1])for(const vol of [79,80,99,100,119,120])for(const dir of [-1,0,1]){
 const rows=Array.from({length:60},(_,i)=>({t:end+(i-60)*dt,o:100+i*d,h:100+i*d+.3,l:100+i*d-.3,c:100+i*d+.2,v:i===59?vol:100}))
 const x=rows.at(-1)
 const a=ctx.state.signal=analyze([rows,rows,rows,rows],[x],[[x.t,vol/2-dir,vol/2+dir]],end)
 elements[d===1?'seeLong':'seeShort'].onclick()
 const rendered=elements.setupFlow.innerHTML
 assert.equal(/Volume pace ≥ [^<]+<\/span><b class="ok"/.test(rendered),vol>=100)
 assert.equal(/Taker delta[^<]*<\/span><b class="ok"/.test(rendered),dir*d>0)
 assert.match(elements.setupTrend.innerHTML,/context only/)
 assert.match(elements.setupPrice.innerHTML,/context only/)
 }
 console.log('36 long/short checklist comparisons passed')
}

{
 const legacy={...initial(),balance:989.5,manual:{balance:1012,trades:[{net:12}],position:null},trades:[{net:-10.5}]}
 delete legacy.startingBalance
 db.prepare('UPDATE desk SET body=? WHERE id=1').run(JSON.stringify(legacy))
 for(const action of ['pause','read','resume']){
  const s=await update(DB,action)
  assert.equal(s.balance,1989.5)
  assert.equal(s.manual.balance,2012)
  assert.equal(s.balance-s.startingBalance,-10.5)
  assert.equal(s.manual.balance-s.manual.startingBalance,12)
  assert.deepEqual(s.trades,legacy.trades)
  assert.deepEqual(s.manual.trades,legacy.manual.trades)
 }
 console.log('Both 2000 baselines and repeat migration passed')
}
import {liveSignal,review} from './worker/index.js'
import {collector} from './feed.mjs'
new Function(collector())
for(const d of [1,-1]){
 const end=dt*2100000,now=end+60000
 const sets=[96,4,2,1].map(n=>Array.from({length:60},(_,j)=>{
  const v=100-d*(60-j)*.05
  return [end-(60-j)*n*dt,v,v+.03,v-.03,v,100,0,0,'1']
 }))
 const packet={sets,live:{t:end,seen:now,o:100,c:100+.1*d,h:100.15,l:99.85,v:200},tape:{full:true,t:end,buy:100+50*d,sell:100-50*d,tradeTime:now}}
 const testPace=(v,elapsed)=>{
  const at=end+elapsed
  return liveSignal({...packet,live:{...packet.live,v,seen:at},tape:{...packet.tape,buy:v*(.5+d*.25),sell:v*(.5-d*.25),tradeTime:at}},at)
 }
 assert(Math.abs(testPace(27.1,180000).pace-1.355)<1e-10)
 assert(testPace(27.1,180000).gates['Volume ≥ 1×'])
 assert(!testPace(27.1,450000).gates['Volume ≥ 1×'])
 assert(!testPace(1,3000).gates['Volume ≥ 1×'])
 assert.equal(testPace(40,360000).pace,1)
 const a=liveSignal(packet,now)
 assert(a.live&&Object.values(a.gates).every(Boolean))
 const q=v=>({ts:now,last:v,bid:v,ask:v,mt:now,mark:v})
 const legacy={...initial(),balance:1990,lab:{level:1.5},signal:{gates:{'Rising open interest':false}},trades:[{net:-10}]}
 const at=end+180000
 tick(legacy,{...q(100+.1*d),ts:at,mt:at},at,testPace(27.1,180000))
 assert.equal(legacy.lab.level,1)
 assert.equal(legacy.balance,1990)
 assert.equal(legacy.trades.length,1)
 assert.equal(legacy.position?.d,d)
 const slow=initial()
 tick(slow,{...q(100+.1*d),ts:at,mt:at},at,testPace(18,180000))
 assert(!slow.position && slow.lab.trials[0].position?.d===d)
 const s=initial()
 tick(s,q(100+.1*d),now,a)
 assert(s.position?.live&&s.position.d===d)
 tick(s,q(100-d*.5),now,a)
 tick(s,q(100+.1*d),now,a)
 assert(!s.position&&s.trades.length===1)
 assert(!liveSignal(packet,now+16000))
 packet.tape.buy++
 assert(liveSignal(packet,now))
 assert.equal(liveSignal({...packet,tape:null},now).d,d)
 assert.equal(liveSignal({...packet,tape:{...packet.tape,full:false,tradeTime:now-12000,buy:5,sell:50}},now).d,d)
 assert.equal(liveSignal({...packet,tape:{...packet.tape,full:false,buy:5,sell:50}},now).d,-1)
 const rows=sets[3].map(r=>({h:r[2],l:r[3],c:r[4],o:r[1]})).concat(packet.live)
 rows.at(-26)[d===1?'h':'l']=100+d*10
 assert(!patterns(rows,feature(rows),d).breakout)
 rows.splice(-26,1)
 assert(patterns(rows,feature(rows),d).breakout)
}
{
 const s=initial()
 tick(s,{ts:t0,bid:100,ask:100,mark:100,last:100},t0)
 const mock=n=>Array.from({length:n},()=>({net:2}))
 s.lab.trials[0].trades=mock(19)
 for(const trial of s.lab.trials.slice(1))trial.trades=mock(20).map(()=>({net:-1}))
 review(s,t0)
 assert.equal(s.lab.level,1)
 s.lab.trials[0].trades=mock(20)
 review(s,t0)
 assert.equal(s.lab.level,1);assert.equal(s.lab.suggested,.8)
 assert.equal(s.balance,2000)
}
console.log('Automatic entries, stop, no duplicate, stale/missing volume, 25-bar threshold and strategy review passed')
{
 const html=page(),src=html.slice(html.indexOf('function netNow'),html.indexOf('function positionStrip'))
 const net=new Function(src+';return netNow')()
 for(const d of [-1,1]){
  const p=enter(d).position
  assert(net(p,{bid:100+d,ask:100+d,ts:t0},t0)>0)
  assert(net(p,{bid:100-d,ask:100-d,ts:t0},t0)<0)
  assert.equal(net(p,{ts:t0},t0+20000),null)
 }
 assert(html.includes('levelsOnChart(c,w,h,Y,pos,quote(),data,step)'))
}
{
 const html=page()
 for(const [,id] of html.matchAll(/\$\('(\w+)'\)/g)){
  assert(html.includes('id='+id)||html.includes('id="'+id+'"'),'Missing dashboard target '+id)
 }
}
{
 const html=page(),els={},labels=[]
 const draw=new Proxy({measureText:s=>({width:s.length*7}),fillText:s=>labels.push(s)},{get:(o,k)=>o[k]||(()=>{})})
 const src=html.slice(html.indexOf('let depth=null'),html.indexOf('function positionStrip'))+html.slice(html.indexOf('function levelsOnChart'),html.indexOf('function status()'))
 const api=new Function('$','fmt','sign','direction','time','state',src+';return {levelsOnChart,showPositions,useDepth,drawDepth}')(
  id=>els[id]??={},n=>Number(n).toFixed(2),Math.sign,d=>d===1?'Long':'Short',String,{})
 const t=Date.now()
 for(const d of [-1,1])for(const age of [0,20000])for(const bid of [99,101]){
  const p={d,e:100,margin:4,left:2,fees:.1,gross:0,opened:t,stop:100-d,tp:100+3*d}
  const q={ts:t-age,bid,last:bid,ask:bid+.01}
  labels.length=0
  api.showPositions(p,null,q,t)
  api.levelsOnChart(draw,360,300,n=>100+(100-n)*10,p,q,[],1)
  const fill=(d>0?bid:bid+.01)*(1-d*.0004),n=(fill-100)*d*2-.1-fill*.001
  assert(labels.some(s=>s.includes('Entry 100.00')&&s.includes(age?'Stale quote':n.toFixed(2)+' USDT')))
  assert(els.posRows.innerHTML.includes(age?'Unavailable':n.toFixed(2)))
 }
 api.showPositions(null,null,null,t)
 assert(els.posRows.innerHTML.includes('No open'))
 api.useDepth({ts:t,bids:[[100,15]],asks:[[101,20]]})
 api.drawDepth(t);assert(els.depthBody.innerHTML.includes('Spread 1.00'))
 api.drawDepth(t+20000);assert.equal(els.depthTime.textContent,'Offline')
 console.log('Chart and positions match on long, short, gain, loss and stale quotes. Depth expiry passed.')
}

// End-to-end persistence test at a controlled mid-bar time, with no initial tape.
{
 const original=Date.now
 const start=dt*2200000
 let now=start+dt/2
 Date.now=()=>now
 try{
  db.exec('DELETE FROM desk')
  const rows=Array.from({length:20},(_,i)=>[start-(i+1)*dt,100,101,99,100,200,0,0,'1'])
  const sample=(volume,last=101,delay=0)=>update(DB,'tick',{
   sets:[null,null,null,rows],
   tape:{full:false,t:start,tradeTime:now-37000,buy:1,sell:500},
   live:{t:start,o:100,c:last,h:110,l:97,v:volume,seen:now},
   quote:{ts:now-delay,mt:now,last,bid:last,ask:last+.01,mark:last}})
  const funded=await update(DB,'capital',{amount:500})
  assert.equal(funded.balance,500)
  assert(!(await sample(99)).position)
  assert(!(await sample(100,101,38000)).position)
  const open=await sample(100)
  assert.equal(open.position.d,1)
  assert.equal(open.position.signal.pace,1)
  assert(open.log.some(r=>r.what==='Skipped')&&open.log.some(r=>r.what==='Long opened'))
  assert((await update(DB,'capital',{amount:1000})).rejected)
  now+=1000
  const settled=await sample(105,108)
  assert.equal(settled.trades.length,1)
  assert(settled.trades[0].net>0)
  assert.equal(settled.balance,500+settled.trades[0].net)
  assert(!(await sample(115)).position)
  const journal=await update(DB,'read')
  assert.equal(journal.trades[0].why,'Runner')
  assert.equal(journal.startingBalance,500)
  const changed=await update(DB,'capital',{amount:1000})
  assert(Math.abs(changed.balance-1000-journal.trades[0].net)<1e-9)
  console.log('SQLite paper run passed: 0.99 wait, stale skip, 1.00 entry, runner close, no duplicate, balance and journal retained')
 }finally{Date.now=original}
}
