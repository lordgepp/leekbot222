// Forward-only research. No primary account references, owner controls or order routes.
import {plan} from '../worker/index.js'
import {startCopy,markCopy} from './capture.mjs'
import {spec,liquidation} from './forward.mjs'
const day=86400000, span=28*day
const arms=['G','ATR','Pace','Both','Both timed','B','Both B','Half risk','Regime','Isolated','G isolated','Walk']
const candidates=['G','Both','Both B','Half risk','Regime']
const key=(m,k)=>m+'/'+k
export function createLab(t,modes){
 const rows={}
 for(const m of modes)for(const k of arms)rows[key(m.name,k)]={mode:m.name,k,balance:2000,peak:2000,dd:0,n:0,w:0,run:0,worst:0,excluded:0,liq:0,train:{n:0,r:0,peak:0,dd:0}}
 return {started:t,fold:0,rows,selected:{},recent:[],reviews:[],errors:0}
}
function roll(v,t,modes,emit){
 const fold=Math.floor((t-v.started)/span)
 if(fold<=v.fold)return
 for(const m of modes){
  const scores=candidates.map(k=>({k,...v.rows[key(m.name,k)].train}))
  const best=scores.filter(x=>x.n>=30&&x.r>0&&x.dd<=10&&fold===v.fold+1).sort((a,b)=>(b.r-b.dd)/b.n-(a.r-a.dd)/a.n)[0]
  const pick=best?.k||'G'
  v.selected[m.name]=pick
  const review={t,fold,mode:m.name,pick,scores}
  emit('fold',review);v.reviews.unshift(review)
 }
 v.reviews=v.reviews.slice(0,12)
 for(const r of Object.values(v.rows))r.train={n:0,r:0,peak:0,dd:0}
 v.fold=fold
}
function complete(v,r,t,emit){
 const p=r.p,bad=p.gap||!Number.isFinite(p.net)
 if(bad)r.excluded++
 else{
  r.n++;r.balance+=p.net;r.peak=Math.max(r.peak,r.balance);r.dd=Math.max(r.dd,1-r.balance/r.peak)
  if(p.net>0)r.w++
  r.run=p.net<0?r.run+1:0;r.worst=Math.max(r.worst,r.run)
  if(p.why==='Isolated estimate')r.liq++
  if(p.fold===v.fold){
   const s=r.train
   s.r+=p.net/p.risk;s.n++;s.peak=Math.max(s.peak,s.r);s.dd=Math.max(s.dd,s.peak-s.r)
  }
 }
 const rec={mode:r.mode,k:r.k,t,why:p.why,net:bad?null:p.net,excluded:!!bad}
 v.recent.unshift(rec);v.recent.length=Math.min(v.recent.length,30)
 emit('end',{...rec,position:p,balance:r.balance})
 delete r.p
}
function follow(v,r,packet,t,emit){
 const p=r.p,q=packet.quote
 if(t<=p.last)return
 const rates=(packet.settlements||[]).filter(x=>x.at>p.last&&x.at<=t)
 if(t-p.last>18000||!p.next||p.next<=t&&!rates.some(x=>x.at===p.next)||rates.some(x=>!Number.isFinite(x.rate)))p.gap=true
 if(packet.nextFunding>t)p.next=packet.nextFunding
 p.last=t
 const rate=rates.reduce((s,x)=>s+(Number.isFinite(x.rate)?x.rate:0),0)
 const hit=p.hit
 const liq=p.mmr&&liquidation(p.left,p.e,p.d,q.mark,p.margin*p.left/p.n-p.e*p.left*.0005,p.funding-rate*p.left*p.d*q.mark,p.mmr)
 markCopy(p,q,t,null,p.b?2:0,rate,null)
 const x=(p.d>0?q.bid:q.ask)*(1-p.d*.0004)
 p.live=p.cash+p.left*(p.d*(x-p.e)-.0005*x)
 if(liq){p.end=t;p.net=p.live;p.why='Isolated estimate'}
 if(!p.end&&p.timed&&t-p.opened>=day){p.end=t;p.net=p.live;p.why='24h'}
 if(!hit&&p.hit&&p.b)emit('partial',{id:p.id,t,left:p.left,booked:p.cash})
 if(p.end)complete(v,r,t,emit)
}
export function tickLab(v,modes,packet,t,a,reason,emit){
 const q=packet.quote
 roll(v,t,modes,emit)
 v.checked=t
 for(const mode of modes)for(const k of arms){
  const r=v.rows[key(mode.name,k)]
  if(r.p){r.lastQuote=q.ts;follow(v,r,packet,t,emit);continue}
  const policy=k==='Walk'?(v.selected[mode.name]||'G'):k
  const both=['Both','Both timed','Both B','Half risk','Regime','Isolated'].includes(policy)
  const vol=a?.atr/q.last,pace=a?.pace
  r.reason=reason||(!a?.d||!(pace>=1)?'Waiting for G':!(packet.nextFunding>t)?'Funding schedule':
   (both||policy==='ATR')&&!(vol>0&&vol<.01)?'ATR ≥1% or unavailable':
   (both||policy==='Pace')&&pace>=1.5&&pace<3?'Middle volume band':
   policy==='Regime'&&!a.regime?.endsWith(a.d>0?'bullish':'bearish')?'15m trend mismatch':
   q.ts<=r.lastQuote?'Next quote':'')
  if(r.reason)continue
  const scale=policy==='Half risk'&&(r.run>=2||r.balance<=r.peak*.9) ? .5 : 1
  const p=plan({d:a.d,arm:'P',full3R:true},q,0,{...mode,balance:r.balance,marginPct:mode.marginPct*scale})
  const b=['B','Both B','Half risk','Regime','Isolated'].includes(policy)
  if(!p||p.margin+p.reserve+p.fees>r.balance||b&&p.size<.02||[q.mark,a.d>0?q.bid:q.ask].some(x=>(x-p.stop)*a.d<=0)){
   r.reason='Size or stop guard';continue
  }
  let mmr=null
  if(policy==='Isolated'||policy==='G isolated'){
   const tier=spec.tiers.find(([n])=>Math.round(p.size*100)<=n)
   if(!tier||tier[2]<50||liquidation(p.size,p.e,p.d,q.mark,p.margin-p.fees,0,tier[1])){r.reason='Isolated margin guard';continue}
   mmr=tier[1]
  }
  r.lastQuote=q.ts
  r.p={...startCopy(p),id:crypto.randomUUID(),opened:t,last:t,next:packet.nextFunding,policy,fold:v.fold,mmr,b,timed:b||policy==='Both timed',vol,pace,scale,regime:a.regime}
  emit('entry',{mode:mode.name,k,position:r.p})
 }
}
