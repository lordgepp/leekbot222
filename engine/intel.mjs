import {trendFeature} from './experiments.mjs'
export const gates={I0:'Unrestricted retry',I3:'Wait 3 min',I5:'Wait 5 min',I15:'Wait 15 min',IV:'Volatility wait',IS:'Structure reset',IZ:'ATR loss zone',IP:'Pressure reset',IM:'Memory retry',IC:'Quality ≥ 70',IR:'Trend regime',IB:'Breakout only',IT:'Trend pullback',IE:'Avoid exhaustion',IX:'Expansion',IQ:'Range edge'}
const minute=60000,avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null
const clip=x=>Math.max(-1,Math.min(1,x))
export function classify(f,bars){
 if(!f?.atr||bars.length<26)return 'Uncertain'
 const x=bars.at(-1),w=bars.slice(-26,-1),h=Math.max(...w.map(b=>b.h)),l=Math.min(...w.map(b=>b.l))
 const gap=(f.fast-f.slow)/f.atr
 if(x.c>h||x.c<l)return 'Breakout'
 if(x.h>h&&x.c<h||x.l<l&&x.c>l)return 'Failed breakout'
 if(Math.abs(x.c-f.vw)>3*f.atr)return 'Exhaustion'
 if(f.momentum*gap<0&&Math.abs(f.momentum)*x.c>1.5*f.atr)return 'Reversal'
 if(Math.abs(gap)<.2)return h-l<4*f.atr?'Consolidation':'Range'
 return (Math.abs(gap)>=1?'Strong ':'Moderate ')+(gap>0?'bullish':'bearish')
}
export function frames(series){
 const out={}
 for(const [k,rows] of Object.entries(series)){
  const a=[...rows.values()].sort((x,y)=>x[0]-y[0]).slice(-60).map(([t,o,h,l,c,v])=>({t:+t,o:+o,h:+h,l:+l,c:+c,v:+v}))
  if(a.length<26)continue
  const f=trendFeature(a),last=a.at(-1),w=a.slice(-26,-1)
  const sample=a.slice(-45),range=sample.slice(-14).reduce((n,b)=>n+b.h-b.l,0)/14
  const dist=sample.slice(13).map((_,i)=>sample.slice(i,i+14).reduce((n,b)=>n+b.h-b.l,0)/14)
  const swing32=last.h>a.at(-2).h&&last.l>a.at(-2).l?'Higher':last.h<a.at(-2).h&&last.l<a.at(-2).l?'Lower':'Mixed'
  out[k]={...f,atrPct:dist.filter(x=>x<=range).length/dist.length,swing32,slope:a.length>27&&f.atr?(f.fast-trendFeature(a.slice(0,-2)).fast)/f.atr:null,bar:last,closed:true,strength:f.atr?(f.fast-f.slow)/f.atr:null,regime:classify(f,a),
   support:Math.min(...w.map(x=>x.l)),resistance:Math.max(...w.map(x=>x.h))}
 }
 return out
}
export function zone(rows,d,price,atr,t,bar){
 const width=Math.max(.001*price,Math.min(.01*price,(atr||.006*price)*.5))
 const failed=rows.slice(-100).filter(x=>!x.gap&&x.exit<t&&t-x.exit<7200000&&x.net<0&&x.d===d&&Math.abs(x.e-price)<=width)
 const last=failed.at(-1),level=last&&last.e+d*width*.5
 const reclaimed=!!(last&&bar&&bar.t>=last.exit&&(bar.c-level)*d>0&&(price-level)*d>0)
 return {width,level,count:failed.length,reclaimed,blocked:!!last&&!reclaimed,last:last?.id}
}
// Exact search over the restored pgvector cache. Same-side, closed primary outcomes only.
// Collapse correlated entries before computing descriptive statistics.
export function neighbors(rows,v,t,mode,extra=[]){
 const hits=[]
 for(const r of rows.slice(-2000)){
  if(r.exit>=t||r.gap||r.fundingUnknown||!r.vector||r.d!==v[0]||!(r.margin>0))continue
  const richer=r.intel?.features
  const context=richer?.length===extra.length?extra.map((x,i)=>.35*(x-richer[i])):[]
  const dist=Math.hypot(...v.map((x,i)=>x-r.vector[i]),...context)
  if(!(dist<=.8))continue
  hits.push({id:r.id,t:r.opened,end:r.exit,dist,net:r.net,roe:r.net/r.margin,mfe:r.mfe,mae:r.mae,why:r.why,
   compatible:r.intel?.schema===1&&r.mode===mode})
 }
 const chosen=[]
 for(const h of hits.sort((a,b)=>a.dist-b.dist)){
  if(chosen.every(x=>x.end+3600000<h.t||h.end+3600000<x.t))chosen.push(h)
  if(chosen.length===40)break
 }
 const valid=chosen.filter(x=>x.compatible),n=valid.length,rs=valid.map(x=>x.roe)
 let path=1,peak=1,drawdown=0
 for(const h of [...valid].sort((a,b)=>a.t-b.t)){
  const r=rows.find(x=>x.id===h.id)
  if(r?.entryBalance>0){path*=1+h.net/r.entryBalance;peak=Math.max(peak,path);drawdown=Math.max(drawdown,1-path/peak)}
 }
 const causes=Object.entries(Object.groupBy(valid.filter(h=>h.net<0),h=>h.why)).sort((a,b)=>b[1].length-a[1].length)
 return {wins:valid.filter(h=>h.net>0).length,losses:valid.filter(h=>h.net<0).length,drawdown:n?drawdown:null,commonExit:causes[0]?.[0],distance:valid[0]?.dist,raw:hits.length,clusters:chosen.length,strict:valid.filter(x=>x.dist<=.4).length,n,evidence:n>=30?'Descriptive':'Low evidence',
  mean:avg(rs),win:avg(rs.map(x=>+(x>0))),winner:avg(rs.filter(x=>x>0)),loser:avg(rs.filter(x=>x<0)),
  mfe:avg(valid.map(x=>x.mfe)),mae:avg(valid.map(x=>x.mae)),range:n?[Math.min(...rs),Math.max(...rs)]:null,
  uncertainty:n?Math.min(1,Math.sqrt(Math.log(40)/(2*n))):null,examples:chosen.slice(0,5)}
}
export function assess(a,v,market,packet,history,t,mode,flow){
 const q=packet.quote,f=packet.frames?.['15m'],bar=packet.frames?.['3m']?.bar,d=a.d
 const levels=side=>market.depth?.[side]?.reduce((s,x)=>s+Number(x[1]),0)||0
 const b=levels('bids'),s=levels('asks'),imbalance=b+s?(b-s)/(b+s):null
 const aligned=market.trends.filter(x=>x.d===d).length
 const regime=f?.regime||'Uncertain',vol=f?.atr/q.last
 const z=zone(history,d,q.last,f?.atr,t,bar)
 const features=[...market.trends.map(x=>x.d||0),clip((f?.strength||0)/2),clip((f?.distance||0)*30),
  clip((f?.momentum||0)*30),clip((vol||0)*50),imbalance||0,+market.acceleration,
  f?.atr?clip((q.last-f.support)/f.atr/4):0,f?.atr?clip((f.resistance-q.last)/f.atr/4):0,clip(z.count/3),
  ...['bullish','bearish','Breakout','Range','Exhaustion','Reversal'].map(k=>+regime.includes(k))]
 const memory=neighbors(history,v,t,mode,features)
 const sustained=flow.length===3&&flow.every(n=>n*d>0)
 const parts={trend:aligned*4,volume:Math.round(10*Math.max(0,clip(a.pace/1.5))),pressure:sustained?10:a.delta*d>0?5:0,
 structure:market.pattern?10:0,memory:memory.n>=30?memory.mean>0?10:0:5,regime:/bullish|bearish/.test(regime)?10:0,
 retry:z.blocked?0:10,extension:f&&Math.abs(q.last-f.vw)<2*f.atr?5:0,data:market.full&&market.depth?10:0,spread:market.spread/q.last<.0005?5:0}
 return {schema:1,t,d,features,regime,volatility:!vol?'Unknown':vol>.015?'High':vol<.004?'Low':'Normal',aligned,pace:a.pace,
  sessionUTC:new Date(t).getUTCHours(),atr:f?.atr,imbalance,sustained,zone:z,memory,parts,score:Object.values(parts).reduce((x,y)=>x+y,0),
  previous:history.at(-1)?.id,source:a.setup,vector:v,pattern:market.pattern||null,acceleration:market.acceleration,
  edge:f?Math.min(Math.abs(q.last-f.support),Math.abs(q.last-f.resistance))/f.atr:null}
}
export function gate(k,x,rows,price){
 if(!x)return ''
 const last=rows.at(-1),age=last?(x.t-last.exit)/minute:Infinity
 const retry=last?.net<0&&age<120,z=zone(rows,x.d,price,x.atr,x.t,x.bar)
 const wait={I3:3,I5:5,I15:15,IV:Math.min(30,Math.max(3,Math.ceil(1000*(x.atr||0)/price)))}[k]
 if(retry&&age<wait)return 'After loss · wait '+wait+' min'
 if(k==='IS'&&retry&&!x.pattern&&!z.reclaimed)return 'Need structure confirmation'
 if(k==='IZ'&&z.blocked)return 'Failed ATR zone · waiting for reclaim'
 if(k==='IP'&&retry&&!x.sustained)return 'Need three pressure windows'
 if(k==='IM'&&retry&&z.blocked&&age<(x.memory.n>=30&&x.memory.mean<0?30:5))return 'Memory retry delay'
 if(k==='IC'&&x.score<70)return 'Shadow quality below 70'
 if(k==='IR'&&!x.regime.includes(x.d===1?'bullish':'bearish'))return 'Trend regime mismatch'
 if(k==='IB'&&x.regime!=='Breakout')return 'Wait for breakout'
 if(k==='IT'&&(!/bullish|bearish/.test(x.regime)||!x.pattern))return 'Wait for trend and pattern'
 if(k==='IE'&&x.regime==='Exhaustion')return 'Price extended'
 if(k==='IX'&&(!x.acceleration||x.regime!=='Breakout'))return 'Wait for accelerating breakout'
 if(k==='IQ'&&(x.regime!=='Range'||!(x.edge<=.5)))return 'Wait for range edge'
 return ''
}
import {diagnose} from './structure.mjs'
export function review(r,rows){
 const z=zone(rows.filter(x=>x.opened<r.opened),r.d,r.e,r.intel?.atr||r.market?.trends?.[2]?.atr,r.opened)
 const uncertain=r.gap||r.fundingUnknown,liquid=r.why==='Liquidation estimate'
 const reason=uncertain?'Incomplete observations':liquid?'Simulated liquidation':z.count?'Repeated loss zone':
 r.intel?.regime==='Failed breakout'?'Failed breakout':r.net<0&&r.mfe<.001?'Little favorable movement':r.net<0?'Loss · cause uncertain':'Positive outcome'
 return {structural:diagnose(r),id:r.id,t:r.exit,side:r.d,entry:r.e,net:r.net,version:r.version,regime:r.intel?.regime||'Unknown',why:r.why,reason,
  previousFailures:z.count,confidence:uncertain?'Insufficient':liquid?'Recorded exit':'Hypothesis',
  next:uncertain?'Exclude from validation':liquid?'Compare isolated and stop-only exits':z.count?'Test a reclaim before retry':'Compare delayed entry and hold',
  setup:r.setup,aligned:r.intel?.aligned,delta:r.signal?.delta,pace:r.signal?.pace,mfe:r.mfe,mae:r.mae,duration:r.exit-r.opened,score:r.intel?.score}
}
// Compare equal UTC exposure windows. A day with no entry earns zero.
// Only clean completed days and compatible decisions enter the paired test.
const day=86400000
export function pairs(base,arm,start,end){
 const buckets=new Map()
 for(const [j,list] of [base,arm].entries())for(const r of list){
  const t=Math.floor(r.exit/day)*day
  if(t<start||t+day>end||r.opened<start||r.exit>end)continue
  if(!buckets.has(t))buckets.set(t,{t,a:0,b:0,units:[0,0],regimes:[],bad:false})
  const x=buckets.get(t)
  if(r.gap||r.fundingUnknown||r.intel?.schema!==1||!(r.entryBalance>0)||!Number.isFinite(r.net))x.bad=true
  x[j?'b':'a']+=r.net/r.entryBalance
  x.units[j]++;x.regimes.push(r.intel?.regime)
 }
 return [...buckets.values()].filter(x=>!x.bad).sort((a,b)=>a.t-b.t)
}
function stats(xs){
 let equity=1,peak=1,dd=0
 for(const r of xs){equity*=1+r;peak=Math.max(peak,equity);dd=Math.max(dd,1-equity/peak)}
 return {mean:avg(xs),dd,net:equity-1}
}
export function verdict(rows,min,round=1){
 const delta=rows.map(x=>x.b-x.a),m=avg(delta),n=rows.length
 const base=stats(rows.map(x=>x.a)),arm=stats(rows.map(x=>x.b))
 const se=n>1?Math.sqrt(delta.reduce((v,d)=>v+(d-m)**2,0)/n/(n-1)):null
 const regimes=new Set(rows.flatMap(x=>x.regimes).filter(x=>x&&x!=='Uncertain')).size
 const count=[0,1].map(j=>rows.reduce((a,x)=>a+x.units[j],0))
 const enough=n>=min&&Math.min(...count)>=min
 // Conservative screening heuristic. Never treat a score as a probability.
 const passed=enough&&regimes>=2&&arm.net>0&&arm.mean>0&&arm.dd<=.08&&arm.dd<=Math.max(.02,base.dd)&&
  m>(4+Math.log(round))*se&&m*n>Math.max(...delta)&&arm.mean*n>Math.max(...rows.map(x=>x.b))&&
  [rows.slice(0,n>>1),rows.slice(n>>1)].every(chunk=>avg(chunk.map(x=>x.b-x.a))>0)
 return {n,min,regimes,count,base,arm,lift:m,se,passed,enough}
}
export function evolve(brain,history,t,emit){
 const lab=brain.lab??={},today=Math.floor(t/day)*day
 if(brain.policy&&brain.policy!=='I0'){
  const k=brain.policy,after=history.P.filter(x=>x.opened>brain.changed)
  const test=stats(after.map(x=>x.net/x.entryBalance))
  const monitor=pairs(history.I0,history.P,brain.changed,t)
  if(test.dd>=.08||after.at(-1)?.gap||after.at(-1)?.fundingUnknown||after.length>=20&&test.mean<=0||
    monitor.length>=20&&avg(monitor.map(x=>x.b-x.a))<0){
   emit('rollback',{from:k,to:'I0',test,reason:'Drawdown, data integrity or deteriorating returns'})
   brain.policy='I0';brain.rollbacks=(brain.rollbacks||0)+1
   for(const trial of Object.values(lab)){trial.cut=t;trial.phase='train';trial.result=null}
  }
  return
 }
 for(const k of Object.keys(gates).slice(1)){
  const x=lab[k]??={phase:'train',cut:brain.started,round:1}
  if(x.day===today)continue
  x.day=today
  const paired=pairs(history.I0.filter(r=>r.mode===brain.mode),history[k].filter(r=>r.mode===brain.mode),x.cut,t)
  x.result=verdict(paired,x.phase==='train'?60:30,x.round)
  if(!x.result.enough)continue
  // Avoid selecting an apparently successful arm that has unobserved open losses.
  if(brain.openArms?.includes(k)||brain.openArms?.includes('I0'))continue
  const hold=x.phase==='holdout'
  emit('evaluation',{id:k,phase:x.phase,...x.result})
  x.cut=t
  if(!hold&&x.result.passed){x.phase='holdout';x.training=x.result;continue}
  x.phase='train';x.round++
  // Quality stays shadow-only until independently calibrated. No risk changes.
  if(hold&&x.result.passed&&k!=='IC'){
   brain.policy=k;brain.changed=t;brain.promotions=(brain.promotions||0)+1
   emit('promotion',{from:'I0',to:k,training:x.training,holdout:x.result,applies:'Next entry only'})
   break
  }
 }
}
export const horizons=[1,3,5,15,30,60,120,240,720,1440]
// Prospective quote observations, separate from the settlement ledger.
export function observe(brain,state,t,emit,record){
 const q=state.quote,p=state.accounts.P,mid=q.last
 let w=brain.flat
 if(p.position||p.paused)delete brain.flat
 else if(!w||t-w.last>18000){
  if(w)emit('coverage',{start:w.start,end:t,reason:'Quote or engine gap'})
  brain.flat={start:t,last:t,price:mid,high:mid,low:mid,reason:p.reason,pace:state.signal?.pace,trends:state.trends.map(x=>x.d)}
 }else{
  w.last=t;w.low=Math.min(mid,w.low);w.high=Math.max(mid,w.high)
  const change=mid/w.price-1
  if(Math.abs(change)>=.015){
   const item={...w,end:t,close:mid,change,leveraged:change*50,adverse:change>0?w.low/w.price-1:1-w.high/w.price,block:p.reason,executable:'Unverified'}
   emit('missed',item);brain.misses=(brain.misses||0)+1;delete brain.flat
  }else if(t-w.start>=3600000)delete brain.flat
 }
 for(const job of [...(brain.follow||[]),...(brain.researchFollow||[])]){
  const px=job.d===1?q.bid:q.ask
  if(t-job.last>18000)job.gap=true
  job.last=t;job.high=Math.max(job.high,px);job.low=Math.min(job.low,px)
  const h=horizons[job.i]
  if(h&&t>=job.exit+h*minute){
   const valid=t-job.exit-h*minute<18000
   const send=job.k?((type,value)=>record(job.k,type,value)):emit
   send('followup',{id:job.id,h,observed:t,price:valid?px:null,gap:!!job.gap,move:valid?job.d*(px/job.fill-1):null,
    high:job.high,low:job.low,reached:job.d===1?job.high>=job.tp:job.low<=job.tp})
   job.i++
  }
 }
 brain.follow=(brain.follow||[]).filter(x=>x.i<horizons.length)
 brain.researchFollow=(brain.researchFollow||[]).filter(x=>x.i<horizons.length)
}
