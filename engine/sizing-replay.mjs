// Analytical replay. Hooks into an isolated copy of 3.5's capture and hold modules.
import fs from 'node:fs'
import {grid,account,sizePlan,measure,settle,net,breached} from './sizing.mjs'

import {trendFeature,pullbackRule} from './experiments.mjs'
import {presets} from './core.mjs'
const [, ,dir,tag]=process.argv
const rows=fs.readdirSync(dir).flatMap(n=>JSON.parse(fs.readFileSync(dir+'/'+n))).sort((a,b)=>a[0]-b[0])
if(rows.some(([t,o,h,l,c,v],i)=>![t,o,h,l,c,v].every(Number.isFinite)||(i&&t-rows[i-1][0]!==60000)||l<=0||Math.min(o,c)<l||h<Math.max(o,c)||v<0))throw Error('Bad data')
const N=rows.length,T=rows[0][0],end=rows.at(-1)[0]+60000
const iso=i=>new Date(T+(i+1)*60000).toISOString().slice(0,16)
console.log(N,new Date(T),iso(N-1))
const frames=[3,5,15,30,60].map(minutes=>({minutes,bars:[],buf:[],d:null}))
const series=()=>new Float64Array(N),atr=series(),l3=series(),h3=series(),lo=series(),hi=series(),sup=series(),res=series(),trend=series(),vol=series(),signed=series(),acc=series(),acc4=series(),move4=series(),delta4=series(),volatility=series(),signals=[],alt=[]
let first
for(const [i,[t,o,h,l,c,v]] of rows.entries()){
 signed[i]=Math.sign(c-o)*v
 vol[i]=v+(vol[i-1]||0)
 delta4[i]=signed[i]+(signed[i-1]||0)+(signed[i-2]||0)+(signed[i-3]||0)
 if(i>=8){
  acc4[i]=(vol[i]-vol[i-4])/Math.max(1,vol[i-4]-vol[i-8]);acc[i]=v/Math.max(1,rows[i-1][5]);move4[i]=c-rows[i-4][4]
 }
 for(const f of frames){
  const ms=f.minutes*60000
  if(t%ms===0)f.buf=[]
  f.buf.push({o,h,l,c,v})
  if((t+60000)%ms===0){
   if(f.buf.length!==f.minutes){f.bars=[];f.d=null;continue}
   const bar={o:f.buf[0].o,c,h:Math.max(...f.buf.map(x=>x.h)),l:Math.min(...f.buf.map(x=>x.l)),v:f.buf.reduce((x,b)=>x+b.v,0)}
   f.bars.push(bar);if(f.bars.length>60)f.bars.shift()
   if(f.bars.length===60){
    const tr=trendFeature(f.bars);f.d=tr.d;f.body=c-bar.o;f.atr=tr.atr;f.dist=tr.distance
    const w=f.bars.slice(-26,-1)
    f.low=Math.min(...w.map(x=>x.l));f.high=Math.max(...w.map(x=>x.h))
    if(f.minutes===15){
     const range=f.bars.slice(-20).map(z=>z.h-z.l),sum=a=>a.reduce((x,y)=>x+y,0)
     f.exp=3*sum(range.slice(-5))>1.25*sum(range.slice(0,15))
     f.base=sum(f.bars.slice(-20).map(x=>x.v))/20
    }
   }
  }
 }
 if(frames.some(f=>f.d==null))continue
 first??=i
 const [f3,f5,z,half,hour]=frames
 atr[i]=z.atr;l3[i]=f3.low;h3[i]=f3.high;lo[i]=z.bars.at(-1).l;hi[i]=z.bars.at(-1).h;sup[i]=z.low;res[i]=z.high;volatility[i]=+z.exp
 trend[i]=half.d*10+hour.d
 if(z.buf.length===15||!(z.base>0))continue
 const pace=z.buf.reduce((s,r)=>s+r.v,0)*15/z.buf.length/z.base
 if(pace<1)continue
 for(const [arr,move] of [[signals,c-o],[alt,c-rows[i-3][4]]]){
  const d=Math.sign(move)
  if(!d||pullbackRule(frames,{d,recovery:{move}}).reason)continue
  arr.push({i,d,pace,atr:z.atr/c,trend15:z.d*d,extension:z.dist*c*d/z.atr,exp:+z.exp,shortTF:f3.d*d+f5.d*d})
 }
}
console.log('first',iso(first),'opportunities',signals.length)
// Second argument points to marks.json [open,high,low,close] aligned exactly with rows and rates.json keyed by UTC millisecond.
const marks=JSON.parse(fs.readFileSync(tag+'/marks.json')),rates=JSON.parse(fs.readFileSync(tag+'/rates.json'))
if(marks.length!==N||marks.some(([o,h,l,c])=>!(l>0&&l<=Math.min(o,c)&&h>=Math.max(o,c))))throw Error('Mark coverage')
const op=series(),hiPx=series(),loPx=series(),highMark=series(),lowMark=series(),charge=series()
for(let i=0;i<N;i++){
 op[i]=rows[i][1];hiPx[i]=rows[i][2];loPx[i]=rows[i][3];highMark[i]=marks[i][1];lowMark[i]=marks[i][2]
 charge[i]=(rates[rows[i][0]]||0)*marks[i][0]
}
const filtered=signals.filter(a=>a.atr>0&&a.atr<.01&&(a.pace<1.5||a.pace>=3))
const split=N-90*1440
function replay(m,bp,adaptive,model,from=0,to=N,save=false){
 const r=account(m,bp,adaptive),ledger=[]
 let until=from,amb=0,opened=false,unreal=0,paid=0
 for(const a of filtered){
  if(a.i<until)continue
  if(a.i>=to)break
  const d=a.d,c=rows[a.i][4],p=sizePlan(r,m,{ask:c+.005,bid:c-.005,mark:marks[a.i][3]},d)
  if(!p){r.skips++;continue}
  measure(r,r.cash+net(p,c-d*.005))
  let done=false
  for(let j=a.i+1;j<to;j++){
   if(charge[j]&&j>a.i+1)p.funding-=d*p.n*charge[j]
   const bad=d>0?lowMark[j]:highMark[j],good=d>0?highMark[j]:lowMark[j]
   const low=net(p,(d>0?loPx[j]:hiPx[j])-d*.005),high=net(p,(d>0?hiPx[j]:loPx[j])-d*.005)
   const liq=model!=='Stop only'&&breached(p,bad)
   const why=liq?'Liquidation':low<=-p.risk?'Stop':high>=3*p.risk?'Target':null
   // Conservative peak before trough within minute. Bound favorable equity at the target.
   measure(r,r.cash+Math.min(3*p.risk,net(p,good-d*.005)))
   measure(r,r.cash+Math.max(model==='Stop only'?-p.risk:-p.margin,net(p,bad-d*.005)))
   if(!why)continue
   if((liq||low<=-p.risk)&&high>=3*p.risk)amb++
   const boundary=(p.d*p.e-(p.margin-p.fees+p.funding)/p.n)/(p.d-p.mmr-.0005)
   let value=liq?(model==='Boundary'?Math.max(-p.margin,net(p,boundary-d*.005)):-p.margin):
     why==='Stop'?Math.min(-p.risk,net(p,op[j]-d*.005)):3*p.risk
   if(model!=='Stop only')value=Math.max(value,-p.margin)
   settle(r,p,value,why);paid+=p.funding
   if(save)ledger.push([m.name,bp,adaptive,iso(a.i),iso(j),d,p.e,p.n,p.margin,p.scale,p.funding,why,value,r.cash,r.dd])
   until=j;done=true;break
  }
  if(!done){
   opened=true;unreal=Math.max(-p.margin,net(p,rows[to-1][4]-d*.005));break
  }
 }
 return {...r,model,amb,opened,unreal,paid,equity:r.cash+unreal,...(save?{ledger}:{})}
}
const all=[],tests=[]
for(const m of presets){
 for(const model of ['Isolated','Stop only','Boundary']){
  for(const bp of grid(m))for(const adaptive of [false,true]){
   const x=replay(m,bp,adaptive,model)
   all.push(x)
  }
  const rows=all.filter(x=>x.mode===m.name&&x.model===model)
  const rank=s=>s.filter(x=>x.dd<.25&&!x.skips).sort((a,b)=>b.equity-a.equity)
  const win=rank(rows)[0]
  console.log(m.name,model,rank(rows).length,win?.bp,win?.adaptive,win?.equity,win?.dd)
  if(model==='Isolated'){
   const train=rank(rows.map(x=>replay(m,x.bp,x.adaptive,model,0,split)))[0]
   tests.push({mode:m.name,win:win&&replay(m,win.bp,win.adaptive,model,0,N,true),train,late:train&&replay(m,train.bp,train.adaptive,model,split,N)})
  }
 }
 fs.writeFileSync(tag+'/results.json',JSON.stringify({N,first:iso(first),end:iso(N-1),all,tests}))
}
